import L from 'leaflet';
import {
  addKelurahan,
  addYearToActiveTopic,
  appState,
  createThematicTopic,
  deleteActiveTopic,
  deleteKelurahan,
  getActiveTopic,
  saveThematicScoresForActive,
  setActiveTopicYear,
  updateActiveTopicIndicators,
  updateKelurahanBoundariesFromGeoJSON,
} from '../services/dataService.js';
import {
  DEFAULT_KUMUH_CATEGORIES,
  UNFILLED_COLOR,
  computeNumericClasses,
  formatNumberId,
  getCategoryMeta,
  getColorForNumericValue,
  getNumericMetricValue,
  getTopicUnitLevel,
  getTopicValueMode,
  getUnitRecord,
  loadRtDataset,
  normalizeRtLookupKey,
} from '../services/rtBoundaryService.js';
import {
  TEGAL_CENTER,
  downloadFile,
  escapeHtml,
  escapeXML,
  getColorByScore,
  getObjectCentroid,
  getRiskLabel,
} from '../utils/helpers.js';
import { refreshIcons, showAlertModal, showToast } from '../ui/notifications.js';
import { createRainRadarController } from '../services/weatherService.js';

let thematicMap = null;
let thematicBaseTile = null;
let thematicRefTile = null;
let thematicTileMode = '';
let thematicLayers = {};
let thematicLabelGroup = null;
let thematicGisOverlayGroup = null;
let nonRtLayerGroup = null;
let rtCanvasRenderer = null;
let rtDataset = null;
let themRadarCtrl = null;
let hasFittedBounds = false;

let showThemLabels = false;
let showThemGisOverlay = false;
let themHandMode = false;
let shownRtLabelZoomHint = false;

let activeNumericMetric = '';
let lastNumericClasses = [];
let rtTablePage = 1;
const RT_PAGE_SIZE = 100;
let renderSeq = 0;

export function calculateCompositeScore(topic, kelurahanId) {
  const scores = topic.scores?.[kelurahanId] || {};
  const indicators = topic.indicators || [];
  if (!indicators.length) return 1.0;

  let weightedSum = 0;
  let totalWeight = 0;
  indicators.forEach((ind) => {
    const val = scores[ind.key] !== undefined ? Number(scores[ind.key]) : 1;
    const w = Number(ind.weight) > 0 ? Number(ind.weight) : 1;
    weightedSum += (Number.isFinite(val) ? val : 1) * w;
    totalWeight += w;
  });
  return totalWeight > 0 ? weightedSum / totalWeight : 1.0;
}

export function syncThematicBasemapTheme(theme = 'dark') {
  if (!thematicMap) return;
  const targetMode = theme === 'light' ? 'light' : 'dark';
  if (thematicTileMode === targetMode && thematicBaseTile) return;
  thematicTileMode = targetMode;

  if (thematicBaseTile) thematicMap.removeLayer(thematicBaseTile);
  if (thematicRefTile) thematicMap.removeLayer(thematicRefTile);

  const baseName = targetMode === 'light' ? 'World_Light_Gray_Base' : 'World_Dark_Gray_Base';
  const refName = targetMode === 'light' ? 'World_Light_Gray_Reference' : 'World_Dark_Gray_Reference';

  thematicBaseTile = L.tileLayer(
    `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${baseName}/MapServer/tile/{z}/{y}/{x}`,
    { attribution: `Esri ${targetMode === 'light' ? 'Light' : 'Dark'} Gray` }
  ).addTo(thematicMap);
  thematicRefTile = L.tileLayer(
    `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${refName}/MapServer/tile/{z}/{y}/{x}`,
    { attribution: 'Esri Labels' }
  ).addTo(thematicMap);

  thematicBaseTile.bringToBack();
}

export function initThematicView() {
  renderTopicSelector();
  const activeTheme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  if (thematicMap) {
    syncThematicBasemapTheme(activeTheme);
    setTimeout(() => thematicMap.invalidateSize(), 120);
    renderThematicAll();
    return;
  }

  thematicMap = L.map('thematic-map', { zoomControl: false, attributionControl: false }).setView(
    TEGAL_CENTER,
    13
  );
  syncThematicBasemapTheme(activeTheme);

  rtCanvasRenderer = L.canvas({ padding: 0.25 });
  nonRtLayerGroup = L.layerGroup().addTo(thematicMap);
  thematicLabelGroup = L.layerGroup();
  thematicGisOverlayGroup = L.layerGroup();
  themRadarCtrl = createRainRadarController(thematicMap, updateThemRadarBar);

  const zoomCtrl = L.control({ position: 'bottomright' });
  zoomCtrl.onAdd = () => {
    const div = L.DomUtil.create('div', 'map-zoom-stack');
    div.style.position = 'static';
    div.style.margin = '0 10px 10px 0';
    div.innerHTML = `
      <button type="button" id="btn-them-zin" title="Perbesar"><i data-lucide="plus" class="icon-sm"></i></button>
      <button type="button" id="btn-them-zout" title="Perkecil" style="border-top:1px solid var(--line-subtle);"><i data-lucide="minus" class="icon-sm"></i></button>
    `;
    div.querySelector('#btn-them-zin').addEventListener('click', () => thematicMap.zoomIn());
    div.querySelector('#btn-them-zout').addEventListener('click', () => thematicMap.zoomOut());
    setTimeout(() => refreshIcons(div), 0);
    return div;
  };
  zoomCtrl.addTo(thematicMap);

  thematicMap.on('dragstart', () => {
    thematicMap?.getContainer()?.classList.add('is-panning');
  });
  thematicMap.on('dragend', () => {
    thematicMap?.getContainer()?.classList.remove('is-panning');
  });
  thematicMap.on('moveend zoomend', () => {
    if (showThemLabels && getTopicUnitLevel(getActiveTopic()) === 'rt') {
      renderThematicLabels();
    }
  });

  renderThematicAll();
}

function setThematicHandMode(active, { silent = false } = {}) {
  themHandMode = Boolean(active);
  const container = thematicMap?.getContainer?.();
  const btn = document.getElementById('btn-toggle-them-hand');

  thematicMap?.dragging?.enable?.();
  thematicMap?.touchZoom?.enable?.();
  thematicMap?.scrollWheelZoom?.enable?.();

  if (themHandMode) {
    thematicMap?.closePopup?.();
    container?.classList.add('map-hand-pan-active');
    if (btn) {
      btn.classList.add('active');
      btn.setAttribute('aria-pressed', 'true');
    }
    if (!silent) {
      showToast('Mode Hand Tool aktif — seret peta tematik dengan bebas.', 'info');
    }
  } else {
    container?.classList.remove('map-hand-pan-active', 'is-panning');
    if (btn) {
      btn.classList.remove('active');
      btn.setAttribute('aria-pressed', 'false');
    }
  }
}

export function bindThematicViewEvents() {
  document.getElementById('thematic-topic-selector')?.addEventListener('change', (e) => {
    appState.activeTopicId = e.target.value;
    rtTablePage = 1;
    activeNumericMetric = '';
    const topic = getActiveTopic();
    showToast(`Memuat matriks: ${topic.title}`, 'info');
    renderThematicAll();
  });

  document.getElementById('thematic-year-selector')?.addEventListener('change', (e) => {
    rtTablePage = 1;
    setActiveTopicYear(e.target.value);
    showToast(`Menampilkan data tahun ${e.target.value}`, 'info');
  });

  document.getElementById('btn-add-year')?.addEventListener('click', handleAddYear);

  document.getElementById('thematic-filter-kec')?.addEventListener('change', () => {
    const kelEl = document.getElementById('thematic-filter-kel');
    const rwEl = document.getElementById('thematic-filter-rw');
    if (kelEl) kelEl.value = 'all';
    if (rwEl) rwEl.value = 'all';
    rtTablePage = 1;
    renderThematicAll();
  });
  document.getElementById('thematic-filter-kel')?.addEventListener('change', () => {
    const rwEl = document.getElementById('thematic-filter-rw');
    if (rwEl) rwEl.value = 'all';
    rtTablePage = 1;
    renderThematicAll();
  });
  document.getElementById('thematic-filter-rw')?.addEventListener('change', () => {
    rtTablePage = 1;
    renderThematicAll();
  });
  document.getElementById('thematic-metric-selector')?.addEventListener('change', (e) => {
    activeNumericMetric = e.target.value;
    rtTablePage = 1;
    renderThematicAll();
  });
  document.getElementById('thematic-search-kel')?.addEventListener('input', () => {
    rtTablePage = 1;
    renderThematicAll();
  });
  document.getElementById('thematic-sort-mode')?.addEventListener('change', () => {
    rtTablePage = 1;
    renderThematicTable();
  });

  document.getElementById('btn-thematic-prev-page')?.addEventListener('click', () => {
    if (rtTablePage > 1) {
      rtTablePage -= 1;
      renderThematicTable();
    }
  });
  document.getElementById('btn-thematic-next-page')?.addEventListener('click', () => {
    rtTablePage += 1;
    renderThematicTable();
  });

  document.getElementById('btn-toggle-them-hand')?.addEventListener('click', () => {
    setThematicHandMode(!themHandMode);
  });

  document.getElementById('btn-toggle-them-labels')?.addEventListener('click', (e) => {
    showThemLabels = !showThemLabels;
    e.currentTarget.classList.toggle('active', showThemLabels);
    shownRtLabelZoomHint = false;
    renderThematicLabels();
  });

  document.getElementById('btn-toggle-them-gis-overlay')?.addEventListener('click', (e) => {
    showThemGisOverlay = !showThemGisOverlay;
    e.currentTarget.classList.toggle('active', showThemGisOverlay);
    renderThematicGisOverlay();
  });

  document.getElementById('btn-toggle-them-radar')?.addEventListener('click', () => {
    toggleThematicRadar(!themRadarCtrl?.isEnabled());
  });
  document.getElementById('them-radar-play')?.addEventListener('click', () => themRadarCtrl?.togglePlay());
  document.getElementById('them-radar-slider')?.addEventListener('input', (e) => {
    themRadarCtrl?.stopPlay();
    themRadarCtrl?.setFrame(parseInt(e.target.value, 10) || 0);
  });
  document.getElementById('them-radar-close')?.addEventListener('click', () => toggleThematicRadar(false));

  document.querySelectorAll('[data-layout]').forEach((btn) => {
    btn.addEventListener('click', () => setThematicLayout(btn.dataset.layout));
  });

  document.getElementById('btn-save-thematic')?.addEventListener('click', handleSaveScores);
  document.getElementById('btn-print-thematic')?.addEventListener('click', triggerPrintThematic);
  document.getElementById('btn-export-thematic')?.addEventListener('click', () => {
    const fmt = document.getElementById('thematic-export-format')?.value || 'excel';
    exportThematicMatrix(getActiveTopic(), fmt);
  });

  document.getElementById('btn-download-thematic-template')?.addEventListener('click', downloadThematicTemplateXlsx);
  document.getElementById('btn-import-thematic-data')?.addEventListener('click', () => {
    document.getElementById('thematic-import-file-input')?.click();
  });
  document.getElementById('thematic-import-file-input')?.addEventListener('change', handleThematicBulkImport);

  // Admin Matrix modals
  document.getElementById('btn-add-matrix')?.addEventListener('click', openAddMatrixModal);
  document.getElementById('form-matrix-value-mode')?.addEventListener('change', syncCreateMatrixModeUI);
  document.getElementById('btn-add-create-ind')?.addEventListener('click', () => addCreateIndicatorField('', 30));
  document.getElementById('form-add-matrix')?.addEventListener('submit', handleCreateMatrix);

  document.getElementById('btn-edit-indicators')?.addEventListener('click', openEditIndicatorsModal);
  document.getElementById('btn-add-edit-ind')?.addEventListener('click', () => addEditIndicatorField('', '', 30));
  document.getElementById('form-edit-indicators')?.addEventListener('submit', handleSaveEditedIndicators);

  document.getElementById('btn-delete-matrix')?.addEventListener('click', handleDeleteMatrix);

  document.getElementById('btn-manage-kelurahan')?.addEventListener('click', openManageKelurahanModal);
  document.getElementById('form-add-kelurahan')?.addEventListener('submit', handleAddKelurahan);
  document.getElementById('geojson-boundary-input')?.addEventListener('change', handleBoundaryImport);
}

