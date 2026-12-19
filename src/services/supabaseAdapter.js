/**
 * Integrasi Supabase untuk SINERGIS Tegal.
 *
 * - Skema & RLS: `supabase/schema.sql`
 * - Aktif otomatis bila VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY terisi;
 *   bila kosong, aplikasi tetap berjalan murni lokal (localStorage).
 * - Pola: state tetap di memori (`appState.db`). Saat start data diambil dari server
 *   (hydrate); setiap perubahan lokal dihitung selisihnya (diff) lalu didorong ke
 *   server sesuai peran. Keputusan akses akhir ada di RLS/trigger Postgres.
 * - Data Contoh Demo (development_plans_demo) sengaja tidak pernah dikirim ke server.
 */
import { createClient } from '@supabase/supabase-js';
import {
  appState,
  ensureActiveTopicValid,
  notifyChange,
  registerRemoteHooks,
  setCurrentUser,
} from './dataService.js';
import { showToast } from '../ui/notifications.js';

const env = import.meta.env || {};

export const supabaseConfig = {
  url: String(env.VITE_SUPABASE_URL || '').trim(),
  anonKey: String(env.VITE_SUPABASE_ANON_KEY || '').trim(),
};

export function isSupabaseReady() {
  return Boolean(supabaseConfig.url && supabaseConfig.anonKey);
}

let client = null;
let pushSuspended = false;
let pushTimer = null;
let pushChain = Promise.resolve();
let lastHydrateAt = 0;
let remoteSeeded = false;
let initialized = false;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SYNC_META_STORAGE_KEY = 'sinergi_supabase_sync_meta_v1';
const VISIBILITY_REFRESH_MS = 600000; // 10 menit (ditambah cek versi ~300 byte)

let syncTelemetry = {
  lastSource: '-',
  lastSyncAt: 0,
  cacheHits: 0,
  cdnHits: 0,
  deltaSyncs: 0,
  fullSyncs: 0,
};

const COLLECTION_KEYS = [
  'thematic_topics',
  'ssk_data',
  'cctv_cameras',
  'ipb_indicators',
  'ipb_params',
  'dev_plan_priority_weights',
];

/* ------------------------------------------------------------------ */
/* Pemetaan db lokal <-> baris tabel                                    */
/* ------------------------------------------------------------------ */
const TABLES = {
  categories: {
    list: () => appState.db.categories || [],
    toRow: (c, i) => ({ id: c.id, position: i, data: c }),
    canDelete: true,
  },
  clusters: {
    list: () => appState.db.clusters || [],
    toRow: (c, i) => ({ id: c.id, position: i, data: c }),
    canDelete: true,
  },
  spatial_objects: {
    list: () => appState.db.spatial_objects || [],
    toRow: (o) => ({
      id: o.id,
      name: o.name || '',
      type: o.type || 'point',
      category_id: o.category_id || null,
      verification_status: o.verification_status || 'pending',
      user_id: o.user_id ? String(o.user_id) : null,
      data: o,
    }),
    canDelete: true,
  },
  development_plans: {
    list: () => appState.db.development_plans || [],
    toRow: (p) => ({
      id: p.id,
      status: p.status || 'usulan_warga',
      moderation_status: p.moderation_status || 'approved',
      visibility: p.visibility || 'public',
      is_citizen_origin: Boolean(p.is_citizen_origin),
      tracking_code: p.tracking_code || null,
      supports: Number(p.supports) || 0,
      data: p,
    }),
    canDelete: true,
  },
  activities: {
    list: () => appState.db.activities || [],
    toRow: (a) => ({
      id: a.id,
      user_id: a.user_id ? String(a.user_id) : null,
      time: a.time || new Date().toISOString(),
      data: a,
    }),
    canDelete: false,
  },
};

/** Snapshot terakhir yang sudah sama dengan server: tabel -> Map(id -> json baris). */
let synced = emptySnapshot();

function emptySnapshot() {
  return {
    tables: Object.fromEntries(Object.keys(TABLES).map((t) => [t, new Map()])),
    collections: new Map(),
    blocked: new Map(),
  };
}

