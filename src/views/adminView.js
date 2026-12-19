import {
  appState,
  bulkImportSpatialObjects,
  deleteCategoryById,
  deleteClusterById,
  deleteCctvCamera,
  ensureCategoryExists,
  getClusters,
  getUserContributionStats,
  mergeCategories,
  moveClusterOrder,
  resetLocalDatabase,
  setSpatialObjectVerification,
  toggleUserBlockById,
  updateCategoryCluster,
  upsertCctvCamera,
  upsertCluster,
} from '../services/dataService.js';
import {
  POI_CATEGORY_META,
  getKotaTegalPOICandidates,
} from '../services/placeSearchService.js';
import {
  PRESET_ICONS,
  circleToPolygonCoords,
  downloadFile,
  escapeHtml,
  escapeXML,
  parseCSVLine,
  resolveObjectIcon,
} from '../utils/helpers.js';
import { refreshIcons, showAlertModal, showToast } from '../ui/notifications.js';
import {
  focusCctvOnMap,
  openAddCategoryModal,
  triggerDeleteAsset,
  triggerEditAsset,
  zoomToAssetOnMap,
} from './mapView.js';
import { exportThematicMatrix } from './thematicView.js';
import { openCctvModal } from '../services/cctvService.js';
import {
  fetchAdminDbStats,
  getSyncTelemetry,
  isSupabaseReady,
  purgePublicCache,
} from '../services/supabaseAdapter.js';

let navigateCallback = null;
let selectedClusterIcon = 'folder-tree';
let cachedDbStats = null;
let cachedDbStatsAt = 0;

export function initAdminView(onNavigate) {
  navigateCallback = onNavigate;
  updateAdminOverview();
  switchAdminTab(appState.adminActiveTab || 'overview');
}

export function bindAdminViewEvents(onNavigate) {
  navigateCallback = onNavigate;

  document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchAdminTab(btn.dataset.adminTab));
  });

  document.getElementById('btn-reset-local-db')?.addEventListener('click', () => {
    showAlertModal(
      'Reset Data Demo Lokal',
      'Kembalikan semua objek spasial, kategori, dan matriks ke data awal bawaan?',
      'error',
      () => {
        resetLocalDatabase();
        showToast('Data demo lokal berhasil dikembalikan.', 'success');
      },
      true
    );
  });

  document.getElementById('admin-objects-search')?.addEventListener('input', filterAdminObjectsTable);
  document.getElementById('admin-objects-status-filter')?.addEventListener('change', filterAdminObjectsTable);
  document.getElementById('admin-cat-cluster-filter')?.addEventListener('change', renderAdminCategoriesTable);
  document.getElementById('btn-admin-add-cat')?.addEventListener('click', () => openAddCategoryModal(null));
  document.getElementById('btn-admin-add-cluster')?.addEventListener('click', () => openClusterModal(null));
  document.getElementById('form-cluster-icon-search')?.addEventListener('input', renderClusterIconPicker);
  document.getElementById('form-cluster')?.addEventListener('submit', handleSaveCluster);
  document.getElementById('form-merge-category')?.addEventListener('submit', handleCategoryMerge);

  document.getElementById('filter-activity-search')?.addEventListener('input', filterActivityLog);
  document.getElementById('filter-activity-time')?.addEventListener('change', filterActivityLog);
  document.getElementById('filter-activity-type')?.addEventListener('change', filterActivityLog);

  document.getElementById('form-export-data')?.addEventListener('submit', handleExportData);
  document.getElementById('form-export-thematic-admin')?.addEventListener('submit', handleAdminThematicExport);
  document.getElementById('import-file-input')?.addEventListener('change', handleFileSelected);
  document.getElementById('btn-execute-import')?.addEventListener('click', executeImport);

  document.getElementById('btn-load-tegal-pois')?.addEventListener('click', loadKotaTegalPOIPreview);
  document.getElementById('btn-import-selected-pois')?.addEventListener('click', executeKotaTegalPOIImport);
  document.getElementById('poi-select-all')?.addEventListener('change', (e) => {
    document.querySelectorAll('.poi-row-cb:not(:disabled)').forEach((cb) => {
      cb.checked = e.target.checked;
    });
  });

  document.getElementById('btn-admin-add-cctv')?.addEventListener('click', () => openCctvFormModal(null));
  document.getElementById('form-cctv')?.addEventListener('submit', handleSaveCctvForm);
  window.addEventListener('sinergi:edit-cctv', (e) => {
    if (e?.detail) openCctvFormModal(e.detail);
  });

  document.getElementById('btn-admin-refresh-db-stats')?.addEventListener('click', () => {
    refreshAdminDbMonitor({ force: true });
  });
  document.getElementById('btn-admin-purge-cdn')?.addEventListener('click', async () => {
    const btn = document.getElementById('btn-admin-purge-cdn');
    if (btn) btn.disabled = true;
    try {
      const res = await purgePublicCache(['sinergi-ref', 'sinergi-dynamic']);
      if (res?.ok) {
        showToast(`Cache CDN (${(res.purged || []).join(', ')}) berhasil dibersihkan.`, 'success');
      } else {
        showToast('Purge CDN hanya aktif pada deploy Netlify produksi.', 'info');
      }
      refreshAdminDbMonitor({ force: false });
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}

export function refreshAdminIfVisible() {
  if (appState.activePage !== 'admin') return;
  updateAdminOverview();
  if (appState.adminActiveTab === 'objects') renderAdminObjectsTable();
  if (appState.adminActiveTab === 'categories') renderAdminCategoriesTable();
  if (appState.adminActiveTab === 'users') renderAdminUsersTable();
  if (appState.adminActiveTab === 'activities') renderAdminActivities();
  if (appState.adminActiveTab === 'data-io') initExportCategoriesList();
  if (appState.adminActiveTab === 'cctv') renderAdminCctvTable();
}

export function switchAdminTab(tabId) {
  appState.adminActiveTab = tabId;
  ['overview', 'objects', 'categories', 'users', 'activities', 'data-io', 'cctv'].forEach((t) => {
    document.getElementById(`admin-tab-btn-${t}`)?.classList.toggle('active', t === tabId);
    document.getElementById(`admin-tab-panel-${t}`)?.classList.toggle('hidden', t !== tabId);
  });

  if (tabId === 'overview') updateAdminOverview();
  if (tabId === 'objects') renderAdminObjectsTable();
  if (tabId === 'categories') renderAdminCategoriesTable();
  if (tabId === 'users') renderAdminUsersTable();
  if (tabId === 'activities') renderAdminActivities();
  if (tabId === 'data-io') initExportCategoriesList();
  if (tabId === 'cctv') renderAdminCctvTable();
}

function renderBarChart(containerEl, series) {
  if (!containerEl) return;
  const maxVal = Math.max(1, ...series.map((s) => s.value));
  containerEl.innerHTML = series
    .map((s) => {
      const pct = Math.max(8, Math.round((s.value / maxVal) * 100));
      return `
        <div class="chart-col">
          <span class="tabular" style="font-size:12px;font-weight:800;color:${s.color};">${s.value}</span>
          <div class="chart-bar-fill" style="height:${pct}%;background:${s.color};"></div>
          <span style="font-size:10px;color:var(--ink-muted);font-weight:700;text-align:center;">${escapeHtml(s.label)}</span>
        </div>
      `;
    })
    .join('');
}

function updateAdminOverview() {
  const list = appState.db.spatial_objects;
  const counts = {
    point: list.filter((o) => o.type === 'point').length,
    line: list.filter((o) => o.type === 'line').length,
    polygon: list.filter((o) => o.type === 'polygon').length,
    circle: list.filter((o) => o.type === 'circle').length,
  };
  const pendingCount = list.filter((o) => o.verification_status === 'pending').length;

  const set = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.textContent = v;
  };
  set('overview-user-count', appState.db.users.length);
  set('overview-cat-count', appState.db.categories.length);
  set('overview-point-count', counts.point);
  set('overview-line-count', counts.line);
  set('overview-polygon-count', counts.polygon);
  set('overview-circle-count', counts.circle);
  set('admin-stat-activity-today', appState.db.activities.length);
  set('admin-stat-users-active', appState.db.users.filter((u) => !u.is_blocked).length);
  set('admin-stat-pending', pendingCount);

  const recentBox = document.getElementById('dashboard-recent-places');
  if (recentBox) {
    recentBox.innerHTML = '';
    const recent = [...list]
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, 5);

    recent.forEach((o) => {
      const div = document.createElement('div');
      div.style.cssText =
        'display:flex;justify-content:space-between;align-items:center;padding:10px 12px;background:var(--bg-surface);border-radius:10px;';
      div.innerHTML = `
        <div>
          <div style="font-size:13px;font-weight:700;color:var(--ink-primary);">${escapeHtml(o.name)}</div>
          <div style="font-size:10px;font-weight:700;color:var(--ink-muted);">${escapeHtml(o.type.toUpperCase())} · ${escapeHtml(o.kelurahan_name || 'Kota Tegal')}</div>
        </div>
        <span class="tabular" style="font-size:11px;color:var(--ink-muted);">${new Date(o.created_at).toLocaleDateString('id-ID')}</span>
      `;
      recentBox.appendChild(div);
    });
  }

  renderBarChart(document.getElementById('admin-geometry-chart'), [
    { label: 'Point', value: counts.point, color: '#38bdf8' },
    { label: 'Line', value: counts.line, color: '#fbbf24' },
    { label: 'Polygon', value: counts.polygon, color: '#34d399' },
    { label: 'Circle', value: counts.circle, color: '#c084fc' },
  ]);

  const kecNames = ['TEGAL BARAT', 'TEGAL TIMUR', 'TEGAL SELATAN', 'MARGADANA'];
  const kecSeries = kecNames.map((k, idx) => ({
    label: k.replace('TEGAL ', 'T. '),
    value: list.filter((o) => (o.kecamatan || '').toUpperCase() === k).length,
    color: ['#38bdf8', '#10b981', '#f59e0b', '#c084fc'][idx],
  }));
  kecSeries.push({
    label: 'Umum',
    value: list.filter((o) => !kecNames.includes((o.kecamatan || '').toUpperCase())).length,
    color: '#94a3b8',
  });
  renderBarChart(document.getElementById('admin-kecamatan-chart'), kecSeries);
  refreshAdminDbMonitor({ force: false });
}

