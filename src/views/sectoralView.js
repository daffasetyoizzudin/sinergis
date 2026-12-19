import {
  appState,
  bulkImportSpatialObjects,
  createOrUpdateThematicTopicFromAggregate,
  switchRole,
} from '../services/dataService.js';
import {
  batchGeocodePreviewRows,
  buildKelurahanAggregatePreview,
  buildPointImportPreview,
  buildSectoralPrintHtml,
  computeSectoralSummary,
  detectColumnMapping,
  downloadSectoralTemplate,
  exportSectoralCsv,
  exportSectoralGeoJSON,
  exportSectoralXlsx,
  parseTabularFile,
} from '../services/sectoralDataService.js';
import { escapeHtml, getObjectCentroid, resolveObjectIcon } from '../utils/helpers.js';
import { refreshIcons, showAlertModal, showToast } from '../ui/notifications.js';
import { filterMapByCategoryOrIpb, openAddCategoryModal, zoomToAssetOnMap } from './mapView.js';
import { bindIpbViewEvents, renderIpbView } from './ipbView.js';

let navigateCallback = null;
let selectedCategoryId = '';
let activeSubTab = 'detail';

let importMode = 'points'; // 'points' | 'kelurahan'
let rawImportHeaders = [];
let rawImportRows = [];
let pointPreviewRows = [];
let kelPreviewData = null;
let detectedMapsScraperFormat = false;
let lockedImportCatForIpb = false;

export function initSectoralView(onNavigate) {
  navigateCallback = onNavigate;
  if (!selectedCategoryId) {
    const hasPendidikan = appState.db.categories.some((c) => c.id === 'cat-pendidikan');
    selectedCategoryId = hasPendidikan ? 'cat-pendidikan' : 'all';
  }
  renderSectoralAll();
}

export function refreshSectoralIfVisible() {
  if (appState.activePage !== 'sectoral') return;
  renderSectoralAll();
}

export function bindSectoralViewEvents(onNavigate) {
  navigateCallback = onNavigate;

  document.getElementById('sectoral-category-select')?.addEventListener('change', (e) => {
    selectedCategoryId = e.target.value;
    const kelFilter = document.getElementById('sectoral-filter-kel');
    if (kelFilter) kelFilter.value = 'all';
    renderSectoralAll();
  });

  document.getElementById('sectoral-filter-kec')?.addEventListener('change', () => {
    populateKelurahanFilterDropdown();
    renderSectoralDetailsTable();
  });
  document.getElementById('sectoral-filter-kel')?.addEventListener('change', () => renderSectoralDetailsTable());
  document.getElementById('sectoral-filter-status')?.addEventListener('change', () => renderSectoralDetailsTable());
  document.getElementById('sectoral-search-input')?.addEventListener('input', () => renderSectoralDetailsTable());

  document.querySelectorAll('[data-sectoral-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchSectoralSubTab(btn.dataset.sectoralTab));
  });

  document.getElementById('btn-sectoral-to-thematic')?.addEventListener('click', visualizeBlankSpotsToThematic);
  document.getElementById('btn-sectoral-export-xlsx')?.addEventListener('click', handleExportXlsx);
  document.getElementById('btn-sectoral-export-csv')?.addEventListener('click', handleExportCsv);
  document.getElementById('btn-sectoral-export-geojson')?.addEventListener('click', handleExportGeoJson);
  document.getElementById('btn-sectoral-print')?.addEventListener('click', handlePrintSectoral);

  // Import Modal Events
  document.getElementById('btn-open-sectoral-import')?.addEventListener('click', openSectoralImportModal);
  document.getElementById('btn-sec-inline-add-cat')?.addEventListener('click', () => {
    if (appState.currentUser.role === 'visitor') {
      switchRole('user');
      if (appState.currentUser.role === 'visitor') return;
      showToast('Beralih ke mode User untuk membuat kategori.', 'info');
    }
    openAddCategoryModal();
  });

  document.querySelectorAll('[data-sec-import-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      importMode = btn.dataset.secImportMode;
      document.querySelectorAll('[data-sec-import-mode]').forEach((b) => {
        b.classList.toggle('active', b.dataset.secImportMode === importMode);
      });
      if (rawImportRows.length) buildImportPreviewFromState();
    });
  });

  document.querySelectorAll('[data-sec-template]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const tplKey = btn.dataset.secTemplate;
      try {
        await downloadSectoralTemplate(tplKey, 'xlsx', appState.db.ssk_data);
        showToast('Template Excel (.xlsx) berhasil diunduh.', 'success');
      } catch (err) {
        showToast(err?.message || 'Gagal membuat template Excel.', 'error');
      }
    });
  });

  document.getElementById('sectoral-import-file')?.addEventListener('change', handleSectoralFilePicked);
  document.getElementById('sectoral-import-cat')?.addEventListener('change', () => {
    if (rawImportRows.length) buildImportPreviewFromState();
  });

  ['sec-map-name', 'sec-map-lat', 'sec-map-lng', 'sec-map-gmaps', 'sec-map-address', 'sec-map-cat', 'sec-map-desc', 'sec-map-kel'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => {
      if (rawImportRows.length) buildImportPreviewFromState();
    });
  });

  document.getElementById('sec-map-kel-agg')?.addEventListener('change', () => {
    if (rawImportRows.length) buildImportPreviewFromState();
  });

  document.getElementById('btn-sectoral-auto-geocode')?.addEventListener('click', handleRunAutoGeocode);

  document.getElementById('btn-sectoral-execute-import')?.addEventListener('click', executeSectoralImport);

  bindIpbViewEvents({
    onNavigate,
    onOpenImportForIpb: openSectoralImportForIpb,
    onJumpToMap: (opts) => {
      if (navigateCallback) navigateCallback('map');
      setTimeout(() => filterMapByCategoryOrIpb(opts), 220);
    },
  });
}