function takeSnapshot() {
  const snap = emptySnapshot();
  Object.entries(TABLES).forEach(([name, def]) => {
    def.list().forEach((item, i) => {
      if (item && item.id != null) snap.tables[name].set(String(item.id), JSON.stringify(def.toRow(item, i)));
    });
  });
  COLLECTION_KEYS.forEach((key) => {
    if (appState.db[key] !== undefined) snap.collections.set(key, JSON.stringify(appState.db[key]));
  });
  (appState.db.users || []).forEach((u) => {
    if (UUID_RE.test(String(u.id))) snap.blocked.set(u.id, Boolean(u.is_blocked));
  });
  return snap;
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function myId() {
  const u = appState.currentUser;
  return u && UUID_RE.test(String(u.id)) ? u.id : null;
}

function loadSyncMeta() {
  try {
    const raw = localStorage.getItem(SYNC_META_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveSyncMeta(meta) {
  try {
    localStorage.setItem(SYNC_META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // ignore storage quota errors
  }
}

function shortSigHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function makeRefSignature(meta) {
  if (!meta) return '';
  return JSON.stringify([
    meta.categories?.count || 0,
    meta.categories?.max_updated_at || '',
    meta.clusters?.count || 0,
    meta.clusters?.max_updated_at || '',
    meta.app_collections?.count || 0,
    meta.app_collections?.max_updated_at || '',
  ]);
}

function makeDynSignature(meta) {
  if (!meta) return '';
  return JSON.stringify([
    Boolean(meta.is_admin),
    meta.spatial_objects?.count || 0,
    meta.spatial_objects?.max_updated_at || '',
    meta.development_plans?.count || 0,
    meta.development_plans?.max_updated_at || '',
    meta.profiles?.count || 0,
    meta.profiles?.max_created_at || '',
  ]);
}

function mergeRowsById(existingList, updatedRows) {
  const map = new Map();
  (existingList || []).forEach((item) => {
    if (item && item.id != null) map.set(String(item.id), item);
  });
  (updatedRows || []).forEach((r) => {
    const row = r?.data || r;
    if (row && row.id != null) map.set(String(row.id), row);
  });
  return [...map.values()];
}

const CAN_USE_NETLIFY_CDN = Boolean(
  import.meta.env?.PROD ||
  (typeof window !== 'undefined' && window.location?.port === '8888')
);

async function fetchPublicCdnJson(path, versionSig) {
  if (!CAN_USE_NETLIFY_CDN) {
    throw new Error('CDN hanya aktif pada deploy Netlify atau port 8888.');
  }
  const url = `${path}?v=${encodeURIComponent(shortSigHash(versionSig || '1'))}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  const ctype = res.headers.get('content-type') || '';
  if (!res.ok || !ctype.includes('application/json')) {
    throw new Error(`Endpoint CDN ${path} tidak tersedia (${res.status})`);
  }
  return res.json();
}

export function getSyncTelemetry() {
  const saved = loadSyncMeta();
  return {
    ...syncTelemetry,
    savedMeta: saved,
  };
}

/* ------------------------------------------------------------------ */
/* Hydrate: server -> db lokal (Smart Cache + Netlify CDN + Delta)    */
/* ------------------------------------------------------------------ */
async function selectAll(table, columns = '*', order, { afterUpdatedAt } = {}) {
  const rows = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    let q = client.from(table).select(columns).range(from, from + pageSize - 1);
    if (afterUpdatedAt) q = q.gt('updated_at', afterUpdatedAt);
    if (order) q = q.order(order.column, { ascending: order.ascending !== false });
    const { data, error } = await q;
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return rows;
}

export async function hydrateFromServer({ quiet = true, force = false } = {}) {
  if (!client) return false;
  pushSuspended = true;
  try {
    const uid = myId();
    const isAdmin = appState.currentUser.role === 'admin';
    const currentRole = appState.currentUser.role || 'visitor';

    // 1. Cek versi super ringan (~300 byte) sebelum mengunduh tabel penuh
    let meta = null;
    try {
      const { data: metaData, error: metaErr } = await client.rpc('get_sync_meta');
      if (!metaErr && metaData) meta = metaData;
    } catch {
      meta = null;
    }

    const savedMeta = loadSyncMeta();
    const hasLocalRefCache = Boolean(
      savedMeta?.refSig &&
      Array.isArray(appState.db.categories) &&
      appState.db.categories.length > 0
    );
    const hasLocalDynCache = Boolean(
      savedMeta?.dynSig &&
      Array.isArray(appState.db.spatial_objects) &&
      appState.db.spatial_objects.length > 0
    );

    const refSig = makeRefSignature(meta);
    const dynSig = makeDynSignature(meta);

    let cats = [];
    let clusters = [];
    let collections = [];
    let objects = [];
    let plans = [];
    let profiles = [];

    let usedRefCache = false;
    let usedDynCache = false;
    let usedCdn = false;
    let usedDelta = false;

    // 2. Muat Paket Referensi (categories, clusters, app_collections)
    if (!force && meta && hasLocalRefCache && savedMeta.refSig === refSig) {
      usedRefCache = true;
    } else if (!uid && meta) {
      try {
        const refData = await fetchPublicCdnJson('/api/public-ref', refSig);
        cats = refData.categories || [];
        clusters = refData.clusters || [];
        collections = refData.collections || [];
        usedCdn = true;
      } catch {
        [cats, clusters, collections] = await Promise.all([
          selectAll('categories', 'id,position,data', { column: 'position' }),
          selectAll('clusters', 'id,position,data', { column: 'position' }),
          selectAll('app_collections', 'key,value'),
        ]);
      }
    } else {
      [cats, clusters, collections] = await Promise.all([
        selectAll('categories', 'id,position,data', { column: 'position' }),
        selectAll('clusters', 'id,position,data', { column: 'position' }),
        selectAll('app_collections', 'key,value'),
      ]);
    }

    // 3. Muat Paket Dinamis (spatial_objects, development_plans, profiles)
    if (!force && meta && hasLocalDynCache && savedMeta.role === currentRole && savedMeta.dynSig === dynSig) {
      usedDynCache = true;
    } else if (!uid && meta) {
      try {
        const dynData = await fetchPublicCdnJson('/api/public-dynamic', dynSig);
        objects = dynData.spatial_objects || [];
        plans = dynData.development_plans || [];
        profiles = dynData.profiles || [];
        usedCdn = true;
      } catch {
        [objects, plans, profiles] = await Promise.all([
          selectAll('spatial_objects', 'id,data', { column: 'created_at' }),
          selectAll('development_plans', 'id,data', { column: 'created_at', ascending: false }),
          selectAll('profiles', 'id,name,role,is_blocked,created_at'),
        ]);
      }
    } else {
      const canDeltaSpatial = Boolean(
        !force &&
        meta &&
        hasLocalDynCache &&
        savedMeta.role === currentRole &&
        savedMeta.spatialUpdatedAt &&
        Number(meta.spatial_objects?.count || 0) >= Number(savedMeta.spatialCount || 0)
      );
      const canDeltaPlans = Boolean(
        !force &&
        meta &&
        hasLocalDynCache &&
        savedMeta.role === currentRole &&
        savedMeta.plansUpdatedAt &&
        Number(meta.development_plans?.count || 0) >= Number(savedMeta.plansCount || 0)
      );

      const spatialPromise =
        canDeltaSpatial && meta.spatial_objects?.max_updated_at === savedMeta.spatialUpdatedAt
          ? Promise.resolve(null)
          : selectAll(
              'spatial_objects',
              'id,data',
              { column: 'created_at' },
              canDeltaSpatial ? { afterUpdatedAt: savedMeta.spatialUpdatedAt } : {}
            );

      const plansPromise =
        canDeltaPlans && meta.development_plans?.max_updated_at === savedMeta.plansUpdatedAt
          ? Promise.resolve(null)
          : selectAll(
              'development_plans',
              'id,data',
              { column: 'created_at', ascending: false },
              canDeltaPlans ? { afterUpdatedAt: savedMeta.plansUpdatedAt } : {}
            );

      const profPromise =
        !force &&
        meta &&
        hasLocalDynCache &&
        savedMeta.profCount === Number(meta.profiles?.count || 0) &&
        savedMeta.profCreatedAt === String(meta.profiles?.max_created_at || '')
          ? Promise.resolve(null)
          : selectAll('profiles', 'id,name,role,is_blocked,created_at');

      const [soRes, dpRes, profRes] = await Promise.all([spatialPromise, plansPromise, profPromise]);

      if (soRes === null) {
        objects = appState.db.spatial_objects || [];
      } else if (canDeltaSpatial) {
        objects = mergeRowsById(appState.db.spatial_objects, soRes);
        usedDelta = true;
      } else {
        objects = soRes.map((r) => r.data);
      }

      if (dpRes === null) {
        plans = appState.db.development_plans || [];
      } else if (canDeltaPlans) {
        plans = mergeRowsById(appState.db.development_plans, dpRes);
        usedDelta = true;
      } else {
        plans = dpRes.map((r) => r.data);
      }

      profiles = profRes;
    }

    lastHydrateAt = Date.now();

    if (!usedRefCache) {
      const hasCats = cats.length > 0;
      const hasObj = usedDynCache ? (appState.db.spatial_objects || []).length > 0 : objects.length > 0;
      remoteSeeded = hasCats || hasObj;
      if (remoteSeeded) {
        appState.db.categories = cats.map((r) => r.data);
        if (clusters.length) appState.db.clusters = clusters.map((r) => r.data);
        collections.forEach((r) => {
          if (COLLECTION_KEYS.includes(r.key) && r.value !== null) appState.db[r.key] = r.value;
        });
        ensureActiveTopicValid();
      }
    } else {
      remoteSeeded = true;
    }

    if (!usedDynCache) {
      const normalizedObjects = objects.map((r) => (r && r.data && !r.name ? r.data : r));
      const normalizedPlans = plans.map((r) => (r && r.data && !r.title ? r.data : r));

      if (normalizedObjects.length > 0 || remoteSeeded) {
        appState.db.spatial_objects = normalizedObjects;
      }
      if (remoteSeeded || normalizedPlans.length) {
        appState.db.development_plans = normalizedPlans;
      }

      if (profiles !== null) {
        let contacts = [];
        if (uid) {
          try {
            contacts = await selectAll('profile_contacts', 'id,email');
          } catch {
            contacts = [];
          }
        }
        const emailById = new Map(contacts.map((c) => [c.id, c.email]));
        const seedUsers = (appState.db.users || []).filter((u) => !UUID_RE.test(String(u.id)));
        appState.db.users = [
          ...seedUsers,
          ...profiles.map((p) => ({
            id: p.id,
            name: p.name,
            email: emailById.get(p.id) || '',
            role: p.role,
            is_blocked: p.is_blocked,
            created_at: p.created_at,
          })),
        ];
      }
    }

    if (isAdmin) {
      try {
        const { data: acts, error: actsErr } = await client
          .from('activities')
          .select('id,data')
          .order('time', { ascending: false })
          .limit(200);
        if (actsErr) throw actsErr;
        if (acts?.length) appState.db.activities = acts.map((r) => r.data);
      } catch (err) {
        console.warn('Gagal memuat log aktivitas:', err);
      }
      try {
        const planContacts = await selectAll('development_plan_contacts', 'plan_id,pengusul_hp,submitted_by_email');
        const contactByPlanId = new Map(planContacts.map((c) => [String(c.plan_id), c]));
        appState.db.development_plans = (appState.db.development_plans || []).map((p) => {
          const contact = contactByPlanId.get(String(p.id));
          if (!contact) return p;
          return {
            ...p,
            pengusul_hp: contact.pengusul_hp || p.pengusul_hp || '',
            submitted_by_email: contact.submitted_by_email || p.submitted_by_email || '',
          };
        });
      } catch (err) {
        console.warn('Gagal memuat kontak privat usulan:', err);
      }
    } else {
      if (remoteSeeded) {
        appState.db.activities = (appState.db.activities || []).filter(
          (a) => uid && String(a.user_id) === uid
        );
      }
      appState.db.development_plans = (appState.db.development_plans || []).map((p) => {
        if (!p || (!('pengusul_hp' in p) && !('submitted_by_email' in p))) return p;
        const copy = { ...p };
        delete copy.pengusul_hp;
        delete copy.submitted_by_email;
        return copy;
      });
    }

    if (meta) {
      saveSyncMeta({
        role: currentRole,
        refSig,
        dynSig,
        spatialCount: Number(meta.spatial_objects?.count || 0),
        spatialUpdatedAt: String(meta.spatial_objects?.max_updated_at || ''),
        plansCount: Number(meta.development_plans?.count || 0),
        plansUpdatedAt: String(meta.development_plans?.max_updated_at || ''),
        profCount: Number(meta.profiles?.count || 0),
        profCreatedAt: String(meta.profiles?.max_created_at || ''),
        savedAt: Date.now(),
      });
    }

    if (usedRefCache && usedDynCache) {
      syncTelemetry.lastSource = 'Smart Client Cache (0 KB tabel diunduh)';
      syncTelemetry.cacheHits += 1;
    } else if (usedCdn) {
      syncTelemetry.lastSource = 'Netlify CDN Cache';
      syncTelemetry.cdnHits += 1;
    } else if (usedDelta) {
      syncTelemetry.lastSource = 'Supabase Delta Sync';
      syncTelemetry.deltaSyncs += 1;
    } else {
      syncTelemetry.lastSource = 'Supabase Direct';
      syncTelemetry.fullSyncs += 1;
    }
    syncTelemetry.lastSyncAt = Date.now();

    synced = takeSnapshot();
    notifyChange('remote');
    return true;
  } catch (err) {
    console.error('Gagal mengambil data dari Supabase:', err);
    if (!quiet) showToast('Gagal mengambil data dari Supabase. Memakai data lokal.', 'error');
    return false;
  } finally {
    pushSuspended = false;
  }
}

/* ------------------------------------------------------------------ */
/* Push: perubahan lokal -> server (sesuai peran)                       */
/* ------------------------------------------------------------------ */
function diffTable(name, current) {
  const prev = synced.tables[name];
  const upserts = [];
  const removed = [];
  const seen = new Set();
  current.forEach((row) => {
    const id = String(row.id);
    seen.add(id);
    const json = JSON.stringify(row);
    if (prev.get(id) !== json) upserts.push({ row, id, json, isNew: !prev.has(id) });
  });
  prev.forEach((_, id) => {
    if (!seen.has(id)) removed.push(id);
  });
  return { upserts, removed };
}

async function must(promise, label) {
  const { error } = await promise;
  if (error) throw new Error(`${label}: ${error.message}`);
}

export async function purgePublicCache(tags = ['sinergi-ref', 'sinergi-dynamic']) {
  if (!client) return { ok: false, skipped: true };
  try {
    const { data } = await client.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) return { ok: false, skipped: true };

    const res = await fetch('/api/purge-cache', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ tags }),
    });
    const ctype = res.headers.get('content-type') || '';
    if (!res.ok || !ctype.includes('application/json')) {
      return { ok: false, status: res.status };
    }
    return res.json();
  } catch (err) {
    console.warn('Purge CDN cache dilewati:', err);
    return { ok: false };
  }
}

export async function fetchAdminDbStats() {
  if (!client) return null;
  const { data, error } = await client.rpc('get_db_storage_stats');
  if (error) throw error;
  return data;
}

async function pushAsAdmin() {
  let refChanged = false;
  let dynChanged = false;

  for (const [name, def] of Object.entries(TABLES)) {
    const current = def.list().filter((i) => i && i.id != null).map((item, i) => def.toRow(item, i));
    const { upserts, removed } = diffTable(name, current);
    if (upserts.length || (def.canDelete && removed.length)) {
      if (name === 'categories' || name === 'clusters') refChanged = true;
      if (name === 'spatial_objects' || name === 'development_plans') dynChanged = true;
    }
    for (const part of chunk(upserts, 200)) {
      await must(client.from(name).upsert(part.map((u) => u.row), { onConflict: 'id' }), `upsert ${name}`);
    }
    if (def.canDelete && removed.length) {
      for (const part of chunk(removed, 100)) {
        await must(client.from(name).delete().in('id', part), `hapus ${name}`);
      }
    }
  }

  for (const key of COLLECTION_KEYS) {
    if (appState.db[key] === undefined) continue;
    const json = JSON.stringify(appState.db[key]);
    if (synced.collections.get(key) === json) continue;
    refChanged = true;
    await must(
      client.from('app_collections').upsert({ key, value: appState.db[key], updated_at: new Date().toISOString() }),
      `koleksi ${key}`
    );
  }

  for (const u of appState.db.users || []) {
    if (!UUID_RE.test(String(u.id))) continue;
    const was = synced.blocked.get(u.id);
    if (was !== undefined && was !== Boolean(u.is_blocked)) {
      dynChanged = true;
      await must(client.from('profiles').update({ is_blocked: Boolean(u.is_blocked) }).eq('id', u.id), 'blokir pengguna');
    }
  }

  const tagsToPurge = [];
  if (refChanged) tagsToPurge.push('sinergi-ref');
  if (dynChanged) tagsToPurge.push('sinergi-dynamic');
  if (tagsToPurge.length) {
    purgePublicCache(tagsToPurge).catch(() => {});
  }
}

async function pushPlansAsPublic() {
  const def = TABLES.development_plans;
  const prev = synced.tables.development_plans;
  for (const plan of def.list()) {
    if (!plan || plan.id == null) continue;
    const id = String(plan.id);
    const json = JSON.stringify(def.toRow(plan));
    if (prev.get(id) === json) continue;

    if (!prev.has(id)) {
      // Usulan baru dari warga: antrean moderasi (dipaksa oleh trigger).
      if (plan.status === 'usulan_warga' || plan.is_citizen_origin) {
        await must(client.from('development_plans').insert(def.toRow(plan)), 'kirim usulan');
        delete plan.pengusul_hp;
        delete plan.submitted_by_email;
      }
      continue;
    }

    const before = JSON.parse(prev.get(id)).data || {};
    const delta = (Number(plan.supports) || 0) - (Number(before.supports) || 0);
    if (delta === 1 || delta === -1) {
      await must(client.rpc('support_plan', { p_id: id, p_delta: delta }), 'dukungan');
    }
    const knownFb = new Set((before.feedbacks || []).map((f) => f.id));
    for (const fb of plan.feedbacks || []) {
      if (!knownFb.has(fb.id) && fb.message) {
        await must(
          client.rpc('add_plan_feedback', {
            p_id: id,
            p_feedback: {
              id: fb.id,
              author: fb.author,
              category: fb.category,
              message: fb.message,
              photo_url: fb.photo_url || '',
            },
          }),
          'kirim masukan'
        );
      }
    }
  }
}

async function pushAsUser() {
  const uid = myId();
  if (!uid) return;

  // Objek spasial milik sendiri
  const def = TABLES.spatial_objects;
  const current = def.list().filter((o) => o && o.id != null && String(o.user_id) === uid).map((o) => def.toRow(o));
  const { upserts } = diffTable('spatial_objects', current);
  for (const part of chunk(upserts, 100)) {
    await must(client.from('spatial_objects').upsert(part.map((u) => u.row), { onConflict: 'id' }), 'simpan objek');
  }
  const prev = synced.tables.spatial_objects;
  const currentIds = new Set(def.list().map((o) => String(o.id)));
  const gone = [...prev.keys()].filter((id) => !currentIds.has(id) && JSON.parse(prev.get(id)).user_id === uid);
  if (gone.length) await must(client.from('spatial_objects').delete().in('id', gone), 'hapus objek');

  // Kategori baru
  const cats = TABLES.categories.list().map((c, i) => TABLES.categories.toRow(c, i));
  const { upserts: newCats } = diffTable('categories', cats);
  const created = newCats.filter((c) => c.isNew);
  if (created.length) await must(client.from('categories').insert(created.map((c) => c.row)), 'kategori baru');

  // Log aktivitas baru milik sendiri
  const acts = TABLES.activities.list().map((a) => TABLES.activities.toRow(a));
  const newActs = diffTable('activities', acts).upserts.filter((a) => a.isNew && a.row.user_id === uid);
  for (const part of chunk(newActs, 100)) {
    await must(client.from('activities').insert(part.map((a) => a.row)), 'log aktivitas');
  }
}

async function runPush() {
  if (!client || pushSuspended) return;
  const role = appState.currentUser.role;
  try {
    if (role === 'admin') {
      await pushAsAdmin();
    } else {
      if (role === 'user') await pushAsUser();
      await pushPlansAsPublic();
    }
  } catch (err) {
    console.error('Sinkronisasi ke Supabase gagal:', err);
    showToast('Sebagian perubahan gagal disimpan ke Supabase. Muat ulang untuk melihat data server.', 'error');
  } finally {
    // Snapshot disamakan agar perubahan yang ditolak RLS tidak dikirim berulang.
    synced = takeSnapshot();
  }
}

function schedulePush() {
  if (!client || pushSuspended) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushChain = pushChain.then(runPush).catch(() => {});
  }, 700);
}

/** Admin: unggah seluruh data lokal sebagai data awal server. */
export async function seedServerFromLocal() {
  if (!client || appState.currentUser.role !== 'admin') {
    throw new Error('Hanya Admin yang dapat mengunggah data awal.');
  }
  synced = emptySnapshot();
  synced.blocked = takeSnapshot().blocked;
  await pushChain;
  pushChain = pushChain.then(async () => {
    pushSuspended = false;
    const role = appState.currentUser.role;
    if (role !== 'admin') return;
    await pushAsAdmin();
    synced = takeSnapshot();
  });
  await pushChain;
  remoteSeeded = true;
}

export function isServerSeeded() {
  return remoteSeeded;
}

/* ------------------------------------------------------------------ */
/* Autentikasi                                                          */
/* ------------------------------------------------------------------ */
export async function signIn(email, password) {
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function signInWithGoogle() {
  const redirectTo =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : undefined;
  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      queryParams: { prompt: 'select_account' },
    },
  });
  if (error) throw error;
}

export async function signUp(email, password, name) {
  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: {
      data: { name: String(name || '').trim() },
      emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
    },
  });
  if (error) throw error;
  return { needsConfirmation: !data.session };
}

export async function signOutUser() {
  await client.auth.signOut();
}

async function applySession(session) {
  if (!session?.user) {
    setCurrentUser(null);
    await hydrateFromServer();
    return;
  }
  const { data: profile, error } = await client
    .from('profiles')
    .select('id,name,role,is_blocked')
    .eq('id', session.user.id)
    .maybeSingle();
  if (error || !profile) {
    console.error('Profil tidak ditemukan:', error);
    showToast('Profil akun belum tersedia. Coba masuk kembali.', 'error');
    await client.auth.signOut();
    return;
  }
  if (profile.is_blocked) {
    showToast('Akun Anda diblokir oleh Admin.', 'error');
    await client.auth.signOut();
    return;
  }
  setCurrentUser({
    id: profile.id,
    name: profile.name || session.user.email,
    email: session.user.email || '',
    role: profile.role,
  });
  await hydrateFromServer();
  document.dispatchEvent(new CustomEvent('sinergi:auth-changed', { detail: { role: profile.role } }));
}

function roleGuard(targetRole) {
  const current = appState.currentUser.role;
  if (targetRole === 'visitor') {
    if (current !== 'visitor') signOutUser().catch(() => setCurrentUser(null));
    return false;
  }
  if (current === targetRole) return false;
  if (current === 'visitor') {
    document.dispatchEvent(new CustomEvent('sinergi:auth-required', { detail: { role: targetRole } }));
    return false;
  }
  showToast(`Akun Anda berperan ${current.toUpperCase()}. Keluar terlebih dahulu untuk masuk sebagai ${targetRole.toUpperCase()}.`, 'info');
  return false;
}

/* ------------------------------------------------------------------ */
/* Inisialisasi                                                         */
/* ------------------------------------------------------------------ */
export async function initSupabase() {
  if (initialized || !isSupabaseReady()) return false;
  initialized = true;

  client = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });

  registerRemoteHooks({
    onPersist: schedulePush,
    roleGuard,
    beforeReset: () => {
      pushSuspended = true;
    },
    afterReset: () => {
      hydrateFromServer().finally(() => {
        pushSuspended = false;
      });
    },
  });

  client.auth.onAuthStateChange((event, session) => {
    if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') return;
    // Hindari memanggil Supabase langsung di dalam callback (potensi deadlock).
    setTimeout(() => applySession(session), 0);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastHydrateAt > VISIBILITY_REFRESH_MS) {
      hydrateFromServer();
    }
  });

  return true;
}
