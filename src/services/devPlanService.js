import { createDemoDevelopmentPlans } from '../data/devPlanDemoSeed.js';
import {
  DPRD_DAPIL_OPTIONS,
  DPRD_FRAKSI_OPTIONS,
  DPRD_MEMBERS_2024_2029,
  RESES_MASA_OPTIONS,
  findDprdMemberByName,
  getDprdOrderRank,
} from '../data/dprdKotaTegal2024.js';
import { appState, logActivity, notifyChange } from './dataService.js';
import { deleteMediaRef } from './mediaStoreService.js';
import { calculateDistance, detectKelurahan, escapeHtml, getObjectCentroid, resolveObjectIcon } from '../utils/helpers.js';

export const DEV_PLAN_YEARS = [2024, 2025, 2026, 2027, 2028, 2029];

export const PROPOSAL_CHANNEL_META = {
  warga: {
    key: 'warga',
    label: 'Usulan Warga (Reguler)',
    shortLabel: 'Usulan Warga',
    prefix: 'USL',
    color: '#8b5cf6',
    badgeClass: 'badge-proposal',
  },
  reses_pokir: {
    key: 'reses_pokir',
    label: 'Usulan Reses / Pokir DPRD',
    shortLabel: 'Reses / Pokir',
    prefix: 'PKR',
    color: '#ec4899',
    badgeClass: 'badge-pokir',
  },
};

export const DEV_PLAN_DAPILS = DPRD_DAPIL_OPTIONS;
export {
  DPRD_DAPIL_OPTIONS,
  DPRD_FRAKSI_OPTIONS,
  DPRD_MEMBERS_2024_2029,
  RESES_MASA_OPTIONS,
  findDprdMemberByName,
  getDprdOrderRank,
};

export function normalizePhoneInput(raw) {
  const cleaned = String(raw || '').trim().slice(0, 30);
  const digits = cleaned.replace(/\D/g, '');
  return { cleaned, digits };
}

export const DEFAULT_PRIORITY_WEIGHTS = {
  urgensi: 35,
  spasial: 25,
  dukungan: 20,
  kesiapan: 20,
};

export const PRIORITY_TIERS = {
  p1: {
    key: 'p1',
    code: 'P1',
    label: 'P1 · Prioritas Utama',
    shortLabel: 'Prioritas 1',
    minScore: 80,
    rankOrder: 1,
    color: '#ef4444',
    badgeClass: 'prio-p1',
    description: 'Sangat mendesak & berdampak luas, siap masuk kandidat kuat RKPD.',
  },
  p2: {
    key: 'p2',
    code: 'P2',
    label: 'P2 · Prioritas Menengah',
    shortLabel: 'Prioritas 2',
    minScore: 60,
    rankOrder: 2,
    color: '#f59e0b',
    badgeClass: 'prio-p2',
    description: 'Diutamakan untuk kajian teknis / DED dan penganggaran bertahap.',
  },
  p3: {
    key: 'p3',
    code: 'P3',
    label: 'P3 · Prioritas Reguler',
    shortLabel: 'Prioritas 3',
    minScore: 40,
    rankOrder: 3,
    color: '#0ea5e9',
    badgeClass: 'prio-p3',
    description: 'Masuk daftar kebutuhan reguler / antrean rencana jangka menengah.',
  },
  belum_prioritas: {
    key: 'belum_prioritas',
    code: 'Non-P',
    label: 'Belum Prioritas',
    shortLabel: 'Belum Prioritas',
    minScore: 0,
    rankOrder: 4,
    color: '#64748b',
    badgeClass: 'prio-none',
    description: 'Ditunda / belum memenuhi syarat kewenangan atau kesiapan teknis.',
  },
};

export const PROPOSAL_DECISION_META = {
  menunggu_kajian: {
    key: 'menunggu_kajian',
    label: 'Menunggu Kajian OPD',
    badgeClass: 'badge-proposal',
  },
  dalam_kajian: {
    key: 'dalam_kajian',
    label: 'Dalam Kajian Teknis',
    badgeClass: 'badge-amber',
  },
  diterima_rkpd: {
    key: 'diterima_rkpd',
    label: 'Masuk Rencana RKPD',
    badgeClass: 'badge-realized',
  },
  antrean_berikutnya: {
    key: 'antrean_berikutnya',
    label: 'Antrean Tahun Depan',
    badgeClass: 'badge-sky',
  },
  belum_terakomodir: {
    key: 'belum_terakomodir',
    label: 'Belum Terakomodir',
    badgeClass: 'badge-delayed',
  },
};

export const DEV_PLAN_STATUS_ORDER = [
  'usulan_warga',
  'rencana_rkpd',
  'perencanaan_ded',
  'tender_pbj',
  'konstruksi',
  'selesai',
  'tertunda',
];

export const DEV_PLAN_STEPPER_STAGES = [
  'usulan_warga',
  'rencana_rkpd',
  'perencanaan_ded',
  'tender_pbj',
  'konstruksi',
  'selesai',
];

export const DEV_PLAN_STATUS_META = {
  usulan_warga: {
    key: 'usulan_warga',
    label: 'Usulan Warga',
    shortLabel: 'Usulan Warga',
    color: '#8b5cf6',
    mapGroup: 'usulan',
    badgeText: 'USULAN WARGA',
    badgeClass: 'badge-proposal',
    description: 'Aspirasi kebutuhan pembangunan dari masyarakat / Musrenbang kelurahan.',
  },
  rencana_rkpd: {
    key: 'rencana_rkpd',
    label: 'Rencana / RKPD',
    shortLabel: 'Rencana RKPD',
    color: '#3b82f6',
    mapGroup: 'rencana',
    badgeText: 'BELUM TEREALISASI · RENCANA',
    badgeClass: 'badge-unplanned',
    description: 'Telah disetujui masuk daftar rencana pembangunan tahunan daerah (RKPD).',
  },
  perencanaan_ded: {
    key: 'perencanaan_ded',
    label: 'Perencanaan / DED',
    shortLabel: 'DED / Kajian',
    color: '#3b82f6',
    mapGroup: 'rencana',
    badgeText: 'BELUM TEREALISASI · DED',
    badgeClass: 'badge-unplanned',
    description: 'Tahap penyusunan desain teknis (DED), RAB, dan dokumen kajian lingkungan.',
  },
  tender_pbj: {
    key: 'tender_pbj',
    label: 'Tender / PBJ',
    shortLabel: 'Tender PBJ',
    color: '#0ea5e9',
    mapGroup: 'rencana',
    badgeText: 'BELUM TEREALISASI · TENDER',
    badgeClass: 'badge-unplanned',
    description: 'Proses pengadaan barang/jasa dan pemilihan pelaksana konstruksi.',
  },
  konstruksi: {
    key: 'konstruksi',
    label: 'Konstruksi',
    shortLabel: 'Konstruksi',
    color: '#f59e0b',
    mapGroup: 'konstruksi',
    badgeText: 'SEDANG DIKERJAKAN',
    badgeClass: 'badge-ongoing',
    description: 'Pelaksanaan pekerjaan fisik sedang berlangsung di lapangan.',
  },
  selesai: {
    key: 'selesai',
    label: 'Selesai / Terealisasi',
    shortLabel: 'Selesai',
    color: '#10b981',
    mapGroup: 'selesai',
    badgeText: 'SUDAH TEREALISASI',
    badgeClass: 'badge-realized',
    description: 'Pembangunan selesai 100%, telah diserahterimakan, dan siap dimanfaatkan publik.',
  },
  tertunda: {
    key: 'tertunda',
    label: 'Tertunda / Batal',
    shortLabel: 'Tertunda',
    color: '#ef4444',
    mapGroup: 'tertunda',
    badgeText: 'TERTUNDA / DITANGGUHKAN',
    badgeClass: 'badge-delayed',
    description: 'Pelaksanaan ditangguhkan sementara dengan alasan terbuka untuk publik.',
  },
};

export const DEV_PLAN_SECTORS = [
  'Infrastruktur & Jalan',
  'Drainase & Pengendalian Rob',
  'Kesehatan',
  'Pendidikan',
  'Ruang Terbuka & Lingkungan',
  'Pasar & Ekonomi',
  'Pariwisata & Budaya',
  'Transportasi & PJU',
  'Pelayanan Publik & Sosial',
];

export const DEV_PLAN_FUNDING_SOURCES = [
  'APBD Kota Tegal',
  'DAK Fisik',
  'Bankeu Provinsi Jateng',
  'APBN',
  'BLUD',
  'CSR / Kemitraan',
  'Belum Ditentukan',
];

export const DEV_PLAN_OPDS = [
  'DPU-PR Kota Tegal',
  'Dinas Kesehatan',
  'RSUD Kardinah',
  'Dinas Pendidikan & Kebudayaan',
  'Dinas Lingkungan Hidup (DLH)',
  'Dinas Perhubungan',
  'Dinkop UKM & Perdagangan',
  'Disporapar',
  'Dinas Perkim',
  'BAPPERIDA Kota Tegal',
  'Usulan Masyarakat / Kecamatan',
  'Usulan Reses / Pokir DPRD',
];