function getCategoryLabel(catId) {
  if (!catId || catId === 'all') return 'Semua Kategori';
  return appState.db.categories.find((c) => c.id === catId)?.name || 'Kategori';
}

function getObjectsForActiveCategory() {
  const all = appState.db.spatial_objects || [];
  if (!selectedCategoryId || selectedCategoryId === 'all') return all;
  return all.filter((o) => o.category_id === selectedCategoryId);
}

export function renderSectoralAll() {
  populateCategorySelects();
  populateKelurahanFilterDropdown();

  const catObjs = getObjectsForActiveCategory();
  const summary = computeSectoralSummary(catObjs, appState.db.ssk_data);

  renderSectoralKpis(summary);
  renderSectoralDetailsTable(catObjs, summary);
  renderSectoralKelurahanTable(summary);
  if (activeSubTab === 'ipb') renderIpbView();
  refreshIcons(document.getElementById('sectoral-page'));
}

function populateCategorySelects() {
  const mainSel = document.getElementById('sectoral-category-select');
  const impSel = document.getElementById('sectoral-import-cat');
  const cats = appState.db.categories || [];

  if (mainSel) {
    const prev = selectedCategoryId || mainSel.value || 'all';
    mainSel.innerHTML = `<option value="all">Semua Kategori (${appState.db.spatial_objects.length})</option>`;
    cats.forEach((c) => {
      const cnt = appState.db.spatial_objects.filter((o) => o.category_id === c.id).length;
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = `${c.name} (${cnt})`;
      mainSel.appendChild(opt);
    });
    const valid = prev === 'all' || cats.some((c) => c.id === prev);
    selectedCategoryId = valid ? prev : 'all';
    mainSel.value = selectedCategoryId;
  }

  if (impSel) {
    const prevImp = impSel.value;
    impSel.innerHTML = '<option value="auto">Otomatis Deteksi Kategori (Maps Scraper)</option>';
    cats.forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.name;
      impSel.appendChild(opt);
    });
    if (prevImp && (prevImp === 'auto' || cats.some((c) => c.id === prevImp))) impSel.value = prevImp;
    else if (selectedCategoryId && selectedCategoryId !== 'all') impSel.value = selectedCategoryId;
  }

  const ipbSel = document.getElementById('sectoral-import-ipb');
  if (ipbSel) {
    const prevIpb = ipbSel.value;
    const inds = appState.db.ipb_indicators || [];
    ipbSel.innerHTML = '<option value="">(Tanpa tautan kode IPB)</option>';
    inds.forEach((ind) => {
      const opt = document.createElement('option');
      opt.value = ind.code;
      opt.textContent = `${ind.code} · ${ind.indicator.slice(0, 42)}`;
      ipbSel.appendChild(opt);
    });
    if (prevIpb && inds.some((i) => i.code === prevIpb)) ipbSel.value = prevIpb;
  }
}

function populateKelurahanFilterDropdown() {
  const kelSel = document.getElementById('sectoral-filter-kel');
  if (!kelSel) return;
  const kecVal = document.getElementById('sectoral-filter-kec')?.value || 'all';
  const prev = kelSel.value || 'all';

  kelSel.innerHTML = '<option value="all">Semua Kelurahan</option>';
  const list = (appState.db.ssk_data || []).filter(
    (k) => kecVal === 'all' || k.kec.toUpperCase() === kecVal
  );
  list.forEach((k) => {
    const opt = document.createElement('option');
    opt.value = k.name.toUpperCase();
    opt.textContent = `${k.name} (${k.kec})`;
    kelSel.appendChild(opt);
  });
  if ([...kelSel.options].some((o) => o.value === prev)) kelSel.value = prev;
}