function getAllUnitsForTopic(topic) {
  if (getTopicUnitLevel(topic) === 'rt') {
    return rtDataset?.rts || [];
  }
  return appState.db.ssk_data || [];
}

function getMetricLabel(topic, metricKey) {
  if (metricKey === '__density') {
    return `Kepadatan (${topic.unitLabel || 'Jiwa'}/Ha)`;
  }
  const ind = (topic.indicators || []).find((i) => i.key === metricKey) || topic.indicators?.[0];
  if (!ind) return 'Nilai';
  return ind.unit ? `${ind.name} (${ind.unit})` : ind.name;
}

function syncCreateMatrixModeUI() {
  const mode = document.getElementById('form-matrix-value-mode')?.value || 'index_1_4';
  const numOpts = document.getElementById('create-matrix-numeric-opts');
  const indWrap = document.getElementById('create-matrix-indicators-wrap');
  const heading = document.getElementById('create-matrix-ind-heading');
  const addBtn = document.getElementById('btn-add-create-ind');

  if (numOpts) numOpts.classList.toggle('hidden', mode !== 'numeric');
  if (indWrap) indWrap.classList.toggle('hidden', mode === 'category');
  if (heading) {
    heading.textContent = mode === 'numeric' ? 'Daftar Kolom Data & Satuan' : 'Daftar Indikator & Bobot (%)';
  }
  if (addBtn) addBtn.classList.toggle('hidden', mode === 'category');

  const container = document.getElementById('create-matrix-indicators-container');
  if (container && mode !== 'category') {
    container.querySelectorAll('.create-ind-weight').forEach((inp) => {
      inp.placeholder = mode === 'numeric' ? 'Satuan' : 'Bobot %';
      if (mode === 'numeric') {
        inp.type = 'text';
        inp.value = inp.dataset.unitDefault || document.getElementById('form-matrix-unit-label')?.value || 'Jiwa';
      } else {
        inp.type = 'number';
        inp.min = '1';
        inp.max = '100';
        if (!Number(inp.value)) inp.value = '30';
      }
    });
  }
}

function syncRtFilterControls(topic) {
  const unitLevel = getTopicUnitLevel(topic);
  const valueMode = getTopicValueMode(topic);
  const isRt = unitLevel === 'rt';
  const isNumeric = valueMode === 'numeric';

  const rtFiltersWrap = document.getElementById('thematic-rt-filters');
  const kelSel = document.getElementById('thematic-filter-kel');
  const rwSel = document.getElementById('thematic-filter-rw');
  const metricSel = document.getElementById('thematic-metric-selector');
  const searchEl = document.getElementById('thematic-search-kel');
  const sortEl = document.getElementById('thematic-sort-mode');

  if (rtFiltersWrap) rtFiltersWrap.classList.toggle('hidden', !isRt && !isNumeric);
  if (kelSel) kelSel.classList.toggle('hidden', !isRt);
  if (rwSel) rwSel.classList.toggle('hidden', !isRt);
  if (metricSel) metricSel.classList.toggle('hidden', !isNumeric);

  if (searchEl) {
    searchEl.placeholder = isRt ? 'Cari RT / RW / kelurahan...' : 'Cari kelurahan...';
  }
  if (sortEl) {
    const optDesc = sortEl.querySelector('option[value="score-desc"]');
    const optAsc = sortEl.querySelector('option[value="score-asc"]');
    if (optDesc && optAsc) {
      if (isNumeric) {
        optDesc.textContent = 'Nilai Tertinggi';
        optAsc.textContent = 'Nilai Terendah';
      } else if (valueMode === 'category') {
        optDesc.textContent = 'Status Terberat';
        optAsc.textContent = 'Status Paling Aman';
      } else {
        optDesc.textContent = 'Risiko Tertinggi';
        optAsc.textContent = 'Risiko Terendah';
      }
    }
  }

  const labelBtn = document.getElementById('btn-toggle-them-labels');
  if (labelBtn) {
    labelBtn.innerHTML = `<i data-lucide="tag" class="icon-xs"></i> ${isRt ? 'Label RT' : 'Label Kelurahan'}`;
    refreshIcons(labelBtn);
  }

  if (isRt && rtDataset && kelSel && rwSel) {
    const kecFilter = document.getElementById('thematic-filter-kec')?.value || 'all';
    const availKels =
      kecFilter !== 'all'
        ? rtDataset.kelsByKec[kecFilter] || []
        : [...new Set(rtDataset.rts.map((r) => r.kel))].sort();
    const prevKel = kelSel.value || 'all';
    kelSel.innerHTML = '<option value="all">Semua Kelurahan</option>';
    availKels.forEach((k) => {
      const opt = document.createElement('option');
      opt.value = k;
      opt.textContent = k;
      kelSel.appendChild(opt);
    });
    kelSel.value = availKels.includes(prevKel) ? prevKel : 'all';

    const chosenKel = kelSel.value;
    const availRws =
      chosenKel !== 'all'
        ? rtDataset.rwsByKel[chosenKel] || []
        : [...new Set(rtDataset.rts.filter((r) => availKels.includes(r.kel)).map((r) => r.rw))].sort();
    const prevRw = rwSel.value || 'all';
    rwSel.innerHTML = '<option value="all">Semua RW</option>';
    availRws.forEach((rw) => {
      const opt = document.createElement('option');
      opt.value = rw;
      opt.textContent = rw;
      rwSel.appendChild(opt);
    });
    rwSel.value = availRws.includes(prevRw) ? prevRw : 'all';
  }

  if (isNumeric && metricSel) {
    const inds = topic.indicators || [];
    const options = inds.map((ind) => ({
      value: ind.key,
      label: ind.unit ? `${ind.name} (${ind.unit})` : ind.name,
    }));
    if (topic.allowDensity) {
      options.push({
        value: '__density',
        label: `Kepadatan (${topic.unitLabel || 'Jiwa'}/Ha)`,
      });
    }
    const validKeys = options.map((o) => o.value);
    if (!activeNumericMetric || !validKeys.includes(activeNumericMetric)) {
      activeNumericMetric = topic.primaryMetric && validKeys.includes(topic.primaryMetric)
        ? topic.primaryMetric
        : validKeys[0] || '';
    }
    metricSel.innerHTML = '';
    options.forEach((o) => {
      const opt = document.createElement('option');
      opt.value = o.value;
      opt.textContent = o.label;
      if (o.value === activeNumericMetric) opt.selected = true;
      metricSel.appendChild(opt);
    });
  }
}

export async function renderThematicAll() {
  const mySeq = ++renderSeq;
  renderTopicSelector();
  renderYearSelector();

  const topic = getActiveTopic();
  if (getTopicUnitLevel(topic) === 'rt' && !rtDataset) {
    rtDataset = await loadRtDataset();
    if (mySeq !== renderSeq) return;
  }

  syncRtFilterControls(topic);
  renderThematicPolygons();
  renderThematicLegend();
  renderThematicLabels();
  renderThematicGisOverlay();
  renderThematicTable();
  updateThematicStats();
}

export function renderTopicSelector() {
  const selector = document.getElementById('thematic-topic-selector');
  if (!selector) return;

  const active = getActiveTopic();
  selector.innerHTML = '';
  appState.db.thematic_topics.forEach((topic) => {
    const opt = document.createElement('option');
    opt.value = topic.id;
    const lvl = getTopicUnitLevel(topic) === 'rt' ? 'RT' : 'Kel';
    const mode = getTopicValueMode(topic);
    const modeTag = mode === 'numeric' ? 'Angka' : mode === 'category' ? 'Kategori' : 'Skor 1–4';
    opt.textContent = `[${lvl} · ${modeTag}] ${topic.title}`;
    if (topic.id === active.id) opt.selected = true;
    selector.appendChild(opt);
  });

  const adminActions = document.getElementById('thematic-admin-actions');
  if (adminActions) {
    adminActions.classList.toggle('hidden', appState.currentUser.role !== 'admin');
  }
}

function renderYearSelector() {
  const sel = document.getElementById('thematic-year-selector');
  if (!sel) return;
  const topic = getActiveTopic();
  const years = Array.isArray(topic.years) && topic.years.length ? topic.years : ['2026'];
  sel.innerHTML = '';
  years.forEach((yr) => {
    const opt = document.createElement('option');
    opt.value = yr;
    opt.textContent = yr;
    if (yr === topic.activeYear) opt.selected = true;
    sel.appendChild(opt);
  });
}

function handleAddYear() {
  const topic = getActiveTopic();
  const maxYear = Math.max(
    new Date().getFullYear(),
    ...(topic.years || ['2026']).map((y) => parseInt(y, 10) || 2026)
  );
  const nextYear = String(maxYear + 1);
  addYearToActiveTopic(nextYear);
  showToast(`Snapshot tahun ${nextYear} ditambahkan untuk matriks ini.`, 'success');
}

function getCategoryRank(topic, item) {
  const rec = getUnitRecord(topic, item);
  const list = topic.categories || DEFAULT_KUMUH_CATEGORIES;
  const idx = list.findIndex((c) => c.key === rec.status);
  return idx >= 0 ? idx : -1;
}

function getFilteredUnitItems(topic = getActiveTopic()) {
  const kecFilter = document.getElementById('thematic-filter-kec')?.value || 'all';
  const kelFilter = document.getElementById('thematic-filter-kel')?.value || 'all';
  const rwFilter = document.getElementById('thematic-filter-rw')?.value || 'all';
  const search = (document.getElementById('thematic-search-kel')?.value || '').toLowerCase().trim();
  const sortMode = document.getElementById('thematic-sort-mode')?.value || 'default';
  const isRt = getTopicUnitLevel(topic) === 'rt';
  const valueMode = getTopicValueMode(topic);

  let list = [...getAllUnitsForTopic(topic)];
  if (kecFilter !== 'all') {
    list = list.filter((u) => (u.kec || '').toUpperCase() === kecFilter);
  }
  if (isRt && kelFilter !== 'all') {
    list = list.filter((u) => (u.kel || '').toUpperCase() === kelFilter);
  }
  if (isRt && rwFilter !== 'all') {
    list = list.filter((u) => (u.rw || '').toUpperCase() === rwFilter);
  }
  if (search) {
    list = list.filter((u) => {
      if (isRt) {
        return (
          `${u.rt} ${u.rw} ${u.kel} ${u.kec} ${u.id}`.toLowerCase().includes(search) ||
          `${u.rt}-${u.rw}`.toLowerCase().includes(search)
        );
      }
      return (u.name || '').toLowerCase().includes(search) || (u.kec || '').toLowerCase().includes(search);
    });
  }

  if (sortMode === 'score-desc' || sortMode === 'score-asc') {
    const dir = sortMode === 'score-desc' ? -1 : 1;
    if (valueMode === 'index_1_4') {
      list.sort((a, b) => (calculateCompositeScore(topic, a.id) - calculateCompositeScore(topic, b.id)) * dir);
    } else if (valueMode === 'numeric') {
      list.sort((a, b) => {
        const va = getNumericMetricValue(topic, a, activeNumericMetric);
        const vb = getNumericMetricValue(topic, b, activeNumericMetric);
        if (va === null && vb === null) return 0;
        if (va === null) return 1;
        if (vb === null) return -1;
        return (va - vb) * dir;
      });
    } else {
      list.sort((a, b) => (getCategoryRank(topic, a) - getCategoryRank(topic, b)) * dir);
    }
  }
  return list;
}