const SUPPORTED_KEY = 'sinergi_devplan_supported_v1';

export function getDevPlanMode() {
  return appState.db.dev_plan_mode === 'demo' ? 'demo' : 'real';
}

export function setDevPlanMode(mode) {
  const next = mode === 'demo' ? 'demo' : 'real';
  if (appState.db.dev_plan_mode !== next) {
    appState.db.dev_plan_mode = next;
    notifyChange('dev_plans');
  }
  return next;
}

export function getActiveDevPlanBucketKey(mode = getDevPlanMode()) {
  return mode === 'demo' ? 'development_plans_demo' : 'development_plans';
}

export function getActiveDevPlanList(mode = getDevPlanMode()) {
  const key = getActiveDevPlanBucketKey(mode);
  if (!Array.isArray(appState.db[key])) {
    appState.db[key] = mode === 'demo' ? createDemoDevelopmentPlans(appState.db.ssk_data) : [];
  }
  return appState.db[key];
}

export function getVisibleDevPlans({ mode = getDevPlanMode(), role = appState.currentUser.role } = {}) {
  const list = getActiveDevPlanList(mode);
  if (role === 'visitor') {
    return list.filter((p) => p.visibility !== 'draft' && p.moderation_status === 'approved');
  }
  return list;
}

export function planMatchesYear(plan, year) {
  if (!year || year === 'all') return true;
  const y = Number(year);
  if (!Number.isFinite(y)) return true;
  const start = Number(plan.tahun_mulai) || y;
  const end = Number(plan.tahun_selesai) || start;
  return y >= start && y <= Math.max(start, end);
}

export function getPriorityWeights() {
  const raw = appState.db.dev_plan_priority_weights;
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PRIORITY_WEIGHTS };
  const u = Math.max(0, Number(raw.urgensi) || 0);
  const s = Math.max(0, Number(raw.spasial) || 0);
  const d = Math.max(0, Number(raw.dukungan) || 0);
  const k = Math.max(0, Number(raw.kesiapan) || 0);
  const sum = u + s + d + k;
  if (sum <= 0) return { ...DEFAULT_PRIORITY_WEIGHTS };
  const nu = Math.round((u / sum) * 100);
  const ns = Math.round((s / sum) * 100);
  const nd = Math.round((d / sum) * 100);
  const nk = Math.max(0, 100 - nu - ns - nd);
  return { urgensi: nu, spasial: ns, dukungan: nd, kesiapan: nk };
}

export function updatePriorityWeights(nextWeights) {
  const u = Math.max(0, Number(nextWeights?.urgensi) || 0);
  const s = Math.max(0, Number(nextWeights?.spasial) || 0);
  const d = Math.max(0, Number(nextWeights?.dukungan) || 0);
  const k = Math.max(0, Number(nextWeights?.kesiapan) || 0);
  const sum = u + s + d + k;
  if (sum <= 0) return null;

  const nu = Math.round((u / sum) * 100);
  const ns = Math.round((s / sum) * 100);
  const nd = Math.round((d / sum) * 100);
  const nk = Math.max(0, 100 - nu - ns - nd);
  const normalized = { urgensi: nu, spasial: ns, dukungan: nd, kesiapan: nk };

  appState.db.dev_plan_priority_weights = normalized;
  logActivity(
    'edit_priority_weights',
    `Bobot Prioritas U:${nu}% S:${ns}% D:${nd}% K:${nk}%`,
    'BAPPERIDA'
  );
  notifyChange('dev_plans');
  return normalized;
}

export function getProposalChannel(plan) {
  if (
    plan?.proposal_channel === 'reses_pokir' ||
    /^PKR-/i.test(String(plan?.tracking_code || '')) ||
    Boolean(String(plan?.dewan_nama || '').trim())
  ) {
    return 'reses_pokir';
  }
  return 'warga';
}

export function isPokirProposal(plan) {
  return getProposalChannel(plan) === 'reses_pokir';
}

export function getKnownDewanNames(mode = getDevPlanMode()) {
  const list = getActiveDevPlanList(mode);
  const seen = new Map();
  list.forEach((p) => {
    const raw = String(p?.dewan_nama || '').trim();
    if (!raw) return;
    const key = raw.toLowerCase();
    if (!seen.has(key)) seen.set(key, raw);
  });
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, 'id'));
}

export function isCitizenOriginPlan(plan) {
  return Boolean(
    plan &&
      (plan.is_citizen_origin ||
        plan.status === 'usulan_warga' ||
        isPokirProposal(plan) ||
        String(plan.id || '').startsWith('dp-usulan-'))
  );
}

export function generateTrackingCode(list = [], year = new Date().getFullYear(), channel = 'warga') {
  const yr = Number(year) || new Date().getFullYear();
  const prefix = channel === 'reses_pokir' ? 'PKR' : 'USL';
  const re = new RegExp(`^${prefix}-(\\d{4})-(\\d+)$`, 'i');
  let maxSeq = 0;
  (list || []).forEach((p) => {
    const m = String(p?.tracking_code || '').match(re);
    if (m && Number(m[1]) === yr) {
      maxSeq = Math.max(maxSeq, Number(m[2]) || 0);
    }
  });
  return `${prefix}-${yr}-${String(maxSeq + 1).padStart(3, '0')}`;
}

function getTopicRiskForKel(topic, kelId) {
  if (!topic || !kelId) return null;
  const yearScores = topic.scoresByYear?.[topic.activeYear] || topic.scores || {};
  const kelMap = yearScores[kelId];
  if (!kelMap || typeof kelMap !== 'object') return null;

  const indicators = Array.isArray(topic.indicators) ? topic.indicators : [];
  let weightSum = 0;
  let scoreSum = 0;
  indicators.forEach((ind) => {
    const w = Math.max(1, Number(ind.weight) || 1);
    const val = Number(kelMap[ind.key]);
    if (Number.isFinite(val)) {
      weightSum += w;
      scoreSum += val * w;
    }
  });
  if (weightSum <= 0) return null;
  return scoreSum / weightSum;
}

export function computeSpatialEvidenceScore(plan) {
  const sskData = appState.db.ssk_data || [];
  const kel =
    sskData.find((k) => k.id === plan?.kelurahan_id) ||
    sskData.find(
      (k) => k.name && plan?.kelurahan_name && k.name.toUpperCase() === String(plan.kelurahan_name).toUpperCase()
    );

  if (!kel) {
    return {
      score: 50,
      riskVal: 2.0,
      equityBonus: 0,
      reason: 'Estimasi umum Kota Tegal',
    };
  }

  const topics = appState.db.thematic_topics || [];
  const banjirTopic = topics.find((t) => t.id === 'topic-banjir') || topics[1] || topics[0];
  const sskTopic = topics.find((t) => t.id === 'topic-ssk') || topics[0];

  const rBanjir = getTopicRiskForKel(banjirTopic, kel.id);
  const rSsk = getTopicRiskForKel(sskTopic, kel.id);

  const sectorLower = String(plan?.sector || '').toLowerCase();
  let riskVal = 2.0;
  if (/drainase|rob|jalan|infrastruktur/.test(sectorLower) && rBanjir !== null && rSsk !== null) {
    riskVal = rBanjir * 0.65 + rSsk * 0.35;
  } else if (rBanjir !== null && rSsk !== null) {
    riskVal = (rBanjir + rSsk) * 0.5;
  } else if (rBanjir !== null) {
    riskVal = rBanjir;
  } else if (rSsk !== null) {
    riskVal = rSsk;
  }

  // Base spatial score from thematic risk (1.0 -> 25, 4.0 -> 90)
  const riskComponent = Math.round(((Math.max(1, Math.min(4, riskVal)) - 1) / 3) * 60 + 25);

  // Equity bonus: compare mapped spatial facilities in this kelurahan against city median
  const objs = appState.db.spatial_objects || [];
  const countsByKel = sskData.map(
    (k) => objs.filter((o) => o.kelurahan_id === k.id || o.kelurahan_name === k.name).length
  );
  const sorted = [...countsByKel].sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 10;
  const kelObjCount = objs.filter((o) => o.kelurahan_id === kel.id || o.kelurahan_name === kel.name).length;

  let equityBonus = 0;
  if (kelObjCount <= Math.max(6, Math.floor(median * 0.65))) equityBonus = 15;
  else if (kelObjCount <= median) equityBonus = 8;

  const finalScore = Math.max(15, Math.min(100, riskComponent + equityBonus));
  const riskLabel = riskVal >= 3.0 ? 'Tinggi' : riskVal >= 2.2 ? 'Sedang' : 'Rendah';
  const reason = `Risiko ${riskLabel} (${riskVal.toFixed(2)}/4) · ${kelObjCount} fasilitas terpetakan`;

  return { score: finalScore, riskVal, equityBonus, kelObjCount, reason };
}