function renderSectoralKpis(summary) {
  const grid = document.getElementById('sectoral-kpi-grid');
  if (!grid) return;

  const numEntries = Object.entries(summary.numericTotals || {}).slice(0, 2);
  const kecSummary = [
    `TB:${summary.byKecamatan['TEGAL BARAT'] || 0}`,
    `TT:${summary.byKecamatan['TEGAL TIMUR'] || 0}`,
    `TS:${summary.byKecamatan['TEGAL SELATAN'] || 0}`,
    `MG:${summary.byKecamatan['MARGADANA'] || 0}`,
  ].join(' · ');

  let cardsHtml = `
    <div class="stat-metric-card">
      <span>Total Objek (${escapeHtml(getCategoryLabel(selectedCategoryId))})</span>
      <strong style="color:var(--accent-sky);">${summary.totalCount}</strong>
      <div style="font-size:10px;color:var(--ink-muted);margin-top:4px;">${summary.verifiedCount} Terverifikasi · ${summary.pendingCount} Pending</div>
    </div>
    <div class="stat-metric-card">
      <span>Cakupan 27 Kelurahan</span>
      <strong style="color:var(--accent-emerald);">${summary.coveredKelCount} / 27</strong>
      <div style="font-size:10px;color:${summary.blankSpotCount > 0 ? '#fbbf24' : 'var(--ink-muted)'};margin-top:4px;">${summary.blankSpotCount} Kelurahan Blank Spot (0)</div>
    </div>
    <div class="stat-metric-card">
      <span>Sebaran 4 Kecamatan</span>
      <strong style="font-size:17px;padding-top:6px;">${kecSummary}</strong>
      <div style="font-size:10px;color:var(--ink-muted);margin-top:6px;">TB Barat · TT Timur · TS Selatan · MG Margadana</div>
    </div>
  `;

  if (numEntries.length > 0) {
    numEntries.forEach(([key, total]) => {
      cardsHtml += `
        <div class="stat-metric-card">
          <span>Akumulasi ${escapeHtml(key.replace(/_/g, ' '))}</span>
          <strong style="color:#c084fc;">${total.toLocaleString('id-ID')}</strong>
          <div style="font-size:10px;color:var(--ink-muted);margin-top:4px;">Jumlah otomatis dari atribut</div>
        </div>
      `;
    });
  } else {
    cardsHtml += `
      <div class="stat-metric-card">
        <span>Kolom Atribut Dinamis</span>
        <strong style="color:#fbbf24;">${summary.attributeKeys.length}</strong>
        <div style="font-size:10px;color:var(--ink-muted);margin-top:4px;">Impor Excel/CSV OPD untuk tambah kolom</div>
      </div>
    `;
  }

  grid.innerHTML = cardsHtml;
}