function formatBytesCompact(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n >= 1048576) return `${(n / 1048576).toFixed(2)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${n} B`;
}

function renderAdminDbMonitorData(stats) {
  const labelEl = document.getElementById('admin-db-usage-label');
  const pctEl = document.getElementById('admin-db-pct-badge');
  const barEl = document.getElementById('admin-db-usage-bar');
  const tablesEl = document.getElementById('admin-db-tables-list');
  const cacheEl = document.getElementById('admin-cache-status');

  const tele = getSyncTelemetry();
  if (cacheEl) {
    cacheEl.textContent = `Sumber: ${tele.lastSource} · Cache Hit: ${tele.cacheHits} · CDN Hit: ${tele.cdnHits} · Delta: ${tele.deltaSyncs}`;
  }

  if (!stats) {
    if (labelEl) labelEl.textContent = isSupabaseReady() ? 'Statistik DB tersedia untuk sesi Admin terautentikasi.' : 'Mode lokal aktif (non-Supabase).';
    if (pctEl) pctEl.textContent = '-';
    if (barEl) barEl.style.width = '0%';
    if (tablesEl) tablesEl.innerHTML = '';
    return;
  }

  const limit = Number(stats.limit_bytes) || 524288000;
  const used = Number(stats.public_tables_bytes) || Number(stats.db_total_bytes) || 0;
  const dbTotal = Number(stats.db_total_bytes) || used;
  const pct = Math.min(100, (dbTotal / limit) * 100);
  const pctStr = pct < 1 ? pct.toFixed(2) : pct.toFixed(1);

  if (labelEl) {
    labelEl.textContent = `Data Publik: ${formatBytesCompact(used)} · Total DB: ${formatBytesCompact(dbTotal)} / ${formatBytesCompact(limit)}`;
  }
  if (pctEl) pctEl.textContent = `${pctStr}% terpakai`;
  if (barEl) {
    barEl.style.width = `${Math.max(2, Math.round(pct))}%`;
    barEl.style.background = pct > 85 ? '#f43f5e' : pct > 60 ? '#f59e0b' : '#10b981';
  }

  if (tablesEl) {
    const tables = Array.isArray(stats.tables) ? stats.tables : [];
    tablesEl.innerHTML = tables
      .map(
        (t) => `
        <div style="padding:8px 10px;border-radius:10px;background:var(--bg-surface);border:1px solid var(--line-subtle);display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:11.5px;">
          <div>
            <div style="font-weight:700;color:var(--ink-primary);">${escapeHtml(t.table_name)}</div>
            <div style="font-size:10px;color:var(--ink-muted);">${Number(t.row_count || 0)} baris</div>
          </div>
          <span style="font-weight:800;color:var(--accent-sky);">${formatBytesCompact(t.total_bytes)}</span>
        </div>
      `
      )
      .join('');
  }
}

async function refreshAdminDbMonitor({ force = false } = {}) {
  const cacheEl = document.getElementById('admin-cache-status');
  const tele = getSyncTelemetry();
  if (cacheEl) {
    cacheEl.textContent = `Sumber: ${tele.lastSource} · Cache Hit: ${tele.cacheHits} · CDN Hit: ${tele.cdnHits} · Delta: ${tele.deltaSyncs}`;
  }
  if (!isSupabaseReady() || appState.currentUser.role !== 'admin') {
    renderAdminDbMonitorData(null);
    return;
  }
  if (!force && cachedDbStats && Date.now() - cachedDbStatsAt < 30000) {
    renderAdminDbMonitorData(cachedDbStats);
    return;
  }
  try {
    const stats = await fetchAdminDbStats();
    if (stats) {
      cachedDbStats = stats;
      cachedDbStatsAt = Date.now();
    }
    renderAdminDbMonitorData(stats);
  } catch (err) {
    console.warn('Gagal memuat statistik DB:', err);
    renderAdminDbMonitorData(cachedDbStats);
  }
}

function jumpToMapObject(id) {
  document.getElementById('modal-alert')?.classList.add('hidden');
  if (navigateCallback) navigateCallback('map');
  setTimeout(() => zoomToAssetOnMap(id), 250);
}