function getDefaultUrgencyForPlan(plan) {
  const text = `${plan?.sector || ''} ${plan?.title || ''}`.toLowerCase();
  if (/drainase|rob|banjir|jalan|kesehatan|pintu air|gorong/.test(text)) return 3;
  return 2;
}

export function evaluatePlanPriority(plan, weights = getPriorityWeights()) {
  const evalData = plan?.priority_eval && typeof plan.priority_eval === 'object' ? plan.priority_eval : {};
  const urgLevel = Math.max(1, Math.min(4, Number(evalData.urgensi_level) || getDefaultUrgencyForPlan(plan)));
  const kesLevel = Math.max(1, Math.min(4, Number(evalData.kesiapan_level) || (plan?.status === 'tertunda' ? 1 : 2)));

  const urgensiScore = urgLevel * 25;
  const kesiapanScore = kesLevel * 25;
  const spasialInfo = computeSpatialEvidenceScore(plan);
  const dukunganScore = Math.min(
    100,
    Math.round((Math.log1p(Math.max(0, Number(plan?.supports) || 0)) / Math.log1p(50)) * 100)
  );

  const totalScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        (urgensiScore * weights.urgensi +
          spasialInfo.score * weights.spasial +
          dukunganScore * weights.dukungan +
          kesiapanScore * weights.kesiapan) /
          100
      )
    )
  );

  let autoTier = 'belum_prioritas';
  if (totalScore >= 80) autoTier = 'p1';
  else if (totalScore >= 60) autoTier = 'p2';
  else if (totalScore >= 40) autoTier = 'p3';

  const overrideTier = evalData.override_tier && PRIORITY_TIERS[evalData.override_tier] ? evalData.override_tier : '';
  const effectiveTier = overrideTier || autoTier;
  const tierMeta = PRIORITY_TIERS[effectiveTier] || PRIORITY_TIERS.belum_prioritas;

  let decisionStatus = evalData.decision_status || 'menunggu_kajian';
  if (!PROPOSAL_DECISION_META[decisionStatus]) decisionStatus = 'menunggu_kajian';
  if (
    ['rencana_rkpd', 'perencanaan_ded', 'tender_pbj', 'konstruksi', 'selesai'].includes(plan?.status) &&
    decisionStatus === 'menunggu_kajian'
  ) {
    decisionStatus = 'diterima_rkpd';
  }
  const decisionMeta = PROPOSAL_DECISION_META[decisionStatus];
  const decisionReason =
    String(evalData.decision_reason || '').trim() ||
    plan?.alasan_tunda ||
    (decisionStatus === 'diterima_rkpd'
      ? 'Telah disetujui masuk daftar pelaksanaan pembangunan daerah.'
      : 'Menunggu verifikasi teknis OPD terkait & pembahasan Musrenbang.');

  return {
    totalScore,
    autoTier,
    effectiveTier,
    tierMeta,
    isOverridden: Boolean(overrideTier && overrideTier !== autoTier),
    overrideTier,
    decisionStatus,
    decisionMeta,
    decisionReason,
    urgLevel,
    kesLevel,
    pillars: {
      urgensi: urgensiScore,
      spasial: spasialInfo.score,
      dukungan: dukunganScore,
      kesiapan: kesiapanScore,
    },
    spasialReason: spasialInfo.reason,
    evaluatedBy: evalData.evaluated_by || '',
    evaluatedAt: evalData.evaluated_at || '',
  };
}