function getUnitGeometry(item, isRt) {
  return isRt ? item.g : item.geometry;
}

function getUnitFillColor(topic, item, numericClasses = []) {
  const mode = getTopicValueMode(topic);
  if (mode === 'index_1_4') {
    return getColorByScore(calculateCompositeScore(topic, item.id));
  }
  if (mode === 'numeric') {
    const val = getNumericMetricValue(topic, item, activeNumericMetric);
    return getColorForNumericValue(val, numericClasses);
  }
  const rec = getUnitRecord(topic, item);
  return getCategoryMeta(topic, rec.status).color;
}

function buildUnitTooltipHtml(topic, item, isRt) {
  const mode = getTopicValueMode(topic);
  const title = isRt
    ? `${escapeHtml(item.rt)} / ${escapeHtml(item.rw)} · Kel. ${escapeHtml(item.kel)}`
    : `Kel. ${escapeHtml(item.name)}`;
  const sub = isRt
    ? `Kec. ${escapeHtml(item.kec)} · Luas ${formatNumberId(item.luas_ha, 2)} Ha`
    : `Kec. ${escapeHtml(item.kec)}`;

  let body = '';
  if (mode === 'index_1_4') {
    const score = calculateCompositeScore(topic, item.id);
    const lines = topic.indicators
      .map((i) => `${escapeHtml(i.name)}: <b>${topic.scores?.[item.id]?.[i.key] ?? 1}</b>`)
      .join('<br>');
    body = `${lines}<div style="margin-top:4px;font-weight:800;">Skor Akhir: ${score.toFixed(2)} (${getRiskLabel(score)})</div>`;
  } else if (mode === 'numeric') {
    const dec = activeNumericMetric === '__density' ? 1 : 0;
    const inds = topic.indicators || [];
    const lines = inds
      .map((ind) => {
        const v = getNumericMetricValue(topic, item, ind.key);
        const unit = ind.unit || topic.unitLabel || '';
        return `${escapeHtml(ind.name)}: <b>${v === null ? 'Belum Diisi' : `${formatNumberId(v, 0)} ${escapeHtml(unit)}`}</b>`;
      })
      .join('<br>');
    const dens = topic.allowDensity ? getNumericMetricValue(topic, item, '__density') : null;
    const densLine =
      topic.allowDensity && isRt
        ? `<br>Kepadatan: <b>${dens === null ? '—' : `${formatNumberId(dens, 1)} ${escapeHtml(topic.unitLabel || 'Jiwa')}/Ha`}</b>`
        : '';
    const metricVal = getNumericMetricValue(topic, item, activeNumericMetric);
    const activeLabel = getMetricLabel(topic, activeNumericMetric);
    body = `${lines}${densLine}<div style="margin-top:4px;font-weight:800;">${escapeHtml(activeLabel)}: ${metricVal === null ? 'Belum Diisi' : formatNumberId(metricVal, dec)}</div>`;
  } else {
    const rec = getUnitRecord(topic, item);
    const meta = getCategoryMeta(topic, rec.status);
    const skText =
      topic.sourceDefault === 'rt_kumuh_csv'
        ? `<br>Lokasi SK Kumuh: <b>${rec.lokasi_sk ? 'Ya (SK Walikota)' : 'Tidak'}</b>`
        : '';
    body = `Status: <strong style="color:${meta.color};">${escapeHtml(meta.label)}</strong>${skText}`;
  }

  return `<div style="font-size:12px;"><strong>${title}</strong><br><span style="color:#94a3b8;">${sub}</span><hr style="border-color:rgba(255,255,255,0.1);margin:4px 0;">${body}</div>`;
}

function focusRowInTable(topic, unitId, filteredList) {
  const idx = filteredList.findIndex((x) => x.id === unitId);
  if (idx >= 0 && getTopicUnitLevel(topic) === 'rt') {
    const targetPage = Math.floor(idx / RT_PAGE_SIZE) + 1;
    if (rtTablePage !== targetPage) {
      rtTablePage = targetPage;
      renderThematicTable();
    }
  }
  const tr = document.getElementById(`ssk-row-${unitId}`);
  if (tr) {
    document.querySelectorAll('#thematic-table-body tr').forEach((r) => r.classList.remove('highlight-row'));
    tr.scrollIntoView({ behavior: 'smooth', block: 'center' });
    tr.classList.add('highlight-row');
    setTimeout(() => tr.classList.remove('highlight-row'), 1800);
  }
}

function renderThematicPolygons() {
  if (!thematicMap) return;
  Object.values(thematicLayers).forEach((l) => thematicMap.removeLayer(l));
  thematicLayers = {};
  nonRtLayerGroup?.clearLayers();

  const topic = getActiveTopic();
  const isRt = getTopicUnitLevel(topic) === 'rt';
  const valueMode = getTopicValueMode(topic);
  const items = getFilteredUnitItems(topic);

  // Render 19 passive Sawah/Tambak/Tanah Kosong zones when RT mode is active
  if (isRt && rtDataset && nonRtLayerGroup) {
    const kecFilter = document.getElementById('thematic-filter-kec')?.value || 'all';
    const kelFilter = document.getElementById('thematic-filter-kel')?.value || 'all';
    rtDataset.nonRtZones.forEach((zone) => {
      if (kecFilter !== 'all' && zone.kec !== kecFilter) return;
      if (kelFilter !== 'all' && zone.kel !== kelFilter) return;
      if (!Array.isArray(zone.g) || zone.g.length < 3) return;
      const zPoly = L.polygon(zone.g, {
        renderer: rtCanvasRenderer,
        color: '#64748b',
        weight: 0.7,
        dashArray: '3 3',
        fillColor: '#1e293b',
        fillOpacity: 0.35,
      });
      zPoly.bindTooltip(
        `<div style="font-size:11.5px;"><strong>Zona Non-Permukiman: ${escapeHtml(zone.label)}</strong><br>Kel. ${escapeHtml(zone.kel)}, Kec. ${escapeHtml(zone.kec)}<br>Luas: ${formatNumberId(zone.luas_ha, 2)} Ha</div>`,
        { sticky: true }
      );
      zPoly.addTo(nonRtLayerGroup);
    });
  }

  let numericClasses = [];
  if (valueMode === 'numeric') {
    const allUnits = getAllUnitsForTopic(topic);
    const dec = activeNumericMetric === '__density' ? 1 : 0;
    const allVals = allUnits
      .map((u) => getNumericMetricValue(topic, u, activeNumericMetric))
      .filter((v) => v !== null);
    numericClasses = computeNumericClasses(allVals, dec);
  }
  lastNumericClasses = numericClasses;

  const groupBounds = L.latLngBounds();

  items.forEach((item) => {
    const geom = getUnitGeometry(item, isRt);
    if (!Array.isArray(geom) || geom.length < 3) return;
    const color = getUnitFillColor(topic, item, numericClasses);
    const isUnfilled = color === UNFILLED_COLOR;

    const poly = L.polygon(geom, {
      ...(isRt ? { renderer: rtCanvasRenderer } : {}),
      color: isRt ? '#0f172a' : '#0f172a',
      weight: isRt ? 0.85 : 1.5,
      fillColor: color,
      fillOpacity: isUnfilled ? 0.36 : isRt ? 0.72 : 0.68,
    });

    poly.bindTooltip(buildUnitTooltipHtml(topic, item, isRt), { sticky: true });

    poly.on('mouseover', () => {
      if (themHandMode) return;
      poly.setStyle({ weight: isRt ? 2 : 3, color: '#ffffff', fillOpacity: 0.85 });
    });
    poly.on('mouseout', () => {
      if (themHandMode) return;
      const latestColor = getUnitFillColor(topic, item, lastNumericClasses);
      poly.setStyle({
        weight: isRt ? 0.85 : 1.5,
        color: '#0f172a',
        fillColor: latestColor,
        fillOpacity: latestColor === UNFILLED_COLOR ? 0.36 : isRt ? 0.72 : 0.68,
      });
    });
    poly.on('click', () => {
      if (themHandMode) return;
      focusRowInTable(topic, item.id, items);
    });

    poly.addTo(thematicMap);
    thematicLayers[item.id] = poly;
    if (poly.getBounds().isValid()) groupBounds.extend(poly.getBounds());
  });

  if (!hasFittedBounds && groupBounds.isValid()) {
    thematicMap.fitBounds(groupBounds, { padding: [24, 24] });
    hasFittedBounds = true;
  }
}

function renderThematicLegend() {
  const titleEl = document.getElementById('thematic-legend-title');
  const itemsEl = document.getElementById('thematic-legend-items');
  if (!titleEl || !itemsEl) return;

  const topic = getActiveTopic();
  const mode = getTopicValueMode(topic);

  if (mode === 'index_1_4') {
    titleEl.textContent = 'Tingkat Risiko Spasial';
    itemsEl.innerHTML = `
      <div style="display:flex;align-items:center;gap:8px;"><span style="width:12px;height:12px;border-radius:3px;background:#ef4444;"></span> 4 - Sangat Tinggi</div>
      <div style="display:flex;align-items:center;gap:8px;"><span style="width:12px;height:12px;border-radius:3px;background:#eab308;"></span> 3 - Tinggi</div>
      <div style="display:flex;align-items:center;gap:8px;"><span style="width:12px;height:12px;border-radius:3px;background:#22c55e;"></span> 2 - Rendah</div>
      <div style="display:flex;align-items:center;gap:8px;"><span style="width:12px;height:12px;border-radius:3px;background:#0ea5e9;"></span> 1 - Sangat Rendah</div>
    `;
    return;
  }

  if (mode === 'numeric') {
    titleEl.textContent = getMetricLabel(topic, activeNumericMetric);
    if (!lastNumericClasses.length) {
      itemsEl.innerHTML = `
        <div style="display:flex;align-items:center;gap:8px;"><span style="width:12px;height:12px;border-radius:3px;background:${UNFILLED_COLOR};"></span> Belum Diisi (0 terisi)</div>
        <div style="font-size:10px;color:var(--ink-muted);max-width:175px;line-height:1.35;">Admin dapat mengunduh Template Excel lalu impor data penduduk/angka massal.</div>
      `;
      return;
    }
    const rowsHtml = [...lastNumericClasses]
      .reverse()
      .map(
        (cls) => `<div style="display:flex;align-items:center;gap:8px;"><span style="width:12px;height:12px;border-radius:3px;background:${cls.color};flex-shrink:0;"></span> ${escapeHtml(cls.label)}</div>`
      )
      .join('');
    itemsEl.innerHTML = `
      ${rowsHtml}
      <div style="display:flex;align-items:center;gap:8px;"><span style="width:12px;height:12px;border-radius:3px;background:${UNFILLED_COLOR};flex-shrink:0;"></span> Belum Diisi</div>
    `;
    return;
  }

  titleEl.textContent = topic.title;
  const cats = topic.categories || DEFAULT_KUMUH_CATEGORIES;
  itemsEl.innerHTML = cats
    .map(
      (c) => `<div style="display:flex;align-items:center;gap:8px;"><span style="width:12px;height:12px;border-radius:3px;background:${c.color};flex-shrink:0;"></span> ${escapeHtml(c.label)}</div>`
    )
    .join('');
}