function getStatusPill(status) {
  if (status === 'verified') {
    return '<span style="font-size:10px;font-weight:800;padding:3px 9px;border-radius:999px;background:rgba(16,185,129,0.2);color:#34d399;">Verified</span>';
  }
  if (status === 'rejected') {
    return '<span style="font-size:10px;font-weight:800;padding:3px 9px;border-radius:999px;background:rgba(244,63,94,0.2);color:#fb7185;">Ditolak</span>';
  }
  return '<span style="font-size:10px;font-weight:800;padding:3px 9px;border-radius:999px;background:rgba(245,158,11,0.2);color:#fbbf24;">Pending</span>';
}

function renderAdminObjectsTable() {
  const tbody = document.getElementById('admin-objects-table-body');
  if (!tbody) return;
  tbody.innerHTML = '';

  appState.db.spatial_objects.forEach((o) => {
    const cat = appState.db.categories.find((c) => c.id === o.category_id);
    const author = appState.db.users.find((u) => u.id === o.user_id) || { name: 'Unknown' };
    const status = o.verification_status || 'verified';
    const iconName = resolveObjectIcon(o, cat);
    const objColor = o.color || cat?.color || '#38bdf8';
    const tr = document.createElement('tr');
    tr.dataset.status = status;
    tr.innerHTML = `
      <td style="font-weight:700;color:var(--ink-primary);">
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="cat-icon-box" style="width:24px;height:24px;border-radius:7px;background:${objColor}22;border:1px solid ${objColor}44;flex-shrink:0;">
            <i data-lucide="${escapeHtml(iconName)}" style="width:13px;height:13px;color:${objColor};"></i>
          </span>
          <span>${escapeHtml(o.name)}</span>
        </div>
      </td>
      <td style="text-transform:uppercase;font-weight:700;font-size:11px;color:var(--ink-muted);">${escapeHtml(o.type)}</td>
      <td><span style="font-size:10px;font-weight:800;padding:3px 9px;border-radius:999px;background:${cat ? cat.color + '25' : '#1e293b'};color:${cat ? cat.color : '#94a3b8'};">${escapeHtml(cat?.name || 'Uncategorized')}</span></td>
      <td style="font-size:11px;"><strong>${escapeHtml(o.kelurahan_name || '-')}</strong><br><span style="color:var(--ink-muted);">${escapeHtml(o.kecamatan || '')}</span></td>
      <td>${getStatusPill(status)}</td>
      <td>${escapeHtml(author.name)}</td>
      <td style="text-align:right;white-space:nowrap;">
        <button type="button" class="btn-icon obj-approve" title="Verifikasi"><i data-lucide="check-circle-2" class="icon-xs" style="color:var(--accent-emerald);"></i></button>
        <button type="button" class="btn-icon danger obj-reject" title="Tolak"><i data-lucide="x-circle" class="icon-xs"></i></button>
        <button type="button" class="btn-icon obj-zoom" title="Lihat di Peta"><i data-lucide="eye" class="icon-xs"></i></button>
        <button type="button" class="btn-icon obj-edit" title="Edit"><i data-lucide="edit" class="icon-xs"></i></button>
        <button type="button" class="btn-icon danger obj-del" title="Hapus"><i data-lucide="trash-2" class="icon-xs"></i></button>
      </td>
    `;
    tr.querySelector('.obj-approve').addEventListener('click', () => {
      setSpatialObjectVerification(o.id, 'verified');
      showToast(`"${o.name}" diverifikasi.`, 'success');
    });
    tr.querySelector('.obj-reject').addEventListener('click', () => {
      setSpatialObjectVerification(o.id, 'rejected');
      showToast(`"${o.name}" ditandai ditolak.`, 'info');
    });
    tr.querySelector('.obj-zoom').addEventListener('click', () => jumpToMapObject(o.id));
    tr.querySelector('.obj-edit').addEventListener('click', () => triggerEditAsset(o.id));
    tr.querySelector('.obj-del').addEventListener('click', () => triggerDeleteAsset(o.id));
    tbody.appendChild(tr);
  });
  refreshIcons(tbody);
  filterAdminObjectsTable();
}

function filterAdminObjectsTable() {
  const query = (document.getElementById('admin-objects-search')?.value || '').toLowerCase();
  const statusFilter = document.getElementById('admin-objects-status-filter')?.value || 'all';
  document.querySelectorAll('#admin-objects-table-body tr').forEach((row) => {
    const text = row.textContent.toLowerCase();
    const matchText = text.includes(query);
    const matchStatus = statusFilter === 'all' || row.dataset.status === statusFilter;
    row.classList.toggle('hidden', !(matchText && matchStatus));
  });
}