export function getRankedCitizenProposals({
  mode = getDevPlanMode(),
  role = appState.currentUser.role,
  year = 'all',
  channel = 'all',
  dewan = 'all',
  sortBy = 'score',
  kec = 'all',
  tier = 'all',
  decision = 'all',
  sector = 'all',
  query = '',
} = {}) {
  const weights = getPriorityWeights();
  const visible = getVisibleDevPlans({ mode, role }).filter(
    (p) => isCitizenOriginPlan(p) && planMatchesYear(p, year)
  );

  const scoredAll = visible.map((plan) => ({
    plan,
    channel: getProposalChannel(plan),
    priority: evaluatePlanPriority(plan, weights),
  }));

  scoredAll.sort((a, b) => {
    const tierDiff = a.priority.tierMeta.rankOrder - b.priority.tierMeta.rankOrder;
    if (tierDiff !== 0) return tierDiff;
    const scoreDiff = b.priority.totalScore - a.priority.totalScore;
    if (scoreDiff !== 0) return scoreDiff;
    return (Number(b.plan.supports) || 0) - (Number(a.plan.supports) || 0);
  });

  const kelCounters = new Map();
  const channelCounters = { warga: 0, reses_pokir: 0 };
  scoredAll.forEach((entry, idx) => {
    entry.cityRank = idx + 1;
    channelCounters[entry.channel] = (channelCounters[entry.channel] || 0) + 1;
    entry.channelRank = channelCounters[entry.channel];
    const kelKey = entry.plan.kelurahan_name || 'Kota Tegal';
    const nextKel = (kelCounters.get(kelKey) || 0) + 1;
    kelCounters.set(kelKey, nextKel);
    entry.kelRank = nextKel;
  });

  const summary = {
    total: scoredAll.length,
    wargaCount: scoredAll.filter((e) => e.channel === 'warga').length,
    pokirCount: scoredAll.filter((e) => e.channel === 'reses_pokir').length,
    p1: scoredAll.filter((e) => e.priority.effectiveTier === 'p1').length,
    p2: scoredAll.filter((e) => e.priority.effectiveTier === 'p2').length,
    p3: scoredAll.filter((e) => e.priority.effectiveTier === 'p3').length,
    belum_prioritas: scoredAll.filter((e) => e.priority.effectiveTier === 'belum_prioritas').length,
    promoted: scoredAll.filter((e) =>
      ['rencana_rkpd', 'perencanaan_ded', 'tender_pbj', 'konstruksi', 'selesai'].includes(e.plan.status)
    ).length,
  };

  const dewanFilterKey = String(dewan || 'all').trim().toLowerCase();
  const q = String(query || '').toLowerCase().trim();
  const items = scoredAll.filter(({ plan, channel: itemChannel, priority }) => {
    if (channel !== 'all' && itemChannel !== channel) return false;
    if (dewanFilterKey !== 'all' && String(plan.dewan_nama || '').trim().toLowerCase() !== dewanFilterKey) return false;
    if (kec !== 'all' && plan.kecamatan !== kec) return false;
    if (sector !== 'all' && plan.sector !== sector) return false;
    if (tier !== 'all' && priority.effectiveTier !== tier) return false;
    if (decision !== 'all' && priority.decisionStatus !== decision) return false;
    if (q) {
      const hay = `${plan.tracking_code || ''} ${plan.title} ${plan.kelurahan_name} ${plan.kecamatan} ${plan.pengusul} ${plan.dewan_nama || ''} ${plan.dewan_jabatan || ''} ${plan.dewan_partai || ''} ${plan.dewan_fraksi || ''} ${plan.dewan_dapil || ''} ${plan.reses_masa || ''} ${itemChannel === 'reses_pokir' ? 'reses pokir dprd dewan' : 'usulan warga'} ${plan.sector} ${priority.decisionReason}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (sortBy === 'dewan_order') {
    items.sort((a, b) => {
      const aPokir = a.channel === 'reses_pokir' ? 0 : 1;
      const bPokir = b.channel === 'reses_pokir' ? 0 : 1;
      if (aPokir !== bPokir) return aPokir - bPokir;
      if (aPokir === 0) {
        const orderDiff = getDprdOrderRank(a.plan.dewan_nama) - getDprdOrderRank(b.plan.dewan_nama);
        if (orderDiff !== 0) return orderDiff;
        const nameDiff = String(a.plan.dewan_nama || '').localeCompare(String(b.plan.dewan_nama || ''), 'id');
        if (nameDiff !== 0) return nameDiff;
      }
      return a.cityRank - b.cityRank;
    });
  } else if (sortBy === 'dewan_az') {
    items.sort((a, b) => {
      const aPokir = a.channel === 'reses_pokir' ? 0 : 1;
      const bPokir = b.channel === 'reses_pokir' ? 0 : 1;
      if (aPokir !== bPokir) return aPokir - bPokir;
      if (aPokir === 0) {
        const nameDiff = String(a.plan.dewan_nama || '').localeCompare(String(b.plan.dewan_nama || ''), 'id');
        if (nameDiff !== 0) return nameDiff;
      }
      return a.cityRank - b.cityRank;
    });
  }

  return { items, allCount: scoredAll.length, summary, weights };
}

export function updateProposalPriorityEval(
  planId,
  { urgensi_level, kesiapan_level, override_tier, decision_status, decision_reason, promote_rkpd = false }
) {
  const list = getActiveDevPlanList();
  const plan = list.find((p) => p.id === planId);
  if (!plan) return null;

  const cleanReason = String(decision_reason || '').trim();
  const cleanOverride = override_tier && PRIORITY_TIERS[override_tier] ? override_tier : '';
  const cleanDecision =
    PROPOSAL_DECISION_META[decision_status] ? decision_status : plan.priority_eval?.decision_status || 'dalam_kajian';

  if ((cleanOverride || cleanDecision === 'belum_terakomodir') && !cleanReason) {
    throw new Error('Alasan resmi BAPPERIDA wajib diisi jika menggunakan Override Prioritas atau status Belum Terakomodir.');
  }

  const nowDate = new Date().toISOString().slice(0, 10);
  const channel = getProposalChannel(plan);
  plan.is_citizen_origin = true;
  if (!plan.tracking_code) {
    plan.tracking_code = generateTrackingCode(list, Number(plan.tahun_mulai) || new Date().getFullYear(), channel);
  }

  const finalDecision = promote_rkpd && plan.status === 'usulan_warga' ? 'diterima_rkpd' : cleanDecision;
  plan.priority_eval = {
    urgensi_level: Math.max(1, Math.min(4, Number(urgensi_level) || 2)),
    kesiapan_level: Math.max(1, Math.min(4, Number(kesiapan_level) || 2)),
    override_tier: cleanOverride,
    decision_status: finalDecision,
    decision_reason: cleanReason || PROPOSAL_DECISION_META[finalDecision]?.label || '',
    evaluated_by: appState.currentUser.name || 'Admin BAPPERIDA',
    evaluated_at: nowDate,
  };

  if (promote_rkpd && plan.status === 'usulan_warga') {
    plan.status = 'rencana_rkpd';
    plan.moderation_status = 'approved';
    plan.visibility = 'public';
    if (!plan.opd || ['Usulan Masyarakat / Kecamatan', 'Usulan Reses / Pokir DPRD'].includes(plan.opd)) {
      plan.opd = 'BAPPERIDA Kota Tegal';
    }
    plan.pelaksana = 'Masuk Rencana RKPD';
  }

  const evaluated = evaluatePlanPriority(plan);
  plan.history = Array.isArray(plan.history) ? plan.history : [];
  plan.history.unshift({
    date: nowDate,
    status: plan.status,
    progress: plan.progress_fisik || 0,
    note: `Penilaian Prioritas: ${evaluated.tierMeta.label} (Skor ${evaluated.totalScore}/100) · ${evaluated.decisionMeta.label}${cleanReason ? ` — ${cleanReason}` : ''}`,
    by: appState.currentUser.name || 'Admin BAPPERIDA',
  });
  plan.updated_at = nowDate;

  logActivity('evaluate_proposal_priority', plan.title, `${evaluated.tierMeta.code} (${evaluated.totalScore})`, planId);
  notifyChange('dev_plans');
  return { plan, priority: evaluated };
}

export async function exportPriorityProposalsXlsx(rankedItems, weights, yearLabel = 'Semua Tahun', channelLabel = 'Semua Jalur') {
  const XLSX = await import('xlsx');
  const isAdmin = appState.currentUser?.role === 'admin';
  const rows = (rankedItems || []).map((entry) => {
    const p = entry.plan;
    const pr = entry.priority;
    const ch = getProposalChannel(p);
    const member = ch === 'reses_pokir' ? findDprdMemberByName(p.dewan_nama) : null;
    const geomLabel = p.geometry_type === 'circle'
      ? `Radius (${Math.round(Number(p.radius) || 150)} m)`
      : p.geometry_type === 'line'
        ? `Garis Jalan (${Array.isArray(p.geometry) ? p.geometry.length : 0} titik)`
        : p.geometry_type === 'polygon'
          ? `Kawasan (${Array.isArray(p.geometry) ? p.geometry.length : 0} titik)`
          : 'Titik';

    const baseRow = {
      Peringkat: entry.cityRank,
      Jalur_Usulan: ch === 'reses_pokir' ? 'Reses / Pokir DPRD' : 'Usulan Warga',
      Kode_Lacak: p.tracking_code || '-',
      Anggota_Dewan: ch === 'reses_pokir' ? p.dewan_nama || '-' : '-',
      Jabatan_Dewan: ch === 'reses_pokir' ? p.dewan_jabatan || member?.jabatan || '-' : '-',
      Fraksi_Partai: ch === 'reses_pokir' ? p.dewan_fraksi || member?.fraksi || '-' : '-',
      Dapil: ch === 'reses_pokir' ? p.dewan_dapil || member?.dapil || '-' : '-',
      Masa_Reses: ch === 'reses_pokir' ? p.reses_masa || '-' : '-',
      Judul_Usulan: p.title,
      Bentuk_Lokasi: geomLabel,
      Kelurahan: p.kelurahan_name || '-',
      Kecamatan: p.kecamatan || '-',
      Sektor: p.sector || '-',
      Pengusul_Konstituen: p.pengusul || '-',
      ...(isAdmin
        ? {
            Nomor_HP_Pengusul: p.pengusul_hp || '-',
            Akun_Penginput: p.submitted_by_name || p.submitted_by_email || '-',
          }
        : {}),
      Skor_Total: pr.totalScore,
      Skor_Urgensi: pr.pillars.urgensi,
      Skor_Bukti_Spasial: pr.pillars.spasial,
      Skor_Dukungan: pr.pillars.dukungan,
      Skor_Kesiapan: pr.pillars.kesiapan,
      Dukungan_Warga: p.supports || 0,
      Tingkat_Prioritas: pr.tierMeta.label,
      Override_Admin: pr.isOverridden ? 'Ya' : 'Otomatis',
      Status_Keputusan: pr.decisionMeta.label,
      Tahap_Realisasi: getRealizationBadgeInfo(p).short,
      Alasan_Resmi_BAPPERIDA: pr.decisionReason,
      Estimasi_Pagu_Rp: Number(p.pagu) || 0,
    };
    return baseRow;
  });

  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Info: 'Tidak ada data usulan pada filter aktif' }]);
  XLSX.utils.book_append_sheet(wb, ws1, 'Prioritas Usulan');

  const dewanRecap = computeWilayahOpdRecap((rankedItems || []).map((e) => e.plan), []).byDewan;
  if (dewanRecap.length > 0) {
    const dewanRows = dewanRecap.map((d) => ({
      Anggota_Dewan: d.dewan,
      Jabatan_Struktur: d.jabatan || '-',
      Fraksi_Partai: d.fraksi || '-',
      Dapil: d.dapil || '-',
      Total_Usulan_Pokir: d.total,
      Kelurahan_Tercakup: d.kelurahanCount,
      Menunggu_Kajian: d.menunggu,
      Masuk_RKPD_Berjalan: d.rkpd + d.konstruksi,
      Selesai: d.selesai,
      Total_Pagu_Rp: d.pagu,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dewanRows), 'Rekap Anggota Dewan');
  }

  const metaRows = [
    { Parameter: 'Platform', Nilai: 'SINERGIS Tegal: Sistem Informasi Geografis Terintegrasi Kota Tegal' },
    { Parameter: 'Filter Jalur', Nilai: channelLabel },
    { Parameter: 'Filter Tahun', Nilai: yearLabel },
    { Parameter: 'Jumlah Usulan', Nilai: rows.length },
    { Parameter: 'Bobot Urgensi (%)', Nilai: weights?.urgensi ?? 35 },
    { Parameter: 'Bobot Bukti Spasial (%)', Nilai: weights?.spasial ?? 25 },
    { Parameter: 'Bobot Dukungan Warga (%)', Nilai: weights?.dukungan ?? 20 },
    { Parameter: 'Bobot Kesiapan Teknis (%)', Nilai: weights?.kesiapan ?? 20 },
    { Parameter: 'Diekspor Pada', Nilai: new Date().toLocaleString('id-ID') },
  ];
  const ws2 = XLSX.utils.json_to_sheet(metaRows);
  XLSX.utils.book_append_sheet(wb, ws2, 'Parameter Bobot');

  XLSX.writeFile(wb, `sinergis_prioritas_usulan_tegal_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function buildPriorityPrintHtml(rankedItems, weights, yearLabel = 'Semua Tahun', channelLabel = 'Semua Jalur') {
  const rowsHtml = (rankedItems || [])
    .map((entry) => {
      const p = entry.plan;
      const pr = entry.priority;
      const isPokir = isPokirProposal(p);
      const stage = getRealizationBadgeInfo(p).short;
      const channelNote = isPokir
        ? `<br><span style="font-size:10px;color:#9d174d;font-weight:700;">Reses/Pokir · ${escapeHtml(p.dewan_nama || '-')}${p.reses_masa ? ` (${escapeHtml(p.reses_masa)})` : ''}</span>`
        : '';
      return `
        <tr>
          <td style="text-align:center;font-weight:800;">#${entry.cityRank}</td>
          <td><strong>${escapeHtml(p.tracking_code || '-')}</strong><br><span style="font-size:9.5px;color:#475569;">${isPokir ? 'Reses / Pokir' : 'Usulan Warga'}</span></td>
          <td><strong>${escapeHtml(p.title)}</strong><br><span style="font-size:10px;color:#475569;">${escapeHtml(p.sector)} · Pengusul: ${escapeHtml(p.pengusul)}</span>${channelNote}</td>
          <td>${escapeHtml(p.kelurahan_name)}<br><span style="font-size:10px;color:#475569;">${escapeHtml(p.kecamatan)}</span></td>
          <td style="text-align:center;"><strong>${pr.totalScore}/100</strong><br><span style="font-size:9px;color:#475569;">U:${pr.pillars.urgensi} S:${pr.pillars.spasial} D:${pr.pillars.dukungan} K:${pr.pillars.kesiapan}</span></td>
          <td style="font-weight:700;">${escapeHtml(pr.tierMeta.label)}${pr.isOverridden ? ' (Override)' : ''}</td>
          <td><strong>${escapeHtml(pr.decisionMeta.label)}</strong><br><span style="font-size:10px;">Tahap: ${escapeHtml(stage)}</span></td>
          <td style="font-size:10px;">${escapeHtml(pr.decisionReason)}</td>
        </tr>
      `;
    })
    .join('');

  return `
    <div style="font-family:'Plus Jakarta Sans',sans-serif;color:#0f172a;">
      <div style="border-bottom:3px double #0f172a;padding-bottom:10px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:flex-end;">
        <div>
          <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">PEMERINTAH KOTA TEGAL · BAPPERIDA</div>
          <h2 style="margin:2px 0;font-size:18px;">DAFTAR PRIORITAS USULAN WARGA &amp; RESES / POKIR DPRD</h2>
          <div style="font-size:11px;color:#334155;">Jalur: ${escapeHtml(channelLabel)} · Periode Filter: ${escapeHtml(yearLabel)} · Bobot: Urgensi ${weights.urgensi}%, Bukti Spasial ${weights.spasial}%, Dukungan ${weights.dukungan}%, Kesiapan ${weights.kesiapan}%</div>
        </div>
        <div style="text-align:right;font-size:10px;color:#475569;">
          SINERGIS Tegal<br>Dicetak: ${escapeHtml(new Date().toLocaleDateString('id-ID'))}
        </div>
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:11px;" border="1" cellpadding="6">
        <thead style="background:#e2e8f0;">
          <tr>
            <th style="width:42px;">Rank</th>
            <th style="width:90px;">Kode &amp; Jalur</th>
            <th>Judul Usulan &amp; Pengusul / Dewan</th>
            <th style="width:105px;">Wilayah</th>
            <th style="width:95px;">Skor Hybrid</th>
            <th style="width:105px;">Prioritas</th>
            <th style="width:115px;">Keputusan / Tahap</th>
            <th>Alasan Resmi BAPPERIDA</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || '<tr><td colspan="8" style="text-align:center;">Tidak ada data usulan.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}

export function getRealizationBadgeInfo(plan) {
  const meta = DEV_PLAN_STATUS_META[plan?.status] || DEV_PLAN_STATUS_META.rencana_rkpd;
  if (plan?.status === 'konstruksi') {
    const pct = Math.max(0, Math.min(100, Number(plan.progress_fisik) || 0));
    return {
      text: `BELUM SELESAI · BERJALAN ${pct}%`,
      short: `Berjalan ${pct}%`,
      cls: meta.badgeClass,
      color: meta.color,
    };
  }
  if (plan?.status === 'selesai') {
    return { text: 'SUDAH TEREALISASI (100%)', short: 'Terealisasi', cls: meta.badgeClass, color: meta.color };
  }
  if (plan?.status === 'usulan_warga') {
    if (isPokirProposal(plan)) {
      return { text: 'RESES / POKIR DPRD', short: 'Reses / Pokir', cls: 'badge-pokir', color: '#ec4899' };
    }
    return { text: 'USULAN WARGA', short: 'Usulan Warga', cls: meta.badgeClass, color: meta.color };
  }
  if (plan?.status === 'tertunda') {
    return { text: 'TERTUNDA / DITANGGUHKAN', short: 'Tertunda', cls: meta.badgeClass, color: meta.color };
  }
  return {
    text: `BELUM TEREALISASI · ${meta.shortLabel.toUpperCase()}`,
    short: meta.shortLabel,
    cls: meta.badgeClass,
    color: meta.color,
  };
}

export function formatRupiahShort(num) {
  const n = Number(num) || 0;
  if (n <= 0) return 'Rp 0';
  if (n >= 1e12) return `Rp ${(n / 1e12).toFixed(2).replace(/\.00$/, '')} T`;
  if (n >= 1e9) return `Rp ${(n / 1e9).toFixed(2).replace(/\.?0+$/, '')} M`;
  if (n >= 1e6) return `Rp ${(n / 1e6).toFixed(1).replace(/\.0$/, '')} Jt`;
  return `Rp ${n.toLocaleString('id-ID')}`;
}

export function formatRupiahFull(num) {
  const n = Number(num) || 0;
  return `Rp ${n.toLocaleString('id-ID')}`;
}

export function computeDevPlanKpis(plans = []) {
  const total = plans.length;
  const selesai = plans.filter((p) => p.status === 'selesai').length;
  const berjalan = plans.filter((p) => p.status === 'konstruksi').length;
  const usulanPlans = plans.filter((p) => p.status === 'usulan_warga');
  const usulan = usulanPlans.length;
  const usulanPokir = usulanPlans.filter((p) => isPokirProposal(p)).length;
  const usulanWarga = usulan - usulanPokir;
  const pokirTotal = plans.filter((p) => isPokirProposal(p)).length;
  const tertunda = plans.filter((p) => p.status === 'tertunda').length;
  const rencana = plans.filter((p) =>
    ['rencana_rkpd', 'perencanaan_ded', 'tender_pbj'].includes(p.status)
  ).length;
  const nonProposalTotal = plans.filter((p) => p.status !== 'usulan_warga').length;
  const realizedPct = nonProposalTotal > 0 ? Math.round((selesai / nonProposalTotal) * 100) : 0;

  const totalPagu = plans.reduce((acc, p) => acc + (Number(p.pagu) || 0), 0);
  const totalSerapan = plans.reduce((acc, p) => acc + (Number(p.serapan) || 0), 0);
  const serapanPct = totalPagu > 0 ? Math.round((totalSerapan / totalPagu) * 100) : 0;

  return {
    total,
    selesai,
    berjalan,
    rencana,
    usulan,
    usulanWarga,
    usulanPokir,
    pokirTotal,
    tertunda,
    realizedPct,
    totalPagu,
    totalSerapan,
    serapanPct,
  };
}

export function computeWilayahOpdRecap(plans = [], sskData = []) {
  const kecMap = new Map();
  const kelMap = new Map();

  (sskData || []).forEach((kel) => {
    const kecName = kel.kec || '-';
    if (!kecMap.has(kecName)) {
      kecMap.set(kecName, {
        kecamatan: kecName,
        total: 0,
        selesai: 0,
        berjalan: 0,
        rencana: 0,
        usulan: 0,
        tertunda: 0,
        pagu: 0,
        serapan: 0,
      });
    }
    kelMap.set(kel.name, {
      kelurahan: kel.name,
      kecamatan: kecName,
      total: 0,
      selesai: 0,
      berjalan: 0,
      usulan: 0,
      pagu: 0,
      serapan: 0,
    });
  });

  const opdMap = new Map();
  const dewanMap = new Map();

  plans.forEach((p) => {
    const pagu = Number(p.pagu) || 0;
    const serapan = Number(p.serapan) || 0;
    const isDone = p.status === 'selesai';
    const isOngoing = p.status === 'konstruksi';
    const isUsulan = p.status === 'usulan_warga';
    const isDelayed = p.status === 'tertunda';

    if (p.kecamatan && kecMap.has(p.kecamatan)) {
      const k = kecMap.get(p.kecamatan);
      k.total++;
      if (isDone) k.selesai++;
      else if (isOngoing) k.berjalan++;
      else if (isUsulan) k.usulan++;
      else if (isDelayed) k.tertunda++;
      else k.rencana++;
      k.pagu += pagu;
      k.serapan += serapan;
    }

    if (p.kelurahan_name && kelMap.has(p.kelurahan_name)) {
      const kl = kelMap.get(p.kelurahan_name);
      kl.total++;
      if (isDone) kl.selesai++;
      else if (isOngoing) kl.berjalan++;
      else if (isUsulan) kl.usulan++;
      kl.pagu += pagu;
      kl.serapan += serapan;
    }

    const opdName = (p.opd || 'Lainnya').trim();
    if (!opdMap.has(opdName)) {
      opdMap.set(opdName, {
        opd: opdName,
        total: 0,
        selesai: 0,
        berjalan: 0,
        tertunda: 0,
        pagu: 0,
        serapan: 0,
      });
    }
    const o = opdMap.get(opdName);
    o.total++;
    if (isDone) o.selesai++;
    else if (isOngoing) o.berjalan++;
    else if (isDelayed) o.tertunda++;
    o.pagu += pagu;
    o.serapan += serapan;

    if (isPokirProposal(p)) {
      const dewanDisplay = String(p.dewan_nama || 'Anggota DPRD').trim();
      const member = findDprdMemberByName(dewanDisplay);
      const key = dewanDisplay.toLowerCase();
      if (!dewanMap.has(key)) {
        dewanMap.set(key, {
          dewan: member?.name || dewanDisplay,
          order: Number(p.dewan_order) || member?.order || 999,
          jabatan: String(p.dewan_jabatan || member?.jabatan || '').trim(),
          partai: String(p.dewan_partai || member?.partai || '').trim(),
          fraksi: String(p.dewan_fraksi || member?.fraksi || '').trim(),
          dapil: String(p.dewan_dapil || member?.dapil || '').trim(),
          total: 0,
          menunggu: 0,
          rkpd: 0,
          konstruksi: 0,
          selesai: 0,
          pagu: 0,
          kelurahans: new Set(),
        });
      }
      const d = dewanMap.get(key);
      if (!d.fraksi && (p.dewan_fraksi || member?.fraksi)) d.fraksi = String(p.dewan_fraksi || member?.fraksi).trim();
      if (!d.dapil && (p.dewan_dapil || member?.dapil)) d.dapil = String(p.dewan_dapil || member?.dapil).trim();
      d.total++;
      if (isUsulan) d.menunggu++;
      else if (isDone) d.selesai++;
      else if (isOngoing) d.konstruksi++;
      else if (!isDelayed) d.rkpd++;
      d.pagu += pagu;
      if (p.kelurahan_name) d.kelurahans.add(p.kelurahan_name);
    }
  });

  const byKecamatan = Array.from(kecMap.values()).sort((a, b) => b.total - a.total);
  const byKelurahan = Array.from(kelMap.values()).sort((a, b) => b.total - a.total || a.kelurahan.localeCompare(b.kelurahan));
  const byOpd = Array.from(opdMap.values()).sort((a, b) => b.pagu - a.pagu || b.total - a.total);
  const byDewan = Array.from(dewanMap.values())
    .map((d) => ({ ...d, kelurahanCount: d.kelurahans.size, kelurahans: undefined }))
    .sort((a, b) => a.order - b.order || b.total - a.total || a.dewan.localeCompare(b.dewan, 'id'));
  const untouchedKelurahanCount = byKelurahan.filter((k) => k.total === 0).length;

  return { byKecamatan, byKelurahan, byOpd, byDewan, untouchedKelurahanCount };
}

export function getPendingModerationCounts(mode = getDevPlanMode()) {
  const list = getActiveDevPlanList(mode);
  const proposals = list.filter((p) => p.moderation_status === 'pending').length;
  let feedbacks = 0;
  list.forEach((p) => {
    (p.feedbacks || []).forEach((fb) => {
      if (fb.status === 'pending') feedbacks++;
    });
  });
  return { proposals, feedbacks, total: proposals + feedbacks };
}

function normalizePhotos(photos) {
  const safe = photos && typeof photos === 'object' ? photos : {};
  return {
    before: Array.isArray(safe.before) ? safe.before : [],
    concept: Array.isArray(safe.concept) ? safe.concept : [],
    progress: Array.isArray(safe.progress) ? safe.progress : [],
    after: Array.isArray(safe.after) ? safe.after : [],
  };
}

export function upsertDevPlan(record, editId = '') {
  const mode = getDevPlanMode();
  const list = getActiveDevPlanList(mode);
  const nowDate = new Date().toISOString().slice(0, 10);
  const user = appState.currentUser;

  const rawType = String(record.geometry_type || 'point').toLowerCase();
  const geomType = ['point', 'circle', 'line', 'polygon'].includes(rawType) ? rawType : 'point';
  const geometry = record.geometry;
  const resolvedRadius = geomType === 'circle'
    ? Math.max(10, Math.min(5000, Math.round(Number(record.radius) || 150)))
    : null;
  const det = detectKelurahan(geomType, geometry, appState.db.ssk_data);

  const tahunMulai = Math.max(2020, Math.min(2035, Number(record.tahun_mulai) || 2026));
  const tahunSelesai = Math.max(tahunMulai, Math.min(2035, Number(record.tahun_selesai) || tahunMulai));
  const isMultiYear = tahunSelesai > tahunMulai;

  const status = DEV_PLAN_STATUS_ORDER.includes(record.status) ? record.status : 'rencana_rkpd';
  let progressFisik = Math.max(0, Math.min(100, Number(record.progress_fisik) || 0));
  if (status === 'selesai') progressFisik = 100;

  const resolvedIcon =
    typeof record.icon === 'string' && record.icon.trim()
      ? record.icon.trim()
      : resolveObjectIcon(
          { name: record.title, desc_text: record.deskripsi, attributes: { Jenis: record.sector } },
          null
        );

  const cleanPayload = {
    title: String(record.title || '').trim(),
    sector: String(record.sector || DEV_PLAN_SECTORS[0]).trim(),
    status,
    visibility: record.visibility === 'draft' ? 'draft' : 'public',
    moderation_status: record.moderation_status || 'approved',
    geometry_type: geomType,
    geometry,
    radius: resolvedRadius,
    icon: resolvedIcon || 'hard-hat',
    tahun_mulai: tahunMulai,
    tahun_selesai: tahunSelesai,
    is_multi_year: isMultiYear,
    progress_fisik: progressFisik,
    pagu: Math.max(0, Number(record.pagu) || 0),
    serapan: Math.max(0, Number(record.serapan) || 0),
    sumber_dana: String(record.sumber_dana || 'APBD Kota Tegal').trim(),
    opd: String(record.opd || 'DPU-PR Kota Tegal').trim(),
    pelaksana: String(record.pelaksana || '-').trim(),
    target_mulai: String(record.target_mulai || `${tahunMulai}-01-01`),
    target_selesai: String(record.target_selesai || `${tahunSelesai}-12-31`),
    alasan_tunda: String(record.alasan_tunda || '').trim(),
    ...(record.pengusul ? { pengusul: String(record.pengusul).trim() } : !editId ? { pengusul: String(user.name || 'OPD Kota Tegal').trim() } : {}),
    ...(record.pengusul_hp !== undefined ? { pengusul_hp: normalizePhoneInput(record.pengusul_hp).cleaned } : {}),
    ...(record.proposal_channel !== undefined
      ? (() => {
          if (record.proposal_channel !== 'reses_pokir') {
            return {
              proposal_channel: record.proposal_channel === 'warga' ? 'warga' : undefined,
              is_citizen_origin: record.proposal_channel === 'warga',
              dewan_nama: '',
              dewan_jabatan: '',
              dewan_komisi: '',
              dewan_partai: '',
              dewan_fraksi: '',
              dewan_dapil: '',
              dewan_order: null,
              reses_masa: '',
            };
          }
          const member = findDprdMemberByName(record.dewan_nama);
          return {
            proposal_channel: 'reses_pokir',
            is_citizen_origin: true,
            dewan_nama: member?.name || String(record.dewan_nama || '').trim(),
            dewan_jabatan: member?.jabatan || String(record.dewan_jabatan || '').trim(),
            dewan_komisi: member?.komisi || String(record.dewan_komisi || '').trim(),
            dewan_partai: member?.partai || String(record.dewan_partai || '').trim(),
            dewan_fraksi: member?.fraksi || String(record.dewan_fraksi || '').trim(),
            dewan_dapil: member?.dapil || String(record.dewan_dapil || '').trim(),
            dewan_order: member?.order || null,
            reses_masa: String(record.reses_masa || '').trim(),
          };
        })()
      : {}),
    deskripsi: String(record.deskripsi || '').trim(),
    manfaat: String(record.manfaat || '').trim(),
    internal_notes: String(record.internal_notes || '').trim(),
    yearly_milestones: Array.isArray(record.yearly_milestones) ? record.yearly_milestones : [],
    documents: Array.isArray(record.documents) ? record.documents : [],
    kelurahan_id: det ? det.kelurahan_id : null,
    kelurahan_name: det ? det.kelurahan_name : 'Kota Tegal',
    kecamatan: det ? det.kecamatan : '-',
    village_code: det ? det.village_code : '',
    updated_at: nowDate,
  };

  if (editId) {
    const idx = list.findIndex((p) => p.id === editId);
    if (idx !== -1) {
      const prev = list[idx];
      const history = Array.isArray(prev.history) ? [...prev.history] : [];
      if (prev.status !== cleanPayload.status || prev.progress_fisik !== cleanPayload.progress_fisik) {
        history.unshift({
          date: nowDate,
          status: cleanPayload.status,
          progress: cleanPayload.progress_fisik,
          note:
            record.history_note ||
            `Pembaruan tahap menjadi ${DEV_PLAN_STATUS_META[cleanPayload.status]?.label || cleanPayload.status} (${cleanPayload.progress_fisik}%).`,
          by: user.name,
        });
      }
      const updated = {
        ...prev,
        ...cleanPayload,
        photos: record.photos ? normalizePhotos(record.photos) : normalizePhotos(prev.photos),
        history,
      };
      list[idx] = updated;
      logActivity('edit_devplan', updated.title, updated.opd, updated.id);
      notifyChange('dev_plans');
      return updated;
    }
  }

  const created = {
    id: `dp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ...cleanPayload,
    supports: Number(record.supports) || 0,
    photos: normalizePhotos(record.photos),
    history: [
      {
        date: nowDate,
        status: cleanPayload.status,
        progress: cleanPayload.progress_fisik,
        note: record.history_note || 'Rencana pembangunan didaftarkan ke peta.',
        by: user.name,
      },
    ],
    feedbacks: [],
    created_at: nowDate,
  };

  list.unshift(created);
  logActivity('add_devplan', created.title, created.opd, created.id);
  notifyChange('dev_plans');
  return created;
}

export function findNearbyPlans(geometryType, geometry, { thresholdMeters = 120, mode = getDevPlanMode() } = {}) {
  const center = getObjectCentroid(geometryType, geometry);
  if (!center) return [];
  const plans = getVisibleDevPlans({ mode, role: appState.currentUser.role });
  const hits = [];
  plans.forEach((p) => {
    const pCenter = getObjectCentroid(p.geometry_type, p.geometry);
    if (!pCenter) return;
    const dist = calculateDistance([center, pCenter]);
    if (Number.isFinite(dist) && dist <= thresholdMeters) {
      hits.push({ plan: p, distanceMeters: Math.round(dist) });
    }
  });
  return hits.sort((a, b) => a.distanceMeters - b.distanceMeters);
}

export function submitCitizenProposal({
  proposal_channel = 'warga',
  dewan_nama = '',
  dewan_fraksi = '',
  dewan_dapil = '',
  reses_masa = '',
  title,
  sector,
  geometry_type = 'point',
  geometry,
  radius = null,
  deskripsi,
  pengusul,
  pengusul_hp = '',
  photoUrl,
  tahun_mulai = 2027,
}) {
  const channel = proposal_channel === 'reses_pokir' ? 'reses_pokir' : 'warga';
  const isPokir = channel === 'reses_pokir';
  const cleanDewan = String(dewan_nama || '').trim();
  const member = isPokir ? findDprdMemberByName(cleanDewan) : null;
  const cleanMasa = RESES_MASA_OPTIONS.includes(String(reses_masa || '').trim())
    ? String(reses_masa || '').trim()
    : 'Pokir RKPD 2027';
  const { cleaned: cleanHp, digits: hpDigits } = normalizePhoneInput(pengusul_hp);
  const currentUser = appState.currentUser || {};

  if (isPokir && currentUser.role === 'visitor') {
    throw new Error('Usulan Reses / Pokir DPRD hanya dapat diajukan setelah masuk (login).');
  }
  if (isPokir && !member) {
    throw new Error('Silakan pilih Nama Anggota DPRD Kota Tegal dari daftar resmi.');
  }
  if (isPokir && hpDigits.length < 8) {
    throw new Error('Nomor HP / WhatsApp pengusul wajib diisi (minimal 8 digit angka).');
  }
  if (!isPokir && cleanHp && hpDigits.length < 8) {
    throw new Error('Nomor HP / WhatsApp pengusul minimal 8 digit angka.');
  }

  const cleanFraksi = member ? member.fraksi : String(dewan_fraksi || '').trim();
  const cleanDapil = member ? member.dapil : String(dewan_dapil || '').trim();
  const resolvedDewanName = member ? member.name : cleanDewan;

  const mode = getDevPlanMode();
  const list = getActiveDevPlanList(mode);
  const nowDate = new Date().toISOString().slice(0, 10);
  const role = currentUser.role;
  const rawType = String(geometry_type || 'point').toLowerCase();
  const geomType = ['point', 'circle', 'line', 'polygon'].includes(rawType) ? rawType : 'point';
  const resolvedRadius = geomType === 'circle'
    ? Math.max(10, Math.min(5000, Math.round(Number(radius) || 150)))
    : null;
  const det = detectKelurahan(geomType, geometry, appState.db.ssk_data);
  const isApprovedImmediately = role === 'admin';
  const targetYear = Number(tahun_mulai) || new Date().getFullYear();
  const trackingCode = generateTrackingCode(list, targetYear, channel);
  const defaultUrg = getDefaultUrgencyForPlan({ sector, title });
  const submitterName = String(pengusul || currentUser.name || (isPokir ? `Tim Aspirasi ${resolvedDewanName}` : 'Warga Kota Tegal')).trim();

  const created = {
    id: `dp-usulan-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    is_citizen_origin: true,
    proposal_channel: channel,
    dewan_nama: isPokir ? resolvedDewanName : '',
    dewan_jabatan: isPokir && member ? member.jabatan : '',
    dewan_komisi: isPokir && member ? member.komisi : '',
    dewan_partai: isPokir && member ? member.partai : '',
    dewan_order: isPokir && member ? member.order : null,
    dewan_fraksi: isPokir ? cleanFraksi : '',
    dewan_dapil: isPokir ? cleanDapil : '',
    reses_masa: isPokir ? cleanMasa : '',
    pengusul_hp: cleanHp,
    submitted_by_user_id: currentUser.id ? String(currentUser.id) : '',
    submitted_by_name: currentUser.role !== 'visitor' ? String(currentUser.name || '').trim() : '',
    submitted_by_email: currentUser.role !== 'visitor' ? String(currentUser.email || '').trim() : '',
    tracking_code: trackingCode,
    priority_eval: {
      urgensi_level: defaultUrg,
      kesiapan_level: 2,
      override_tier: '',
      decision_status: 'menunggu_kajian',
      decision_reason: isApprovedImmediately
        ? `${isPokir ? 'Usulan Reses/Pokir' : 'Usulan warga'} tayang publik dan menunggu evaluasi skor teknis OPD/BAPPERIDA.`
        : `${isPokir ? 'Usulan Reses/Pokir' : 'Usulan'} diterima dengan kode lacak dan menunggu verifikasi moderasi OPD/Admin.`,
      evaluated_by: '',
      evaluated_at: '',
    },
    title: String(title || '').trim(),
    sector: sector || 'Infrastruktur & Jalan',
    status: 'usulan_warga',
    visibility: 'public',
    moderation_status: isApprovedImmediately ? 'approved' : 'pending',
    geometry_type: geomType,
    geometry,
    radius: resolvedRadius,
    icon: isPokir
      ? 'landmark'
      : resolveObjectIcon({ name: title, desc_text: deskripsi, attributes: { Jenis: sector } }, null) || 'megaphone',
    tahun_mulai: targetYear,
    tahun_selesai: targetYear,
    is_multi_year: false,
    progress_fisik: 0,
    pagu: 0,
    serapan: 0,
    sumber_dana: 'Belum Ditentukan',
    opd: isPokir ? 'Usulan Reses / Pokir DPRD' : 'Usulan Masyarakat / Kecamatan',
    pelaksana: isApprovedImmediately ? 'Menunggu Pembahasan RKPD' : 'Antrean Moderasi OPD/Admin',
    target_mulai: `${targetYear}-01-01`,
    target_selesai: `${targetYear}-12-31`,
    alasan_tunda: '',
    pengusul: submitterName,
    supports: 1,
    deskripsi: String(deskripsi || '').trim(),
    manfaat: isPokir
      ? `Mengakomodasi aspirasi masyarakat melalui Reses/Pokir DPRD (${resolvedDewanName}).`
      : 'Mengakomodasi kebutuhan mendesak warga di lokasi terkait.',
    internal_notes: isPokir
      ? `Dikirim melalui kanal Reses/Pokir DPRD (${resolvedDewanName} · ${cleanFraksi}) oleh akun ${currentUser.name || 'Pengguna Terdaftar'}.`
      : 'Dikirim melalui kanal Usulan Warga SINERGIS Tegal.',
    yearly_milestones: [],
    photos: {
      before: photoUrl
        ? [{ id: `ph-${Date.now()}`, url: photoUrl, caption: 'Foto kondisi eksisting dari pengusul', date: nowDate }]
        : [],
      concept: [],
      progress: [],
      after: [],
    },
    documents: [],
    history: [
      {
        date: nowDate,
        status: 'usulan_warga',
        progress: 0,
        note: isApprovedImmediately
          ? `${isPokir ? `Usulan Reses/Pokir (${resolvedDewanName})` : 'Usulan warga'} disetujui tayang publik.`
          : `${isPokir ? `Usulan Reses/Pokir (${resolvedDewanName})` : 'Usulan warga'} dikirim, menunggu verifikasi moderasi.`,
        by: submitterName,
      },
    ],
    feedbacks: [],
    kelurahan_id: det ? det.kelurahan_id : null,
    kelurahan_name: det ? det.kelurahan_name : 'Kota Tegal',
    kecamatan: det ? det.kecamatan : '-',
    village_code: det ? det.village_code : '',
    created_at: nowDate,
    updated_at: nowDate,
  };

  list.unshift(created);
  logActivity(isPokir ? 'submit_usulan_pokir' : 'submit_usulan_warga', created.title, created.kelurahan_name, created.id);
  notifyChange('dev_plans');
  return created;
}

export function updateDevPlanStage(id, { status, progress_fisik, serapan, alasan_tunda, note }) {
  const list = getActiveDevPlanList();
  const plan = list.find((p) => p.id === id);
  if (!plan) return null;

  const nowDate = new Date().toISOString().slice(0, 10);
  if (DEV_PLAN_STATUS_ORDER.includes(status)) {
    plan.status = status;
  }
  if (progress_fisik !== undefined) {
    plan.progress_fisik = Math.max(0, Math.min(100, Number(progress_fisik) || 0));
  }
  if (plan.status === 'selesai') {
    plan.progress_fisik = 100;
  }
  if (serapan !== undefined && Number.isFinite(Number(serapan))) {
    plan.serapan = Math.max(0, Number(serapan));
  }
  if (alasan_tunda !== undefined) {
    plan.alasan_tunda = String(alasan_tunda || '').trim();
  }
  if (plan.status !== 'usulan_warga') {
    plan.moderation_status = 'approved';
    plan.visibility = 'public';
  }
  plan.updated_at = nowDate;

  if (!Array.isArray(plan.history)) plan.history = [];
  plan.history.unshift({
    date: nowDate,
    status: plan.status,
    progress: plan.progress_fisik,
    note:
      String(note || '').trim() ||
      `Update status ke ${DEV_PLAN_STATUS_META[plan.status]?.label || plan.status} (${plan.progress_fisik}%).`,
    by: appState.currentUser.name,
  });

  logActivity('update_stage_devplan', plan.title, DEV_PLAN_STATUS_META[plan.status]?.label || plan.status, id);
  notifyChange('dev_plans');
  return plan;
}

export function moderateDevPlanProposal(id, decision, note = '') {
  const list = getActiveDevPlanList();
  const plan = list.find((p) => p.id === id);
  if (!plan) return null;

  const nowDate = new Date().toISOString().slice(0, 10);
  const labelPrefix = isPokirProposal(plan) ? 'Usulan Reses/Pokir' : 'Usulan warga';
  if (decision === 'promote_rkpd') {
    plan.is_citizen_origin = isCitizenOriginPlan(plan);
    plan.moderation_status = 'approved';
    plan.visibility = 'public';
    plan.status = 'rencana_rkpd';
    if (!plan.opd || ['Usulan Masyarakat / Kecamatan', 'Usulan Reses / Pokir DPRD'].includes(plan.opd)) {
      plan.opd = 'BAPPERIDA Kota Tegal';
    }
    plan.pelaksana = 'Masuk Rencana RKPD';
    plan.priority_eval = {
      ...(plan.priority_eval || {}),
      urgensi_level: plan.priority_eval?.urgensi_level || 3,
      kesiapan_level: plan.priority_eval?.kesiapan_level || 3,
      decision_status: 'diterima_rkpd',
      decision_reason:
        note ||
        plan.priority_eval?.decision_reason ||
        `${labelPrefix} diakomodir masuk daftar Rencana Pembangunan Daerah (RKPD).`,
      evaluated_by: appState.currentUser.name || 'Admin BAPPERIDA',
      evaluated_at: nowDate,
    };
    plan.history = plan.history || [];
    plan.history.unshift({
      date: nowDate,
      status: 'rencana_rkpd',
      progress: 0,
      note: note || `${labelPrefix} diakomodir ke tahap Rencana / RKPD.`,
      by: appState.currentUser.name,
    });
  } else if (decision === 'approve') {
    plan.moderation_status = 'approved';
    plan.visibility = 'public';
    plan.pelaksana = 'Menunggu Pembahasan RKPD';
    plan.history = plan.history || [];
    plan.history.unshift({
      date: nowDate,
      status: plan.status,
      progress: plan.progress_fisik || 0,
      note: note || 'Usulan disetujui tampil publik.',
      by: appState.currentUser.name,
    });
  } else if (decision === 'reject') {
    return deleteDevPlan(id);
  }

  plan.updated_at = nowDate;
  logActivity('moderate_devplan', plan.title, decision, id);
  notifyChange('dev_plans');
  return plan;
}

export function deleteDevPlan(id) {
  const key = getActiveDevPlanBucketKey();
  const list = getActiveDevPlanList();
  const target = list.find((p) => p.id === id);
  if (!target) return null;

  // Cleanup stored IndexedDB media refs
  const photos = normalizePhotos(target.photos);
  ['before', 'concept', 'progress', 'after'].forEach((ph) => {
    photos[ph].forEach((item) => deleteMediaRef(item.url));
  });
  (target.feedbacks || []).forEach((fb) => deleteMediaRef(fb.photo_url));

  appState.db[key] = list.filter((p) => p.id !== id);
  logActivity('delete_devplan', target.title, target.opd, id);
  notifyChange('dev_plans');
  return target;
}

export function addDevPlanPhoto(planId, phase, { url, caption }) {
  const list = getActiveDevPlanList();
  const plan = list.find((p) => p.id === planId);
  if (!plan) return null;
  const validPhase = ['before', 'concept', 'progress', 'after'].includes(phase) ? phase : 'progress';
  plan.photos = normalizePhotos(plan.photos);
  const nowDate = new Date().toISOString().slice(0, 10);
  const entry = {
    id: `ph-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    url,
    caption: String(caption || `Dokumentasi ${validPhase}`).trim(),
    date: nowDate,
  };
  plan.photos[validPhase].unshift(entry);
  plan.updated_at = nowDate;
  logActivity('add_photo_devplan', plan.title, validPhase, planId);
  notifyChange('dev_plans');
  return entry;
}

function getSupportedSet() {
  try {
    const raw = localStorage.getItem(SUPPORTED_KEY);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
}

export function isPlanSupported(planId) {
  return getSupportedSet().has(planId);
}

export function togglePlanSupport(planId) {
  const list = getActiveDevPlanList();
  const plan = list.find((p) => p.id === planId);
  if (!plan) return null;
  const set = getSupportedSet();
  if (set.has(planId)) {
    set.delete(planId);
    plan.supports = Math.max(0, (Number(plan.supports) || 0) - 1);
  } else {
    set.add(planId);
    plan.supports = (Number(plan.supports) || 0) + 1;
  }
  try {
    localStorage.setItem(SUPPORTED_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // ignore storage errors
  }
  notifyChange('dev_plans');
  return { supported: set.has(planId), count: plan.supports };
}

export function submitPlanFeedback(planId, { author, category, message, photo_url = '' }) {
  const list = getActiveDevPlanList();
  const plan = list.find((p) => p.id === planId);
  if (!plan) return null;
  if (!Array.isArray(plan.feedbacks)) plan.feedbacks = [];

  const role = appState.currentUser.role;
  const nowDate = new Date().toISOString().slice(0, 10);
  const entry = {
    id: `fb-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    author: String(author || appState.currentUser.name || 'Warga Kota Tegal').trim(),
    category: String(category || 'Masukan').trim(),
    message: String(message || '').trim(),
    photo_url: photo_url || '',
    status: role === 'admin' ? 'approved' : 'pending',
    opd_reply: '',
    opd_reply_by: '',
    opd_reply_at: '',
    created_at: nowDate,
  };
  plan.feedbacks.unshift(entry);
  logActivity('submit_feedback_devplan', plan.title, entry.category, planId);
  notifyChange('dev_plans');
  return entry;
}

export function moderateOrReplyFeedback(planId, feedbackId, { status, opd_reply }) {
  const list = getActiveDevPlanList();
  const plan = list.find((p) => p.id === planId);
  if (!plan || !Array.isArray(plan.feedbacks)) return null;
  const fb = plan.feedbacks.find((f) => f.id === feedbackId);
  if (!fb) return null;

  const nowDate = new Date().toISOString().slice(0, 10);
  if (status === 'approved' || status === 'rejected' || status === 'pending') {
    fb.status = status;
  }
  if (opd_reply !== undefined && String(opd_reply).trim()) {
    fb.opd_reply = String(opd_reply).trim();
    fb.opd_reply_by = `${appState.currentUser.name} (${plan.opd || 'BAPPERIDA'})`;
    fb.opd_reply_at = nowDate;
    if (fb.status === 'pending') fb.status = 'approved';
  }
  logActivity('moderate_feedback_devplan', plan.title, fb.status, planId);
  notifyChange('dev_plans');
  return fb;
}

export function resetDemoDevPlans() {
  appState.db.development_plans_demo = createDemoDevelopmentPlans(appState.db.ssk_data);
  logActivity('reset_demo_devplans', 'Reset Contoh Demo Rencana Pembangunan', 'Rencana Pembangunan');
  notifyChange('dev_plans');
  return appState.db.development_plans_demo;
}