function renderThematicLabels() {
  if (!thematicMap || !thematicLabelGroup) return;
  thematicLabelGroup.clearLayers();

  if (!showThemLabels) {
    if (thematicMap.hasLayer(thematicLabelGroup)) thematicMap.removeLayer(thematicLabelGroup);
    return;
  }

  const topic = getActiveTopic();
  const isRt = getTopicUnitLevel(topic) === 'rt';

  if (isRt) {
    if (!rtDataset) return;
    if (thematicMap.getZoom() < 15) {
      if (thematicMap.hasLayer(thematicLabelGroup)) thematicMap.removeLayer(thematicLabelGroup);
      if (!shownRtLabelZoomHint) {
        shownRtLabelZoomHint = true;
        showToast('Perbesar peta (zoom ≥ 15) untuk menampilkan label nomor RT/RW.', 'info');
      }
      return;
    }
    if (!thematicMap.hasLayer(thematicLabelGroup)) thematicLabelGroup.addTo(thematicMap);
    const bounds = thematicMap.getBounds();
    const items = getFilteredUnitItems(topic);
    let count = 0;
    for (const rt of items) {
      if (!rt.c || !bounds.contains(rt.c)) continue;
      L.marker(rt.c, {
        interactive: false,
        icon: L.divIcon({
          className: 'them-kel-label',
          html: `<span style="white-space:nowrap;font-size:8px;font-weight:800;color:#ffffff;text-shadow:0 1px 4px #000,0 0 8px #000;pointer-events:none;">${escapeHtml(rt.rt)}/${escapeHtml(rt.rw)}</span>`,
        }),
      }).addTo(thematicLabelGroup);
      count += 1;
      if (count >= 220) break;
    }
    return;
  }

  if (!thematicMap.hasLayer(thematicLabelGroup)) thematicLabelGroup.addTo(thematicMap);
  appState.db.ssk_data.forEach((item) => {
    const center = getObjectCentroid('polygon', item.geometry);
    if (!center) return;
    L.marker(center, {
      interactive: false,
      icon: L.divIcon({
        className: 'them-kel-label',
        html: `<span style="white-space:nowrap;font-size:8.5px;font-weight:800;color:#ffffff;text-shadow:0 1px 4px #000,0 0 8px #000;pointer-events:none;">${escapeHtml(item.name)}</span>`,
      }),
    }).addTo(thematicLabelGroup);
  });
}

function renderThematicGisOverlay() {
  if (!thematicMap || !thematicGisOverlayGroup) return;
  thematicGisOverlayGroup.clearLayers();

  if (!showThemGisOverlay) {
    if (thematicMap.hasLayer(thematicGisOverlayGroup)) thematicMap.removeLayer(thematicGisOverlayGroup);
    return;
  }

  if (!thematicMap.hasLayer(thematicGisOverlayGroup)) thematicGisOverlayGroup.addTo(thematicMap);
  appState.db.spatial_objects.forEach((obj) => {
    const color = obj.color || '#ffffff';
    let layer = null;
    if (obj.type === 'point') {
      layer = L.circleMarker(obj.geometry, {
        radius: 5,
        color: '#03060f',
        weight: 2,
        fillColor: color,
        fillOpacity: 1,
      });
    } else if (obj.type === 'line') {
      layer = L.polyline(obj.geometry, { color, weight: 3, dashArray: '5 3' });
    } else if (obj.type === 'polygon') {
      layer = L.polygon(obj.geometry, { color, weight: 2, fillOpacity: 0.15 });
    } else if (obj.type === 'circle') {
      layer = L.circle(obj.geometry, { radius: obj.radius || 250, color, weight: 2, fillOpacity: 0.12 });
    }
    if (layer) {
      layer.bindTooltip(`<strong>${escapeHtml(obj.name)}</strong><br>${escapeHtml(obj.desc_text)}`);
      layer.addTo(thematicGisOverlayGroup);
    }
  });
}