function renderAdminCategoriesTable() {
  const tbody = document.getElementById('admin-categories-table-body');
  if (!tbody) return;
  tbody.innerHTML = '';

  const clusters = getClusters();
  const clusterIds = new Set(clusters.map((c) => c.id));
  const fallbackClusterId =
    clusters.find((c) => c.id === 'ekonomi_pemerintahan')?.id || clusters[0]?.id || 'ekonomi_pemerintahan';

  const filterSel = document.getElementById('admin-cat-cluster-filter');
  let activeFilter = filterSel?.value || 'all';
  if (filterSel) {
    filterSel.innerHTML = `<option value="all">Semua Klaster (${clusters.length})</option>`;
    clusters.forEach((cl) => {
      const opt = document.createElement('option');
      opt.value = cl.id;
      opt.textContent = cl.name;
      filterSel.appendChild(opt);
    });
    if (activeFilter !== 'all' && !clusterIds.has(activeFilter)) activeFilter = 'all';
    filterSel.value = activeFilter;
  }

  const objs = appState.db.spatial_objects || [];
  const filteredCats = appState.db.categories.filter((cat) => {
    const cid = cat.cluster_id && clusterIds.has(cat.cluster_id) ? cat.cluster_id : fallbackClusterId;
    return activeFilter === 'all' || cid === activeFilter;
  });

  if (!filteredCats.length) {
    tbody.innerHTML =
      '<tr><td colspan="4" style="text-align:center;color:var(--ink-muted);padding:20px;">Belum ada kategori pada klaster ini.</td></tr>';
  } else {
    filteredCats.forEach((cat) => {
      const currentClusterId = cat.cluster_id && clusterIds.has(cat.cluster_id) ? cat.cluster_id : fallbackClusterId;
      const objCount = objs.filter((o) => o.category_id === cat.id).length;

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>
          <div style="display:flex;align-items:center;gap:9px;">
            <span class="cat-icon-box" style="width:28px;height:28px;border-radius:8px;background:${cat.color}22;border:1px solid ${cat.color}44;flex-shrink:0;">
              <i data-lucide="${escapeHtml(cat.icon)}" class="icon-xs" style="color:${cat.color};"></i>
            </span>
            <div>
              <div style="font-weight:700;color:var(--ink-primary);line-height:1.25;">${escapeHtml(cat.name)}</div>
              <div class="tabular" style="font-size:10.5px;color:var(--ink-muted);">${objCount} objek</div>
            </div>
          </div>
        </td>
        <td>
          <select class="field-select cat-cluster-select" aria-label="Klaster untuk ${escapeHtml(cat.name)}"></select>
        </td>
        <td style="font-size:11.5px;color:var(--ink-muted);max-width:240px;">${escapeHtml(cat.description || '-')}</td>
        <td style="text-align:right;white-space:nowrap;">
          <button type="button" class="btn-icon cat-edit" title="Edit Kategori &amp; Klaster"><i data-lucide="edit" class="icon-xs"></i></button>
          <button type="button" class="btn-icon danger cat-del" title="Hapus Kategori"><i data-lucide="trash-2" class="icon-xs"></i></button>
        </td>
      `;

      const clusterSelect = tr.querySelector('.cat-cluster-select');
      clusters.forEach((cl) => {
        const opt = document.createElement('option');
        opt.value = cl.id;
        opt.textContent = cl.name;
        clusterSelect.appendChild(opt);
      });
      clusterSelect.value = currentClusterId;
      clusterSelect.addEventListener('change', () => {
        const res = updateCategoryCluster(cat.id, clusterSelect.value);
        if (res) {
          showToast(`"${cat.name}" dipindahkan ke klaster "${res.cluster.name}".`, 'success');
        }
      });

      tr.querySelector('.cat-edit').addEventListener('click', () => openAddCategoryModal(cat));
      tr.querySelector('.cat-del').addEventListener('click', () => {
        showAlertModal(
          'Hapus Kategori',
          `Hapus kategori <strong>"${escapeHtml(cat.name)}"</strong>? Objek di dalamnya akan menjadi Uncategorized.`,
          'error',
          () => {
            deleteCategoryById(cat.id);
            showToast(`Kategori "${cat.name}" dihapus.`, 'success');
          },
          true
        );
      });
      tbody.appendChild(tr);
    });
  }

  const src = document.getElementById('merge-source-cat');
  const tgt = document.getElementById('merge-target-cat');
  if (src && tgt) {
    src.innerHTML = '';
    tgt.innerHTML = '';
    appState.db.categories.forEach((cat) => {
      const o1 = document.createElement('option');
      o1.value = cat.id; o1.textContent = cat.name;
      src.appendChild(o1);
      const o2 = document.createElement('option');
      o2.value = cat.id; o2.textContent = cat.name;
      tgt.appendChild(o2);
    });
    if (tgt.options.length > 1) tgt.selectedIndex = 1;
  }

  renderAdminClustersList();
  refreshIcons(tbody);
}

function renderAdminClustersList() {
  const listEl = document.getElementById('admin-clusters-list');
  if (!listEl) return;
  listEl.innerHTML = '';

  const clusters = getClusters();
  const clusterIds = new Set(clusters.map((c) => c.id));
  const fallbackId =
    clusters.find((c) => c.id === 'ekonomi_pemerintahan')?.id || clusters[0]?.id || 'ekonomi_pemerintahan';
  const cats = appState.db.categories || [];
  const objs = appState.db.spatial_objects || [];

  clusters.forEach((cl, idx) => {
    const memberCats = cats.filter((c) => {
      const cid = c.cluster_id && clusterIds.has(c.cluster_id) ? c.cluster_id : fallbackId;
      return cid === cl.id;
    });
    const catIdSet = new Set(memberCats.map((c) => c.id));
    const objCount = objs.filter((o) => catIdSet.has(o.category_id)).length;
    const clColor = cl.color || '#38bdf8';

    const row = document.createElement('div');
    row.className = 'admin-cluster-row';
    row.innerHTML = `
      <div style="display:flex;align-items:center;gap:9px;min-width:0;flex:1;">
        <span class="cat-icon-box" style="width:28px;height:28px;border-radius:8px;background:${clColor}22;border:1px solid ${clColor}44;flex-shrink:0;">
          <i data-lucide="${escapeHtml(cl.icon || 'folder-tree')}" class="icon-xs" style="color:${clColor};"></i>
        </span>
        <div style="min-width:0;flex:1;">
          <div style="font-size:12.5px;font-weight:700;color:var(--ink-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${escapeHtml(cl.name)}">${escapeHtml(cl.name)}</div>
          <div class="tabular" style="font-size:10.5px;color:var(--ink-muted);">${memberCats.length} kategori · ${objCount} objek</div>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">
        <button type="button" class="btn-icon cl-up" title="Naikkan Urutan" ${idx === 0 ? 'disabled' : ''} style="width:28px;height:28px;"><i data-lucide="chevron-up" class="icon-xs"></i></button>
        <button type="button" class="btn-icon cl-down" title="Turunkan Urutan" ${idx === clusters.length - 1 ? 'disabled' : ''} style="width:28px;height:28px;"><i data-lucide="chevron-down" class="icon-xs"></i></button>
        <button type="button" class="btn-icon cl-edit" title="Edit Klaster" style="width:28px;height:28px;"><i data-lucide="edit" class="icon-xs"></i></button>
        <button type="button" class="btn-icon danger cl-del" title="Hapus Klaster" ${clusters.length <= 1 ? 'disabled' : ''} style="width:28px;height:28px;"><i data-lucide="trash-2" class="icon-xs"></i></button>
      </div>
    `;

    row.querySelector('.cl-up')?.addEventListener('click', () => moveClusterOrder(cl.id, -1));
    row.querySelector('.cl-down')?.addEventListener('click', () => moveClusterOrder(cl.id, 1));
    row.querySelector('.cl-edit')?.addEventListener('click', () => openClusterModal(cl));
    row.querySelector('.cl-del')?.addEventListener('click', () => {
      if (clusters.length <= 1) return;
      const target = clusters.find((c) => c.id !== cl.id);
      const moveNotice = memberCats.length
        ? ` <strong>${memberCats.length} kategori</strong> di dalamnya akan dipindahkan ke <strong>"${escapeHtml(target?.name)}"</strong>.`
        : '';
      showAlertModal(
        'Hapus Klaster',
        `Hapus klaster <strong>"${escapeHtml(cl.name)}"</strong>?${moveNotice}`,
        'error',
        () => {
          deleteClusterById(cl.id, target?.id);
          showToast(`Klaster "${cl.name}" dihapus.`, 'success');
        },
        true
      );
    });
    listEl.appendChild(row);
  });

  refreshIcons(listEl);
}

function openClusterModal(editCluster = null) {
  const cl = editCluster && typeof editCluster === 'object' && editCluster.id ? editCluster : null;
  selectedClusterIcon = cl?.icon || 'folder-tree';
  document.getElementById('form-cluster-id').value = cl ? cl.id : '';
  document.getElementById('modal-cluster-title').textContent = cl ? 'Edit Klaster Bidang' : 'Tambah Klaster Baru';
  document.getElementById('form-cluster-name').value = cl ? cl.name : '';
  document.getElementById('form-cluster-color').value = cl?.color || '#38bdf8';
  document.getElementById('form-cluster-desc').value = cl?.description || '';
  const searchEl = document.getElementById('form-cluster-icon-search');
  if (searchEl) searchEl.value = '';
  document.getElementById('modal-cluster-form')?.classList.remove('hidden');
  renderClusterIconPicker();
}

function renderClusterIconPicker() {
  const list = document.getElementById('form-cluster-icon-list');
  if (!list) return;
  const query = (document.getElementById('form-cluster-icon-search')?.value || '').toLowerCase().trim();
  list.innerHTML = '';

  const filtered = PRESET_ICONS.filter((ic) => ic.includes(query));
  filtered.forEach((icon) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `icon-pick-btn ${icon === selectedClusterIcon ? 'selected' : ''}`;
    btn.title = icon;
    btn.innerHTML = `<i data-lucide="${icon}" class="icon-sm"></i>`;
    btn.addEventListener('click', () => {
      selectedClusterIcon = icon;
      list.querySelectorAll('.icon-pick-btn').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
    });
    list.appendChild(btn);
  });
  refreshIcons(list);
}

function handleSaveCluster(e) {
  e.preventDefault();
  const editId = document.getElementById('form-cluster-id')?.value || '';
  const name = document.getElementById('form-cluster-name').value.trim();
  const color = document.getElementById('form-cluster-color').value || '#38bdf8';
  const description = document.getElementById('form-cluster-desc').value.trim();

  if (name.length < 3) {
    showToast('Nama klaster minimal 3 karakter.', 'error');
    return;
  }
  const dup = getClusters().find(
    (c) => c.id !== editId && c.name.toLowerCase().trim() === name.toLowerCase()
  );
  if (dup) {
    showToast(`Klaster "${dup.name}" sudah ada.`, 'error');
    return;
  }

  upsertCluster({ name, icon: selectedClusterIcon, color, description }, editId);
  document.getElementById('modal-cluster-form')?.classList.add('hidden');
  showToast(editId ? `Klaster "${name}" diperbarui!` : `Klaster "${name}" berhasil ditambahkan!`, 'success');
}

function handleCategoryMerge(e) {
  e.preventDefault();
  const srcId = document.getElementById('merge-source-cat').value;
  const tgtId = document.getElementById('merge-target-cat').value;
  if (srcId === tgtId) {
    showToast('Kategori asal dan tujuan tidak boleh sama.', 'error');
    return;
  }
  const srcCat = appState.db.categories.find((c) => c.id === srcId);
  const tgtCat = appState.db.categories.find((c) => c.id === tgtId);
  showAlertModal(
    'Merge Kategori',
    `Gabungkan <strong>"${escapeHtml(srcCat?.name)}"</strong> ke <strong>"${escapeHtml(tgtCat?.name)}"</strong>?`,
    'info',
    () => {
      mergeCategories(srcId, tgtId);
      showToast('Kategori berhasil digabungkan!', 'success');
    },
    true
  );
}

function renderAdminUsersTable() {
  const tbody = document.getElementById('admin-users-table-body');
  if (!tbody) return;
  tbody.innerHTML = '';

  appState.db.users.forEach((u) => {
    const stats = getUserContributionStats(u.id);
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td style="font-weight:700;color:var(--ink-primary);">${escapeHtml(u.name)}</td>
      <td>${escapeHtml(u.email)}</td>
      <td style="text-transform:uppercase;font-weight:700;font-size:11px;">${escapeHtml(u.role)}</td>
      <td style="font-weight:800;color:var(--accent-sky);">${stats.total} Poin</td>
      <td><span style="font-size:10px;font-weight:800;padding:3px 9px;border-radius:999px;background:${u.is_blocked ? 'rgba(244,63,94,0.2)' : 'rgba(16,185,129,0.2)'};color:${u.is_blocked ? '#fb7185' : '#34d399'};">${u.is_blocked ? 'Blocked' : 'Active'}</span></td>
      <td style="text-align:right;">
        <button type="button" class="btn btn-ghost toggle-block-btn" style="padding:5px 11px;font-size:11px;">${u.is_blocked ? 'Unblock' : 'Block'}</button>
      </td>
    `;
    tr.querySelector('.toggle-block-btn').addEventListener('click', () => {
      showAlertModal(
        'Ubah Status Akses',
        `Ubah status blokir kontributor <strong>"${escapeHtml(u.name)}"</strong>?`,
        'error',
        () => {
          toggleUserBlockById(u.id);
          showToast(`Status "${u.name}" diperbarui.`, 'success');
        },
        true
      );
    });
    tbody.appendChild(tr);
  });
}

function renderAdminActivities() {
  const tbody = document.getElementById('admin-activities-table-body');
  if (!tbody) return;
  tbody.innerHTML = '';

  appState.db.activities.forEach((act) => {
    const tr = document.createElement('tr');
    tr.style.cursor = 'pointer';
    tr.innerHTML = `
      <td style="color:var(--ink-muted);white-space:nowrap;">${new Date(act.time).toLocaleString('id-ID')}</td>
      <td style="font-weight:700;color:var(--ink-primary);">${escapeHtml(act.user_name)}</td>
      <td style="text-transform:uppercase;font-size:10px;">${escapeHtml(act.role)}</td>
      <td style="font-weight:700;color:var(--accent-sky);">${escapeHtml(act.action.replace(/_/g, ' ').toUpperCase())}</td>
      <td>${escapeHtml(act.target_name)}</td>
      <td><span style="font-size:10px;font-weight:800;padding:2px 8px;border-radius:999px;background:rgba(16,185,129,0.18);color:#34d399;">SUCCESS</span></td>
      <td style="text-align:right;"><i data-lucide="info" class="icon-xs"></i></td>
    `;
    tr.addEventListener('click', () => showActivityDetail(act));
    tbody.appendChild(tr);
  });
  refreshIcons(tbody);
  filterActivityLog();
}

function filterActivityLog() {
  const q = (document.getElementById('filter-activity-search')?.value || '').toLowerCase();
  const timeFilter = document.getElementById('filter-activity-time')?.value || 'all';
  const typeFilter = document.getElementById('filter-activity-type')?.value || 'all';
  const now = Date.now();
  const oneDay = 24 * 60 * 60 * 1000;

  document.querySelectorAll('#admin-activities-table-body tr').forEach((row, idx) => {
    const act = appState.db.activities[idx];
    if (!act) return;
    const qMatch =
      act.user_name.toLowerCase().includes(q) ||
      act.target_name.toLowerCase().includes(q) ||
      act.action.toLowerCase().includes(q);
    const diff = now - new Date(act.time).getTime();
    const tMatch =
      timeFilter === 'all' ||
      (timeFilter === 'today' && diff <= oneDay) ||
      (timeFilter === 'week' && diff <= 7 * oneDay) ||
      (timeFilter === 'month' && diff <= 30 * oneDay);
    const tyMatch =
      typeFilter === 'all' ||
      (typeFilter === 'add' && (act.action.startsWith('add_') || act.action.startsWith('create_'))) ||
      (typeFilter === 'edit' && act.action.startsWith('edit_')) ||
      (typeFilter === 'delete' && act.action.startsWith('delete_')) ||
      (typeFilter === 'merge' && act.action.startsWith('merge_'));

    row.classList.toggle('hidden', !(qMatch && tMatch && tyMatch));
  });
}

function showActivityDetail(act) {
  const user = appState.db.users.find((u) => u.id === act.user_id) || { email: 'guest@sinergi-tegal.id' };
  const html = `
    <div style="text-align:left;font-size:12px;display:flex;flex-direction:column;gap:8px;">
      <div><strong>Pengguna:</strong> ${escapeHtml(act.user_name)} (${escapeHtml(user.email)})</div>
      <div><strong>Kegiatan:</strong> ${escapeHtml(act.action.replace(/_/g, ' ').toUpperCase())}</div>
      <div><strong>Target:</strong> ${escapeHtml(act.target_name)}</div>
      <div><strong>Waktu:</strong> ${new Date(act.time).toLocaleString('id-ID')}</div>
    </div>
  `;
  const onOk = act.object_id ? () => jumpToMapObject(act.object_id) : null;
  showAlertModal('Detail Audit Aktivitas', html, 'info', onOk, Boolean(act.object_id));
}

/* GIS & Thematic Export / Import */
function initExportCategoriesList() {
  const select = document.getElementById('export-filter-category');
  if (select) {
    select.innerHTML = '<option value="all">Semua Kategori</option>';
    appState.db.categories.forEach((cat) => {
      const opt = document.createElement('option');
      opt.value = cat.id;
      opt.textContent = cat.name;
      select.appendChild(opt);
    });
  }

  const themSel = document.getElementById('export-thematic-topic-select');
  if (themSel) {
    themSel.innerHTML = '';
    appState.db.thematic_topics.forEach((t) => {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = `${t.title} (${t.activeYear || '2026'})`;
      themSel.appendChild(opt);
    });
  }
}

function handleAdminThematicExport(e) {
  e.preventDefault();
  const topicId = document.getElementById('export-thematic-topic-select')?.value;
  const format = document.getElementById('export-thematic-format')?.value || 'excel';
  const topic = appState.db.thematic_topics.find((t) => t.id === topicId) || appState.db.thematic_topics[0];
  if (!topic) return;
  exportThematicMatrix(topic, format);
}

function handleExportData(e) {
  e.preventDefault();
  const catId = document.getElementById('export-filter-category').value;
  const typeId = document.getElementById('export-filter-type').value;
  const format = document.getElementById('export-format').value;

  let filtered = appState.db.spatial_objects;
  if (catId !== 'all') filtered = filtered.filter((o) => o.category_id === catId);
  if (typeId !== 'all') filtered = filtered.filter((o) => o.type === typeId);
  if (!filtered.length) {
    showToast('Tidak ada data GIS yang sesuai filter.', 'error');
    return;
  }

  const filename = `sinergi_tegal_${Date.now()}`;
  if (format === 'geojson') exportToGeoJSON(filtered, filename);
  else if (format === 'kml') exportToKML(filtered, filename);
  else if (format === 'csv') exportToCSV(filtered, filename);
  else if (format === 'excel') exportToExcel(filtered, filename);
}

function exportToGeoJSON(list, filename) {
  const features = list.map((o) => {
    let geomType = 'Point';
    let coords = [];
    if (o.type === 'point') {
      geomType = 'Point';
      coords = [o.geometry[1], o.geometry[0]];
    } else if (o.type === 'line') {
      geomType = 'LineString';
      coords = o.geometry.map((p) => [p[1], p[0]]);
    } else if (o.type === 'polygon') {
      geomType = 'Polygon';
      const ring = o.geometry.map((p) => [p[1], p[0]]);
      ring.push(ring[0]);
      coords = [ring];
    } else if (o.type === 'circle') {
      geomType = 'Polygon';
      coords = circleToPolygonCoords(o.geometry[0], o.geometry[1], o.radius || 200);
    }
    return {
      type: 'Feature',
      geometry: { type: geomType, coordinates: coords },
      properties: {
        name: o.name,
        type: o.type,
        kelurahan: o.kelurahan_name || '',
        kecamatan: o.kecamatan || '',
        status: o.verification_status || 'verified',
        description: o.desc_text,
        color: o.color || '',
      },
    };
  });
  downloadFile(JSON.stringify({ type: 'FeatureCollection', features }, null, 2), `${filename}.geojson`, 'application/json');
  showToast(`Ekspor ${filename}.geojson selesai.`, 'success');
}

function exportToKML(list, filename) {
  let kml = `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2">\n<Document>\n<name>SINERGIS Tegal Export</name>\n`;
  list.forEach((o) => {
    let geomXML = '';
    if (o.type === 'point') {
      geomXML = `<Point><coordinates>${o.geometry[1]},${o.geometry[0]},0</coordinates></Point>`;
    } else if (o.type === 'line') {
      geomXML = `<LineString><coordinates>${o.geometry.map((p) => `${p[1]},${p[0]},0`).join(' ')}</coordinates></LineString>`;
    } else if (o.type === 'polygon') {
      geomXML = `<Polygon><outerBoundaryIs><LinearRing><coordinates>${[...o.geometry, o.geometry[0]].map((p) => `${p[1]},${p[0]},0`).join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon>`;
    } else if (o.type === 'circle') {
      const poly = circleToPolygonCoords(o.geometry[0], o.geometry[1], o.radius || 200)[0];
      geomXML = `<Polygon><outerBoundaryIs><LinearRing><coordinates>${poly.map((p) => `${p[0]},${p[1]},0`).join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon>`;
    }
    kml += `<Placemark><name>${escapeXML(o.name)}</name><description>${escapeXML(o.desc_text)}</description>${geomXML}</Placemark>\n`;
  });
  kml += `</Document>\n</kml>`;
  downloadFile(kml, `${filename}.kml`, 'application/vnd.google-earth.kml+xml');
  showToast(`Ekspor ${filename}.kml selesai.`, 'success');
}

function exportToCSV(list, filename) {
  let csv = 'ID,Name,Type,Kelurahan,Kecamatan,Status,Description,Geometry_Coordinates,Color\n';
  list.forEach((o) => {
    csv += `"${o.id}","${o.name.replace(/"/g, '""')}","${o.type}","${(o.kelurahan_name || '').replace(/"/g, '""')}","${(o.kecamatan || '').replace(/"/g, '""')}","${o.verification_status || 'verified'}","${(o.desc_text || '').replace(/"/g, '""')}","${JSON.stringify(o.geometry).replace(/"/g, '""')}","${o.color || ''}"\n`;
  });
  downloadFile(csv, `${filename}.csv`, 'text/csv');
  showToast(`Ekspor ${filename}.csv selesai.`, 'success');
}

function exportToExcel(list, filename) {
  let xml = `<?xml version="1.0"?>\n<?mso-application progid="Excel.Sheet"?>\n<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="SINERGIS Tegal"><Table><Row><Cell><Data ss:Type="String">Nama Objek</Data></Cell><Cell><Data ss:Type="String">Tipe</Data></Cell><Cell><Data ss:Type="String">Kelurahan</Data></Cell><Cell><Data ss:Type="String">Kecamatan</Data></Cell><Cell><Data ss:Type="String">Status</Data></Cell><Cell><Data ss:Type="String">Keterangan</Data></Cell></Row>\n`;
  list.forEach((o) => {
    xml += `<Row><Cell><Data ss:Type="String">${escapeXML(o.name)}</Data></Cell><Cell><Data ss:Type="String">${o.type.toUpperCase()}</Data></Cell><Cell><Data ss:Type="String">${escapeXML(o.kelurahan_name || '-')}</Data></Cell><Cell><Data ss:Type="String">${escapeXML(o.kecamatan || '-')}</Data></Cell><Cell><Data ss:Type="String">${escapeXML(o.verification_status || 'verified')}</Data></Cell><Cell><Data ss:Type="String">${escapeXML(o.desc_text)}</Data></Cell></Row>\n`;
  });
  xml += `</Table></Worksheet></Workbook>`;
  downloadFile(xml, `${filename}.xls`, 'application/vnd.ms-excel');
  showToast(`Ekspor ${filename}.xls selesai.`, 'success');
}

function handleFileSelected(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (evt) => {
    const ext = file.name.split('.').pop().toLowerCase();
    try {
      let parsed = [];
      if (ext === 'geojson' || ext === 'json') parsed = parseGeoJSON(evt.target.result);
      else if (ext === 'kml') parsed = parseKML(evt.target.result);
      else if (ext === 'csv') parsed = parseCSV(evt.target.result);

      if (!parsed.length) {
        showToast('Tidak ada objek valid ditemukan dalam file.', 'error');
      } else {
        appState.pendingImportData = parsed;
        renderImportPreview(parsed);
      }
    } catch {
      showToast('Gagal menafsirkan file GIS.', 'error');
    }
    e.target.value = '';
  };
  reader.readAsText(file);
}

function parseGeoJSON(str) {
  const geo = JSON.parse(str);
  if (!Array.isArray(geo.features)) return [];
  return geo.features
    .filter((f) => f.geometry)
    .map((f) => {
      const t = f.geometry.type;
      const props = f.properties || {};
      if (t === 'Point') {
        return {
          name: props.name || 'Import Point',
          type: 'point',
          geometry: [f.geometry.coordinates[1], f.geometry.coordinates[0]],
          desc_text: props.description || 'Import GeoJSON',
          category_id: 'cat-fasum',
          color: props.color || '#38bdf8',
        };
      }
      if (t === 'LineString') {
        return {
          name: props.name || 'Import Line',
          type: 'line',
          geometry: f.geometry.coordinates.map((p) => [p[1], p[0]]),
          desc_text: props.description || 'Import GeoJSON',
          category_id: 'cat-infrastruktur',
          color: props.color || '#fbbf24',
        };
      }
      return {
        name: props.name || 'Import Polygon',
        type: 'polygon',
        geometry: (t === 'MultiPolygon' ? f.geometry.coordinates[0][0] : f.geometry.coordinates[0]).map((p) => [p[1], p[0]]),
        desc_text: props.description || 'Import GeoJSON',
        category_id: 'cat-sawah',
        color: props.color || '#10b981',
      };
    });
}

function parseKML(str) {
  const doc = new DOMParser().parseFromString(str, 'text/xml');
  const placemarks = doc.getElementsByTagName('Placemark');
  const parsed = [];
  for (let i = 0; i < placemarks.length; i++) {
    const pm = placemarks[i];
    const name = pm.getElementsByTagName('name')[0]?.textContent || 'Import KML';
    const desc_text = pm.getElementsByTagName('description')[0]?.textContent || 'Import KML';
    const parseCoords = (raw) =>
      raw
        .trim()
        .split(/\s+/)
        .map((pair) => pair.split(',').map(Number))
        .filter((a) => a.length >= 2 && Number.isFinite(a[0]) && Number.isFinite(a[1]))
        .map((a) => [a[1], a[0]]);

    if (pm.getElementsByTagName('Point').length > 0) {
      const pts = parseCoords(pm.getElementsByTagName('Point')[0].getElementsByTagName('coordinates')[0]?.textContent || '');
      if (pts[0]) parsed.push({ name, type: 'point', geometry: pts[0], desc_text, category_id: 'cat-fasum', color: '#38bdf8' });
    } else if (pm.getElementsByTagName('LineString').length > 0) {
      const pts = parseCoords(pm.getElementsByTagName('LineString')[0].getElementsByTagName('coordinates')[0]?.textContent || '');
      if (pts.length > 1) parsed.push({ name, type: 'line', geometry: pts, desc_text, category_id: 'cat-infrastruktur', color: '#fbbf24' });
    } else if (pm.getElementsByTagName('Polygon').length > 0) {
      const pts = parseCoords(pm.getElementsByTagName('Polygon')[0].getElementsByTagName('coordinates')[0]?.textContent || '');
      if (pts.length > 2) parsed.push({ name, type: 'polygon', geometry: pts, desc_text, category_id: 'cat-sawah', color: '#10b981' });
    }
  }
  return parsed;
}

function parseCSV(str) {
  const lines = str
    .split('\n')
    .map((l) => l.replace(/\r$/, ''))
    .filter((l) => l.length > 0);
  if (lines.length < 2) return [];
  const parsed = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCSVLine(lines[i]);
    const geomIdx = cols.length >= 8 ? 7 : 4;
    const descIdx = cols.length >= 8 ? 6 : 3;
    const colorIdx = cols.length >= 8 ? 8 : 5;
    if (cols.length >= 5) {
      try {
        const geometry = JSON.parse(cols[geomIdx]);
        parsed.push({
          name: cols[1] || 'Import CSV',
          type: (cols[2] || 'point').toLowerCase(),
          desc_text: cols[descIdx] || '',
          geometry,
          category_id: 'cat-fasum',
          color: cols[colorIdx] && /^#[0-9a-fA-F]{3,6}$/.test(cols[colorIdx]) ? cols[colorIdx] : '#38bdf8',
        });
      } catch {
        // skip invalid row
      }
    }
  }
  return parsed;
}