function getFilteredObjects() {
  const catObjs = getObjectsForActiveCategory();
  const kec = document.getElementById('sectoral-filter-kec')?.value || 'all';
  const kel = document.getElementById('sectoral-filter-kel')?.value || 'all';
  const status = document.getElementById('sectoral-filter-status')?.value || 'all';
  const q = (document.getElementById('sectoral-search-input')?.value || '').toLowerCase().trim();

  return catObjs.filter((o) => {
    if (kec !== 'all' && (o.kecamatan || '').toUpperCase() !== kec) return false;
    if (kel !== 'all' && (o.kelurahan_name || '').toUpperCase() !== kel) return false;
    if (status !== 'all' && (o.verification_status || 'verified') !== status) return false;
    if (q) {
      const attrStr = o.attributes ? Object.values(o.attributes).join(' ').toLowerCase() : '';
      const hay = `${o.name} ${o.desc_text || ''} ${o.kelurahan_name || ''} ${o.kecamatan || ''} ${attrStr}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderSectoralDetailsTable(catObjsOverride = null, summaryOverride = null) {
  const thead = document.getElementById('sectoral-detail-thead');
  const tbody = document.getElementById('sectoral-detail-tbody');
  const countBadge = document.getElementById('sectoral-detail-count');
  if (!thead || !tbody) return;

  const baseObjs = catObjsOverride || getObjectsForActiveCategory();
  const summary = summaryOverride || computeSectoralSummary(baseObjs, appState.db.ssk_data);
  const filtered = getFilteredObjects();
  const attrKeys = summary.attributeKeys || [];

  if (countBadge) {
    countBadge.textContent = `${filtered.length} dari ${baseObjs.length} objek`;
  }

  thead.innerHTML = `
    <tr>
      <th style="width:42px;text-align:center;">No</th>
      <th>Nama Objek</th>
      <th>Kelurahan / Kec.</th>
      ${attrKeys.map((k) => `<th>${escapeHtml(k.replace(/_/g, ' '))}</th>`).join('')}
      <th>Keterangan</th>
      <th>Koordinat</th>
      <th>Status</th>
      <th style="text-align:right;">Peta</th>
    </tr>
  `;

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="${7 + attrKeys.length}" style="text-align:center;padding:24px;color:var(--ink-muted);">Tidak ada data sesuai filter. Gunakan tombol <strong>Impor Excel / CSV</strong> untuk menambah data kategori ini.</td></tr>`;
    return;
  }

  const catById = new Map((appState.db.categories || []).map((c) => [c.id, c]));
  tbody.innerHTML = '';
  filtered.forEach((o, idx) => {
    const centroid = getObjectCentroid(o.type, o.geometry);
    const coordText = centroid ? `${centroid[0].toFixed(5)}, ${centroid[1].toFixed(5)}` : '-';
    const cat = catById.get(o.category_id);
    const iconName = resolveObjectIcon(o, cat);
    const objColor = o.color || cat?.color || '#38bdf8';
    const st = o.verification_status || 'verified';
    const stPill =
      st === 'verified'
        ? '<span class="search-pill pill-emerald">Verified</span>'
        : st === 'rejected'
          ? '<span class="search-pill" style="background:rgba(244,63,94,0.2);color:#fb7185;">Ditolak</span>'
          : '<span class="search-pill pill-amber">Pending</span>';

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td style="text-align:center;color:var(--ink-muted);">${idx + 1}</td>
      <td style="font-weight:700;color:var(--ink-primary);">
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="cat-icon-box" style="width:24px;height:24px;border-radius:7px;background:${objColor}22;border:1px solid ${objColor}44;flex-shrink:0;">
            <i data-lucide="${escapeHtml(iconName)}" style="width:13px;height:13px;color:${objColor};"></i>
          </span>
          <span>${escapeHtml(o.name)}</span>
        </div>
      </td>
      <td style="font-size:11px;"><strong>${escapeHtml(o.kelurahan_name || '-')}</strong><br><span style="color:var(--ink-muted);">${escapeHtml(o.kecamatan || '')}</span></td>
      ${attrKeys.map((k) => `<td>${escapeHtml(o.attributes?.[k] !== undefined && o.attributes?.[k] !== '' ? String(o.attributes[k]) : '-')}</td>`).join('')}
      <td style="max-width:260px;font-size:11px;color:var(--ink-secondary);">${escapeHtml(o.desc_text || '-')}</td>
      <td style="font-size:11px;white-space:nowrap;">${coordText}</td>
      <td>${stPill}</td>
      <td style="text-align:right;">
        <button type="button" class="btn btn-ghost sec-zoom-btn" style="padding:5px 10px;font-size:11px;">
          <i data-lucide="map-pin" class="icon-xs"></i> Peta
        </button>
      </td>
    `;
    tr.querySelector('.sec-zoom-btn')?.addEventListener('click', () => {
      if (navigateCallback) navigateCallback('map');
      setTimeout(() => zoomToAssetOnMap(o.id), 250);
    });
    tbody.appendChild(tr);
  });
  refreshIcons(tbody);
}

function renderSectoralKelurahanTable(summary) {
  const thead = document.getElementById('sectoral-kel-thead');
  const tbody = document.getElementById('sectoral-kel-tbody');
  if (!thead || !tbody) return;

  const numKeys = Object.keys(summary.numericTotals || {});
  thead.innerHTML = `
    <tr>
      <th>Kecamatan</th>
      <th>Kelurahan</th>
      <th style="text-align:center;">Jumlah Unit</th>
      <th style="text-align:center;">Terverifikasi</th>
      ${numKeys.map((nk) => `<th style="text-align:right;">Total ${escapeHtml(nk.replace(/_/g, ' '))}</th>`).join('')}
      <th>Status Cakupan</th>
    </tr>
  `;

  tbody.innerHTML = '';
  summary.byKelurahan.forEach((k) => {
    const tr = document.createElement('tr');
    tr.style.cursor = 'pointer';
    tr.title = `Klik untuk saring rincian Kel. ${k.name}`;
    tr.innerHTML = `
      <td style="color:var(--ink-muted);">${escapeHtml(k.kec)}</td>
      <td style="font-weight:700;color:var(--ink-primary);">${escapeHtml(k.name)}</td>
      <td style="text-align:center;font-weight:800;color:${k.count > 0 ? 'var(--accent-sky)' : '#f87171'};">${k.count}</td>
      <td style="text-align:center;">${k.verified}</td>
      ${numKeys.map((nk) => `<td style="text-align:right;">${(k.numericSums[nk] || 0).toLocaleString('id-ID')}</td>`).join('')}
      <td>${
        k.isBlankSpot
          ? '<span class="search-pill" style="background:rgba(244,63,94,0.18);color:#fda4af;">Blank Spot (0)</span>'
          : '<span class="search-pill pill-emerald">Tercakup</span>'
      }</td>
    `;
    tr.addEventListener('click', () => {
      const kecSel = document.getElementById('sectoral-filter-kec');
      const kelSel = document.getElementById('sectoral-filter-kel');
      if (kecSel) kecSel.value = 'all';
      populateKelurahanFilterDropdown();
      if (kelSel) kelSel.value = k.name.toUpperCase();
      switchSectoralSubTab('detail');
      renderSectoralDetailsTable();
    });
    tbody.appendChild(tr);
  });
}

export function switchSectoralSubTab(tab) {
  activeSubTab = tab === 'kelurahan' || tab === 'ipb' ? tab : 'detail';
  document.querySelectorAll('[data-sectoral-tab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.sectoralTab === activeSubTab);
  });
  document.getElementById('sectoral-kpi-grid')?.classList.toggle('hidden', activeSubTab === 'ipb');
  document.getElementById('sectoral-panel-detail')?.classList.toggle('hidden', activeSubTab !== 'detail');
  document.getElementById('sectoral-panel-kelurahan')?.classList.toggle('hidden', activeSubTab !== 'kelurahan');
  document.getElementById('sectoral-panel-ipb')?.classList.toggle('hidden', activeSubTab !== 'ipb');
  if (activeSubTab === 'ipb') renderIpbView();
}

function visualizeBlankSpotsToThematic() {
  const catObjs = getObjectsForActiveCategory();
  const summary = computeSectoralSummary(catObjs, appState.db.ssk_data);
  const catLabel = getCategoryLabel(selectedCategoryId);
  const maxCount = Math.max(1, ...summary.byKelurahan.map((k) => k.count));

  const indKey = 'ind_blankspot';
  const scoresByKelId = {};
  summary.byKelurahan.forEach((k) => {
    // 0 units = Priority/Blank Spot 4 (Red); highest units = 1 (Blue)
    let score = 1;
    if (k.count === 0) score = 4;
    else if (k.count <= Math.max(1, Math.floor(maxCount * 0.35))) score = 3;
    else if (k.count <= Math.max(2, Math.floor(maxCount * 0.7))) score = 2;
    else score = 1;
    scoresByKelId[k.id] = { [indKey]: score };
  });

  createOrUpdateThematicTopicFromAggregate({
    id: `topic-blankspot-${selectedCategoryId || 'all'}`,
    title: `Kesenjangan Sebaran (Blank Spot): ${catLabel}`,
    indicators: [{ key: indKey, name: 'Tingkat Kebutuhan / Kesenjangan', weight: 100 }],
    scoresByKelId,
    year: String(new Date().getFullYear()),
  });

  showToast(`Peta Blank Spot "${catLabel}" dibuat! Merah = 0 unit.`, 'success');
  if (navigateCallback) navigateCallback('thematic');
}

/* Exports & Official Print */
async function handleExportXlsx() {
  const filtered = getFilteredObjects();
  const summary = computeSectoralSummary(filtered, appState.db.ssk_data);
  const catName = getCategoryLabel(selectedCategoryId);
  const slug = `sinergi_${catName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
  try {
    await exportSectoralXlsx(catName, filtered, summary, slug);
    showToast(`File Excel (.xlsx) 2 sheet "${catName}" diunduh.`, 'success');
  } catch (err) {
    showToast(err?.message || 'Gagal mengekspor Excel.', 'error');
  }
}

function handleExportCsv() {
  const filtered = getFilteredObjects();
  const summary = computeSectoralSummary(filtered, appState.db.ssk_data);
  const catName = getCategoryLabel(selectedCategoryId);
  const slug = `sinergi_${catName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
  exportSectoralCsv(filtered, summary.attributeKeys, slug);
  showToast(`File CSV "${catName}" diunduh.`, 'success');
}

function handleExportGeoJson() {
  const filtered = getFilteredObjects();
  const catName = getCategoryLabel(selectedCategoryId);
  const slug = `sinergi_${catName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
  exportSectoralGeoJSON(filtered, slug);
  showToast(`File GeoJSON "${catName}" diunduh.`, 'success');
}

function handlePrintSectoral() {
  const layout = document.getElementById('print-bapperida-layout');
  if (!layout) return;
  const filtered = getFilteredObjects();
  const summary = computeSectoralSummary(filtered, appState.db.ssk_data);
  const catName = getCategoryLabel(selectedCategoryId);
  layout.innerHTML = buildSectoralPrintHtml(catName, filtered, summary);
  window.print();
}

export function openSectoralImportForIpb(ipbCode = '', categoryId = '') {
  openSectoralImportModal();
  lockedImportCatForIpb = Boolean(categoryId);
  const catSel = document.getElementById('sectoral-import-cat');
  const ipbSel = document.getElementById('sectoral-import-ipb');
  if (catSel && categoryId && [...catSel.options].some((o) => o.value === categoryId)) {
    catSel.value = categoryId;
  }
  if (ipbSel && ipbCode && [...ipbSel.options].some((o) => o.value === ipbCode)) {
    ipbSel.value = ipbCode;
  }
}

/* Smart Import Modal Logic */
function openSectoralImportModal() {
  if (appState.currentUser.role === 'visitor') {
    switchRole('user');
    if (appState.currentUser.role === 'visitor') return;
    showToast('Beralih otomatis ke mode User untuk mengimpor data.', 'info');
  }
  lockedImportCatForIpb = false;
  detectedMapsScraperFormat = false;
  populateCategorySelects();
  rawImportHeaders = [];
  rawImportRows = [];
  pointPreviewRows = [];
  kelPreviewData = null;

  document.getElementById('sectoral-import-file').value = '';
  document.getElementById('sectoral-mapping-box')?.classList.add('hidden');
  document.getElementById('sectoral-preview-box')?.classList.add('hidden');
  document.getElementById('sec-geocode-bar')?.classList.add('hidden');
  document.getElementById('sectoral-import-footer')?.classList.add('hidden');
  document.getElementById('modal-sectoral-import')?.classList.remove('hidden');
  refreshIcons(document.getElementById('modal-sectoral-import'));
}

async function handleSectoralFilePicked(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const { headers, rows } = await parseTabularFile(file);
    if (!headers.length || !rows.length) {
      showToast('File kosong atau tidak memiliki baris data.', 'error');
      return;
    }
    rawImportHeaders = headers;
    rawImportRows = rows;

    const detected = detectColumnMapping(headers, rows);
    detectedMapsScraperFormat = Boolean(detected.isMapsScraperFormat);
    const catSel = document.getElementById('sectoral-import-cat');
    if (detectedMapsScraperFormat && !lockedImportCatForIpb && catSel) {
      catSel.value = 'auto';
    }
    populateMappingSelects(headers, detected);
    document.getElementById('sectoral-mapping-box')?.classList.remove('hidden');
    buildImportPreviewFromState();
  } catch (err) {
    showToast(err?.message || 'Gagal membaca file Excel/CSV.', 'error');
  }
}

function populateMappingSelects(headers, detected) {
  const fill = (id, selectedVal, allowEmpty = true) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = allowEmpty ? '<option value="">(Tidak Ada)</option>' : '';
    headers.forEach((h) => {
      const opt = document.createElement('option');
      opt.value = h;
      opt.textContent = h;
      el.appendChild(opt);
    });
    if (selectedVal && headers.includes(selectedVal)) el.value = selectedVal;
  };

  fill('sec-map-name', detected.nameCol, false);
  fill('sec-map-lat', detected.latCol);
  fill('sec-map-lng', detected.lngCol);
  fill('sec-map-gmaps', detected.gmapsCol);
  fill('sec-map-address', detected.addressCol);
  fill('sec-map-cat', detected.catCol);
  fill('sec-map-desc', detected.descCol);
  fill('sec-map-kel', detected.kelCol);
  fill('sec-map-kel-agg', detected.kelCol || headers[0], false);

  const metricBox = document.getElementById('sec-agg-metrics-list');
  if (metricBox) {
    metricBox.innerHTML = '';
    const excluded = new Set([detected.kelCol, 'Kecamatan', 'KECAMATAN', 'Keterangan', 'KETERANGAN']);
    headers.forEach((h) => {
      if (excluded.has(h)) return;
      const sampleNums = rawImportRows.slice(0, 10).filter((r) => {
        const s = String(r[h] ?? '').trim().replace(',', '.');
        return s !== '' && Number.isFinite(Number(s));
      }).length;
      const checked = sampleNums > 0;
      const lbl = document.createElement('label');
      lbl.className = 'poi-chip-check';
      lbl.innerHTML = `<input type="checkbox" class="sec-agg-metric-cb" value="${escapeHtml(h)}" ${checked ? 'checked' : ''} /> ${escapeHtml(h)}`;
      lbl.querySelector('input').addEventListener('change', buildImportPreviewFromState);
      metricBox.appendChild(lbl);
    });
  }
}

function renderPointPreviewTable() {
  const thead = document.getElementById('sec-preview-thead');
  const tbody = document.getElementById('sec-preview-tbody');
  const statsEl = document.getElementById('sec-preview-stats');
  const geocodeBar = document.getElementById('sec-geocode-bar');
  const geocodeStatus = document.getElementById('sec-geocode-status');
  if (!thead || !tbody) return;

  const validCnt = pointPreviewRows.filter((r) => r.status === 'valid').length;
  const outCnt = pointPreviewRows.filter((r) => r.status === 'outside').length;
  const dupCnt = pointPreviewRows.filter((r) => r.status === 'duplicate').length;
  const geoCnt = pointPreviewRows.filter((r) => r.status === 'needs_geocode' || r.estimatedCoord).length;
  const invCnt = pointPreviewRows.filter((r) => r.status === 'invalid').length;

  if (geocodeBar) {
    geocodeBar.classList.toggle('hidden', geoCnt === 0);
    if (geocodeStatus && geoCnt > 0) {
      geocodeStatus.textContent = `${geoCnt} baris belum memiliki koordinat GPS persis — klik Auto-Lacak untuk mencari koordinat Kota Tegal otomatis via OSM.`;
    }
  }

  if (statsEl) {
    statsEl.innerHTML = `
      ${detectedMapsScraperFormat ? '<span class="search-pill pill-sky">Format Google Maps Scraper terdeteksi</span>' : ''}
      <span class="search-pill pill-emerald">${validCnt} Valid Kota Tegal</span>
      ${outCnt ? `<span class="search-pill pill-sky">${outCnt} Luar Tegal</span>` : ''}
      ${dupCnt ? `<span class="search-pill pill-amber">${dupCnt} Duplikat (Skip Default)</span>` : ''}
      ${geoCnt ? `<span class="search-pill" style="background:rgba(56,189,248,0.18);color:#7dd3fc;">${geoCnt} Perlu Auto-Lacak</span>` : ''}
      ${invCnt ? `<span class="search-pill" style="background:rgba(244,63,94,0.2);color:#fb7185;">${invCnt} Invalid</span>` : ''}
    `;
  }

  thead.innerHTML = `
    <tr>
      <th style="width:32px;text-align:center;"><input type="checkbox" id="sec-import-select-all-inner" checked style="accent-color:var(--accent-sky);" /></th>
      <th>Nama</th>
      <th>Wilayah / Koordinat</th>
      <th>Atribut</th>
      <th>Status</th>
    </tr>
  `;

  thead.querySelector('#sec-import-select-all-inner')?.addEventListener('change', (e) => {
    tbody.querySelectorAll('.sec-import-row-cb:not(:disabled)').forEach((cb) => {
      const idx = parseInt(cb.dataset.rowIdx, 10);
      cb.checked = e.target.checked;
      if (pointPreviewRows[idx]) pointPreviewRows[idx].checked = e.target.checked;
    });
  });

  const isAutoCat = (document.getElementById('sectoral-import-cat')?.value || '') === 'auto';
  const catById = new Map((appState.db.categories || []).map((c) => [c.id, c]));

  tbody.innerHTML = '';
  pointPreviewRows.forEach((r, idx) => {
    const tr = document.createElement('tr');
    const attrSummary = Object.entries(r.attributes || {})
      .slice(0, 3)
      .map(([k, v]) => `${k}: ${v}`)
      .join(', ');
    const statusBadge =
      r.status === 'valid'
        ? `<span class="search-pill pill-emerald">${r.geocodeSource === 'osm_auto' ? 'Terlacak OSM' : 'Siap'}</span>`
        : r.status === 'outside'
          ? '<span class="search-pill pill-sky">Luar Tegal</span>'
          : r.status === 'duplicate'
            ? '<span class="search-pill pill-amber">Duplikat</span>'
            : r.status === 'needs_geocode'
              ? '<span class="search-pill" style="background:rgba(56,189,248,0.18);color:#7dd3fc;">Perlu Lacak</span>'
              : `<span class="search-pill" style="background:rgba(244,63,94,0.2);color:#fb7185;">${escapeHtml(r.reason)}</span>`;

    const coordInfo = Number.isFinite(r.lat) && Number.isFinite(r.lng)
      ? `<div style="font-size:10px;color:var(--ink-muted);">${r.lat.toFixed(5)}, ${r.lng.toFixed(5)}</div>`
      : '';
    const autoCatName = isAutoCat ? catById.get(r.category_id)?.name : '';
    const autoCatBadge = autoCatName
      ? `<div style="margin-top:2px;"><span class="search-pill pill-sky" style="font-size:9.5px;padding:1px 6px;">${escapeHtml(autoCatName)}</span></div>`
      : '';

    const disabledCb = r.status === 'invalid' || r.status === 'needs_geocode';
    tr.innerHTML = `
      <td style="text-align:center;"><input type="checkbox" class="sec-import-row-cb" data-row-idx="${idx}" ${r.checked ? 'checked' : ''} ${disabledCb ? 'disabled' : ''} style="accent-color:var(--accent-sky);" /></td>
      <td style="font-weight:700;color:var(--ink-primary);">${escapeHtml(r.name)}${autoCatBadge}</td>
      <td style="font-size:11px;">${escapeHtml(r.kelurahan_name)}${r.estimatedCoord ? ' <span style="color:#fbbf24;">(pusat kel.)</span>' : ''}${coordInfo}</td>
      <td style="font-size:11px;color:var(--ink-muted);">${escapeHtml(attrSummary || r.desc_text)}</td>
      <td>${statusBadge}</td>
    `;
    tr.querySelector('.sec-import-row-cb')?.addEventListener('change', (e) => {
      pointPreviewRows[idx].checked = e.target.checked;
    });
    tbody.appendChild(tr);
  });
}

async function handleRunAutoGeocode() {
  const btn = document.getElementById('btn-sectoral-auto-geocode');
  const statusEl = document.getElementById('sec-geocode-status');
  if (!pointPreviewRows.length) return;
  if (btn) btn.disabled = true;

  try {
    const res = await batchGeocodePreviewRows(
      pointPreviewRows,
      appState.db.ssk_data,
      appState.db.spatial_objects,
      ({ current, total, currentName }) => {
        if (statusEl) {
          statusEl.textContent = `Melacak (${current}/${total}): ${currentName}...`;
        }
      }
    );
    renderPointPreviewTable();
    showToast(
      `Auto-Lacak selesai: ${res.found} ditemukan di OSM, ${res.fallback} estimasi kelurahan, ${res.failed} gagal.`,
      res.found + res.fallback > 0 ? 'success' : 'error'
    );
  } finally {
    if (btn) btn.disabled = false;
  }
}

function buildImportPreviewFromState() {
  const ptsMappingWrap = document.getElementById('sec-mapping-points-wrap');
  const aggMappingWrap = document.getElementById('sec-mapping-agg-wrap');
  ptsMappingWrap?.classList.toggle('hidden', importMode !== 'points');
  aggMappingWrap?.classList.toggle('hidden', importMode !== 'kelurahan');

  const previewBox = document.getElementById('sectoral-preview-box');
  const thead = document.getElementById('sec-preview-thead');
  const tbody = document.getElementById('sec-preview-tbody');
  const statsEl = document.getElementById('sec-preview-stats');
  if (!previewBox || !thead || !tbody) return;

  if (importMode === 'points') {
    const mapping = {
      nameCol: document.getElementById('sec-map-name')?.value || '',
      latCol: document.getElementById('sec-map-lat')?.value || '',
      lngCol: document.getElementById('sec-map-lng')?.value || '',
      gmapsCol: document.getElementById('sec-map-gmaps')?.value || '',
      addressCol: document.getElementById('sec-map-address')?.value || '',
      catCol: document.getElementById('sec-map-cat')?.value || '',
      descCol: document.getElementById('sec-map-desc')?.value || '',
      kelCol: document.getElementById('sec-map-kel')?.value || '',
    };
    const targetCatId = document.getElementById('sectoral-import-cat')?.value || 'cat-fasum';

    pointPreviewRows = buildPointImportPreview(
      rawImportRows,
      mapping,
      targetCatId,
      appState.db.spatial_objects,
      appState.db.ssk_data
    );
    renderPointPreviewTable();
  } else {
    document.getElementById('sec-geocode-bar')?.classList.add('hidden');
    const kelCol = document.getElementById('sec-map-kel-agg')?.value || rawImportHeaders[0];
    const numericCols = [...document.querySelectorAll('.sec-agg-metric-cb:checked')].map((cb) => cb.value);
    kelPreviewData = buildKelurahanAggregatePreview(rawImportRows, kelCol, numericCols, appState.db.ssk_data);

    const matchedCnt = kelPreviewData.matched.filter((m) => m.matched).length;
    if (statsEl) {
      statsEl.innerHTML = `
        <span class="search-pill pill-emerald">${matchedCnt} Kelurahan Cocok</span>
        <span class="search-pill pill-sky">${numericCols.length} Kolom Indikator</span>
      `;
    }

    thead.innerHTML = `
      <tr>
        <th>Baris File</th>
        <th>Kelurahan Resmi Cocok</th>
        ${numericCols.map((c) => `<th style="text-align:right;">${escapeHtml(c)}</th>`).join('')}
      </tr>
    `;

    tbody.innerHTML = '';
    kelPreviewData.matched.forEach((m) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${escapeHtml(m.rawName)}</td>
        <td style="font-weight:700;color:${m.matched ? 'var(--accent-emerald)' : '#fb7185'};">${m.matched ? `${escapeHtml(m.kel.name)} (${escapeHtml(m.kel.kec)})` : 'Tidak cocok'}</td>
        ${numericCols.map((c) => `<td style="text-align:right;">${m.matched ? (m.values[c] ?? 0) : '-'}</td>`).join('')}
      `;
      tbody.appendChild(tr);
    });
  }

  previewBox.classList.remove('hidden');
  document.getElementById('sectoral-import-footer')?.classList.remove('hidden');
}

function executeSectoralImport() {
  if (importMode === 'points') {
    const selected = pointPreviewRows.filter(
      (r) => r.checked && r.status !== 'invalid' && r.status !== 'needs_geocode' && Number.isFinite(r.lat) && Number.isFinite(r.lng)
    );
    if (!selected.length) {
      showToast('Tidak ada baris berkoordinat valid yang dipilih untuk diimpor.', 'error');
      return;
    }

    const targetCatId = document.getElementById('sectoral-import-cat')?.value || 'cat-fasum';
    const ipbCode = document.getElementById('sectoral-import-ipb')?.value || '';
    const ipbInd = ipbCode ? (appState.db.ipb_indicators || []).find((i) => i.code === ipbCode) : null;
    const catById = new Map((appState.db.categories || []).map((c) => [c.id, c]));
    const fallbackCatId = targetCatId === 'auto' ? 'cat-fasum' : targetCatId;
    const items = selected.map((r) => {
      const resolvedCatId = targetCatId === 'auto' ? (r.category_id || fallbackCatId) : targetCatId;
      const cat = catById.get(resolvedCatId);
      return {
        name: r.name,
        type: 'point',
        category_id: resolvedCatId,
        color: cat?.color || '#38bdf8',
        geometry: [r.lat, r.lng],
        radius: null,
        desc_text: r.desc_text,
        ipb_code: ipbCode || undefined,
        opd: ipbInd?.opd || undefined,
        attributes: r.attributes || {},
        photo_url: '',
        ref_url: '',
      };
    });

    const imported = bulkImportSpatialObjects(items);
    const usedCatIds = new Set(items.map((it) => it.category_id));
    selectedCategoryId = targetCatId === 'auto' ? 'all' : targetCatId;
    document.getElementById('modal-sectoral-import')?.classList.add('hidden');
    document.getElementById('sectoral-import-footer')?.classList.add('hidden');
    renderSectoralAll();
    const targetSummary =
      targetCatId === 'auto'
        ? `<strong>${usedCatIds.size} kategori otomatis</strong>`
        : `kategori <strong>${escapeHtml(catById.get(targetCatId)?.name || 'Terpilih')}</strong>`;
    showAlertModal(
      'Impor Data Sektoral Berhasil',
      `Berhasil mengimpor <strong>${imported.length} data</strong> ke ${targetSummary}. Tabel rekap, 27 kelurahan, dan Peta GIS otomatis diperbarui.`,
      'success'
    );
    return;
  }

  if (!kelPreviewData || !kelPreviewData.indicators.length) {
    showToast('Pilih minimal 1 kolom angka indikator untuk rekap kelurahan.', 'error');
    return;
  }

  const title =
    (document.getElementById('sec-agg-topic-title')?.value || '').trim() ||
    `Rekap Impor ${getCategoryLabel(document.getElementById('sectoral-import-cat')?.value)} ${new Date().getFullYear()}`;

  createOrUpdateThematicTopicFromAggregate({
    id: `topic-agg-${Date.now()}`,
    title,
    indicators: kelPreviewData.indicators,
    scoresByKelId: kelPreviewData.scoresByKelId,
    year: String(new Date().getFullYear()),
  });

  document.getElementById('modal-sectoral-import')?.classList.add('hidden');
  document.getElementById('sectoral-import-footer')?.classList.add('hidden');
  showAlertModal(
    'Impor Rekap 27 Kelurahan Berhasil',
    `Matriks tematik <strong>"${escapeHtml(title)}"</strong> siap ditampilkan di Peta Tematik.`,
    'success',
    () => {
      if (navigateCallback) navigateCallback('thematic');
    }
  );
}