function renderThematicTable() {
  const headerRow = document.getElementById('thematic-table-header-row');
  const tbody = document.getElementById('thematic-table-body');
  if (!headerRow || !tbody) return;

  const topic = getActiveTopic();
  const isRt = getTopicUnitLevel(topic) === 'rt';
  const valueMode = getTopicValueMode(topic);
  const isAdmin = appState.currentUser.role === 'admin';
  const totalWeight = topic.indicators.reduce((acc, i) => acc + (Number(i.weight) || 1), 0) || 1;

  const titleEl = document.getElementById('thematic-topic-title');
  if (titleEl) titleEl.textContent = `${topic.title} (${topic.activeYear || '2026'})`;

  const modeBadge = document.getElementById('thematic-mode-badge');
  if (modeBadge) {
    const unitTxt = isRt ? `${formatNumberId((rtDataset?.rts || []).length)} RT` : `${appState.db.ssk_data.length} Kel`;
    const modeTxt =
      valueMode === 'numeric'
        ? `Angka (${topic.unitLabel || 'Unit'})`
        : valueMode === 'category'
        ? 'Kategori Wilayah'
        : 'Skor 1.00–4.00';
    modeBadge.textContent = `${unitTxt} · ${modeTxt}`;
  }

  const tplBtn = document.getElementById('btn-download-thematic-template');
  const impBtn = document.getElementById('btn-import-thematic-data');
  if (tplBtn) tplBtn.classList.toggle('hidden', !isAdmin);
  if (impBtn) impBtn.classList.toggle('hidden', !isAdmin);

  if (isRt) {
    headerRow.innerHTML = '<th>Kecamatan</th><th>Kelurahan</th><th>RW / RT</th>';
  } else {
    headerRow.innerHTML = '<th>Kecamatan</th><th>Kelurahan / Desa</th>';
  }

  topic.indicators.forEach((ind) => {
    const th = document.createElement('th');
    th.style.textAlign = 'center';
    if (valueMode === 'index_1_4') {
      const pct = Math.round(((Number(ind.weight) || 1) / totalWeight) * 100);
      th.innerHTML = `${escapeHtml(ind.name)} <span style="display:block;font-size:9px;color:var(--accent-sky);">(${pct}%)</span>`;
    } else if (valueMode === 'numeric') {
      const unitTxt = ind.unit || topic.unitLabel || '';
      th.innerHTML = `${escapeHtml(ind.name)}${unitTxt ? ` <span style="display:block;font-size:9px;color:var(--accent-sky);">(${escapeHtml(unitTxt)})</span>` : ''}`;
    } else {
      th.textContent = ind.name;
    }
    headerRow.appendChild(th);
  });

  if (valueMode === 'index_1_4') {
    const thFinal = document.createElement('th');
    thFinal.style.cssText = 'text-align:center;color:#fbbf24;';
    thFinal.textContent = 'Skor Akhir';
    headerRow.appendChild(thFinal);
  } else if (valueMode === 'numeric' && topic.allowDensity && isRt) {
    const thDens = document.createElement('th');
    thDens.style.cssText = 'text-align:center;color:#38bdf8;';
    thDens.innerHTML = `Kepadatan <span style="display:block;font-size:9px;color:var(--ink-muted);">(${escapeHtml(topic.unitLabel || 'Jiwa')}/Ha)</span>`;
    headerRow.appendChild(thDens);
  } else if (isRt) {
    const thLuas = document.createElement('th');
    thLuas.style.cssText = 'text-align:right;color:var(--ink-muted);';
    thLuas.textContent = 'Luas (Ha)';
    headerRow.appendChild(thLuas);
  }

  const statusEl = document.getElementById('thematic-editor-status');
  const btnSave = document.getElementById('btn-save-thematic');
  if (statusEl && btnSave) {
    if (isAdmin) {
      const hint = valueMode === 'index_1_4' ? 'skor 1–4' : valueMode === 'numeric' ? 'angka bebas / Excel' : 'pilih kategori';
      statusEl.innerHTML = `<i data-lucide="unlock" class="icon-xs" style="color:var(--accent-emerald);"></i> Mode Edit Admin · Tahun ${escapeHtml(topic.activeYear || '2026')} (${hint})`;
      btnSave.classList.remove('hidden');
    } else {
      statusEl.innerHTML = `<i data-lucide="lock" class="icon-xs"></i> Mode Read-Only · Tahun ${escapeHtml(topic.activeYear || '2026')}`;
      btnSave.classList.add('hidden');
    }
    refreshIcons(statusEl);
  }

  const allFiltered = getFilteredUnitItems(topic);
  const totalPages = Math.max(1, Math.ceil(allFiltered.length / RT_PAGE_SIZE));
  if (rtTablePage > totalPages) rtTablePage = totalPages;
  const startIdx = isRt ? (rtTablePage - 1) * RT_PAGE_SIZE : 0;
  const endIdx = isRt ? Math.min(allFiltered.length, startIdx + RT_PAGE_SIZE) : allFiltered.length;
  const rows = allFiltered.slice(startIdx, endIdx);

  const pagEl = document.getElementById('thematic-table-pagination');
  const pageInfo = document.getElementById('thematic-page-info');
  const prevBtn = document.getElementById('btn-thematic-prev-page');
  const nextBtn = document.getElementById('btn-thematic-next-page');
  if (pagEl) {
    const showPag = isRt && allFiltered.length > 0;
    pagEl.classList.toggle('hidden', !showPag);
    if (showPag && pageInfo) {
      pageInfo.textContent = `Menampilkan ${formatNumberId(startIdx + 1)}–${formatNumberId(endIdx)} dari ${formatNumberId(allFiltered.length)} RT (Hal. ${rtTablePage}/${totalPages})`;
    }
    if (prevBtn) prevBtn.disabled = rtTablePage <= 1;
    if (nextBtn) nextBtn.disabled = rtTablePage >= totalPages;
  }

  tbody.innerHTML = '';
  if (!rows.length) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td colspan="10" style="text-align:center;color:var(--ink-muted);padding:20px;">Tidak ada wilayah yang cocok dengan filter.</td>`;
    tbody.appendChild(tr);
    return;
  }

  const cats = topic.categories || DEFAULT_KUMUH_CATEGORIES;

  rows.forEach((item) => {
    const tr = document.createElement('tr');
    tr.id = `ssk-row-${item.id}`;
    tr.style.cursor = 'pointer';

    const rec = getUnitRecord(topic, item);
    const dotColor = getUnitFillColor(topic, item, lastNumericClasses);

    let cells = isRt
      ? `
        <td style="color:var(--ink-muted);font-size:11px;">${escapeHtml(item.kec)}</td>
        <td style="font-weight:700;color:var(--ink-primary);font-size:11.5px;">${escapeHtml(item.kel)}</td>
        <td style="font-weight:800;color:var(--ink-primary);white-space:nowrap;">
          <span style="display:inline-flex;align-items:center;gap:6px;">
            <span style="width:9px;height:9px;border-radius:50%;background:${dotColor};flex-shrink:0;"></span>
            ${escapeHtml(item.rt)} / ${escapeHtml(item.rw)}
          </span>
        </td>
      `
      : `
        <td style="color:var(--ink-muted);">${escapeHtml(item.kec)}</td>
        <td style="font-weight:700;color:var(--ink-primary);">
          <span style="display:inline-flex;align-items:center;gap:7px;">
            <span style="width:9px;height:9px;border-radius:50%;background:${dotColor};flex-shrink:0;"></span>
            ${escapeHtml(item.name)}
          </span>
        </td>
      `;

    if (valueMode === 'index_1_4') {
      const finalScore = calculateCompositeScore(topic, item.id);
      topic.indicators.forEach((ind) => {
        const val = rec[ind.key] !== undefined ? rec[ind.key] : 1;
        if (isAdmin) {
          cells += `<td style="text-align:center;"><input type="number" min="1" max="4" value="${val}" data-id="${escapeHtml(item.id)}" data-key="${escapeHtml(ind.key)}" data-mode="index_1_4" class="score-input ssk-input thematic-cell-input" /></td>`;
        } else {
          cells += `<td style="text-align:center;font-weight:700;">${val}</td>`;
        }
      });
      cells += `<td style="text-align:center;font-weight:800;color:var(--ink-primary);">${finalScore.toFixed(2)}</td>`;
    } else if (valueMode === 'numeric') {
      topic.indicators.forEach((ind) => {
        const val = getNumericMetricValue(topic, item, ind.key);
        if (isAdmin) {
          cells += `<td style="text-align:center;"><input type="number" min="0" step="any" placeholder="—" value="${val === null ? '' : val}" data-id="${escapeHtml(item.id)}" data-key="${escapeHtml(ind.key)}" data-mode="numeric" class="field-input thematic-num-input thematic-cell-input tabular" /></td>`;
        } else {
          cells += `<td style="text-align:center;font-weight:700;">${val === null ? '<span style="color:var(--ink-muted);">—</span>' : formatNumberId(val, 0)}</td>`;
        }
      });
      if (topic.allowDensity && isRt) {
        const dens = getNumericMetricValue(topic, item, '__density');
        cells += `<td style="text-align:center;font-weight:800;color:var(--accent-sky);">${dens === null ? '<span style="color:var(--ink-muted);">—</span>' : formatNumberId(dens, 1)}</td>`;
      } else if (isRt) {
        cells += `<td style="text-align:right;color:var(--ink-muted);">${formatNumberId(item.luas_ha, 2)}</td>`;
      }
    } else {
      topic.indicators.forEach((ind) => {
        if (ind.key === 'lokasi_sk') {
          const isSk = Number(rec.lokasi_sk) ? 1 : 0;
          if (isAdmin) {
            cells += `<td style="text-align:center;"><select data-id="${escapeHtml(item.id)}" data-key="lokasi_sk" data-mode="category" class="field-select thematic-cat-select thematic-cell-input"><option value="0" ${isSk ? '' : 'selected'}>Tidak</option><option value="1" ${isSk ? 'selected' : ''}>SK Kumuh</option></select></td>`;
          } else {
            cells += `<td style="text-align:center;font-weight:700;color:${isSk ? '#f59e0b' : 'var(--ink-muted)'};">${isSk ? 'SK Kumuh' : '—'}</td>`;
          }
        } else {
          const curStatus = rec[ind.key] || cats[0]?.key || '';
          const meta = getCategoryMeta(topic, curStatus);
          if (isAdmin) {
            const opts = cats
              .map((c) => `<option value="${escapeHtml(c.key)}" ${c.key === curStatus ? 'selected' : ''}>${escapeHtml(c.label)}</option>`)
              .join('');
            cells += `<td style="text-align:center;"><select data-id="${escapeHtml(item.id)}" data-key="${escapeHtml(ind.key)}" data-mode="category" class="field-select thematic-cat-select thematic-cell-input">${opts}</select></td>`;
          } else {
            cells += `<td style="text-align:center;"><span style="display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;font-size:10.5px;font-weight:800;background:${meta.color}22;color:${meta.color};border:1px solid ${meta.color}55;">${escapeHtml(meta.label)}</span></td>`;
          }
        }
      });
      if (isRt) {
        cells += `<td style="text-align:right;color:var(--ink-muted);">${formatNumberId(item.luas_ha, 2)}</td>`;
      }
    }

    tr.innerHTML = cells;

    tr.addEventListener('click', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      const layer = thematicLayers[item.id];
      if (layer && thematicMap) {
        thematicMap.fitBounds(layer.getBounds(), { padding: [45, 45], maxZoom: isRt ? 17 : 15 });
        layer.openTooltip();
        layer.setStyle({ fillColor: '#ffffff', fillOpacity: 0.9 });
        setTimeout(() => {
          const latestColor = getUnitFillColor(topic, item, lastNumericClasses);
          layer.setStyle({
            fillColor: latestColor,
            fillOpacity: latestColor === UNFILLED_COLOR ? 0.36 : isRt ? 0.72 : 0.68,
          });
        }, 900);
      }
    });

    tbody.appendChild(tr);
  });
}

function updateThematicStats() {
  const topic = getActiveTopic();
  const valueMode = getTopicValueMode(topic);
  const isRt = getTopicUnitLevel(topic) === 'rt';
  const kecFilter = document.getElementById('thematic-filter-kec')?.value || 'all';
  const kelFilter = document.getElementById('thematic-filter-kel')?.value || 'all';
  const rwFilter = document.getElementById('thematic-filter-rw')?.value || 'all';

  let list = [...getAllUnitsForTopic(topic)];
  if (kecFilter !== 'all') list = list.filter((u) => (u.kec || '').toUpperCase() === kecFilter);
  if (isRt && kelFilter !== 'all') list = list.filter((u) => (u.kel || '').toUpperCase() === kelFilter);
  if (isRt && rwFilter !== 'all') list = list.filter((u) => (u.rw || '').toUpperCase() === rwFilter);

  const setBox = (slot, label, value, color) => {
    const lblEl = document.getElementById(`thematic-stat-label-${slot}`);
    const valEl = document.getElementById(`thematic-stat-${slot}`);
    if (lblEl) {
      lblEl.textContent = label;
      lblEl.style.color = color;
    }
    if (valEl) {
      valEl.textContent = value;
      valEl.style.color = color;
    }
  };

  if (valueMode === 'index_1_4') {
    let c1 = 0, c2 = 0, c3 = 0, c4 = 0;
    list.forEach((item) => {
      const s = calculateCompositeScore(topic, item.id);
      if (s >= 3.5) c4++;
      else if (s >= 2.5) c3++;
      else if (s >= 1.5) c2++;
      else c1++;
    });
    setBox(4, 'Sgt Tinggi', c4, '#ef4444');
    setBox(3, 'Tinggi', c3, '#eab308');
    setBox(2, 'Rendah', c2, '#22c55e');
    setBox(1, 'Sgt Rendah', c1, '#0ea5e9');
    return;
  }

  if (valueMode === 'numeric') {
    const inds = topic.indicators || [];
    const k1 = inds[0]?.key || '';
    const k2 = inds[1]?.key || '';
    let sum1 = 0, sum2 = 0, filled = 0, areaSum = 0, popForArea = 0;
    list.forEach((item) => {
      const v1 = k1 ? getNumericMetricValue(topic, item, k1) : null;
      if (v1 !== null) {
        sum1 += v1;
        filled += 1;
        if (item.luas_ha > 0) {
          popForArea += v1;
          areaSum += item.luas_ha;
        }
      }
      if (k2) {
        const v2 = getNumericMetricValue(topic, item, k2);
        if (v2 !== null) sum2 += v2;
      }
    });
    const avgDens = areaSum > 0 ? popForArea / areaSum : 0;
    setBox(4, inds[0]?.name || 'Total Utama', formatNumberId(sum1, 0), '#38bdf8');
    setBox(3, k2 ? inds[1].name : 'Rata-rata', k2 ? formatNumberId(sum2, 0) : formatNumberId(filled ? sum1 / filled : 0, 1), '#22c55e');
    setBox(2, topic.allowDensity ? 'Kepadatan/Ha' : 'Luas Total (Ha)', topic.allowDensity ? formatNumberId(avgDens, 1) : formatNumberId(list.reduce((a, b) => a + (b.luas_ha || 0), 0), 1), '#facc15');
    setBox(1, isRt ? 'RT Terisi' : 'Kel. Terisi', `${formatNumberId(filled)}/${formatNumberId(list.length)}`, filled > 0 ? '#a78bfa' : '#94a3b8');
    return;
  }

  // category
  const cats = topic.categories || DEFAULT_KUMUH_CATEGORIES;
  const counts = {};
  let skCount = 0;
  list.forEach((item) => {
    const rec = getUnitRecord(topic, item);
    const st = rec.status || cats[0]?.key || '';
    counts[st] = (counts[st] || 0) + 1;
    if (Number(rec.lokasi_sk)) skCount += 1;
  });

  if (topic.sourceDefault === 'rt_kumuh_csv') {
    setBox(4, 'Kumuh Sedang', formatNumberId((counts.kumuh_sedang || 0) + (counts.kumuh_berat || 0)), '#ef4444');
    setBox(3, 'Kumuh Ringan', formatNumberId(counts.kumuh_ringan || 0), '#f59e0b');
    setBox(2, 'Masuk SK', formatNumberId(skCount), '#38bdf8');
    setBox(1, 'Tidak Kumuh', formatNumberId(counts.tidak_kumuh || 0), '#22c55e');
  } else {
    const c4 = cats[3];
    const c3 = cats[2];
    const c2 = cats[1];
    const c1 = cats[0];
    setBox(4, c4?.label || 'Kelas 4', formatNumberId(counts[c4?.key] || 0), c4?.color || '#991b1b');
    setBox(3, c3?.label || 'Kelas 3', formatNumberId(counts[c3?.key] || 0), c3?.color || '#ef4444');
    setBox(2, c2?.label || 'Kelas 2', formatNumberId(counts[c2?.key] || 0), c2?.color || '#f59e0b');
    setBox(1, c1?.label || 'Kelas 1', formatNumberId(counts[c1?.key] || 0), c1?.color || '#22c55e');
  }
}

function handleSaveScores() {
  const topic = getActiveTopic();
  const mode = getTopicValueMode(topic);
  const scoreMap = {};

  document.querySelectorAll('.thematic-cell-input').forEach((inp) => {
    const id = inp.dataset.id;
    const key = inp.dataset.key;
    if (!id || !key) return;
    if (!scoreMap[id]) scoreMap[id] = {};
    if (mode === 'index_1_4') {
      scoreMap[id][key] = Math.max(1, Math.min(4, parseInt(inp.value, 10) || 1));
    } else if (mode === 'numeric') {
      scoreMap[id][key] = inp.value === '' ? '' : Number(inp.value);
    } else {
      scoreMap[id][key] = inp.value;
    }
  });

  saveThematicScoresForActive(scoreMap);
  showToast(`Data "${topic.title}" (${topic.activeYear}) disimpan!`, 'success');
}

function setThematicLayout(mode) {
  const ws = document.getElementById('thematic-workspace');
  if (!ws) return;
  ws.classList.remove('mode-map', 'mode-table');
  if (mode === 'map-only') ws.classList.add('mode-map');
  if (mode === 'table-only') ws.classList.add('mode-table');

  document.querySelectorAll('[data-layout]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.layout === mode);
  });
  setTimeout(() => thematicMap?.invalidateSize(), 220);
}

/* Admin Bulk Excel Template & Importer */
async function downloadThematicTemplateXlsx() {
  const topic = getActiveTopic();
  const isRt = getTopicUnitLevel(topic) === 'rt';
  if (isRt && !rtDataset) rtDataset = await loadRtDataset();
  const units = getAllUnitsForTopic(topic);
  const mode = getTopicValueMode(topic);

  const XLSX = await import('xlsx');
  const rows = units.map((u) => {
    const rec = getUnitRecord(topic, u);
    const base = isRt
      ? {
          IDBASIS: u.id,
          Kecamatan: u.kec,
          Kelurahan: u.kel,
          RW: u.rw,
          RT: u.rt,
          Luas_Ha: u.luas_ha,
        }
      : {
          Kode_Wilayah: u.code || u.id,
          Kecamatan: u.kec,
          Kelurahan: u.name,
        };
    topic.indicators.forEach((ind) => {
      if (mode === 'index_1_4') {
        base[ind.name] = rec[ind.key] ?? 1;
      } else if (mode === 'numeric') {
        const v = getNumericMetricValue(topic, u, ind.key);
        base[ind.name] = v === null ? '' : v;
      } else {
        base[ind.name] = rec[ind.key] ?? '';
      }
    });
    return base;
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, isRt ? 'Data_RT' : 'Data_Kelurahan');
  const slug = topic.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 28);
  XLSX.writeFile(wb, `template_${slug}_${topic.activeYear || '2026'}.xlsx`);
  showToast(`Template Excel (${formatNumberId(rows.length)} ${isRt ? 'RT' : 'Kelurahan'}) berhasil diunduh.`, 'success');
}

async function handleThematicBulkImport(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const topic = getActiveTopic();
    const isRt = getTopicUnitLevel(topic) === 'rt';
    const mode = getTopicValueMode(topic);
    if (isRt && !rtDataset) rtDataset = await loadRtDataset();

    const XLSX = await import('xlsx');
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const rawRows = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });

    if (!rawRows.length) {
      showToast('File kosong atau tidak terbaca sebagai tabel.', 'error');
      return;
    }

    const kelByNorm = {};
    appState.db.ssk_data.forEach((k) => {
      kelByNorm[k.name.toUpperCase().replace(/[^A-Z0-9]/g, '')] = k;
    });

    const catByLabelOrKey = {};
    (topic.categories || DEFAULT_KUMUH_CATEGORIES).forEach((c) => {
      catByLabelOrKey[c.key.toLowerCase()] = c.key;
      catByLabelOrKey[c.label.toLowerCase()] = c.key;
    });

    const scoreMap = {};
    let matched = 0;
    let skipped = 0;

    rawRows.forEach((row) => {
      const lowerRow = {};
      Object.entries(row).forEach(([k, v]) => {
        lowerRow[String(k || '').trim().toLowerCase()] = v;
      });

      let unit = null;
      if (isRt && rtDataset) {
        const idRaw = String(lowerRow.idbasis || lowerRow.id || lowerRow.kode || '').trim();
        if (idRaw && rtDataset.byId[idRaw]) {
          unit = rtDataset.byId[idRaw];
        } else {
          const lk = normalizeRtLookupKey(
            lowerRow.kelurahan || lowerRow.kel || '',
            lowerRow.rw || '',
            lowerRow.rt || ''
          );
          if (lk && rtDataset.byLookupKey[lk]) unit = rtDataset.byLookupKey[lk];
        }
      } else {
        const idRaw = String(lowerRow.kode_wilayah || lowerRow.id || '').trim();
        const byCode = appState.db.ssk_data.find((k) => k.id === idRaw || k.code === idRaw);
        const byName = kelByNorm[String(lowerRow.kelurahan || lowerRow.kel || '').toUpperCase().replace(/[^A-Z0-9]/g, '')];
        unit = byCode || byName || null;
      }

      if (!unit) {
        skipped += 1;
        return;
      }

      const entry = {};
      let hasAnyField = false;

      topic.indicators.forEach((ind) => {
        const candidates = [
          ind.name.toLowerCase(),
          ind.key.toLowerCase(),
          ind.unit ? `${ind.name} (${ind.unit})`.toLowerCase() : '',
        ].filter(Boolean);

        let rawVal;
        for (const cKey of candidates) {
          if (lowerRow[cKey] !== undefined) {
            rawVal = lowerRow[cKey];
            break;
          }
        }
        if (rawVal === undefined) return;
        hasAnyField = true;

        if (mode === 'index_1_4') {
          entry[ind.key] = Math.max(1, Math.min(4, parseInt(rawVal, 10) || 1));
        } else if (mode === 'numeric') {
          const cleaned = String(rawVal).replace(/[^\d.,-]/g, '').replace(/\./g, '').replace(',', '.');
          if (String(rawVal).trim() === '') {
            entry[ind.key] = '';
          } else {
            const num = Number(rawVal);
            const fallbackNum = Number(cleaned);
            const finalNum = Number.isFinite(num) ? num : fallbackNum;
            entry[ind.key] = Number.isFinite(finalNum) && finalNum >= 0 ? finalNum : '';
          }
        } else if (ind.key === 'lokasi_sk') {
          const s = String(rawVal).trim().toLowerCase();
          entry[ind.key] = s === '1' || s === 'ya' || s === 'sk kumuh' || s === 'true' ? 1 : 0;
        } else {
          const s = String(rawVal).trim().toLowerCase();
          entry[ind.key] = catByLabelOrKey[s] || String(rawVal).trim();
        }
      });

      if (hasAnyField) {
        scoreMap[unit.id] = entry;
        matched += 1;
      } else {
        skipped += 1;
      }
    });

    if (matched === 0) {
      showToast('Tidak ada baris yang cocok dengan ID/Kelurahan/RW/RT dan kolom indikator.', 'error');
      return;
    }

    saveThematicScoresForActive(scoreMap);
    showToast(
      `Berhasil mengimpor data ${formatNumberId(matched)} ${isRt ? 'RT' : 'Kelurahan'}${skipped ? ` (${skipped} baris dilewati)` : ''}.`,
      'success'
    );
  } catch (err) {
    console.error('Gagal impor file tematik:', err);
    showToast('Gagal membaca file Excel/CSV. Pastikan format kolom sesuai Template Excel.', 'error');
  } finally {
    e.target.value = '';
  }
}

/* Export Thematic Matrix (CSV / Excel XML / GeoJSON) */
export async function exportThematicMatrix(topic, format = 'excel') {
  if (!topic) return;
  const isRt = getTopicUnitLevel(topic) === 'rt';
  const mode = getTopicValueMode(topic);
  if (isRt && !rtDataset) rtDataset = await loadRtDataset();
  const units = getFilteredUnitItems(topic);

  const year = topic.activeYear || '2026';
  const slug = topic.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 28);
  const filename = `sinergi_matriks_${slug}_${year}`;

  if (format === 'geojson') {
    const features = units.map((u) => {
      const rec = getUnitRecord(topic, u);
      const geom = getUnitGeometry(u, isRt);
      const indProps = {};
      topic.indicators.forEach((ind) => {
        indProps[ind.name] = mode === 'index_1_4' ? (rec[ind.key] ?? 1) : (rec[ind.key] ?? '');
      });
      const ring = (geom || []).map((p) => [p[1], p[0]]);
      if (ring.length) ring.push(ring[0]);
      const extra = {};
      if (mode === 'index_1_4') {
        const s = calculateCompositeScore(topic, u.id);
        extra.skor_akhir = Number(s.toFixed(2));
        extra.tingkat_risiko = getRiskLabel(s);
      } else if (mode === 'numeric' && topic.allowDensity && isRt) {
        const dens = getNumericMetricValue(topic, u, '__density');
        extra.kepadatan_per_ha = dens === null ? null : Number(dens.toFixed(1));
      }
      return {
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [ring] },
        properties: {
          id: u.id,
          ...(isRt ? { rw: u.rw, rt: u.rt, kelurahan: u.kel, luas_ha: u.luas_ha } : { village_code: u.code || '', kelurahan: u.name }),
          kecamatan: u.kec,
          tahun: year,
          topik: topic.title,
          ...indProps,
          ...extra,
        },
      };
    });
    downloadFile(
      JSON.stringify({ type: 'FeatureCollection', features }, null, 2),
      `${filename}.geojson`,
      'application/json'
    );
    showToast(`Ekspor ${filename}.geojson (${formatNumberId(features.length)} unit) selesai.`, 'success');
    return;
  }

  if (format === 'csv') {
    const headers = [
      ...(isRt ? ['IDBASIS', 'Kecamatan', 'Kelurahan', 'RW', 'RT', 'Luas_Ha'] : ['Kode Wilayah', 'Kecamatan', 'Kelurahan']),
      ...topic.indicators.map((i) => (mode === 'index_1_4' ? `${i.name} (${i.weight}%)` : i.name)),
      ...(mode === 'index_1_4' ? ['Skor Akhir', 'Kelas Risiko'] : mode === 'numeric' && topic.allowDensity && isRt ? [`Kepadatan (${topic.unitLabel || 'Jiwa'}/Ha)`] : []),
    ];
    let csv = headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(',') + '\n';
    units.forEach((u) => {
      const rec = getUnitRecord(topic, u);
      const base = isRt
        ? [u.id, u.kec, u.kel, u.rw, u.rt, u.luas_ha]
        : [u.code || u.id, u.kec, u.name];
      const vals = topic.indicators.map((i) => (mode === 'index_1_4' ? (rec[i.key] ?? 1) : (rec[i.key] ?? '')));
      const extra = [];
      if (mode === 'index_1_4') {
        const score = calculateCompositeScore(topic, u.id);
        extra.push(score.toFixed(2), getRiskLabel(score));
      } else if (mode === 'numeric' && topic.allowDensity && isRt) {
        const dens = getNumericMetricValue(topic, u, '__density');
        extra.push(dens === null ? '' : dens.toFixed(1));
      }
      csv += [...base, ...vals, ...extra].map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',') + '\n';
    });
    downloadFile(csv, `${filename}.csv`, 'text/csv');
    showToast(`Ekspor ${filename}.csv selesai.`, 'success');
    return;
  }

  // Excel XML (.xls)
  let xml = `<?xml version="1.0"?>\n<?mso-application progid="Excel.Sheet"?>\n<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Matriks ${escapeXML(year)}"><Table>`;
  xml += `<Row>`;
  if (isRt) {
    xml += `<Cell><Data ss:Type="String">IDBASIS</Data></Cell><Cell><Data ss:Type="String">Kecamatan</Data></Cell><Cell><Data ss:Type="String">Kelurahan</Data></Cell><Cell><Data ss:Type="String">RW</Data></Cell><Cell><Data ss:Type="String">RT</Data></Cell><Cell><Data ss:Type="String">Luas_Ha</Data></Cell>`;
  } else {
    xml += `<Cell><Data ss:Type="String">Kode</Data></Cell><Cell><Data ss:Type="String">Kecamatan</Data></Cell><Cell><Data ss:Type="String">Kelurahan</Data></Cell>`;
  }
  topic.indicators.forEach((ind) => {
    const lbl = mode === 'index_1_4' ? `${ind.name} (${ind.weight}%)` : ind.name;
    xml += `<Cell><Data ss:Type="String">${escapeXML(lbl)}</Data></Cell>`;
  });
  if (mode === 'index_1_4') {
    xml += `<Cell><Data ss:Type="String">Skor Akhir</Data></Cell><Cell><Data ss:Type="String">Kelas Risiko</Data></Cell>`;
  } else if (mode === 'numeric' && topic.allowDensity && isRt) {
    xml += `<Cell><Data ss:Type="String">Kepadatan (/Ha)</Data></Cell>`;
  }
  xml += `</Row>\n`;

  units.forEach((u) => {
    const rec = getUnitRecord(topic, u);
    xml += `<Row>`;
    if (isRt) {
      xml += `<Cell><Data ss:Type="String">${escapeXML(u.id)}</Data></Cell><Cell><Data ss:Type="String">${escapeXML(u.kec)}</Data></Cell><Cell><Data ss:Type="String">${escapeXML(u.kel)}</Data></Cell><Cell><Data ss:Type="String">${escapeXML(u.rw)}</Data></Cell><Cell><Data ss:Type="String">${escapeXML(u.rt)}</Data></Cell><Cell><Data ss:Type="Number">${Number(u.luas_ha) || 0}</Data></Cell>`;
    } else {
      xml += `<Cell><Data ss:Type="String">${escapeXML(u.code || u.id)}</Data></Cell><Cell><Data ss:Type="String">${escapeXML(u.kec)}</Data></Cell><Cell><Data ss:Type="String">${escapeXML(u.name)}</Data></Cell>`;
    }
    topic.indicators.forEach((ind) => {
      if (mode === 'index_1_4') {
        xml += `<Cell><Data ss:Type="Number">${rec[ind.key] ?? 1}</Data></Cell>`;
      } else if (mode === 'numeric') {
        const v = getNumericMetricValue(topic, u, ind.key);
        xml += v === null ? `<Cell><Data ss:Type="String"></Data></Cell>` : `<Cell><Data ss:Type="Number">${v}</Data></Cell>`;
      } else {
        xml += `<Cell><Data ss:Type="String">${escapeXML(String(rec[ind.key] ?? ''))}</Data></Cell>`;
      }
    });
    if (mode === 'index_1_4') {
      const score = calculateCompositeScore(topic, u.id);
      xml += `<Cell><Data ss:Type="Number">${score.toFixed(2)}</Data></Cell><Cell><Data ss:Type="String">${escapeXML(getRiskLabel(score))}</Data></Cell>`;
    } else if (mode === 'numeric' && topic.allowDensity && isRt) {
      const dens = getNumericMetricValue(topic, u, '__density');
      xml += dens === null ? `<Cell><Data ss:Type="String"></Data></Cell>` : `<Cell><Data ss:Type="Number">${dens.toFixed(1)}</Data></Cell>`;
    }
    xml += `</Row>\n`;
  });
  xml += `</Table></Worksheet></Workbook>`;
  downloadFile(xml, `${filename}.xls`, 'application/vnd.ms-excel');
  showToast(`Ekspor ${filename}.xls selesai.`, 'success');
}