function renderImportPreview(list) {
  const tbody = document.getElementById('import-preview-tbody');
  if (!tbody) return;
  tbody.innerHTML = list
    .slice(0, 6)
    .map(
      (o) => `<tr><td style="font-weight:700;color:var(--ink-primary);">${escapeHtml(o.name)}</td><td style="text-transform:uppercase;">${escapeHtml(o.type)}</td><td>${escapeHtml(o.desc_text)}</td></tr>`
    )
    .join('');
  const countEl = document.getElementById('import-preview-count');
  if (countEl) countEl.textContent = `Total: ${list.length} objek siap diimpor`;
  document.getElementById('import-preview-box')?.classList.remove('hidden');
}

function executeImport() {
  const list = appState.pendingImportData;
  if (!list.length) return;
  const imported = bulkImportSpatialObjects(list);
  appState.pendingImportData = [];
  document.getElementById('import-preview-box')?.classList.add('hidden');
  showAlertModal('Impor Berhasil', `Berhasil menambahkan <strong>${imported.length} objek spasial</strong> ke data lokal.`, 'success');
}

let pendingPOICandidates = [];

function loadKotaTegalPOIPreview() {
  const groups = [...document.querySelectorAll('.poi-group-cb:checked')].map((cb) => cb.value);
  if (!groups.length) {
    showToast('Pilih minimal 1 kategori fasilitas publik.', 'error');
    return;
  }
  pendingPOICandidates = getKotaTegalPOICandidates(
    groups,
    appState.db.spatial_objects,
    appState.db.ssk_data
  );

  const tbody = document.getElementById('poi-sync-tbody');
  const box = document.getElementById('poi-sync-preview-box');
  const countEl = document.getElementById('poi-sync-count');
  if (!tbody || !box) return;

  tbody.innerHTML = '';
  pendingPOICandidates.forEach((c) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td style="width:34px;text-align:center;">
        <input type="checkbox" class="poi-row-cb" data-poi-id="${escapeHtml(c.id)}" ${c.alreadyExists ? 'disabled' : 'checked'} style="accent-color:var(--accent-sky);cursor:pointer;" />
      </td>
      <td style="font-weight:700;color:var(--ink-primary);">${escapeHtml(c.name)}</td>
      <td><span style="font-size:10px;font-weight:800;padding:2px 8px;border-radius:999px;background:${c.meta.color}25;color:${c.meta.color};">${escapeHtml(c.meta.name)}</span></td>
      <td style="font-size:11px;"><strong>${escapeHtml(c.kelurahan_name)}</strong> · ${escapeHtml(c.kecamatan)}</td>
      <td>${c.alreadyExists ? '<span style="font-size:10px;color:var(--ink-muted);font-weight:700;">Sudah Ada</span>' : '<span style="font-size:10px;color:var(--accent-emerald);font-weight:800;">Baru</span>'}</td>
    `;
    tbody.appendChild(tr);
  });

  const newCount = pendingPOICandidates.filter((c) => !c.alreadyExists).length;
  if (countEl) {
    countEl.textContent = `${pendingPOICandidates.length} fasilitas dimuat (${newCount} baru siap impor)`;
  }
  const selectAll = document.getElementById('poi-select-all');
  if (selectAll) selectAll.checked = true;
  box.classList.remove('hidden');
}

function executeKotaTegalPOIImport() {
  const checkedIds = new Set(
    [...document.querySelectorAll('.poi-row-cb:checked')].map((cb) => cb.dataset.poiId)
  );
  const selected = pendingPOICandidates.filter((c) => checkedIds.has(c.id) && !c.alreadyExists);
  if (!selected.length) {
    showToast('Tidak ada tempat baru yang dipilih untuk diimpor.', 'info');
    return;
  }

  const items = selected.map((c) => {
    const catMeta = POI_CATEGORY_META[c.group] || POI_CATEGORY_META.publik;
    const category_id = ensureCategoryExists(catMeta);
    return {
      name: c.name,
      type: 'point',
      category_id,
      color: catMeta.color,
      geometry: [c.lat, c.lng],
      radius: null,
      desc_text: `${c.address} (Sumber: OpenStreetMap)`,
      photo_url: '',
      ref_url: `https://www.openstreetmap.org/?mlat=${c.lat}&mlon=${c.lng}#map=17/${c.lat}/${c.lng}`,
    };
  });

  const imported = bulkImportSpatialObjects(items);
  document.getElementById('poi-sync-preview-box')?.classList.add('hidden');
  pendingPOICandidates = [];
  showAlertModal(
    'Impor Tempat Kota Tegal Selesai',
    `Berhasil menambahkan <strong>${imported.length} fasilitas publik Kota Tegal</strong> ke Peta GIS.`,
    'success'
  );
}

/* Admin CCTV & Sensor Management */
function renderAdminCctvTable() {
  const tbody = document.getElementById('admin-cctv-table-body');
  if (!tbody) return;
  tbody.innerHTML = '';

  const list = appState.db.cctv_cameras || [];
  list.forEach((cam) => {
    const tr = document.createElement('tr');
    const feedBadge =
      cam.feed_type === 'hls' && cam.stream_url
        ? '<span class="search-pill pill-emerald">HLS .m3u8</span>'
        : cam.feed_type === 'snapshot' && cam.stream_url
          ? '<span class="search-pill pill-sky">Snapshot</span>'
          : cam.feed_type === 'embed' && cam.stream_url
            ? '<span class="search-pill pill-sky">Embed</span>'
            : '<span class="search-pill pill-amber">Standby</span>';

    const statusBadge =
      cam.status === 'online'
        ? '<span style="font-size:10px;font-weight:800;padding:3px 9px;border-radius:999px;background:rgba(16,185,129,0.2);color:#34d399;">Online</span>'
        : cam.status === 'offline'
          ? '<span style="font-size:10px;font-weight:800;padding:3px 9px;border-radius:999px;background:rgba(244,63,94,0.2);color:#fb7185;">Offline</span>'
          : '<span style="font-size:10px;font-weight:800;padding:3px 9px;border-radius:999px;background:rgba(245,158,11,0.2);color:#fbbf24;">Standby</span>';

    tr.innerHTML = `
      <td style="font-weight:700;color:var(--ink-primary);">${escapeHtml(cam.name)}</td>
      <td>${escapeHtml(cam.agency)}</td>
      <td style="font-size:11px;"><strong>${escapeHtml(cam.kelurahan_name || '-')}</strong><br><span style="color:var(--ink-muted);">${escapeHtml(cam.kecamatan || '')}</span></td>
      <td>${feedBadge}</td>
      <td>${statusBadge}</td>
      <td style="text-align:right;white-space:nowrap;">
        <button type="button" class="btn-icon cctv-test" title="Buka / Uji Pemantau"><i data-lucide="video" class="icon-xs" style="color:var(--accent-emerald);"></i></button>
        <button type="button" class="btn-icon cctv-zoom" title="Lihat Lokasi di Peta"><i data-lucide="eye" class="icon-xs"></i></button>
        <button type="button" class="btn-icon cctv-edit" title="Konfigurasi / Edit"><i data-lucide="edit" class="icon-xs"></i></button>
        <button type="button" class="btn-icon danger cctv-del" title="Hapus Kamera"><i data-lucide="trash-2" class="icon-xs"></i></button>
      </td>
    `;

    tr.querySelector('.cctv-test').addEventListener('click', () => {
      openCctvModal(cam, {
        isAdmin: appState.currentUser.role === 'admin',
        onEditCamera: (c) => openCctvFormModal(c),
      });
    });
    tr.querySelector('.cctv-zoom').addEventListener('click', () => {
      if (navigateCallback) navigateCallback('map');
      setTimeout(() => focusCctvOnMap(cam.id), 250);
    });
    tr.querySelector('.cctv-edit').addEventListener('click', () => openCctvFormModal(cam));
    tr.querySelector('.cctv-del').addEventListener('click', () => {
      showAlertModal(
        'Hapus Titik CCTV',
        `Hapus titik pemantauan <strong>"${escapeHtml(cam.name)}"</strong>?`,
        'error',
        () => {
          deleteCctvCamera(cam.id);
          showToast(`Titik "${cam.name}" dihapus.`, 'success');
        },
        true
      );
    });
    tbody.appendChild(tr);
  });
  refreshIcons(tbody);
}