/* Official Cartographic Print Layout for BAPPERIDA Kota Tegal */
function buildPrintableSVGMap(topic) {
  const isRt = getTopicUnitLevel(topic) === 'rt';
  const items = getAllUnitsForTopic(topic);
  if (!items.length) return '';

  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  items.forEach((it) => {
    (getUnitGeometry(it, isRt) || []).forEach(([lat, lng]) => {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    });
  });

  const pad = 0.0025;
  minLat -= pad; maxLat += pad; minLng -= pad; maxLng += pad;
  const W = 740;
  const H = 430;
  const midLat = (minLat + maxLat) / 2;
  const cosLat = Math.cos((midLat * Math.PI) / 180);
  const projSpanLng = Math.max(0.0001, (maxLng - minLng) * cosLat);
  const spanLat = Math.max(0.0001, maxLat - minLat);
  const scale = Math.min((W - 44) / projSpanLng, (H - 44) / spanLat);
  const offsetX = (W - projSpanLng * scale) / 2;
  const offsetY = (H - spanLat * scale) / 2;

  const shapes = items
    .map((it) => {
      const geom = getUnitGeometry(it, isRt) || [];
      if (!geom.length) return '';
      const fill = getUnitFillColor(topic, it, lastNumericClasses);
      let cx = 0, cy = 0;
      const pts = geom
        .map(([lat, lng]) => {
          const x = offsetX + (lng - minLng) * cosLat * scale;
          const y = H - offsetY - (lat - minLat) * scale;
          cx += x;
          cy += y;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
      cx /= geom.length;
      cy /= geom.length;
      return `
        <polygon points="${pts}" fill="${fill}" fill-opacity="0.82" stroke="#0f172a" stroke-width="${isRt ? '0.45' : '1.1'}" />
        ${isRt ? '' : `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" font-size="6.5" font-weight="700" text-anchor="middle" fill="#0f172a">${escapeHtml(it.name)}</text>`}
      `;
    })
    .join('');

  const km2Deg = 2 / (111.32 * cosLat);
  const barPx = Math.max(40, Math.round(km2Deg * cosLat * scale));

  return `
    <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:100%;max-height:420px;">
      <rect x="4" y="4" width="${W - 8}" height="${H - 8}" fill="#f8fafc" stroke="#334155" stroke-width="1" />
      ${shapes}
      <g transform="translate(${W - 46}, 42)">
        <circle cx="0" cy="0" r="18" fill="#ffffff" stroke="#0f172a" stroke-width="1" />
        <polygon points="0,-13 5,6 0,2 -5,6" fill="#0f172a" />
        <text x="0" y="-14" font-size="9" font-weight="900" text-anchor="middle" fill="#0f172a">U</text>
      </g>
      <g transform="translate(20, ${H - 28})">
        <rect x="0" y="0" width="${barPx}" height="6" fill="#ffffff" stroke="#0f172a" stroke-width="1" />
        <rect x="0" y="0" width="${barPx / 2}" height="6" fill="#0f172a" />
        <text x="0" y="-4" font-size="8" font-weight="700" fill="#0f172a">0</text>
        <text x="${barPx / 2}" y="-4" font-size="8" font-weight="700" text-anchor="middle" fill="#0f172a">1</text>
        <text x="${barPx}" y="-4" font-size="8" font-weight="700" text-anchor="end" fill="#0f172a">2 km</text>
      </g>
      <text x="14" y="16" font-size="7.5" fill="#475569">${maxLat.toFixed(3)}°S</text>
      <text x="${W - 14}" y="${H - 12}" font-size="7.5" text-anchor="end" fill="#475569">${maxLng.toFixed(3)}°E · WGS84 / UTM 49S</text>
    </svg>
  `;
}

function triggerPrintThematic() {
  const layout = document.getElementById('print-bapperida-layout');
  if (!layout) return;
  const topic = getActiveTopic();
  const isRt = getTopicUnitLevel(topic) === 'rt';
  const mode = getTopicValueMode(topic);
  const svgMap = buildPrintableSVGMap(topic);
  const units = getAllUnitsForTopic(topic);

  let legendBlock = '';
  let infoHeader = '';
  let top5Html = '';

  if (mode === 'index_1_4') {
    const ranked = [...units]
      .map((k) => ({ ...k, score: calculateCompositeScore(topic, k.id) }))
      .sort((a, b) => b.score - a.score);
    const counts = { c4: 0, c3: 0, c2: 0, c1: 0 };
    ranked.forEach((r) => {
      if (r.score >= 3.5) counts.c4++;
      else if (r.score >= 2.5) counts.c3++;
      else if (r.score >= 1.5) counts.c2++;
      else counts.c1++;
    });
    const totalW = topic.indicators.reduce((a, b) => a + (Number(b.weight) || 1), 0) || 1;
    infoHeader = 'BOBOT INDIKATOR';
    const weightsList = topic.indicators
      .map((i) => `${escapeHtml(i.name)} (${Math.round(((Number(i.weight) || 1) / totalW) * 100)}%)`)
      .join(' · ');
    legendBlock = `
      <div><span style="display:inline-block;width:10px;height:10px;background:#ef4444;margin-right:6px;"></span><strong>4 - Sangat Tinggi</strong> (&ge;3.50): ${counts.c4}</div>
      <div><span style="display:inline-block;width:10px;height:10px;background:#eab308;margin-right:6px;"></span><strong>3 - Tinggi</strong> (2.50–3.49): ${counts.c3}</div>
      <div><span style="display:inline-block;width:10px;height:10px;background:#22c55e;margin-right:6px;"></span><strong>2 - Rendah</strong> (1.50–2.49): ${counts.c2}</div>
      <div><span style="display:inline-block;width:10px;height:10px;background:#0ea5e9;margin-right:6px;"></span><strong>1 - Sangat Rendah</strong> (&lt;1.50): ${counts.c1}</div>
      <div style="font-weight:800;border-bottom:1px solid #cbd5e1;padding-bottom:4px;margin:10px 0 6px;">${infoHeader}</div>
      <div style="line-height:1.4;">${weightsList}</div>
    `;
    top5Html = ranked
      .slice(0, 5)
      .map((r, i) => `<div>${i + 1}. <strong>${escapeHtml(isRt ? `${r.rt}/${r.rw} ${r.kel}` : r.name)}</strong> (${r.score.toFixed(2)})</div>`)
      .join('');
  } else if (mode === 'numeric') {
    const dec = activeNumericMetric === '__density' ? 1 : 0;
    const ranked = [...units]
      .map((u) => ({ u, val: getNumericMetricValue(topic, u, activeNumericMetric) }))
      .filter((x) => x.val !== null)
      .sort((a, b) => b.val - a.val);
    legendBlock = lastNumericClasses.length
      ? [...lastNumericClasses]
          .reverse()
          .map((c) => `<div><span style="display:inline-block;width:10px;height:10px;background:${c.color};margin-right:6px;"></span>${escapeHtml(c.label)}</div>`)
          .join('')
      : `<div><span style="display:inline-block;width:10px;height:10px;background:${UNFILLED_COLOR};margin-right:6px;"></span>Belum Diisi</div>`;
    top5Html = ranked.length
      ? ranked
          .slice(0, 5)
          .map((r, i) => `<div>${i + 1}. <strong>${escapeHtml(isRt ? `${r.u.rt}/${r.u.rw} ${r.u.kel}` : r.u.name)}</strong> (${formatNumberId(r.val, dec)})</div>`)
          .join('')
      : '<div>Belum ada data terisi</div>';
  } else {
    const cats = topic.categories || DEFAULT_KUMUH_CATEGORIES;
    const counts = {};
    units.forEach((u) => {
      const rec = getUnitRecord(topic, u);
      const st = rec.status || cats[0]?.key || '';
      counts[st] = (counts[st] || 0) + 1;
    });
    legendBlock = cats
      .map((c) => `<div><span style="display:inline-block;width:10px;height:10px;background:${c.color};margin-right:6px;"></span><strong>${escapeHtml(c.label)}</strong>: ${formatNumberId(counts[c.key] || 0)}</div>`)
      .join('');
    const priorityItems = units.filter((u) => getUnitRecord(topic, u).status !== 'tidak_kumuh').slice(0, 5);
    top5Html = priorityItems.length
      ? priorityItems
          .map((u, i) => `<div>${i + 1}. <strong>${escapeHtml(isRt ? `${u.rt}/${u.rw} ${u.kel}` : u.name)}</strong> (${escapeHtml(getCategoryMeta(topic, getUnitRecord(topic, u).status).label)})</div>`)
          .join('')
      : '<div>Seluruh wilayah aman / tidak kumuh</div>';
  }

  layout.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:10px;">
      <div>
        <div style="font-size:14px;font-weight:900;">PEMERINTAH KOTA TEGAL</div>
        <div style="font-size:11px;font-weight:700;">BADAN PERENCANAAN PEMBANGUNAN, RISET DAN INOVASI DAERAH (BAPPERIDA)</div>
        <div style="font-size:10px;color:#334155;font-weight:700;">PETA TEMATIK: ${escapeHtml(topic.title.toUpperCase())} · TAHUN ${escapeHtml(topic.activeYear || '2026')}</div>
      </div>
      <div style="text-align:right;font-size:10px;font-weight:700;">
        <div>SKALA CETAK ~ 1 : 35.000</div>
        <div>Sistem Grid: UTM Zona 49S · WGS84</div>
        <div>Dicetak: ${new Date().toLocaleDateString('id-ID')}</div>
      </div>
    </div>
    <div style="flex:1;display:grid;grid-template-columns:2.3fr 1fr;gap:12px;align-items:stretch;">
      <div style="border:1px solid #94a3b8;border-radius:6px;padding:6px;display:flex;align-items:center;justify-content:center;background:#ffffff;">
        ${svgMap}
      </div>
      <div style="border:1px solid #94a3b8;border-radius:6px;padding:10px;display:flex;flex-direction:column;justify-content:space-between;font-size:10px;">
        <div>
          <div style="font-weight:800;border-bottom:1px solid #cbd5e1;padding-bottom:4px;margin-bottom:6px;">LEGENDA (${formatNumberId(units.length)} ${isRt ? 'RT' : 'KELURAHAN'})</div>
          <div style="display:flex;flex-direction:column;gap:4px;">
            ${legendBlock}
          </div>
          <div style="font-weight:800;border-bottom:1px solid #cbd5e1;padding-bottom:4px;margin:10px 0 6px;">5 TERATAS / PRIORITAS</div>
          <div style="display:flex;flex-direction:column;gap:2px;">${top5Html}</div>
        </div>
        <div style="border-top:1px solid #cbd5e1;padding-top:8px;margin-top:8px;">
          <div style="font-size:9px;color:#475569;margin-bottom:16px;">Sumber Batas: ${isRt ? 'Peta Batas RT/RW Kota Tegal (1.089 RT)' : 'HDX-BPS-2020'} · Platform SINERGIS Tegal</div>
          <div style="text-align:center;">
            <div>Mengetahui, Kepala BAPPERIDA Kota Tegal</div>
            <div style="height:28px;"></div>
            <div style="border-top:1px solid #0f172a;display:inline-block;padding:2px 18px 0;font-weight:700;">NIP. ........................................</div>
          </div>
        </div>
      </div>
    </div>
  `;

  window.print();
}

/* Admin Matrix CRUD Modals (with Multi-Level & Value Mode) */
function openAddMatrixModal() {
  document.getElementById('form-matrix-title').value = '';
  const unitSel = document.getElementById('form-matrix-unit-level');
  const modeSel = document.getElementById('form-matrix-value-mode');
  if (unitSel) unitSel.value = 'kelurahan';
  if (modeSel) modeSel.value = 'index_1_4';

  const container = document.getElementById('create-matrix-indicators-container');
  container.innerHTML = '';
  addCreateIndicatorField('Akses Air Bersih', 40);
  addCreateIndicatorField('Sanitasi & MCK Sehat', 35);
  addCreateIndicatorField('Pengelolaan Sampah', 25);
  syncCreateMatrixModeUI();
  document.getElementById('modal-add-matrix')?.classList.remove('hidden');
}

function addCreateIndicatorField(defaultValue = '', defaultWeight = 30) {
  const mode = document.getElementById('form-matrix-value-mode')?.value || 'index_1_4';
  const unitDefault = document.getElementById('form-matrix-unit-label')?.value || 'Jiwa';
  const container = document.getElementById('create-matrix-indicators-container');
  const row = document.createElement('div');
  row.style.cssText = 'display:grid;grid-template-columns:1fr 78px auto;gap:8px;align-items:center;';
  row.innerHTML = `
    <input type="text" required value="${escapeHtml(defaultValue)}" placeholder="Nama Indikator" class="field-input create-ind-input" />
    <input type="${mode === 'numeric' ? 'text' : 'number'}" min="1" max="100" required value="${mode === 'numeric' ? escapeHtml(unitDefault) : defaultWeight}" data-unit-default="${escapeHtml(unitDefault)}" title="${mode === 'numeric' ? 'Satuan' : 'Bobot (%)'}" class="field-input create-ind-weight tabular" />
    <button type="button" class="btn-icon danger" title="Hapus"><i data-lucide="trash-2" class="icon-xs"></i></button>
  `;
  row.querySelector('button').addEventListener('click', () => row.remove());
  container.appendChild(row);
  refreshIcons(row);
}

function handleCreateMatrix(e) {
  e.preventDefault();
  const title = document.getElementById('form-matrix-title').value.trim();
  const unitLevel = document.getElementById('form-matrix-unit-level')?.value || 'kelurahan';
  const valueMode = document.getElementById('form-matrix-value-mode')?.value || 'index_1_4';
  const unitLabel = document.getElementById('form-matrix-unit-label')?.value.trim() || 'Unit';
  const allowDensity = Boolean(document.getElementById('form-matrix-allow-density')?.checked);

  const nameInputs = [...document.querySelectorAll('.create-ind-input')];
  const weightInputs = [...document.querySelectorAll('.create-ind-weight')];
  const defs =
    valueMode === 'category'
      ? [{ name: 'Kategori Wilayah', weight: 100 }]
      : nameInputs
          .map((inp, idx) => ({
            name: inp.value.trim(),
            weight: valueMode === 'index_1_4' ? Math.max(1, Number(weightInputs[idx]?.value) || 1) : 100,
            unit: valueMode === 'numeric' ? (weightInputs[idx]?.value || unitLabel).trim() : undefined,
          }))
          .filter((d) => d.name);

  if (!defs.length) {
    showToast('Minimal harus ada 1 indikator.', 'error');
    return;
  }
  createThematicTopic(title, defs, { unitLevel, valueMode, unitLabel, allowDensity });
  rtTablePage = 1;
  activeNumericMetric = '';
  document.getElementById('modal-add-matrix')?.classList.add('hidden');
  showToast(`Matriks "${title}" berhasil dibuat!`, 'success');
}

function openEditIndicatorsModal() {
  const topic = getActiveTopic();
  const mode = getTopicValueMode(topic);
  document.getElementById('form-edit-matrix-title').value = topic.title;
  const container = document.getElementById('edit-matrix-indicators-container');
  container.innerHTML = '';
  topic.indicators.forEach((ind) =>
    addEditIndicatorField(ind.key, ind.name, mode === 'numeric' ? (ind.unit || topic.unitLabel || 'Unit') : (ind.weight || 30), mode)
  );
  document.getElementById('modal-edit-indicators')?.classList.remove('hidden');
}

function addEditIndicatorField(key = '', name = '', weightOrUnit = 30, mode = getTopicValueMode(getActiveTopic())) {
  const container = document.getElementById('edit-matrix-indicators-container');
  const row = document.createElement('div');
  row.style.cssText = 'display:grid;grid-template-columns:1fr 78px auto;gap:8px;align-items:center;';
  row.innerHTML = `
    <input type="text" required value="${escapeHtml(name)}" data-key="${escapeHtml(key)}" placeholder="Nama Indikator" class="field-input edit-ind-input" />
    <input type="${mode === 'numeric' ? 'text' : 'number'}" min="1" max="100" required value="${escapeHtml(String(weightOrUnit))}" title="${mode === 'numeric' ? 'Satuan' : 'Bobot (%)'}" class="field-input edit-ind-weight tabular" />
    <button type="button" class="btn-icon danger" title="Hapus"><i data-lucide="trash-2" class="icon-xs"></i></button>
  `;
  row.querySelector('button').addEventListener('click', () => row.remove());
  container.appendChild(row);
  refreshIcons(row);
}

function handleSaveEditedIndicators(e) {
  e.preventDefault();
  const topic = getActiveTopic();
  const mode = getTopicValueMode(topic);
  const title = document.getElementById('form-edit-matrix-title').value.trim();
  const nameInputs = [...document.querySelectorAll('.edit-ind-input')];
  const weightInputs = [...document.querySelectorAll('.edit-ind-weight')];
  const entries = nameInputs
    .map((inp, idx) => ({
      key: inp.dataset.key || '',
      name: inp.value.trim(),
      weight: mode === 'index_1_4' ? Math.max(1, Number(weightInputs[idx]?.value) || 1) : 100,
      unit: mode === 'numeric' ? String(weightInputs[idx]?.value || topic.unitLabel || 'Unit').trim() : undefined,
    }))
    .filter((x) => x.name);

  if (!entries.length) {
    showToast('Minimal harus menyisakan 1 indikator.', 'error');
    return;
  }
  updateActiveTopicIndicators(title, entries);
  document.getElementById('modal-edit-indicators')?.classList.add('hidden');
  showToast(`Indikator matriks "${title}" diperbarui.`, 'success');
}

function handleDeleteMatrix() {
  if (appState.db.thematic_topics.length <= 1) {
    showToast('Minimal harus menyisakan 1 matriks tematik.', 'error');
    return;
  }
  const topic = getActiveTopic();
  showAlertModal(
    'Hapus Matriks Tematik',
    `Hapus matriks <strong>"${escapeHtml(topic.title)}"</strong>?`,
    'error',
    () => {
      deleteActiveTopic();
      showToast(`Matriks "${topic.title}" dihapus.`, 'success');
    },
    true
  );
}

/* Manage Kelurahan & GeoJSON Boundaries */
function openManageKelurahanModal() {
  renderKelurahanManagementTable();
  document.getElementById('modal-manage-kelurahan')?.classList.remove('hidden');
}

function renderKelurahanManagementTable() {
  const tbody = document.getElementById('manage-kelurahan-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  appState.db.ssk_data.forEach((item) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${escapeHtml(item.kec)}</td>
      <td style="font-weight:700;color:var(--ink-primary);">${escapeHtml(item.name)}</td>
      <td class="tabular" style="font-size:11px;color:var(--accent-emerald);">${item.geometry?.length || 0} titik</td>
      <td style="text-align:right;">
        <button type="button" class="btn-icon danger del-kel-btn" title="Hapus Wilayah"><i data-lucide="trash-2" class="icon-xs"></i></button>
      </td>
    `;
    tr.querySelector('.del-kel-btn').addEventListener('click', () => {
      showAlertModal(
        'Hapus Kelurahan',
        `Hapus kelurahan <strong>${escapeHtml(item.name)}</strong> dari matriks?`,
        'error',
        () => {
          deleteKelurahan(item.id);
          renderKelurahanManagementTable();
          showToast(`Kelurahan "${item.name}" dihapus.`, 'success');
        },
        true
      );
    });
    tbody.appendChild(tr);
  });
  refreshIcons(tbody);
}

function handleAddKelurahan(e) {
  e.preventDefault();
  const kecEl = document.getElementById('new-kel-kec');
  const nameEl = document.getElementById('new-kel-name');
  const added = addKelurahan(kecEl.value.trim(), nameEl.value.trim());
  kecEl.value = '';
  nameEl.value = '';
  renderKelurahanManagementTable();
  showToast(`Kelurahan "${added.name}" ditambahkan.`, 'success');
}

function handleBoundaryImport(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (evt) => {
    try {
      const geo = JSON.parse(evt.target.result);
      const count = updateKelurahanBoundariesFromGeoJSON(geo);
      if (count > 0) {
        renderKelurahanManagementTable();
        showToast(`Batas ${count} kelurahan diperbarui dari GeoJSON!`, 'success');
      } else {
        showToast('Tidak ada nama kelurahan yang cocok di file GeoJSON.', 'error');
      }
    } catch {
      showToast('Gagal membaca file GeoJSON.', 'error');
    }
    e.target.value = '';
  };
  reader.readAsText(file);
}

async function toggleThematicRadar(nextState) {
  if (!themRadarCtrl) return;
  try {
    await themRadarCtrl.setEnabled(Boolean(nextState));
    showToast(nextState ? 'Radar Hujan Real-Time & Prakiraan aktif di Peta Tematik.' : 'Radar Hujan dimatikan.', 'info');
  } catch {
    showToast('Gagal memuat data Radar Hujan real-time.', 'error');
  }
}

function updateThemRadarBar({ enabled, playing, index, total, frame }) {
  const bar = document.getElementById('them-radar-bar');
  const btn = document.getElementById('btn-toggle-them-radar');
  const playBtn = document.getElementById('them-radar-play');
  const slider = document.getElementById('them-radar-slider');
  const timeEl = document.getElementById('them-radar-time');

  btn?.classList.toggle('active', enabled);
  if (!bar) return;
  bar.classList.toggle('hidden', !enabled);
  if (!enabled) return;

  if (slider) {
    slider.max = String(Math.max(0, total - 1));
    slider.value = String(index);
  }
  if (timeEl) timeEl.textContent = frame ? frame.labelWIB : '--:-- WIB';
  if (playBtn) {
    playBtn.innerHTML = playing
      ? '<i data-lucide="pause" class="icon-xs"></i>'
      : '<i data-lucide="play" class="icon-xs"></i>';
    refreshIcons(playBtn);
  }
}

export function getThematicShareState() {
  const topic = getActiveTopic();
  return {
    page: 'thematic',
    topic: topic?.id || '',
    year: topic?.activeYear || '2026',
    kec: document.getElementById('thematic-filter-kec')?.value || 'all',
    lbl: showThemLabels,
    gis: showThemGisOverlay,
    rad: Boolean(themRadarCtrl?.isEnabled()),
  };
}

export async function applyThematicShareState(params) {
  if (!params) return;
  if (params.topic && appState.db.thematic_topics.some((t) => t.id === params.topic)) {
    appState.activeTopicId = params.topic;
  }
  if (params.year) {
    const topic = getActiveTopic();
    if (topic.scoresByYear?.[params.year]) {
      setActiveTopicYear(params.year);
    }
  }
  const kecSel = document.getElementById('thematic-filter-kec');
  if (kecSel && params.kec) kecSel.value = params.kec;

  showThemLabels = Boolean(params.lbl);
  showThemGisOverlay = Boolean(params.gis);
  document.getElementById('btn-toggle-them-labels')?.classList.toggle('active', showThemLabels);
  document.getElementById('btn-toggle-them-gis-overlay')?.classList.toggle('active', showThemGisOverlay);

  await renderThematicAll();
  if (params.rad) {
    await toggleThematicRadar(true);
  }
}