export function openCctvFormModal(cam = null) {
  const modal = document.getElementById('modal-cctv-form');
  if (!modal) return;

  document.getElementById('cctv-form-title').textContent = cam ? `Konfigurasi: ${cam.name}` : 'Tambah Titik CCTV Baru';
  document.getElementById('form-cctv-id').value = cam?.id || '';
  document.getElementById('form-cctv-name').value = cam?.name || '';
  document.getElementById('form-cctv-agency').value = cam?.agency || 'Dishub / Diskominfo Kota Tegal';
  document.getElementById('form-cctv-category').value = cam?.category || 'lalu_lintas';
  document.getElementById('form-cctv-lat').value = cam?.lat ?? -6.8694;
  document.getElementById('form-cctv-lng').value = cam?.lng ?? 109.1256;
  document.getElementById('form-cctv-feed-type').value = cam?.feed_type || 'simulation';
  document.getElementById('form-cctv-status').value = cam?.status || 'standby';
  document.getElementById('form-cctv-url').value = cam?.stream_url || '';
  document.getElementById('form-cctv-notes').value = cam?.notes || '';

  modal.classList.remove('hidden');
}

function handleSaveCctvForm(e) {
  e.preventDefault();
  const editId = document.getElementById('form-cctv-id').value;
  const saved = upsertCctvCamera(
    {
      name: document.getElementById('form-cctv-name').value,
      agency: document.getElementById('form-cctv-agency').value,
      category: document.getElementById('form-cctv-category').value,
      lat: parseFloat(document.getElementById('form-cctv-lat').value),
      lng: parseFloat(document.getElementById('form-cctv-lng').value),
      feed_type: document.getElementById('form-cctv-feed-type').value,
      status: document.getElementById('form-cctv-status').value,
      stream_url: document.getElementById('form-cctv-url').value,
      notes: document.getElementById('form-cctv-notes').value,
    },
    editId
  );

  document.getElementById('modal-cctv-form')?.classList.add('hidden');
  showToast(`Kamera "${saved.name}" disimpan.`, 'success');
}
