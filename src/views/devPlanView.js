import L from 'leaflet';
import '@geoman-io/leaflet-geoman-free';
import { appState } from '../services/dataService.js';
import {
  DEFAULT_PRIORITY_WEIGHTS,
  DEV_PLAN_DAPILS,
  DEV_PLAN_FUNDING_SOURCES,
  DEV_PLAN_OPDS,
  DEV_PLAN_SECTORS,
  DEV_PLAN_STATUS_META,
  DEV_PLAN_STATUS_ORDER,
  DEV_PLAN_STEPPER_STAGES,
  DEV_PLAN_YEARS,
  DPRD_FRAKSI_OPTIONS,
  DPRD_MEMBERS_2024_2029,
  PRIORITY_TIERS,
  PROPOSAL_CHANNEL_META,
  PROPOSAL_DECISION_META,
  RESES_MASA_OPTIONS,
  addDevPlanPhoto,
  buildPriorityPrintHtml,
  computeDevPlanKpis,
  computeWilayahOpdRecap,
  deleteDevPlan,
  evaluatePlanPriority,
  exportPriorityProposalsXlsx,
  findDprdMemberByName,
  findNearbyPlans,
  formatRupiahFull,
  formatRupiahShort,
  getActiveDevPlanList,
  getDevPlanMode,
  getPendingModerationCounts,
  getPriorityWeights,
  getProposalChannel,
  getRankedCitizenProposals,
  getRealizationBadgeInfo,
  getVisibleDevPlans,
  isCitizenOriginPlan,
  isPlanSupported,
  isPokirProposal,
  moderateDevPlanProposal,
  moderateOrReplyFeedback,
  normalizePhoneInput,
  planMatchesYear,
  resetDemoDevPlans,
  setDevPlanMode,
  submitCitizenProposal,
  submitPlanFeedback,
  togglePlanSupport,
  updateDevPlanStage,
  updatePriorityWeights,
  updateProposalPriorityEval,
  upsertDevPlan,
} from '../services/devPlanService.js';
import { DPRD_GROUPS, formatDprdOptionLabel } from '../data/dprdKotaTegal2024.js';
import { hydrateMediaImages, syncPhotoInputPreview } from '../services/mediaStoreService.js';
import {
  formatMapShortLabel,
  resolveCollisionsForSimpleMarkers,
} from '../services/mapLodService.js';
import {
  TEGAL_CENTER,
  detectKelurahan,
  escapeHtml,
  getObjectCentroid,
  isBase64ImageUrl,
  normalizeImageUrl,
  resolveObjectIcon,
  safeUrl,
} from '../utils/helpers.js';
import { refreshIcons, showAlertModal, showToast } from '../ui/notifications.js';

let plansMap = null;
let plansActiveTile = null;
let plansBasemapName = 'satellite';
let plansBasemaps = null;
let plansBoundaryGroup = null;
let plansLayerGroup = null;
let plansPickPreviewGroup = null;
let plansLayersById = {};
let showPlanBoundaries = true;

let activeSubTab = 'map';
let activeYearFilter = 'all';
let activePriorityChannel = 'all';
let timelineTimer = null;
let selectedPlanId = null;
let kelRecapFilter = 'all';

let pickMode = null; // { target: 'proposal' | 'devplan', geomType: 'point' | 'circle' | 'line' | 'polygon', onPickComplete }
let plansHandMode = false;
let pickModePausedForPan = false;
let cpLineCoords = [];
let formPhotosBuffer = { before: [], concept: [], progress: [], after: [] };
let activeDetailPhotoPhase = 'before';
let activeDetailBaMode = 'auto';

function calcPolylineLengthMeters(coords) {
  if (!Array.isArray(coords) || coords.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < coords.length; i += 1) {
    const a = coords[i - 1];
    const b = coords[i];
    if (Array.isArray(a) && Array.isArray(b)) {
      total += L.latLng(a[0], a[1]).distanceTo(L.latLng(b[0], b[1]));
    }
  }
  return total;
}

function formatDistanceMeters(meters) {
  const m = Math.max(0, Math.round(Number(meters) || 0));
  if (m >= 1000) return `${(m / 1000).toFixed(2)} km`;
  return `${m} m`;
}

function formatPlanGeometryLabel(plan) {
  const type = plan?.geometry_type || 'point';
  if (type === 'circle') {
    return `Radius ${Math.round(Number(plan?.radius) || 150)} m`;
  }
  if (type === 'line') {
    const count = Array.isArray(plan?.geometry) ? plan.geometry.length : 0;
    const dist = calcPolylineLengthMeters(plan?.geometry);
    return count >= 2 ? `Garis Jalan (${count} titik · ~${formatDistanceMeters(dist)})` : 'Garis Jalan';
  }
  if (type === 'polygon') {
    const count = Array.isArray(plan?.geometry) ? plan.geometry.length : 0;
    return `Kawasan (${count} titik)`;
  }
  return 'Titik Lokasi';
}

function getPlansBasemaps() {
  if (plansBasemaps) return plansBasemaps;
  plansBasemaps = {
    satellite: L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { attribution: 'Esri' }
    ),
    dark: L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      { attribution: 'Esri Dark Gray' }
    ),
    osm: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: 'OSM',
    }),
    light: L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      { attribution: 'Esri Light Gray' }
    ),
  };
  return plansBasemaps;
}

function getFilteredPlans() {
  const mode = getDevPlanMode();
  const role = appState.currentUser.role;
  const visible = getVisibleDevPlans({ mode, role });

  const q = (document.getElementById('plans-search-input')?.value || '').toLowerCase().trim();
  const statusF = document.getElementById('plans-filter-status')?.value || 'all';
  const kecF = document.getElementById('plans-filter-kec')?.value || 'all';
  const sectorF = document.getElementById('plans-filter-sector')?.value || 'all';
  const opdF = document.getElementById('plans-filter-opd')?.value || 'all';
  const channelF = document.getElementById('plans-filter-channel')?.value || 'all';

  return visible.filter((p) => {
    if (!planMatchesYear(p, activeYearFilter)) return false;
    if (statusF !== 'all' && p.status !== statusF) return false;
    if (kecF !== 'all' && p.kecamatan !== kecF) return false;
    if (sectorF !== 'all' && p.sector !== sectorF) return false;
    if (opdF !== 'all' && p.opd !== opdF) return false;
    if (channelF === 'warga' && (!isCitizenOriginPlan(p) || isPokirProposal(p))) return false;
    if (channelF === 'reses_pokir' && !isPokirProposal(p)) return false;
    if (channelF === 'pemda' && isCitizenOriginPlan(p)) return false;
    if (q) {
      const hay = `${p.tracking_code || ''} ${p.title} ${p.kelurahan_name} ${p.kecamatan} ${p.opd} ${p.sector} ${p.deskripsi} ${p.pengusul} ${p.dewan_nama || ''} ${p.dewan_fraksi || ''} ${p.dewan_dapil || ''} ${p.reses_masa || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function populateDprdMemberSelect(selectEl, { placeholder = '— Pilih Anggota DPRD Kota Tegal —', allValue = '', fallbackName = '' } = {}) {
  if (!selectEl) return;
  const currentVal = fallbackName || selectEl.value || allValue;
  selectEl.innerHTML = '';

  const firstOpt = document.createElement('option');
  firstOpt.value = allValue;
  firstOpt.textContent = placeholder;
  selectEl.appendChild(firstOpt);

  DPRD_GROUPS.forEach((grp) => {
    const members = DPRD_MEMBERS_2024_2029.filter((m) => m.group === grp.key);
    if (!members.length) return;
    const og = document.createElement('optgroup');
    og.label = grp.label;
    members.forEach((m) => {
      const opt = document.createElement('option');
      opt.value = m.name;
      opt.textContent = formatDprdOptionLabel(m);
      og.appendChild(opt);
    });
    selectEl.appendChild(og);
  });

  if (fallbackName && !findDprdMemberByName(fallbackName)) {
    const customOpt = document.createElement('option');
    customOpt.value = fallbackName;
    customOpt.textContent = `${fallbackName} (Data Lama)`;
    selectEl.appendChild(customOpt);
  }
  selectEl.value = currentVal;
}

function populateSelectOptions(selectEl, options, { placeholder = '', defaultValue = '' } = {}) {
  if (!selectEl) return;
  selectEl.innerHTML = '';
  if (placeholder) {
    const firstOpt = document.createElement('option');
    firstOpt.value = '';
    firstOpt.textContent = placeholder;
    selectEl.appendChild(firstOpt);
  }
  options.forEach((val) => {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = val;
    selectEl.appendChild(opt);
  });
  if (defaultValue && options.includes(defaultValue)) {
    selectEl.value = defaultValue;
  }
}

function ensureSelectHasOption(selectEl, value) {
  if (!selectEl || !value) return;
  const exists = Array.from(selectEl.options).some((o) => o.value === value);
  if (!exists) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = value;
    selectEl.appendChild(opt);
  }
}

function syncLockedDprdMeta(dewanName, fraksiEl, dapilEl, fallbackPlan = null) {
  const member = findDprdMemberByName(dewanName);
  const fraksiVal = member ? member.fraksi : fallbackPlan?.dewan_fraksi || '';
  const dapilVal = member ? member.dapil : fallbackPlan?.dewan_dapil || '';
  if (fraksiEl) {
    ensureSelectHasOption(fraksiEl, fraksiVal);
    fraksiEl.value = fraksiVal;
    fraksiEl.disabled = true;
  }
  if (dapilEl) {
    ensureSelectHasOption(dapilEl, dapilVal);
    dapilEl.value = dapilVal;
    dapilEl.disabled = true;
  }
}

function syncStaticFilterSelects() {
  const sectorEl = document.getElementById('plans-filter-sector');
  if (sectorEl && sectorEl.options.length <= 1) {
    DEV_PLAN_SECTORS.forEach((s) => {
      const opt = document.createElement('option');
      opt.value = s;
      opt.textContent = s;
      sectorEl.appendChild(opt);
    });
  }

  const opdEl = document.getElementById('plans-filter-opd');
  if (opdEl && opdEl.options.length <= 1) {
    DEV_PLAN_OPDS.forEach((o) => {
      const opt = document.createElement('option');
      opt.value = o;
      opt.textContent = o;
      opdEl.appendChild(opt);
    });
  }

  const cpSector = document.getElementById('cp-sector');
  if (cpSector && cpSector.options.length === 0) {
    DEV_PLAN_SECTORS.forEach((s) => {
      const opt = document.createElement('option');
      opt.value = s;
      opt.textContent = s;
      cpSector.appendChild(opt);
    });
  }

  const prioSector = document.getElementById('prio-filter-sector');
  if (prioSector && prioSector.options.length <= 1) {
    DEV_PLAN_SECTORS.forEach((s) => {
      const opt = document.createElement('option');
      opt.value = s;
      opt.textContent = s;
      prioSector.appendChild(opt);
    });
  }

  const dpSector = document.getElementById('dp-sector');
  if (dpSector && dpSector.options.length === 0) {
    DEV_PLAN_SECTORS.forEach((s) => {
      const opt = document.createElement('option');
      opt.value = s;
      opt.textContent = s;
      dpSector.appendChild(opt);
    });
  }

  const dpStatus = document.getElementById('dp-status');
  const stageStatus = document.getElementById('dp-stage-status');
  [dpStatus, stageStatus].forEach((sel) => {
    if (sel && sel.options.length === 0) {
      DEV_PLAN_STATUS_ORDER.forEach((key) => {
        const opt = document.createElement('option');
        opt.value = key;
        opt.textContent = DEV_PLAN_STATUS_META[key].label;
        sel.appendChild(opt);
      });
    }
  });

  const dpFunding = document.getElementById('dp-funding');
  if (dpFunding && dpFunding.options.length === 0) {
    DEV_PLAN_FUNDING_SOURCES.forEach((f) => {
      const opt = document.createElement('option');
      opt.value = f;
      opt.textContent = f;
      dpFunding.appendChild(opt);
    });
  }

  const dpOpd = document.getElementById('dp-opd');
  if (dpOpd && dpOpd.options.length === 0) {
    DEV_PLAN_OPDS.forEach((o) => {
      const opt = document.createElement('option');
      opt.value = o;
      opt.textContent = o;
      dpOpd.appendChild(opt);
    });
  }

  const cpDewan = document.getElementById('cp-dewan-nama');
  if (cpDewan && cpDewan.options.length === 0) {
    populateDprdMemberSelect(cpDewan, { placeholder: '— Pilih Anggota DPRD Kota Tegal (30 Anggota) —' });
  }
  const dpDewan = document.getElementById('dp-dewan-nama');
  if (dpDewan && dpDewan.options.length === 0) {
    populateDprdMemberSelect(dpDewan, { placeholder: '— Bukan Reses / Pokir (Kosongkan) —' });
  }
  const prioDewan = document.getElementById('prio-filter-dewan');
  if (prioDewan && prioDewan.options.length <= 1) {
    populateDprdMemberSelect(prioDewan, {
      placeholder: 'Semua Anggota Dewan (30)',
      allValue: 'all',
    });
  }

  const cpFraksi = document.getElementById('cp-dewan-fraksi');
  if (cpFraksi && cpFraksi.options.length <= 1) {
    populateSelectOptions(cpFraksi, DPRD_FRAKSI_OPTIONS, { placeholder: 'Otomatis sesuai Dewan' });
  }
  const dpFraksi = document.getElementById('dp-dewan-fraksi');
  if (dpFraksi && dpFraksi.options.length <= 1) {
    populateSelectOptions(dpFraksi, DPRD_FRAKSI_OPTIONS, { placeholder: 'Otomatis sesuai Dewan' });
  }
  const cpDapil = document.getElementById('cp-dewan-dapil');
  if (cpDapil && cpDapil.options.length <= 1) {
    populateSelectOptions(cpDapil, DEV_PLAN_DAPILS, { placeholder: 'Otomatis sesuai Dewan' });
  }
  const dpDapil = document.getElementById('dp-dewan-dapil');
  if (dpDapil && dpDapil.options.length <= 1) {
    populateSelectOptions(dpDapil, DEV_PLAN_DAPILS, { placeholder: 'Otomatis sesuai Dewan' });
  }

  const cpReses = document.getElementById('cp-reses-masa');
  if (cpReses && cpReses.options.length === 0) {
    populateSelectOptions(cpReses, RESES_MASA_OPTIONS, { defaultValue: 'Pokir RKPD 2027' });
  }
  const dpReses = document.getElementById('dp-reses-masa');
  if (dpReses && dpReses.options.length === 0) {
    populateSelectOptions(dpReses, RESES_MASA_OPTIONS, { defaultValue: 'Pokir RKPD 2027' });
  }
}

export function initDevPlanView() {
  syncStaticFilterSelects();
  renderYearPills();
  renderPlansHeaderControls();

  if (plansMap) {
    setTimeout(() => plansMap.invalidateSize(), 120);
    renderPlansBoundaryOverlay();
    renderAllDevPlanSections();
    return;
  }

  const container = document.getElementById('plans-map');
  if (!container) return;

  plansMap = L.map('plans-map', { zoomControl: false, attributionControl: false }).setView(TEGAL_CENTER, 13);
  const maps = getPlansBasemaps();
  plansActiveTile = maps.satellite;
  plansBasemapName = 'satellite';
  plansActiveTile.addTo(plansMap);
  syncPlansBasemapThemeClass('satellite');

  plansBoundaryGroup = L.layerGroup().addTo(plansMap);
  plansLayerGroup = L.layerGroup().addTo(plansMap);
  plansPickPreviewGroup = L.layerGroup().addTo(plansMap);

  const zoomCtrl = L.control({ position: 'bottomright' });
  zoomCtrl.onAdd = () => {
    const div = L.DomUtil.create('div', 'map-zoom-stack');
    div.style.position = 'static';
    div.style.margin = '0 10px 10px 0';
    div.innerHTML = `
      <button type="button" id="btn-plans-zin" title="Perbesar"><i data-lucide="plus" class="icon-sm"></i></button>
      <button type="button" id="btn-plans-zout" title="Perkecil" style="border-top:1px solid var(--line-subtle);"><i data-lucide="minus" class="icon-sm"></i></button>
    `;
    div.querySelector('#btn-plans-zin').addEventListener('click', () => plansMap.zoomIn());
    div.querySelector('#btn-plans-zout').addEventListener('click', () => plansMap.zoomOut());
    setTimeout(() => refreshIcons(div), 0);
    return div;
  };
  zoomCtrl.addTo(plansMap);

  plansMap.on('popupopen', (e) => {
    const el = e.popup?.getElement();
    if (el) {
      refreshIcons(el);
      hydrateMediaImages(el);
      el.querySelectorAll('[data-open-plan-detail]').forEach((btn) => {
        btn.addEventListener('click', () => openDevPlanDetailById(btn.dataset.openPlanDetail));
      });
    }
  });

  plansMap.on('zoomend moveend', () => {
    renderPlansMap(getFilteredPlans());
  });
  plansMap.on('dragstart', () => {
    plansMap?.getContainer()?.classList.add('is-panning');
  });
  plansMap.on('dragend', () => {
    plansMap?.getContainer()?.classList.remove('is-panning');
  });

  plansMap.on('click', (e) => {
    if (!pickMode || pickMode.geomType !== 'point' || plansHandMode) return;
    const coords = [Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))];
    finishPickMode(coords);
  });

  plansMap.on('pm:create', (e) => {
    if (!pickMode) {
      plansMap.removeLayer(e.layer);
      return;
    }
    let coords = null;
    let meta = {};
    if (e.shape === 'Circle') {
      const ll = e.layer.getLatLng();
      coords = [Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6))];
      meta = {
        radius: Math.max(10, Math.min(5000, Math.round(e.layer.getRadius() || 150))),
      };
    } else if (e.shape === 'Line') {
      coords = e.layer.getLatLngs().map((ll) => [Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6))]);
    } else if (e.shape === 'Polygon') {
      const raw = e.layer.getLatLngs()[0] || [];
      coords = raw.map((ll) => [Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6))]);
    } else if (e.shape === 'Marker') {
      const ll = e.layer.getLatLng();
      coords = [Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6))];
    }
    plansMap.removeLayer(e.layer);
    try {
      plansMap.pm?.disableDraw();
    } catch {
      // ignore
    }
    if (coords) finishPickMode(coords, meta);
  });

  renderPlansBoundaryOverlay();
  renderAllDevPlanSections();
}

function renderYearPills() {
  const container = document.getElementById('plans-year-pills');
  if (!container) return;
  const items = [{ key: 'all', label: 'Semua Tahun' }, ...DEV_PLAN_YEARS.map((y) => ({ key: String(y), label: String(y) }))];
  container.innerHTML = items
    .map(
      (it) => `
      <button type="button" class="year-pill ${String(activeYearFilter) === it.key ? 'active' : ''}" data-plan-year="${it.key}">
        ${it.label}
      </button>
    `
    )
    .join('');

  container.querySelectorAll('[data-plan-year]').forEach((btn) => {
    btn.addEventListener('click', () => {
      stopPlanTimelineIfActive();
      activeYearFilter = btn.dataset.planYear;
      renderYearPills();
      renderAllDevPlanSections();
    });
  });
}

function renderPlansHeaderControls() {
  const mode = getDevPlanMode();
  const role = appState.currentUser.role;

  const realCount = getActiveDevPlanList('real').length;
  const demoCount = getActiveDevPlanList('demo').length;
  const realCountEl = document.getElementById('plans-count-real');
  const demoCountEl = document.getElementById('plans-count-demo');
  if (realCountEl) realCountEl.textContent = String(realCount);
  if (demoCountEl) demoCountEl.textContent = String(demoCount);

  document.getElementById('btn-plans-mode-real')?.classList.toggle('active', mode === 'real');
  document.getElementById('btn-plans-mode-demo')?.classList.toggle('active', mode === 'demo');

  const banner = document.getElementById('plans-demo-banner');
  if (banner) banner.classList.toggle('hidden', mode !== 'demo');

  const roleBadge = document.getElementById('plans-role-badge');
  if (roleBadge) {
    if (role === 'admin') {
      roleBadge.innerHTML = '<span style="color:#34d399;font-weight:700;">Mode Pimpinan / BAPPERIDA</span> · Verifikasi, Moderasi &amp; Kelola Penuh';
    } else if (role === 'user') {
      roleBadge.innerHTML = '<span style="color:#38bdf8;font-weight:700;">Mode Pegawai / OPD</span> · Input Proyek, Update Progres &amp; Tanggapan';
    } else {
      roleBadge.innerHTML = '<span style="color:#c084fc;font-weight:700;">Akses Publik Transparan</span> · Pantau Progres, Pagu, Foto &amp; Ajukan Usulan';
    }
  }

  document.getElementById('btn-open-add-plan')?.classList.toggle('hidden', role === 'visitor');
  document.getElementById('btn-reset-demo-plans')?.classList.toggle('hidden', mode !== 'demo' || role === 'visitor');
  document.getElementById('btn-open-priority-weights')?.classList.toggle('hidden', role !== 'admin');

  const prioData = getRankedCitizenProposals({ mode, role, year: activeYearFilter });
  const prioBadge = document.getElementById('plans-priority-badge');
  if (prioBadge) {
    prioBadge.textContent = String(prioData.allCount);
    prioBadge.classList.toggle('hidden', prioData.allCount === 0);
  }

  const modTab = document.getElementById('plans-tab-moderation');
  if (modTab) {
    modTab.classList.toggle('hidden', role === 'visitor');
    const pending = getPendingModerationCounts(mode);
    const pill = document.getElementById('plans-mod-badge');
    if (pill) {
      pill.textContent = String(pending.total);
      pill.classList.toggle('hidden', pending.total === 0);
    }
  }

  if (role === 'visitor' && activeSubTab === 'moderation') {
    switchPlansSubTab('map');
  }
}

export function renderPlansBoundaryOverlay() {
  if (!plansMap || !plansBoundaryGroup) return;
  plansBoundaryGroup.clearLayers();
  if (!showPlanBoundaries) return;

  appState.db.ssk_data.forEach((kel) => {
    if (!Array.isArray(kel.geometry) || kel.geometry.length < 3) return;
    L.polygon(kel.geometry, {
      color: '#38bdf8',
      weight: 1.1,
      opacity: 0.45,
      dashArray: '4 4',
      fillColor: '#38bdf8',
      fillOpacity: 0.03,
      interactive: false,
    }).addTo(plansBoundaryGroup);
  });
}

function getPreviewPhotoForPlan(plan) {
  const photos = plan.photos || {};
  return (
    photos.after?.[0]?.url ||
    photos.progress?.[0]?.url ||
    photos.concept?.[0]?.url ||
    photos.before?.[0]?.url ||
    ''
  );
}

function renderPlansKpis(filteredPlans) {
  const kpi = computeDevPlanKpis(filteredPlans);
  const set = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  set('kpi-plans-total', String(kpi.total));
  set('kpi-plans-total-sub', activeYearFilter === 'all' ? 'Lintas tahun 2024–2029' : `Tahun anggaran ${activeYearFilter}`);
  set('kpi-plans-done', String(kpi.selesai));
  set('kpi-plans-done-sub', `${kpi.realizedPct}% terealisasi dari rencana`);
  set('kpi-plans-ongoing', String(kpi.berjalan));
  set('kpi-plans-ongoing-sub', `${kpi.rencana} rencana/DED · ${kpi.tertunda} tertunda`);
  set('kpi-plans-usulan', String(kpi.usulan));
  set('kpi-plans-usulan-sub', `${kpi.usulanWarga} warga · ${kpi.usulanPokir} Reses/Pokir`);
  set('kpi-plans-pagu', formatRupiahShort(kpi.totalPagu));
  set('kpi-plans-serapan-sub', `Serapan: ${formatRupiahShort(kpi.totalSerapan)} (${kpi.serapanPct}%)`);
}

function buildCompactPopupHtml(plan) {
  const badge = getRealizationBadgeInfo(plan);
  const thumb = getPreviewPhotoForPlan(plan);
  const yearLabel = plan.is_multi_year ? `${plan.tahun_mulai}–${plan.tahun_selesai} (Multi-Years)` : String(plan.tahun_mulai);
  const meta = DEV_PLAN_STATUS_META[plan.status] || DEV_PLAN_STATUS_META.rencana_rkpd;
  const isPokir = isPokirProposal(plan);
  const prio = isCitizenOriginPlan(plan) ? evaluatePlanPriority(plan) : null;

  return `
    <div style="min-width:255px;max-width:295px;font-family:var(--font-sans);">
      ${thumb ? `<img data-media-src="${escapeHtml(thumb)}" alt="${escapeHtml(plan.title)}" style="width:100%;height:112px;object-fit:cover;border-radius:10px;margin-bottom:8px;border:1px solid var(--line-subtle);" />` : ''}
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:5px;flex-wrap:wrap;">
        <span class="realized-badge ${badge.cls}" style="font-size:9.5px;padding:2px 7px;">${escapeHtml(badge.text)}</span>
        <span style="font-size:10px;font-weight:700;color:var(--ink-secondary);">${escapeHtml(yearLabel)}</span>
      </div>
      ${isPokir && plan.dewan_nama ? `
        <div style="font-size:10.5px;font-weight:700;color:#f472b6;margin-bottom:4px;display:flex;align-items:center;gap:4px;">
          <i data-lucide="landmark" style="width:11px;height:11px;"></i>
          <span>${escapeHtml(plan.dewan_nama)}${plan.reses_masa ? ` · ${escapeHtml(plan.reses_masa)}` : ''}</span>
        </div>
      ` : ''}
      ${prio ? `
        <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-bottom:5px;">
          ${plan.tracking_code ? `<span class="plan-chip-mini tabular">${escapeHtml(plan.tracking_code)}</span>` : ''}
          <span class="prio-badge ${prio.tierMeta.badgeClass}" style="font-size:9.5px;padding:2px 7px;">${escapeHtml(prio.tierMeta.code)} · Skor ${prio.totalScore}</span>
        </div>
      ` : ''}
      <div style="font-size:13px;font-weight:800;color:var(--ink-primary);line-height:1.3;margin-bottom:4px;">${escapeHtml(plan.title)}</div>
      <div style="font-size:11px;color:var(--ink-muted);margin-bottom:8px;">Kel. ${escapeHtml(plan.kelurahan_name)} · ${escapeHtml(formatPlanGeometryLabel(plan))} · ${escapeHtml(plan.opd)}</div>
      <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;padding:6px 8px;border-radius:8px;background:var(--bg-surface);border:1px solid var(--line-subtle);margin-bottom:8px;" class="tabular">
        <span style="color:var(--ink-muted);">Pagu: <strong style="color:var(--accent-sky);">${formatRupiahShort(plan.pagu)}</strong></span>
        <span style="color:${meta.color};font-weight:800;">Fisik ${plan.progress_fisik || 0}%</span>
      </div>
      <button type="button" data-open-plan-detail="${escapeHtml(plan.id)}" class="btn btn-primary" style="width:100%;padding:7px 10px;font-size:11.5px;justify-content:center;">
        <i data-lucide="eye" class="icon-xs"></i> Lihat Detail &amp; Dokumentasi
      </button>
    </div>
  `;
}

function syncPlansBasemapThemeClass(name) {
  const el = document.getElementById('plans-map');
  if (!el) return;
  const isLight = name === 'osm' || name === 'light';
  el.classList.toggle('basemap-light', isLight);
  el.classList.toggle('basemap-dark', !isLight);
}

export function syncDevPlanMapWithTheme(theme = 'dark') {
  if (!plansMap) return;
  const target = theme === 'light' && plansBasemapName === 'dark'
    ? 'light'
    : theme === 'dark' && plansBasemapName === 'light'
    ? 'dark'
    : null;
  if (!target) return;
  const maps = getPlansBasemaps();
  if (!maps[target]) return;
  if (plansActiveTile) plansMap.removeLayer(plansActiveTile);
  plansActiveTile = maps[target].addTo(plansMap);
  plansBasemapName = target;
  syncPlansBasemapThemeClass(target);
  const sel = document.getElementById('plans-basemap-select');
  if (sel) sel.value = target;
}

function renderPlansMap(filteredPlans) {
  if (!plansMap || !plansLayerGroup) return;
  plansLayerGroup.clearLayers();
  plansLayersById = {};

  const labelMap = resolveCollisionsForSimpleMarkers(filteredPlans, plansMap, {
    getLatLng: (p) => getObjectCentroid(p.geometry_type, p.geometry),
    getLabel: (p) => p.title,
  });

  filteredPlans.forEach((plan) => {
    const meta = DEV_PLAN_STATUS_META[plan.status] || DEV_PLAN_STATUS_META.rencana_rkpd;
    const badgeInfo = getRealizationBadgeInfo(plan);
    const isPokir = isPokirProposal(plan);
    const color = badgeInfo.color || meta.color;
    const iconName = isPokir && plan.status === 'usulan_warga'
      ? 'landmark'
      : resolveObjectIcon(
          { name: plan.title, desc_text: plan.deskripsi, icon: plan.icon, attributes: { Jenis: plan.sector } },
          null
        );
    const isSolid = plan.status === 'konstruksi' || plan.status === 'selesai';
    const yearStr = plan.is_multi_year ? `${plan.tahun_mulai}–${plan.tahun_selesai}` : String(plan.tahun_mulai);
    const shortTitle = formatMapShortLabel(plan.title, 26);
    const showLabel = Boolean(labelMap.get(plan.id));
    const dewanLine = isPokir && plan.dewan_nama ? `<br/><span style="color:#f9a8d4;">Dewan: ${escapeHtml(plan.dewan_nama)}</span>` : '';
    const tooltipText = `<strong>${escapeHtml(plan.title)}</strong><br/>${escapeHtml(badgeInfo.short)} (${plan.progress_fisik || 0}%) · ${escapeHtml(yearStr)}${dewanLine}`;

    let layer = null;
    if (plan.geometry_type === 'point' && Array.isArray(plan.geometry)) {
      const pulseClass = plan.status === 'konstruksi' ? 'plan-pin-ongoing' : '';
      layer = L.marker(plan.geometry, {
        zIndexOffset: showLabel ? 120 : 0,
        icon: L.divIcon({
          className: 'gmaps-poi-icon',
          html: `<div class="gmaps-poi-wrap gmaps-plan-pin ${pulseClass}" style="--poi-color:${color};">
            <span class="gmaps-poi-dot"><i data-lucide="${escapeHtml(iconName)}"></i></span>
            ${showLabel ? `<span class="gmaps-poi-label">${escapeHtml(shortTitle)}</span>` : ''}
          </div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        }),
      });
      layer.bindTooltip(tooltipText, { direction: 'top', offset: [0, -14] });
    } else if (plan.geometry_type === 'line' && Array.isArray(plan.geometry) && plan.geometry.length >= 2) {
      layer = L.polyline(plan.geometry, {
        color,
        weight: 4.5,
        opacity: 0.92,
        dashArray: isSolid ? null : '8 6',
      });
      layer.bindTooltip(tooltipText, { sticky: true });

      const centroid = getObjectCentroid('line', plan.geometry);
      if (centroid) {
        const badge = L.marker(centroid, {
          icon: L.divIcon({
            className: 'gmaps-poi-icon',
            html: `<div class="gmaps-poi-wrap gmaps-plan-pin" style="--poi-color:${color};">
              <span class="gmaps-poi-dot"><i data-lucide="${escapeHtml(iconName)}"></i></span>
              ${showLabel ? `<span class="gmaps-poi-label">${escapeHtml(shortTitle)}</span>` : ''}
            </div>`,
            iconSize: [22, 22],
            iconAnchor: [11, 11],
          }),
        });
        badge.on('click', () => layer.openPopup());
        badge.addTo(plansLayerGroup);
      }
    } else if (plan.geometry_type === 'circle' && Array.isArray(plan.geometry)) {
      const radMeters = Math.max(10, Number(plan.radius) || 150);
      layer = L.circle(plan.geometry, {
        radius: radMeters,
        color,
        weight: 2.2,
        dashArray: isSolid ? null : '6 5',
        fillColor: color,
        fillOpacity: 0.18,
      });
      layer.bindTooltip(`${tooltipText}<br/><span style="opacity:.85;">Radius ${Math.round(radMeters)} m</span>`, {
        sticky: true,
      });

      const badge = L.marker(plan.geometry, {
        icon: L.divIcon({
          className: 'gmaps-poi-icon',
          html: `<div class="gmaps-poi-wrap gmaps-plan-pin" style="--poi-color:${color};">
            <span class="gmaps-poi-dot"><i data-lucide="${escapeHtml(iconName)}"></i></span>
            ${showLabel ? `<span class="gmaps-poi-label">${escapeHtml(shortTitle)}</span>` : ''}
          </div>`,
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        }),
      });
      badge.on('click', () => layer.openPopup());
      badge.addTo(plansLayerGroup);
    } else if (plan.geometry_type === 'polygon' && Array.isArray(plan.geometry) && plan.geometry.length >= 3) {
      layer = L.polygon(plan.geometry, {
        color,
        weight: 2,
        dashArray: isSolid ? null : '6 5',
        fillColor: color,
        fillOpacity: 0.2,
      });
      layer.bindTooltip(tooltipText, { sticky: true });

      const centroid = getObjectCentroid('polygon', plan.geometry);
      if (centroid) {
        const badge = L.marker(centroid, {
          icon: L.divIcon({
            className: 'gmaps-poi-icon',
            html: `<div class="gmaps-poi-wrap gmaps-plan-pin" style="--poi-color:${color};">
              <span class="gmaps-poi-dot"><i data-lucide="${escapeHtml(iconName)}"></i></span>
              ${showLabel ? `<span class="gmaps-poi-label">${escapeHtml(shortTitle)}</span>` : ''}
            </div>`,
            iconSize: [22, 22],
            iconAnchor: [11, 11],
          }),
        });
        badge.on('click', () => layer.openPopup());
        badge.addTo(plansLayerGroup);
      }
    }

    if (layer) {
      layer.bindPopup(() => buildCompactPopupHtml(plan), { maxWidth: 320 });
      layer.on('click', () => {
        selectedPlanId = plan.id;
        highlightSelectedCard();
      });
      layer.addTo(plansLayerGroup);
      plansLayersById[plan.id] = layer;
    }
  });

  refreshIcons(document.getElementById('plans-map'));
}

function highlightSelectedCard() {
  document.querySelectorAll('.plan-card[data-plan-id]').forEach((el) => {
    el.classList.toggle('selected', el.dataset.planId === selectedPlanId);
  });
}

function hasActiveFilters() {
  const q = (document.getElementById('plans-search-input')?.value || '').trim();
  const s = document.getElementById('plans-filter-status')?.value || 'all';
  const k = document.getElementById('plans-filter-kec')?.value || 'all';
  const sec = document.getElementById('plans-filter-sector')?.value || 'all';
  const opd = document.getElementById('plans-filter-opd')?.value || 'all';
  const ch = document.getElementById('plans-filter-channel')?.value || 'all';
  return Boolean(q || s !== 'all' || k !== 'all' || sec !== 'all' || opd !== 'all' || ch !== 'all' || activeYearFilter !== 'all');
}

function renderPlansCards(filteredPlans) {
  const container = document.getElementById('plans-cards-container');
  const countEl = document.getElementById('plans-list-count');
  const clearBtn = document.getElementById('btn-plans-clear-filters');
  if (!container) return;

  if (countEl) countEl.textContent = `${filteredPlans.length} proyek ditampilkan`;
  if (clearBtn) clearBtn.classList.toggle('hidden', !hasActiveFilters());

  const mode = getDevPlanMode();
  const role = appState.currentUser.role;
  const totalInBucket = getActiveDevPlanList(mode).length;

  if (filteredPlans.length === 0) {
    if (mode === 'real' && totalInBucket === 0) {
      container.innerHTML = `
        <div class="plans-empty-state">
          <div class="plans-empty-icon"><i data-lucide="hard-hat" class="icon-lg" style="color:var(--accent-sky);"></i></div>
          <h4>Data Riil Rencana Pembangunan Masih Kosong</h4>
          <p>Ruang <strong>Data Riil BAPPERIDA</strong> sengaja disiapkan kosong agar tidak bercampur dengan data simulasi. Anda dapat melihat pratinjau lengkap lewat Contoh Demo atau langsung mengajukan Usulan Warga.</p>
          <div style="display:flex;flex-direction:column;gap:8px;width:100%;max-width:280px;">
            <button type="button" id="btn-empty-try-demo" class="btn btn-primary" style="justify-content:center;">
              <i data-lucide="sparkles" class="icon-xs"></i> Lihat Contoh Demo (${getActiveDevPlanList('demo').length} Proyek)
            </button>
            <button type="button" id="btn-empty-citizen-prop" class="btn btn-ghost" style="justify-content:center;border-color:rgba(139,92,246,0.45);color:#c4b5fd;">
              <i data-lucide="megaphone" class="icon-xs"></i> Ajukan Usulan Warga
            </button>
            <button type="button" id="btn-empty-pokir-prop" class="btn btn-ghost" style="justify-content:center;border-color:rgba(236,72,153,0.45);color:#f9a8d4;">
              <i data-lucide="landmark" class="icon-xs"></i> Ajukan Usulan Reses / Pokir
            </button>
            ${role !== 'visitor' ? `
              <button type="button" id="btn-empty-add-real" class="btn btn-emerald" style="justify-content:center;">
                <i data-lucide="plus" class="icon-xs"></i> Input Rencana Proyek Pertama
              </button>
            ` : ''}
          </div>
        </div>
      `;
      container.querySelector('#btn-empty-try-demo')?.addEventListener('click', () => {
        setDevPlanMode('demo');
        showToast(`Menampilkan ${getActiveDevPlanList('demo').length} proyek Contoh Demo Kota Tegal.`, 'info');
      });
      container.querySelector('#btn-empty-citizen-prop')?.addEventListener('click', () => openCitizenProposalModal({ channel: 'warga' }));
      container.querySelector('#btn-empty-pokir-prop')?.addEventListener('click', () => openCitizenProposalModal({ channel: 'reses_pokir' }));
      container.querySelector('#btn-empty-add-real')?.addEventListener('click', () => openDevPlanFormModal());
      refreshIcons(container);
      return;
    }

    container.innerHTML = `
      <div class="plans-empty-state">
        <div class="plans-empty-icon"><i data-lucide="search" class="icon-lg" style="color:var(--ink-muted);"></i></div>
        <h4>Tidak Ada Proyek yang Cocok</h4>
        <p>Coba ubah kata kunci pencarian, status, atau pilih "Semua Tahun".</p>
        <button type="button" id="btn-empty-reset-filters" class="btn btn-ghost">Reset Semua Filter</button>
      </div>
    `;
    container.querySelector('#btn-empty-reset-filters')?.addEventListener('click', clearAllPlanFilters);
    refreshIcons(container);
    return;
  }

  container.innerHTML = filteredPlans
    .map((plan) => {
      const badge = getRealizationBadgeInfo(plan);
      const meta = DEV_PLAN_STATUS_META[plan.status] || DEV_PLAN_STATUS_META.rencana_rkpd;
      const thumb = getPreviewPhotoForPlan(plan);
      const yearStr = plan.is_multi_year ? `${plan.tahun_mulai}–${plan.tahun_selesai}` : String(plan.tahun_mulai);
      const supported = isPlanSupported(plan.id);
      const draftTag =
        plan.visibility === 'draft'
          ? '<span class="plan-chip-mini" style="background:rgba(245,158,11,0.18);color:#fbbf24;">DRAF</span>'
          : plan.moderation_status === 'pending'
          ? '<span class="plan-chip-mini" style="background:rgba(139,92,246,0.22);color:#c4b5fd;">MODERASI</span>'
          : '';
      const prio = isCitizenOriginPlan(plan) ? evaluatePlanPriority(plan) : null;

      return `
        <article class="plan-card ${selectedPlanId === plan.id ? 'selected' : ''}" data-plan-id="${escapeHtml(plan.id)}">
          <div class="plan-card-top">
            ${thumb ? `<img data-media-src="${escapeHtml(thumb)}" alt="${escapeHtml(plan.title)}" class="plan-card-thumb" />` : `<div class="plan-card-thumb plan-card-thumb-empty"><i data-lucide="image" class="icon-md" style="color:var(--ink-muted);"></i></div>`}
            <div style="flex:1;min-width:0;">
              <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-bottom:4px;">
                <span class="realized-badge ${badge.cls}">${escapeHtml(badge.short)}</span>
                <span class="plan-chip-mini">${escapeHtml(yearStr)}</span>
                ${prio ? `<span class="prio-badge ${prio.tierMeta.badgeClass}" style="font-size:9.5px;padding:1.5px 6px;">${escapeHtml(prio.tierMeta.code)} · ${prio.totalScore}</span>` : ''}
                ${plan.tracking_code ? `<span class="plan-chip-mini tabular">${escapeHtml(plan.tracking_code)}</span>` : ''}
                ${plan.is_multi_year ? '<span class="plan-chip-mini" style="background:rgba(56,189,248,0.16);color:#38bdf8;">Multi-Years</span>' : ''}
                ${draftTag}
              </div>
              <h4 class="plan-card-title">${escapeHtml(plan.title)}</h4>
              <div class="plan-card-meta">Kel. ${escapeHtml(plan.kelurahan_name)} · Kec. ${escapeHtml(plan.kecamatan)}</div>
              ${isPokirProposal(plan) && plan.dewan_nama ? `<div class="plan-card-meta" style="color:#f472b6;font-weight:700;">Dewan: ${escapeHtml(plan.dewan_nama)}</div>` : ''}
              <div class="plan-card-meta">${escapeHtml(plan.opd)}</div>
            </div>
          </div>

          <div class="plan-card-progress-row tabular">
            <div class="plan-mini-bar"><span style="width:${Math.max(0, Math.min(100, plan.progress_fisik || 0))}%;background:${meta.color};"></span></div>
            <span style="font-size:11px;font-weight:800;color:${meta.color};">${plan.progress_fisik || 0}%</span>
            <span style="font-size:11px;font-weight:700;color:var(--accent-sky);">${formatRupiahShort(plan.pagu)}</span>
          </div>

          <div class="plan-card-actions">
            <button type="button" class="btn btn-ghost plan-btn-zoom" data-zoom-plan="${escapeHtml(plan.id)}" style="padding:5px 9px;font-size:11px;">
              <i data-lucide="map-pin" class="icon-xs"></i> Lokasi
            </button>
            <button type="button" class="btn btn-ghost plan-btn-support ${supported ? 'supported' : ''}" data-support-plan="${escapeHtml(plan.id)}" style="padding:5px 9px;font-size:11px;">
              <i data-lucide="thumbs-up" class="icon-xs"></i> <span class="tabular">${plan.supports || 0}</span>
            </button>
            <button type="button" class="btn btn-primary" data-detail-plan="${escapeHtml(plan.id)}" style="padding:5px 10px;font-size:11px;margin-left:auto;">
              Detail &amp; Foto <i data-lucide="chevron-right" class="icon-xs"></i>
            </button>
          </div>
        </article>
      `;
    })
    .join('');

  container.querySelectorAll('[data-zoom-plan]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      focusDevPlanOnMap(btn.dataset.zoomPlan);
    });
  });

  container.querySelectorAll('[data-support-plan]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const res = togglePlanSupport(btn.dataset.supportPlan);
      if (res) {
        showToast(res.supported ? 'Dukungan Anda dicatat.' : 'Dukungan dibatalkan.', 'info');
      }
    });
  });

  container.querySelectorAll('[data-detail-plan]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openDevPlanDetailById(btn.dataset.detailPlan);
    });
  });

  container.querySelectorAll('.plan-card[data-plan-id]').forEach((card) => {
    card.addEventListener('click', () => {
      focusDevPlanOnMap(card.dataset.planId);
    });
  });

  refreshIcons(container);
  hydrateMediaImages(container);
}

export function focusDevPlanOnMap(planId) {
  const list = getVisibleDevPlans();
  const plan = list.find((p) => p.id === planId);
  if (!plan) return;
  selectedPlanId = plan.id;
  highlightSelectedCard();

  if (activeSubTab !== 'map') {
    switchPlansSubTab('map');
  }
  if (!plansMap) return;

  plansMap.invalidateSize();
  if (plan.geometry_type === 'point' && Array.isArray(plan.geometry)) {
    plansMap.setView(plan.geometry, 16);
  } else if (plan.geometry_type === 'circle' && Array.isArray(plan.geometry)) {
    const rad = Math.max(50, Number(plan.radius) || 150);
    const bounds =
      plansLayersById[plan.id]?.getBounds?.() ||
      L.latLng(plan.geometry[0], plan.geometry[1]).toBounds(rad * 2.4);
    plansMap.fitBounds(bounds, { padding: [50, 50], maxZoom: 16 });
  } else if (Array.isArray(plan.geometry) && plan.geometry.length) {
    plansMap.fitBounds(L.latLngBounds(plan.geometry), { padding: [50, 50], maxZoom: 16 });
  }
  setTimeout(() => {
    plansLayersById[plan.id]?.openPopup();
  }, 160);
}

function buildStepperHtml(plan) {
  const activeKey = plan.status;
  const activeIdx = DEV_PLAN_STEPPER_STAGES.indexOf(activeKey);
  const isDelayed = activeKey === 'tertunda';

  const stepsHtml = DEV_PLAN_STEPPER_STAGES.map((stageKey, idx) => {
    const meta = DEV_PLAN_STATUS_META[stageKey];
    let stateClass = 'step-future';
    if (!isDelayed) {
      if (idx < activeIdx || activeKey === 'selesai') stateClass = 'step-done';
      else if (idx === activeIdx) stateClass = 'step-active';
    } else if (idx <= 2) {
      stateClass = 'step-done';
    }
    return `
      <div class="plan-step-node ${stateClass}">
        <div class="plan-step-dot">${stateClass === 'step-done' ? '✓' : idx + 1}</div>
        <div class="plan-step-label">${escapeHtml(meta.shortLabel)}</div>
      </div>
    `;
  }).join('');

  const delayedBanner = isDelayed
    ? `
      <div style="margin-top:10px;padding:10px 12px;border-radius:10px;background:rgba(244,63,94,0.14);border:1px solid rgba(244,63,94,0.4);color:#fecdd3;font-size:12px;">
        <strong><i data-lucide="alert-triangle" class="icon-xs"></i> Alasan Penundaan (Transparansi Publik):</strong>
        <div style="margin-top:4px;line-height:1.5;">${escapeHtml(plan.alasan_tunda || 'Penjadwalan ulang sedang dikoordinasikan oleh OPD teknis.')}</div>
      </div>
    `
    : '';

  return `<div class="plan-stepper-wrap"><div class="plan-stepper">${stepsHtml}</div>${delayedBanner}</div>`;
}

function resolveBeforeAfterPair(plan, modePref = 'auto') {
  const ph = plan.photos || {};
  const beforeImg = ph.before?.[0] || null;
  const conceptImg = ph.concept?.[0] || null;
  const progressImg = ph.progress?.[0] || null;
  const afterImg = ph.after?.[0] || null;

  const options = [];
  if (beforeImg && afterImg) {
    options.push({ key: 'before_after', label: 'Eksisting vs Hasil Akhir', left: beforeImg, right: afterImg, leftTag: 'BEFORE (Eksisting)', rightTag: 'AFTER (Selesai)' });
  }
  if (beforeImg && conceptImg) {
    options.push({ key: 'before_concept', label: 'Eksisting vs Desain Konsep', left: beforeImg, right: conceptImg, leftTag: 'BEFORE (Eksisting)', rightTag: 'DESAIN KONSEP' });
  }
  if (beforeImg && progressImg) {
    options.push({ key: 'before_progress', label: 'Eksisting vs Progres', left: beforeImg, right: progressImg, leftTag: 'BEFORE (Eksisting)', rightTag: 'PROGRES LAPANGAN' });
  }

  if (options.length === 0) return { active: null, options: [] };
  const chosen = options.find((o) => o.key === modePref) || options[0];
  return { active: chosen, options };
}

function renderBeforeAfterHtml(plan) {
  const { active, options } = resolveBeforeAfterPair(plan, activeDetailBaMode);
  if (!active) return '';

  const tabsHtml =
    options.length > 1
      ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
          ${options
            .map(
              (o) => `<button type="button" class="btn ${o.key === active.key ? 'btn-primary' : 'btn-ghost'}" data-ba-mode="${o.key}" style="padding:4px 10px;font-size:11px;">${escapeHtml(o.label)}</button>`
            )
            .join('')}
        </div>`
      : '';

  return `
    <div class="panel-card" style="padding:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
        <h4 style="margin:0;font-family:var(--font-display);font-size:13.5px;display:flex;align-items:center;gap:6px;">
          <i data-lucide="sliders-horizontal" class="icon-xs" style="color:var(--accent-sky);"></i> Perbandingan Interaktif Before – After
        </h4>
        <span style="font-size:10.5px;color:var(--ink-muted);">Geser garis tengah untuk membandingkan</span>
      </div>
      ${tabsHtml}
      <div class="ba-slider-container" style="--ba-pos:50%;">
        <img data-media-src="${escapeHtml(active.right.url)}" alt="${escapeHtml(active.rightTag)}" class="ba-img ba-img-after" />
        <div class="ba-img-before-wrap">
          <img data-media-src="${escapeHtml(active.left.url)}" alt="${escapeHtml(active.leftTag)}" class="ba-img ba-img-before" />
        </div>
        <div class="ba-divider"><span class="ba-handle">↔</span></div>
        <span class="ba-corner-tag ba-tag-left">${escapeHtml(active.leftTag)}</span>
        <span class="ba-corner-tag ba-tag-right">${escapeHtml(active.rightTag)}</span>
        <input type="range" min="0" max="100" value="50" class="ba-range" aria-label="Geser perbandingan Before dan After" />
      </div>
    </div>
  `;
}

function renderPhotoGalleryHtml(plan, role) {
  const photos = plan.photos || { before: [], concept: [], progress: [], after: [] };
  const phaseDefs = [
    { key: 'before', label: '1. Eksisting / Before', list: photos.before || [] },
    { key: 'concept', label: '2. Desain / Konsep', list: photos.concept || [] },
    { key: 'progress', label: '3. Progres Lapangan', list: photos.progress || [] },
    { key: 'after', label: '4. Hasil Akhir', list: photos.after || [] },
  ];

  if (!phaseDefs.find((p) => p.key === activeDetailPhotoPhase && p.list.length)) {
    const firstNonEmpty = phaseDefs.find((p) => p.list.length > 0);
    if (firstNonEmpty) activeDetailPhotoPhase = firstNonEmpty.key;
  }

  const activeList = (phaseDefs.find((p) => p.key === activeDetailPhotoPhase) || phaseDefs[0]).list;

  return `
    <div class="panel-card" style="padding:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
        <h4 style="margin:0;font-family:var(--font-display);font-size:13.5px;display:flex;align-items:center;gap:6px;">
          <i data-lucide="image" class="icon-xs" style="color:var(--accent-emerald);"></i> Galeri Dokumentasi 4 Fase
        </h4>
        ${role !== 'visitor' ? `
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <input type="text" id="detail-quick-photo-url" class="field-input" style="padding:5px 8px;font-size:11px;min-width:190px;" placeholder="Link Google Drive / URL foto..." />
            <input type="text" id="detail-quick-photo-caption" class="field-input" style="padding:5px 8px;font-size:11px;width:140px;" placeholder="Keterangan..." />
            <button type="button" id="btn-detail-quick-add-photo" class="btn btn-ghost" style="padding:4px 10px;font-size:11px;white-space:nowrap;">
              <i data-lucide="plus" class="icon-xs"></i> Tambah Foto
            </button>
          </div>
        ` : ''}
      </div>

      <div class="plan-photo-tabs">
        ${phaseDefs
          .map(
            (ph) => `
            <button type="button" class="plan-photo-tab ${activeDetailPhotoPhase === ph.key ? 'active' : ''}" data-photo-phase="${ph.key}">
              ${escapeHtml(ph.label)} <span class="tabular">(${ph.list.length})</span>
            </button>
          `
          )
          .join('')}
      </div>

      ${activeList.length
        ? `<div class="plan-photo-grid">
            ${activeList
              .map(
                (item) => `
                <figure class="plan-photo-card">
                  <img data-media-src="${escapeHtml(item.url)}" alt="${escapeHtml(item.caption)}" />
                  <figcaption>
                    <div style="font-weight:600;color:var(--ink-primary);line-height:1.35;">${escapeHtml(item.caption || 'Dokumentasi Proyek')}</div>
                    <div style="font-size:10px;color:var(--ink-muted);margin-top:2px;">${escapeHtml(item.date || '')}</div>
                  </figcaption>
                </figure>
              `
              )
              .join('')}
          </div>`
        : `<div style="padding:20px;text-align:center;font-size:12px;color:var(--ink-muted);background:var(--bg-surface);border-radius:10px;">Belum ada foto untuk fase ini.</div>`}
    </div>
  `;
}

export function openDevPlanDetailById(planId) {
  const list = getVisibleDevPlans();
  const plan = list.find((p) => p.id === planId);
  if (!plan) {
    showToast('Data proyek tidak ditemukan pada mode saat ini.', 'info');
    return;
  }

  selectedPlanId = plan.id;
  activeDetailBaMode = 'auto';
  highlightSelectedCard();

  const modal = document.getElementById('modal-devplan-detail');
  const titleEl = document.getElementById('devplan-detail-title');
  const subEl = document.getElementById('devplan-detail-subtitle');
  const body = document.getElementById('devplan-detail-body');
  if (!modal || !body) return;

  const role = appState.currentUser.role;
  const badge = getRealizationBadgeInfo(plan);
  const meta = DEV_PLAN_STATUS_META[plan.status] || DEV_PLAN_STATUS_META.rencana_rkpd;
  const supported = isPlanSupported(plan.id);
  const serapanPct = plan.pagu > 0 ? Math.min(100, Math.round(((Number(plan.serapan) || 0) / Number(plan.pagu)) * 100)) : 0;
  const yearRange = plan.is_multi_year ? `${plan.tahun_mulai} – ${plan.tahun_selesai} (Multi-Years)` : String(plan.tahun_mulai);

  if (titleEl) titleEl.textContent = plan.title;
  if (subEl) subEl.textContent = `Kel. ${plan.kelurahan_name}, Kec. ${plan.kecamatan} · ${plan.sector} · Tahun ${yearRange}`;

  const visibleFeedbacks = (plan.feedbacks || []).filter((fb) =>
    role === 'visitor' ? fb.status === 'approved' : true
  );

  const milestonesHtml = Array.isArray(plan.yearly_milestones) && plan.yearly_milestones.length
    ? `<div style="margin-top:10px;display:flex;flex-direction:column;gap:6px;">
        <div style="font-size:11px;font-weight:700;color:var(--accent-sky);">Target Tahunan (Roadmap):</div>
        ${plan.yearly_milestones
          .map(
            (m) => `<div style="font-size:11.5px;padding:6px 9px;border-radius:8px;background:var(--bg-surface);border:1px solid var(--line-subtle);"><strong>${escapeHtml(String(m.year))}:</strong> ${escapeHtml(m.target)}</div>`
          )
          .join('')}
      </div>`
    : '';

  const docsHtml = Array.isArray(plan.documents) && plan.documents.length
    ? plan.documents
        .map((doc) => {
          const url = safeUrl(doc.url);
          if (!url) return '';
          return `<a href="${url}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost" style="justify-content:flex-start;font-size:11.5px;"><i data-lucide="file-text" class="icon-xs" style="color:var(--accent-sky);"></i> ${escapeHtml(doc.title)} <i data-lucide="external-link" class="icon-xs" style="margin-left:auto;"></i></a>`;
        })
        .join('')
    : '<div style="font-size:11.5px;color:var(--ink-muted);">Belum ada tautan dokumen PDF terlampir.</div>';

  const historyHtml = Array.isArray(plan.history) && plan.history.length
    ? plan.history
        .map((h) => {
          const st = DEV_PLAN_STATUS_META[h.status]?.shortLabel || h.status;
          return `
            <div style="padding:8px 10px;border-left:2px solid ${DEV_PLAN_STATUS_META[h.status]?.color || '#38bdf8'};background:var(--bg-surface);border-radius:0 8px 8px 0;">
              <div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--ink-muted);margin-bottom:2px;">
                <strong>${escapeHtml(st)} (${h.progress || 0}%) · ${escapeHtml(h.by || 'OPD')}</strong>
                <span class="tabular">${escapeHtml(h.date || '')}</span>
              </div>
              <div style="font-size:12px;color:var(--ink-primary);">${escapeHtml(h.note)}</div>
            </div>
          `;
        })
        .join('')
    : '<div style="font-size:11.5px;color:var(--ink-muted);">Belum ada riwayat pembaruan.</div>';

  const isAdmin = role === 'admin';
  const hpDigits = isAdmin && plan.pengusul_hp ? String(plan.pengusul_hp).replace(/\D/g, '') : '';
  const waDigits = hpDigits.startsWith('0') ? `62${hpDigits.slice(1)}` : hpDigits;
  const privateContactHtml =
    isAdmin && (plan.pengusul_hp || plan.submitted_by_email)
      ? `<div style="margin-top:6px;padding-top:6px;border-top:1px dashed rgba(245,158,11,0.35);font-size:11.5px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
          ${plan.pengusul_hp ? `<span><strong>No. HP/WA Pengusul:</strong> <span class="tabular">${escapeHtml(plan.pengusul_hp)}</span>${waDigits.length >= 8 ? ` · <a href="https://wa.me/${escapeHtml(waDigits)}" target="_blank" rel="noopener noreferrer" style="color:#34d399;font-weight:700;">Hubungi WA</a>` : ''}</span>` : ''}
          ${plan.submitted_by_email ? `<span><strong>Email Akun:</strong> ${escapeHtml(plan.submitted_by_email)}</span>` : ''}
        </div>`
      : '';

  const internalNotesHtml =
    role !== 'visitor'
      ? `<div class="panel-card" style="padding:12px;border-color:rgba(245,158,11,0.35);background:rgba(245,158,11,0.08);">
          <div style="font-size:11px;font-weight:800;color:#fbbf24;margin-bottom:4px;display:flex;align-items:center;gap:6px;">
            <i data-lucide="lock" class="icon-xs"></i> Catatan Internal Pegawai &amp; Pimpinan (Tersembunyi dari Publik)
          </div>
          <div style="font-size:12px;color:var(--ink-secondary);">${escapeHtml(plan.internal_notes || 'Belum ada catatan internal khusus.')}</div>
          ${privateContactHtml}
        </div>`
      : '';

  const isCitizen = isCitizenOriginPlan(plan);
  const isPokir = isPokirProposal(plan);
  const memberMeta = isPokir ? findDprdMemberByName(plan.dewan_nama) : null;
  const dewanRoleText = plan.dewan_jabatan || memberMeta?.jabatan || '';
  const pokirCardHtml = isPokir
    ? `
      <div class="panel-card" style="padding:12px 14px;border-color:rgba(236,72,153,0.42);background:rgba(236,72,153,0.08);display:flex;flex-direction:column;gap:6px;">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <span class="badge-chip badge-pokir"><i data-lucide="landmark" class="icon-xs"></i> Jalur Reses / Pokir DPRD</span>
          ${plan.reses_masa ? `<span class="badge-chip badge-sky">${escapeHtml(plan.reses_masa)}</span>` : ''}
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;font-size:11.5px;margin-top:2px;">
          <div>
            <span style="color:var(--ink-muted);display:block;font-size:10px;">Anggota Dewan Pengampu</span>
            <strong style="color:var(--ink-primary);">${escapeHtml(plan.dewan_nama || '-')}</strong>
            ${dewanRoleText ? `<span style="display:block;font-size:10.5px;color:#f472b6;font-weight:700;">${escapeHtml(dewanRoleText)}</span>` : ''}
          </div>
          <div><span style="color:var(--ink-muted);display:block;font-size:10px;">Fraksi / Dapil</span><strong>${escapeHtml([plan.dewan_fraksi, plan.dewan_dapil].filter(Boolean).join(' · ') || '-')}</strong></div>
          <div><span style="color:var(--ink-muted);display:block;font-size:10px;">Konstituen / Pengusul</span><strong>${escapeHtml(plan.pengusul || '-')}</strong></div>
          ${plan.submitted_by_name ? `<div><span style="color:var(--ink-muted);display:block;font-size:10px;">Diinput via Akun</span><strong>${escapeHtml(plan.submitted_by_name)}</strong></div>` : ''}
        </div>
      </div>
    `
    : '';
  const prio = isCitizen ? evaluatePlanPriority(plan) : null;
  const weights = getPriorityWeights();
  const priorityCardHtml = prio
    ? `
      <div class="panel-card" style="padding:14px;display:flex;flex-direction:column;gap:10px;border-color:${prio.tierMeta.color}55;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="prio-badge ${prio.tierMeta.badgeClass}">${escapeHtml(prio.tierMeta.label)}</span>
            ${plan.tracking_code ? `<span class="badge-chip badge-sky tabular">${escapeHtml(plan.tracking_code)}</span>` : ''}
            <span class="badge-chip ${prio.decisionMeta.badgeClass}">${escapeHtml(prio.decisionMeta.label)}</span>
            ${prio.isOverridden ? '<span class="badge-chip badge-amber">Override BAPPERIDA</span>' : ''}
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <strong class="tabular" style="font-family:var(--font-display);font-size:18px;color:${prio.tierMeta.color};">${prio.totalScore}<span style="font-size:11px;color:var(--ink-muted);">/100</span></strong>
            ${role === 'admin' ? `
              <button type="button" id="btn-detail-eval-prio" class="btn btn-primary" style="padding:5px 10px;font-size:11px;">
                <i data-lucide="award" class="icon-xs"></i> Nilai / Atur Prioritas
              </button>
            ` : ''}
          </div>
        </div>

        <div class="prio-mini-bars tabular" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;">
          <div style="background:var(--bg-surface);padding:7px 9px;border-radius:8px;border:1px solid var(--line-subtle);">
            <div style="font-size:10px;color:var(--ink-muted);">Urgensi (${weights.urgensi}%)</div>
            <strong style="font-size:13px;">${prio.pillars.urgensi}/100</strong>
          </div>
          <div style="background:var(--bg-surface);padding:7px 9px;border-radius:8px;border:1px solid var(--line-subtle);" title="${escapeHtml(prio.spasialReason)}">
            <div style="font-size:10px;color:var(--ink-muted);">Bukti Spasial (${weights.spasial}%)</div>
            <strong style="font-size:13px;">${prio.pillars.spasial}/100</strong>
          </div>
          <div style="background:var(--bg-surface);padding:7px 9px;border-radius:8px;border:1px solid var(--line-subtle);">
            <div style="font-size:10px;color:var(--ink-muted);">Dukungan (${weights.dukungan}%)</div>
            <strong style="font-size:13px;">${prio.pillars.dukungan}/100</strong>
          </div>
          <div style="background:var(--bg-surface);padding:7px 9px;border-radius:8px;border:1px solid var(--line-subtle);">
            <div style="font-size:10px;color:var(--ink-muted);">Kesiapan (${weights.kesiapan}%)</div>
            <strong style="font-size:13px;">${prio.pillars.kesiapan}/100</strong>
          </div>
        </div>

        <div style="font-size:11.5px;color:var(--ink-secondary);line-height:1.5;background:var(--bg-surface);padding:9px 11px;border-radius:9px;border-left:3px solid ${prio.tierMeta.color};">
          <div><strong>Alasan Resmi BAPPERIDA:</strong> ${escapeHtml(prio.decisionReason)}</div>
          <div style="font-size:10.5px;color:var(--ink-muted);margin-top:3px;">Analisis Spasial Kota Tegal: ${escapeHtml(prio.spasialReason)}${prio.evaluatedBy ? ` · Dinilai oleh ${escapeHtml(prio.evaluatedBy)}` : ''}</div>
        </div>
      </div>
    `
    : '';

  body.innerHTML = `
    <!-- Top Realization & Action Banner -->
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;padding:12px 14px;border-radius:12px;background:var(--bg-surface);border:1px solid var(--line-subtle);">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <span class="realized-badge ${badge.cls}" style="font-size:11px;padding:4px 10px;">${escapeHtml(badge.text)}</span>
        <span class="badge-chip badge-sky">${escapeHtml(yearRange)}</span>
        <span class="badge-chip badge-sky">${escapeHtml(formatPlanGeometryLabel(plan))}</span>
        ${plan.visibility === 'draft' ? '<span class="badge-chip badge-amber">DRAF INTERNAL</span>' : ''}
        ${plan.moderation_status === 'pending' ? '<span class="badge-chip" style="background:rgba(139,92,246,0.2);color:#c4b5fd;">MENUNGGU MODERASI</span>' : ''}
      </div>

      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        <button type="button" id="btn-detail-support" class="btn btn-ghost ${supported ? 'supported' : ''}" style="font-size:11.5px;">
          <i data-lucide="thumbs-up" class="icon-xs"></i> Dukung / Pantau (<span class="tabular">${plan.supports || 0}</span>)
        </button>
        ${role !== 'visitor' ? `
          <button type="button" id="btn-detail-update-stage" class="btn btn-primary" style="font-size:11.5px;">
            <i data-lucide="trending-up" class="icon-xs"></i> Update Progres
          </button>
          <button type="button" id="btn-detail-edit" class="btn btn-ghost" style="font-size:11.5px;">
            <i data-lucide="edit" class="icon-xs"></i> Edit
          </button>
        ` : ''}
        ${role === 'admin' ? `
          <button type="button" id="btn-detail-delete" class="btn btn-danger" style="font-size:11.5px;">
            <i data-lucide="trash-2" class="icon-xs"></i>
          </button>
        ` : ''}
      </div>
    </div>

    ${pokirCardHtml}

    ${priorityCardHtml}

    ${buildStepperHtml(plan)}

    ${renderBeforeAfterHtml(plan)}

    ${renderPhotoGalleryHtml(plan, role)}

    <!-- Info + Budget Grid -->
    <div class="detail-two-col">
      <div class="panel-card" style="padding:14px;display:flex;flex-direction:column;gap:8px;">
        <h4 style="margin:0;font-family:var(--font-display);font-size:13.5px;">Rencana &amp; Manfaat Pembangunan</h4>
        <p style="margin:0;font-size:12.5px;color:var(--ink-secondary);line-height:1.6;">${escapeHtml(plan.deskripsi)}</p>
        ${plan.manfaat ? `<div style="font-size:12px;color:#a7f3d0;background:rgba(16,185,129,0.1);padding:8px 10px;border-radius:8px;border:1px solid rgba(16,185,129,0.25);"><strong>Manfaat:</strong> ${escapeHtml(plan.manfaat)}</div>` : ''}
        ${milestonesHtml}
      </div>

      <div class="panel-card tabular" style="padding:14px;display:flex;flex-direction:column;gap:10px;">
        <h4 style="margin:0;font-family:var(--font-display);font-size:13.5px;display:flex;align-items:center;gap:6px;">
          <i data-lucide="wallet" class="icon-xs" style="color:var(--accent-sky);"></i> Anggaran, Progres &amp; Penanggung Jawab
        </h4>

        <div>
          <div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:4px;">
            <span style="color:var(--ink-muted);">Progres Fisik Lapangan</span>
            <strong style="color:${meta.color};">${plan.progress_fisik || 0}%</strong>
          </div>
          <div class="plan-mini-bar" style="height:8px;"><span style="width:${plan.progress_fisik || 0}%;background:${meta.color};"></span></div>
        </div>

        <div>
          <div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:4px;">
            <span style="color:var(--ink-muted);">Serapan Anggaran (${serapanPct}%)</span>
            <strong style="color:var(--accent-sky);">${formatRupiahShort(plan.serapan)} / ${formatRupiahShort(plan.pagu)}</strong>
          </div>
          <div class="plan-mini-bar" style="height:8px;"><span style="width:${serapanPct}%;background:var(--accent-sky);"></span></div>
          <div style="font-size:10.5px;color:var(--ink-muted);margin-top:3px;">Pagu Penuh: ${formatRupiahFull(plan.pagu)}</div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:11.5px;">
          <div style="background:var(--bg-surface);padding:8px;border-radius:8px;"><span style="color:var(--ink-muted);display:block;font-size:10px;">OPD Pelaksana</span><strong>${escapeHtml(plan.opd)}</strong></div>
          <div style="background:var(--bg-surface);padding:8px;border-radius:8px;"><span style="color:var(--ink-muted);display:block;font-size:10px;">Sumber Dana</span><strong>${escapeHtml(plan.sumber_dana)}</strong></div>
          <div style="background:var(--bg-surface);padding:8px;border-radius:8px;"><span style="color:var(--ink-muted);display:block;font-size:10px;">Pelaksana / Kontraktor</span><strong>${escapeHtml(plan.pelaksana || '-')}</strong></div>
          <div style="background:var(--bg-surface);padding:8px;border-radius:8px;"><span style="color:var(--ink-muted);display:block;font-size:10px;">Jadwal Target</span><strong>${escapeHtml(plan.target_mulai || '-')} s.d. ${escapeHtml(plan.target_selesai || '-')}</strong></div>
        </div>
      </div>
    </div>

    ${internalNotesHtml}

    <!-- Documents & History -->
    <div class="detail-two-col">
      <div class="panel-card" style="padding:14px;display:flex;flex-direction:column;gap:8px;">
        <h4 style="margin:0;font-family:var(--font-display);font-size:13.5px;display:flex;align-items:center;gap:6px;">
          <i data-lucide="paperclip" class="icon-xs" style="color:var(--accent-sky);"></i> Dokumen Pendukung (DED / KAK / RAB)
        </h4>
        ${docsHtml}
      </div>

      <div class="panel-card" style="padding:14px;display:flex;flex-direction:column;gap:8px;">
        <h4 style="margin:0;font-family:var(--font-display);font-size:13.5px;display:flex;align-items:center;gap:6px;">
          <i data-lucide="history" class="icon-xs" style="color:var(--accent-amber);"></i> Riwayat Progres &amp; Tahapan
        </h4>
        <div style="display:flex;flex-direction:column;gap:8px;max-height:190px;overflow-y:auto;">
          ${historyHtml}
        </div>
      </div>
    </div>

    <!-- Citizen Feedback & Official OPD Response -->
    <div class="panel-card" style="padding:14px;display:flex;flex-direction:column;gap:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <h4 style="margin:0;font-family:var(--font-display);font-size:13.5px;display:flex;align-items:center;gap:6px;">
          <i data-lucide="message-square" class="icon-xs" style="color:#c084fc;"></i> Aspirasi &amp; Laporan Lapangan Warga (${visibleFeedbacks.length})
        </h4>
        <span style="font-size:10.5px;color:var(--ink-muted);">Laporan warga masuk antrean moderasi agar tetap konstruktif</span>
      </div>

      <div style="display:flex;flex-direction:column;gap:8px;">
        ${visibleFeedbacks.length
          ? visibleFeedbacks
              .map(
                (fb) => `
              <div style="padding:10px 12px;border-radius:10px;background:var(--bg-surface);border:1px solid var(--line-subtle);">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
                  <div style="font-size:12px;font-weight:700;color:var(--ink-primary);">
                    ${escapeHtml(fb.author)} <span class="badge-chip badge-sky" style="margin-left:4px;">${escapeHtml(fb.category)}</span>
                    ${fb.status === 'pending' ? '<span class="badge-chip badge-amber" style="margin-left:4px;">Menunggu Moderasi</span>' : ''}
                  </div>
                  <span style="font-size:10.5px;color:var(--ink-muted);" class="tabular">${escapeHtml(fb.created_at || '')}</span>
                </div>
                <div style="font-size:12px;color:var(--ink-secondary);line-height:1.5;">${escapeHtml(fb.message)}</div>
                ${fb.photo_url ? `<img data-media-src="${escapeHtml(fb.photo_url)}" alt="Foto Laporan Warga" style="margin-top:8px;max-height:130px;border-radius:8px;border:1px solid var(--line-subtle);" />` : ''}
                ${fb.opd_reply ? `
                  <div style="margin-top:8px;padding:8px 10px;border-radius:8px;background:rgba(16,185,129,0.1);border-left:3px solid #10b981;">
                    <div style="font-size:10.5px;font-weight:800;color:#34d399;margin-bottom:2px;">Tanggapan Resmi · ${escapeHtml(fb.opd_reply_by || plan.opd)} (${escapeHtml(fb.opd_reply_at || '')})</div>
                    <div style="font-size:12px;color:var(--ink-primary);">${escapeHtml(fb.opd_reply)}</div>
                  </div>
                ` : ''}
              </div>
            `
              )
              .join('')
          : '<div style="font-size:12px;color:var(--ink-muted);padding:10px;background:var(--bg-surface);border-radius:8px;">Belum ada laporan warga yang dipublikasikan untuk proyek ini.</div>'}
      </div>

      <form id="form-detail-feedback" style="border-top:1px solid var(--line-subtle);padding-top:12px;display:flex;flex-direction:column;gap:8px;">
        <div style="font-size:12px;font-weight:700;color:var(--ink-primary);">Kirim Masukan / Laporan Lapangan</div>
        <div style="display:grid;grid-template-columns:1fr 160px;gap:8px;">
          <input type="text" id="fb-input-author" class="field-input" style="padding:8px 10px;font-size:12px;" placeholder="Nama Anda (Warga / Komunitas)..." value="${role === 'visitor' ? '' : escapeHtml(appState.currentUser.name)}" required />
          <select id="fb-input-category" class="field-select" style="padding:8px 10px;font-size:12px;">
            <option value="Laporan Lapangan">Laporan Lapangan</option>
            <option value="Pertanyaan">Pertanyaan</option>
            <option value="Saran">Saran</option>
            <option value="Apresiasi">Apresiasi</option>
          </select>
        </div>
        <textarea id="fb-input-message" rows="2" class="field-textarea" style="padding:8px 10px;font-size:12px;" required placeholder="Tulis kondisi lapangan, pertanyaan, atau saran Anda..."></textarea>
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <input type="text" id="fb-input-photo-url" class="field-input" style="padding:6px 10px;font-size:11px;flex:1;min-width:210px;" placeholder="Link Google Drive / URL foto lapangan (opsional)..." />
          <button type="submit" class="btn btn-primary" style="font-size:11.5px;white-space:nowrap;">
            <i data-lucide="send" class="icon-xs"></i> Kirim Laporan Warga
          </button>
        </div>
      </form>
    </div>
  `;

  // Wire Before-After interactive range slider + switcher
  body.querySelectorAll('.ba-range').forEach((range) => {
    const container = range.closest('.ba-slider-container');
    range.addEventListener('input', () => {
      container?.style.setProperty('--ba-pos', `${range.value}%`);
    });
  });
  body.querySelectorAll('[data-ba-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeDetailBaMode = btn.dataset.baMode;
      openDevPlanDetailById(plan.id);
    });
  });

  // Wire 4-phase photo tabs + quick photo upload
  body.querySelectorAll('[data-photo-phase]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeDetailPhotoPhase = btn.dataset.photoPhase;
      openDevPlanDetailById(plan.id);
    });
  });

  body.querySelector('#btn-detail-quick-add-photo')?.addEventListener('click', () => {
    const rawUrl = body.querySelector('#detail-quick-photo-url')?.value.trim() || '';
    const caption =
      body.querySelector('#detail-quick-photo-caption')?.value.trim() ||
      `Dokumentasi ${activeDetailPhotoPhase} (${appState.currentUser.name})`;
    if (!rawUrl) {
      showToast('Masukkan link Google Drive atau URL gambar terlebih dahulu.', 'warning');
      return;
    }
    if (isBase64ImageUrl(rawUrl)) {
      showToast('Unggahan base64 ditolak. Gunakan link Google Drive atau URL https://.', 'error');
      return;
    }
    const normalized = normalizeImageUrl(rawUrl);
    if (!normalized) {
      showToast('Link gambar tidak valid. Pastikan diawali https:// (maks 500 karakter).', 'error');
      return;
    }
    addDevPlanPhoto(plan.id, activeDetailPhotoPhase, {
      url: normalized,
      caption,
    });
    showToast('Foto dokumentasi ditambahkan!', 'success');
    openDevPlanDetailById(plan.id);
  });

  // Wire support / update / edit / delete buttons
  body.querySelector('#btn-detail-support')?.addEventListener('click', () => {
    const res = togglePlanSupport(plan.id);
    if (res) {
      showToast(res.supported ? 'Anda mendukung & memantau proyek ini.' : 'Dukungan dibatalkan.', 'info');
      openDevPlanDetailById(plan.id);
    }
  });

  body.querySelector('#btn-detail-update-stage')?.addEventListener('click', () => {
    openStageUpdateModal(plan.id);
  });

  body.querySelector('#btn-detail-eval-prio')?.addEventListener('click', () => {
    openPriorityEvalModal(plan.id);
  });

  body.querySelector('#btn-detail-edit')?.addEventListener('click', () => {
    modal.classList.add('hidden');
    openDevPlanFormModal(plan.id);
  });

  body.querySelector('#btn-detail-delete')?.addEventListener('click', () => {
    showAlertModal(
      'Hapus Rencana Pembangunan',
      `Hapus proyek <strong>"${escapeHtml(plan.title)}"</strong> secara permanen dari daftar ini?`,
      'error',
      () => {
        deleteDevPlan(plan.id);
        modal.classList.add('hidden');
        showToast('Proyek pembangunan dihapus.', 'success');
      },
      true
    );
  });

  // Wire feedback submission + optional Google Drive / image URL
  body.querySelector('#form-detail-feedback')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const author = body.querySelector('#fb-input-author')?.value.trim();
    const category = body.querySelector('#fb-input-category')?.value;
    const message = body.querySelector('#fb-input-message')?.value.trim();
    const rawPhotoUrl = body.querySelector('#fb-input-photo-url')?.value.trim() || '';
    if (!author || !message) return;

    if (isBase64ImageUrl(rawPhotoUrl)) {
      showToast('Foto lampiran harus berupa link Google Drive atau URL https:// (bukan base64).', 'error');
      return;
    }
    const normalizedPhoto = rawPhotoUrl ? normalizeImageUrl(rawPhotoUrl) : '';
    if (rawPhotoUrl && !normalizedPhoto) {
      showToast('Link foto tidak valid. Pastikan diawali https:// (maks 500 karakter).', 'error');
      return;
    }

    const created = submitPlanFeedback(plan.id, {
      author,
      category,
      message,
      photo_url: normalizedPhoto,
    });
    if (created) {
      showToast(
        created.status === 'pending'
          ? 'Laporan Anda terkirim dan masuk antrean moderasi OPD/Admin.'
          : 'Laporan/tanggapan berhasil dipublikasikan!',
        'success'
      );
      openDevPlanDetailById(plan.id);
    }
  });

  modal.classList.remove('hidden');
  refreshIcons(modal);
  hydrateMediaImages(modal);
}

/* =========================================================
   RECAP PEMERATAAN WILAYAH & OPD
   ========================================================= */
function renderRecapView() {
  const mode = getDevPlanMode();
  const role = appState.currentUser.role;
  const plans = getVisibleDevPlans({ mode, role }).filter((p) => planMatchesYear(p, activeYearFilter));
  const recap = computeWilayahOpdRecap(plans, appState.db.ssk_data);

  const pill = document.getElementById('plans-recap-untouched-pill');
  if (pill) {
    pill.textContent = `${recap.untouchedKelurahanCount} dari ${appState.db.ssk_data.length} Kelurahan belum ada proyek`;
    pill.className = `badge-chip ${recap.untouchedKelurahanCount > 0 ? 'badge-amber' : 'badge-emerald'}`;
  }

  const kecGrid = document.getElementById('plans-recap-kecamatan');
  if (kecGrid) {
    kecGrid.innerHTML = recap.byKecamatan
      .map((k) => {
        const pct = k.total > 0 ? Math.round((k.selesai / k.total) * 100) : 0;
        return `
          <div class="panel-card" style="padding:14px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <strong style="font-size:13px;color:var(--ink-primary);">Kec. ${escapeHtml(k.kecamatan)}</strong>
              <span class="badge-chip badge-sky">${k.total} Paket</span>
            </div>
            <div style="font-size:18px;font-weight:800;font-family:var(--font-display);color:var(--accent-sky);margin-bottom:4px;">${formatRupiahShort(k.pagu)}</div>
            <div class="plan-mini-bar" style="height:6px;margin-bottom:6px;"><span style="width:${pct}%;background:#10b981;"></span></div>
            <div style="font-size:11px;color:var(--ink-muted);">
              Selesai: <strong style="color:#34d399;">${k.selesai}</strong> · Jalan: <strong style="color:#fbbf24;">${k.berjalan}</strong> · Rencana: <strong>${k.rencana}</strong> · Usulan: <strong style="color:#c084fc;">${k.usulan}</strong>
            </div>
          </div>
        `;
      })
      .join('');
  }

  const kelBody = document.getElementById('plans-recap-kelurahan-body');
  if (kelBody) {
    const rows = recap.byKelurahan.filter((k) => {
      if (kelRecapFilter === 'untouched') return k.total === 0;
      if (kelRecapFilter === 'covered') return k.total > 0;
      return true;
    });
    kelBody.innerHTML = rows
      .map(
        (k) => `
        <tr data-recap-kel="${escapeHtml(k.kelurahan)}" style="cursor:pointer;" title="Klik untuk filter peta ke Kelurahan ini">
          <td><strong>${escapeHtml(k.kelurahan)}</strong></td>
          <td>${escapeHtml(k.kecamatan)}</td>
          <td>${k.total === 0 ? '<span class="badge-chip badge-amber">0 (Belum)</span>' : `<strong>${k.total}</strong>`}</td>
          <td>${k.selesai}</td>
          <td>${formatRupiahShort(k.pagu)}</td>
        </tr>
      `
      )
      .join('');

    kelBody.querySelectorAll('tr[data-recap-kel]').forEach((row) => {
      row.addEventListener('click', () => {
        const kelName = row.dataset.recapKel;
        const searchEl = document.getElementById('plans-search-input');
        if (searchEl) searchEl.value = kelName;
        switchPlansSubTab('map');
        renderAllDevPlanSections();
      });
    });
  }

  const opdBody = document.getElementById('plans-recap-opd-body');
  if (opdBody) {
    opdBody.innerHTML = recap.byOpd.length
      ? recap.byOpd
          .map(
            (o) => `
            <tr>
              <td><strong>${escapeHtml(o.opd)}</strong></td>
              <td>${o.total}</td>
              <td style="color:#34d399;font-weight:700;">${o.selesai}</td>
              <td style="color:#fbbf24;font-weight:700;">${o.berjalan}</td>
              <td>${formatRupiahShort(o.pagu)} <span style="font-size:10px;color:var(--ink-muted);">(${formatRupiahShort(o.serapan)})</span></td>
            </tr>
          `
          )
          .join('')
      : '<tr><td colspan="5" style="text-align:center;color:var(--ink-muted);padding:20px;">Belum ada data proyek untuk diringkas.</td></tr>';
  }

  const dewanCountEl = document.getElementById('plans-recap-dewan-count');
  const dewanBody = document.getElementById('plans-recap-dewan-body');
  const dewanSortMode = document.getElementById('plans-recap-dewan-sort')?.value || 'dewan_order';
  const sortedDewan = [...recap.byDewan].sort((a, b) => {
    if (dewanSortMode === 'total') {
      return b.total - a.total || b.pagu - a.pagu || (a.order || 999) - (b.order || 999);
    }
    if (dewanSortMode === 'dewan_az') {
      return a.dewan.localeCompare(b.dewan, 'id') || b.total - a.total;
    }
    return (a.order || 999) - (b.order || 999) || b.total - a.total || a.dewan.localeCompare(b.dewan, 'id');
  });
  const totalPokirCount = sortedDewan.reduce((sum, d) => sum + d.total, 0);
  if (dewanCountEl) {
    dewanCountEl.textContent = `${sortedDewan.length} Anggota Dewan · ${totalPokirCount} Usulan`;
  }
  if (dewanBody) {
    dewanBody.innerHTML = sortedDewan.length
      ? sortedDewan
          .map(
            (d) => `
            <tr data-recap-dewan="${escapeHtml(d.dewan)}" style="cursor:pointer;" title="Klik untuk melihat daftar usulan dari ${escapeHtml(d.dewan)}">
              <td>
                <strong>${escapeHtml(d.dewan)}</strong>
                ${d.jabatan ? `<div style="font-size:10.5px;color:#f472b6;font-weight:700;">${escapeHtml(d.jabatan)}</div>` : ''}
              </td>
              <td>${escapeHtml([d.fraksi, d.dapil].filter(Boolean).join(' · ') || '-')}</td>
              <td><span class="badge-chip badge-pokir">${d.total} Usulan</span></td>
              <td>${d.kelurahanCount} Kel.</td>
              <td style="font-size:11px;">
                Kajian: <strong>${d.menunggu}</strong> · RKPD: <strong style="color:#60a5fa;">${d.rkpd}</strong> · Jalan: <strong style="color:#fbbf24;">${d.konstruksi}</strong> · Selesai: <strong style="color:#34d399;">${d.selesai}</strong>
              </td>
              <td>${formatRupiahShort(d.pagu)}</td>
            </tr>
          `
          )
          .join('')
      : '<tr><td colspan="6" style="text-align:center;color:var(--ink-muted);padding:20px;">Belum ada usulan Reses / Pokir DPRD yang terdata pada filter tahun aktif.</td></tr>';

    dewanBody.querySelectorAll('tr[data-recap-dewan]').forEach((row) => {
      row.addEventListener('click', () => {
        activePriorityChannel = 'reses_pokir';
        const selectedDewan = row.dataset.recapDewan || 'all';
        const prioDewanEl = document.getElementById('prio-filter-dewan');
        const prioSearch = document.getElementById('prio-search-input');
        if (prioDewanEl) {
          ensureSelectHasOption(prioDewanEl, selectedDewan);
          prioDewanEl.value = selectedDewan;
        }
        if (prioSearch) prioSearch.value = '';
        switchPlansSubTab('priority');
      });
    });
  }
}

/* =========================================================
   MODERASI USULAN & LAPORAN WARGA
   ========================================================= */
function renderModerationView() {
  const mode = getDevPlanMode();
  const list = getActiveDevPlanList(mode);

  const proposalsEl = document.getElementById('plans-mod-proposals-list');
  const feedbacksEl = document.getElementById('plans-mod-feedbacks-list');

  if (proposalsEl) {
    const queue = list.filter((p) => p.moderation_status === 'pending' || p.visibility === 'draft');
    proposalsEl.innerHTML = queue.length
      ? queue
          .map((p) => {
            const isPokir = isPokirProposal(p);
            const badgeCls = p.visibility === 'draft' ? 'badge-amber' : isPokir ? 'badge-pokir' : 'badge-proposal';
            const badgeText = p.visibility === 'draft'
              ? 'Draf Internal OPD'
              : isPokir
              ? 'Reses / Pokir Pending'
              : 'Usulan Warga Pending';
            const isAdminMod = appState.currentUser.role === 'admin';
            const accountNote = p.submitted_by_name || (isAdminMod && p.submitted_by_email)
              ? ` · Akun: ${p.submitted_by_name || p.submitted_by_email}`
              : '';
            const hpNote = isAdminMod && p.pengusul_hp ? ` · HP: ${p.pengusul_hp}` : '';
            return `
            <div style="padding:12px;border-radius:12px;background:var(--bg-surface);border:1px solid var(--line-subtle);display:flex;flex-direction:column;gap:8px;">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                <div>
                  <span class="badge-chip ${badgeCls}">${badgeText}</span>
                  ${p.tracking_code ? `<span class="badge-chip badge-sky" style="margin-left:4px;">${escapeHtml(p.tracking_code)}</span>` : ''}
                  <div style="font-size:13px;font-weight:800;margin-top:4px;">${escapeHtml(p.title)}</div>
                  ${isPokir && p.dewan_nama ? `<div style="font-size:11px;font-weight:700;color:#f472b6;margin-top:2px;">Dewan: ${escapeHtml(p.dewan_nama)}${p.reses_masa ? ` · ${escapeHtml(p.reses_masa)}` : ''}</div>` : ''}
                  <div style="font-size:11px;color:var(--ink-muted);">Kel. ${escapeHtml(p.kelurahan_name)} · ${escapeHtml(formatPlanGeometryLabel(p))} · Pengusul: ${escapeHtml(p.pengusul)}${escapeHtml(hpNote)}${escapeHtml(accountNote)}</div>
                </div>
                <button type="button" class="btn btn-ghost" data-mod-preview="${escapeHtml(p.id)}" style="padding:4px 8px;font-size:11px;">Lihat</button>
              </div>
              <div style="font-size:12px;color:var(--ink-secondary);">${escapeHtml(p.deskripsi)}</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="btn btn-primary" data-mod-action="approve" data-mod-id="${escapeHtml(p.id)}" style="padding:5px 10px;font-size:11px;">
                  <i data-lucide="check" class="icon-xs"></i> Publikasikan
                </button>
                <button type="button" class="btn btn-emerald" data-mod-action="promote_rkpd" data-mod-id="${escapeHtml(p.id)}" style="padding:5px 10px;font-size:11px;">
                  <i data-lucide="trending-up" class="icon-xs"></i> Akomodir ke RKPD
                </button>
                <button type="button" class="btn btn-danger" data-mod-action="reject" data-mod-id="${escapeHtml(p.id)}" style="padding:5px 10px;font-size:11px;margin-left:auto;">
                  Tolak &amp; Hapus
                </button>
              </div>
            </div>
          `;
          })
          .join('')
      : '<div style="padding:18px;text-align:center;color:var(--ink-muted);font-size:12px;background:var(--bg-surface);border-radius:10px;">Tidak ada Usulan Warga, Reses/Pokir, atau Draf yang menunggu moderasi.</div>';

    proposalsEl.querySelectorAll('[data-mod-preview]').forEach((btn) => {
      btn.addEventListener('click', () => openDevPlanDetailById(btn.dataset.modPreview));
    });
    proposalsEl.querySelectorAll('[data-mod-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.modId;
        const action = btn.dataset.modAction;
        moderateDevPlanProposal(id, action);
        showToast(
          action === 'promote_rkpd'
            ? 'Usulan diakomodir ke tahap Rencana RKPD!'
            : action === 'approve'
            ? 'Usulan disetujui tampil publik!'
            : 'Usulan ditolak dan dihapus.',
          'success'
        );
      });
    });
  }

  if (feedbacksEl) {
    const fbItems = [];
    list.forEach((p) => {
      (p.feedbacks || []).forEach((fb) => {
        if (fb.status === 'pending' || !fb.opd_reply) {
          fbItems.push({ plan: p, fb });
        }
      });
    });

    feedbacksEl.innerHTML = fbItems.length
      ? fbItems
          .map(
            ({ plan, fb }) => `
            <div style="padding:12px;border-radius:12px;background:var(--bg-surface);border:1px solid var(--line-subtle);display:flex;flex-direction:column;gap:8px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <span class="badge-chip ${fb.status === 'pending' ? 'badge-amber' : 'badge-sky'}">${fb.status === 'pending' ? 'Laporan Pending' : 'Belum Ditanggapi OPD'}</span>
                <span style="font-size:10.5px;color:var(--ink-muted);">${escapeHtml(fb.created_at || '')}</span>
              </div>
              <div style="font-size:12px;font-weight:700;color:var(--accent-sky);">${escapeHtml(plan.title)}</div>
              <div style="font-size:12px;color:var(--ink-primary);"><strong>${escapeHtml(fb.author)}:</strong> ${escapeHtml(fb.message)}</div>
              <div style="display:flex;gap:6px;align-items:center;">
                <input type="text" id="reply-input-${escapeHtml(fb.id)}" class="field-input" style="padding:6px 10px;font-size:11.5px;" placeholder="Tulis tanggapan resmi OPD..." />
                <button type="button" class="btn btn-emerald" data-fb-reply-plan="${escapeHtml(plan.id)}" data-fb-reply-id="${escapeHtml(fb.id)}" style="padding:6px 10px;font-size:11px;white-space:nowrap;">
                  Setujui &amp; Balas
                </button>
              </div>
            </div>
          `
          )
          .join('')
      : '<div style="padding:18px;text-align:center;color:var(--ink-muted);font-size:12px;background:var(--bg-surface);border-radius:10px;">Semua laporan &amp; pertanyaan warga sudah ditanggapi.</div>';

    feedbacksEl.querySelectorAll('[data-fb-reply-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const planId = btn.dataset.fbReplyPlan;
        const fbId = btn.dataset.fbReplyId;
        const replyText = document.getElementById(`reply-input-${fbId}`)?.value.trim() || '';
        moderateOrReplyFeedback(planId, fbId, { status: 'approved', opd_reply: replyText });
        showToast('Laporan warga disetujui' + (replyText ? ' dan dibalas!' : '!'), 'success');
      });
    });
  }

  refreshIcons(document.getElementById('plans-panel-moderation'));
}

/* =========================================================
   PRIORITAS USULAN WARGA VIEW & ADMIN EVALUATION
   ========================================================= */
function getCurrentRankedPriorityResult() {
  return getRankedCitizenProposals({
    mode: getDevPlanMode(),
    role: appState.currentUser.role,
    year: activeYearFilter,
    channel: activePriorityChannel,
    dewan: document.getElementById('prio-filter-dewan')?.value || 'all',
    sortBy: document.getElementById('prio-sort-by')?.value || 'score',
    kec: document.getElementById('prio-filter-kec')?.value || 'all',
    tier: document.getElementById('prio-filter-tier')?.value || 'all',
    decision: document.getElementById('prio-filter-decision')?.value || 'all',
    sector: document.getElementById('prio-filter-sector')?.value || 'all',
    query: document.getElementById('prio-search-input')?.value || '',
  });
}

function renderPriorityView() {
  const panel = document.getElementById('plans-panel-priority');
  if (!panel) return;

  const role = appState.currentUser.role;
  const mode = getDevPlanMode();
  const { items, allCount, summary, weights } = getCurrentRankedPriorityResult();

  const set = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.textContent = v;
  };
  set('kpi-prio-p1', String(summary.p1));
  set('kpi-prio-p2', String(summary.p2));
  set('kpi-prio-p3', String(summary.p3));
  set('kpi-prio-promoted', String(summary.promoted));
  set('kpi-prio-nonp-sub', `${summary.belum_prioritas} Belum Prioritas · Total ${summary.total} usulan`);
  set('prio-ch-count-all', String(summary.total));
  set('prio-ch-count-warga', String(summary.wargaCount || 0));
  set('prio-ch-count-pokir', String(summary.pokirCount || 0));

  document.querySelectorAll('#prio-channel-tabs [data-prio-channel]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.prioChannel === activePriorityChannel);
  });

  const weightsBar = document.getElementById('priority-weights-bar');
  if (weightsBar) {
    weightsBar.innerHTML = `
      <span style="font-size:11px;font-weight:800;color:var(--ink-secondary);display:inline-flex;align-items:center;gap:5px;">
        <i data-lucide="sliders-horizontal" class="icon-xs" style="color:var(--accent-sky);"></i> Bobot Skor Hybrid:
      </span>
      <span class="badge-chip badge-delayed">Urgensi ${weights.urgensi}%</span>
      <span class="badge-chip badge-sky">Bukti Spasial ${weights.spasial}%</span>
      <span class="badge-chip badge-proposal">Dukungan Warga ${weights.dukungan}%</span>
      <span class="badge-chip badge-emerald">Kesiapan ${weights.kesiapan}%</span>
      <span style="font-size:10.5px;color:var(--ink-muted);margin-left:auto;">P1 ≥ 80 · P2 ≥ 60 · P3 ≥ 40</span>
    `;
  }

  const countEl = document.getElementById('priority-table-count');
  if (countEl) {
    const label = activePriorityChannel === 'reses_pokir'
      ? 'usulan Reses / Pokir'
      : activePriorityChannel === 'warga'
      ? 'usulan warga'
      : 'usulan';
    countEl.textContent = `${items.length} dari ${allCount} ${label} ditampilkan`;
  }

  const tbody = document.getElementById('priority-table-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  if (items.length === 0) {
    const isRealEmpty = mode === 'real' && getActiveDevPlanList('real').length === 0;
    tbody.innerHTML = `
      <tr>
        <td colspan="7" style="text-align:center;padding:28px 16px;">
          <div style="display:flex;flex-direction:column;align-items:center;gap:10px;max-width:460px;margin:0 auto;">
            <i data-lucide="award" class="icon-lg" style="color:var(--ink-muted);"></i>
            <strong style="font-size:13.5px;color:var(--ink-primary);">
              ${isRealEmpty ? 'Belum Ada Usulan di Ruang Data Riil' : 'Tidak Ada Usulan yang Cocok dengan Filter'}
            </strong>
            <span style="font-size:12px;color:var(--ink-muted);">
              ${isRealEmpty
                ? 'Warga dapat mengajukan Usulan Warga, anggota/tim DPRD dapat login untuk mengirim Usulan Reses / Pokir, atau aktifkan Contoh Demo.'
                : 'Coba ubah filter jalur usulan, tingkat prioritas, keputusan, kecamatan, atau kata kunci kode/Dewan.'}
            </span>
            <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;">
              <button type="button" id="btn-prio-empty-add" class="btn btn-primary" style="background:#8b5cf6;border-color:#8b5cf6;color:#fff;font-size:11.5px;">
                <i data-lucide="megaphone" class="icon-xs"></i> Ajukan Usulan Warga
              </button>
              <button type="button" id="btn-prio-empty-pokir" class="btn btn-primary" style="background:#db2777;border-color:#db2777;color:#fff;font-size:11.5px;">
                <i data-lucide="landmark" class="icon-xs"></i> Ajukan Reses / Pokir
              </button>
              ${isRealEmpty ? `
                <button type="button" id="btn-prio-empty-demo" class="btn btn-ghost" style="font-size:11.5px;">
                  <i data-lucide="sparkles" class="icon-xs"></i> Lihat Contoh Demo
                </button>
              ` : ''}
            </div>
          </div>
        </td>
      </tr>
    `;
    tbody.querySelector('#btn-prio-empty-add')?.addEventListener('click', () => openCitizenProposalModal({ channel: 'warga' }));
    tbody.querySelector('#btn-prio-empty-pokir')?.addEventListener('click', () => openCitizenProposalModal({ channel: 'reses_pokir' }));
    tbody.querySelector('#btn-prio-empty-demo')?.addEventListener('click', () => {
      setDevPlanMode('demo');
      showToast('Menampilkan Contoh Demo Prioritas Usulan.', 'info');
    });
    refreshIcons(panel);
    return;
  }

  tbody.innerHTML = items
    .map((entry) => {
      const p = entry.plan;
      const pr = entry.priority;
      const isPokir = entry.channel === 'reses_pokir' || isPokirProposal(p);
      const supported = isPlanSupported(p.id);
      const stageBadge = getRealizationBadgeInfo(p);
      const canPromote = role === 'admin' && p.status === 'usulan_warga';
      const rankChipNote = activePriorityChannel === 'all'
        ? `Kel. #${entry.kelRank}`
        : `Jalur #${entry.channelRank}`;

      return `
        <tr class="prio-data-row">
          <td class="prio-cell-rank">
            <div class="prio-rank-chip">#${entry.cityRank}</div>
            <div style="font-size:10px;color:var(--ink-muted);margin-top:2px;">${rankChipNote}</div>
          </td>
          <td class="prio-cell-info" style="min-width:230px;">
            <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-bottom:3px;">
              ${p.tracking_code ? `<span class="badge-chip ${isPokir ? 'badge-pokir' : 'badge-sky'}">${escapeHtml(p.tracking_code)}</span>` : ''}
              <span class="badge-chip ${isPokir ? 'badge-pokir' : 'badge-proposal'}" style="font-size:9.5px;padding:2px 7px;">
                ${isPokir ? '<i data-lucide="landmark" style="width:10px;height:10px;"></i> Reses / Pokir' : 'Usulan Warga'}
              </span>
              <span class="plan-chip-mini">${escapeHtml(String(p.tahun_mulai || 2027))}</span>
              ${p.moderation_status === 'pending' ? '<span class="badge-chip badge-amber">Moderasi</span>' : ''}
            </div>
            <div style="font-weight:800;color:var(--ink-primary);font-size:12.5px;line-height:1.3;">${escapeHtml(p.title)}</div>
            <div style="font-size:11px;color:var(--ink-muted);margin-top:2px;">Kel. ${escapeHtml(p.kelurahan_name)} (${escapeHtml(p.kecamatan)}) · ${escapeHtml(p.sector)}</div>
            ${isPokir && p.dewan_nama ? `<div style="font-size:10.5px;color:#f472b6;font-weight:700;margin-top:2px;">Dewan: ${escapeHtml(p.dewan_nama)}${p.dewan_jabatan ? ` (${escapeHtml(p.dewan_jabatan)})` : ''}${p.dewan_fraksi ? ` · ${escapeHtml(p.dewan_fraksi)}` : ''}${p.reses_masa ? ` · ${escapeHtml(p.reses_masa)}` : ''}</div>` : ''}
            <div style="font-size:10.5px;color:var(--ink-secondary);margin-top:1px;">Pengusul: ${escapeHtml(p.pengusul)}</div>
          </td>
          <td class="prio-cell-score">
            <div style="display:flex;align-items:baseline;gap:4px;">
              <strong style="font-family:var(--font-display);font-size:17px;color:${pr.tierMeta.color};">${pr.totalScore}</strong>
              <span style="font-size:10.5px;color:var(--ink-muted);">/100</span>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:3px;margin-top:4px;font-size:10px;color:var(--ink-secondary);" title="${escapeHtml(pr.spasialReason)}">
              <span>U: <strong>${pr.pillars.urgensi}</strong></span>
              <span>S: <strong>${pr.pillars.spasial}</strong></span>
              <span>D: <strong>${pr.pillars.dukungan}</strong></span>
              <span>K: <strong>${pr.pillars.kesiapan}</strong></span>
            </div>
          </td>
          <td class="prio-cell-tier">
            <span class="prio-badge ${pr.tierMeta.badgeClass}">${escapeHtml(pr.tierMeta.label)}</span>
            ${pr.isOverridden ? '<div style="font-size:9.5px;color:var(--accent-amber);font-weight:700;margin-top:3px;">Override Admin</div>' : ''}
          </td>
          <td class="prio-cell-decision">
            <span class="badge-chip ${pr.decisionMeta.badgeClass}">${escapeHtml(pr.decisionMeta.label)}</span>
            <div style="margin-top:4px;">
              <span class="realized-badge ${stageBadge.cls}" style="font-size:9.5px;padding:2px 6px;">${escapeHtml(stageBadge.short)}</span>
            </div>
          </td>
          <td class="prio-cell-reason" style="min-width:210px;font-size:11px;color:var(--ink-secondary);line-height:1.45;">
            <div>${escapeHtml(pr.decisionReason)}</div>
            <div style="font-size:10px;color:var(--ink-muted);margin-top:3px;">${escapeHtml(pr.spasialReason)}</div>
          </td>
          <td class="prio-cell-actions" style="text-align:right;">
            <div style="display:flex;justify-content:flex-end;gap:4px;flex-wrap:wrap;">
              <button type="button" class="btn btn-ghost prio-support-btn ${supported ? 'supported' : ''}" data-prio-support="${escapeHtml(p.id)}" style="padding:4px 8px;font-size:10.5px;" title="Dukung Usulan">
                <i data-lucide="thumbs-up" class="icon-xs"></i> ${p.supports || 0}
              </button>
              <button type="button" class="btn btn-ghost prio-map-btn" data-prio-map="${escapeHtml(p.id)}" style="padding:4px 8px;font-size:10.5px;" title="Lihat Lokasi di Peta">
                <i data-lucide="map-pin" class="icon-xs"></i> Peta
              </button>
              <button type="button" class="btn btn-ghost prio-detail-btn" data-prio-detail="${escapeHtml(p.id)}" style="padding:4px 8px;font-size:10.5px;" title="Detail & Dokumentasi">
                <i data-lucide="eye" class="icon-xs"></i> Detail
              </button>
              ${role === 'admin' ? `
                <button type="button" class="btn btn-primary prio-eval-btn" data-prio-eval="${escapeHtml(p.id)}" style="padding:4px 8px;font-size:10.5px;" title="Nilai & Atur Prioritas">
                  <i data-lucide="award" class="icon-xs"></i> Nilai
                </button>
              ` : ''}
              ${canPromote ? `
                <button type="button" class="btn btn-emerald prio-promote-btn" data-prio-promote="${escapeHtml(p.id)}" style="padding:4px 8px;font-size:10.5px;" title="Promosikan 1-Klik ke RKPD">
                  <i data-lucide="trending-up" class="icon-xs"></i> RKPD
                </button>
              ` : ''}
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('[data-prio-support]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = togglePlanSupport(btn.dataset.prioSupport);
      if (res) {
        showToast(res.supported ? 'Dukungan dicatat — ikut memengaruhi skor prioritas!' : 'Dukungan dibatalkan.', 'info');
      }
    });
  });

  tbody.querySelectorAll('[data-prio-map]').forEach((btn) => {
    btn.addEventListener('click', () => focusDevPlanOnMap(btn.dataset.prioMap));
  });

  tbody.querySelectorAll('[data-prio-detail]').forEach((btn) => {
    btn.addEventListener('click', () => openDevPlanDetailById(btn.dataset.prioDetail));
  });

  tbody.querySelectorAll('[data-prio-eval]').forEach((btn) => {
    btn.addEventListener('click', () => openPriorityEvalModal(btn.dataset.prioEval));
  });

  tbody.querySelectorAll('[data-prio-promote]').forEach((btn) => {
    btn.addEventListener('click', () => {
      moderateDevPlanProposal(btn.dataset.prioPromote, 'promote_rkpd');
      showToast('Usulan warga resmi dipromosikan ke tahap Rencana RKPD!', 'success');
    });
  });

  refreshIcons(panel);
}

function updatePriorityEvalLivePreview() {
  const id = document.getElementById('pe-plan-id')?.value;
  const previewEl = document.getElementById('pe-live-score-preview');
  const plan = getActiveDevPlanList().find((p) => p.id === id);
  if (!plan || !previewEl) return;

  const tempPlan = {
    ...plan,
    priority_eval: {
      ...(plan.priority_eval || {}),
      urgensi_level: Number(document.getElementById('pe-urgensi')?.value) || 2,
      kesiapan_level: Number(document.getElementById('pe-kesiapan')?.value) || 2,
      override_tier: document.getElementById('pe-override')?.value || '',
      decision_status: document.getElementById('pe-decision')?.value || 'dalam_kajian',
    },
  };
  const pr = evaluatePlanPriority(tempPlan);
  previewEl.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
      <div>
        <div style="font-size:11px;color:var(--ink-muted);">Pratinjau Skor Hybrid (${escapeHtml(pr.spasialReason)})</div>
        <div style="font-size:12px;margin-top:2px;">
          U: <strong>${pr.pillars.urgensi}</strong> · S: <strong>${pr.pillars.spasial}</strong> · D: <strong>${pr.pillars.dukungan}</strong> · K: <strong>${pr.pillars.kesiapan}</strong>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;">
        <strong style="font-family:var(--font-display);font-size:20px;color:${pr.tierMeta.color};">${pr.totalScore}/100</strong>
        <span class="prio-badge ${pr.tierMeta.badgeClass}">${escapeHtml(pr.tierMeta.label)}</span>
      </div>
    </div>
  `;
}

function openPriorityEvalModal(planId) {
  if (appState.currentUser.role !== 'admin') {
    showToast('Khusus Admin / BAPPERIDA untuk menilai prioritas usulan.', 'error');
    return;
  }
  const plan = getActiveDevPlanList().find((p) => p.id === planId);
  if (!plan) return;
  const pr = evaluatePlanPriority(plan);

  document.getElementById('pe-plan-id').value = plan.id;
  const metaEl = document.getElementById('pe-plan-meta');
  if (metaEl) {
    const isPokir = isPokirProposal(plan);
    metaEl.innerHTML = `
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
        ${plan.tracking_code ? `<span class="badge-chip ${isPokir ? 'badge-pokir' : 'badge-sky'} tabular">${escapeHtml(plan.tracking_code)}</span>` : ''}
        <span class="badge-chip ${isPokir ? 'badge-pokir' : 'badge-proposal'}" style="font-size:10px;">${isPokir ? 'Reses / Pokir DPRD' : 'Usulan Warga'}</span>
        <span style="font-size:11px;font-weight:700;color:var(--ink-muted);">Kel. ${escapeHtml(plan.kelurahan_name)} · ${escapeHtml(plan.sector)}</span>
      </div>
      <div style="font-size:13.5px;font-weight:800;color:var(--ink-primary);">${escapeHtml(plan.title)}</div>
      ${isPokir && plan.dewan_nama ? `<div style="font-size:11px;font-weight:700;color:#f472b6;margin-top:2px;">Anggota Dewan: ${escapeHtml(plan.dewan_nama)}${plan.reses_masa ? ` · ${escapeHtml(plan.reses_masa)}` : ''}</div>` : ''}
    `;
  }

  document.getElementById('pe-urgensi').value = String(pr.urgLevel);
  document.getElementById('pe-kesiapan').value = String(pr.kesLevel);
  document.getElementById('pe-override').value = pr.overrideTier || '';
  document.getElementById('pe-decision').value = pr.decisionStatus || 'dalam_kajian';
  document.getElementById('pe-reason').value = plan.priority_eval?.decision_reason || '';

  const promoteCb = document.getElementById('pe-promote-rkpd');
  const promoteWrap = document.getElementById('pe-promote-wrap');
  if (promoteCb) promoteCb.checked = false;
  if (promoteWrap) promoteWrap.classList.toggle('hidden', plan.status !== 'usulan_warga');

  updatePriorityEvalLivePreview();
  const modal = document.getElementById('modal-priority-eval');
  modal?.classList.remove('hidden');
  refreshIcons(modal);
}

function updateWeightsSumPreview() {
  const sum =
    (Number(document.getElementById('pw-urgensi')?.value) || 0) +
    (Number(document.getElementById('pw-spasial')?.value) || 0) +
    (Number(document.getElementById('pw-dukungan')?.value) || 0) +
    (Number(document.getElementById('pw-kesiapan')?.value) || 0);
  const noteEl = document.getElementById('pw-sum-note');
  if (!noteEl) return;
  noteEl.textContent =
    sum === 100
      ? 'Total bobot: 100% (Pas)'
      : `Total input: ${sum}% (otomatis dinormalisasi ke 100% saat disimpan)`;
}

function openPriorityWeightsModal() {
  if (appState.currentUser.role !== 'admin') return;
  const w = getPriorityWeights();
  document.getElementById('pw-urgensi').value = String(w.urgensi);
  document.getElementById('pw-spasial').value = String(w.spasial);
  document.getElementById('pw-dukungan').value = String(w.dukungan);
  document.getElementById('pw-kesiapan').value = String(w.kesiapan);
  updateWeightsSumPreview();
  const modal = document.getElementById('modal-priority-weights');
  modal?.classList.remove('hidden');
  refreshIcons(modal);
}

/* =========================================================
   RENDER ORCHESTRATION
   ========================================================= */
export function renderAllDevPlanSections() {
  renderPlansHeaderControls();
  const filtered = getFilteredPlans();
  renderPlansKpis(filtered);
  renderPlansMap(filtered);
  renderPlansCards(filtered);
  if (activeSubTab === 'priority') renderPriorityView();
  if (activeSubTab === 'recap') renderRecapView();
  if (activeSubTab === 'moderation') renderModerationView();
}

export function refreshDevPlanIfVisible() {
  if (appState.activePage !== 'plans') return;
  renderAllDevPlanSections();
}

export function switchPlansSubTab(tab, { scrollToPanel = false } = {}) {
  activeSubTab = tab;
  ['map', 'priority', 'recap', 'moderation'].forEach((t) => {
    document.getElementById(`plans-tab-${t}`)?.classList.toggle('active', t === tab);
    document.getElementById(`plans-panel-${t}`)?.classList.toggle('hidden', t !== tab);
  });
  if (tab === 'map') {
    setTimeout(() => plansMap?.invalidateSize(), 120);
  } else if (tab === 'priority') {
    renderPriorityView();
  } else if (tab === 'recap') {
    renderRecapView();
  } else if (tab === 'moderation') {
    renderModerationView();
  }
  refreshIcons(document.getElementById('plans-page'));
  if (scrollToPanel && window.innerWidth <= 960) {
    requestAnimationFrame(() => {
      const plansPage = document.getElementById('plans-page');
      const controlBar = plansPage?.querySelector('.plans-control-bar');
      if (plansPage && controlBar) {
        plansPage.scrollTo({
          top: Math.max(0, controlBar.offsetTop - 56),
          behavior: 'smooth',
        });
      }
    });
  }
}

/* =========================================================
   TIMELINE PLAYBACK
   ========================================================= */
export function stopPlanTimelineIfActive() {
  if (timelineTimer) {
    clearInterval(timelineTimer);
    timelineTimer = null;
  }
  const btn = document.getElementById('btn-plans-timeline-play');
  if (btn) {
    btn.innerHTML = '<i data-lucide="play" class="icon-xs"></i> Putar';
    refreshIcons(btn);
  }
}

function toggleTimelinePlay() {
  if (timelineTimer) {
    stopPlanTimelineIfActive();
    return;
  }
  let idx = DEV_PLAN_YEARS.indexOf(Number(activeYearFilter));
  if (idx < 0) idx = -1;

  const advance = () => {
    idx = (idx + 1) % DEV_PLAN_YEARS.length;
    activeYearFilter = String(DEV_PLAN_YEARS[idx]);
    renderYearPills();
    renderAllDevPlanSections();
  };

  advance();
  timelineTimer = setInterval(advance, 2200);
  const btn = document.getElementById('btn-plans-timeline-play');
  if (btn) {
    btn.innerHTML = '<i data-lucide="pause" class="icon-xs"></i> Jeda';
    refreshIcons(btn);
  }
}

/* =========================================================
   INTERACTIVE PICK ON MAP
   ========================================================= */
function getActivePickDrawPointCount() {
  if (!pickMode || !plansMap?.pm?.Draw) return 0;
  const drawName = pickMode.geomType === 'line' ? 'Line' : pickMode.geomType === 'polygon' ? 'Polygon' : null;
  if (!drawName) return 0;
  const pts = plansMap.pm.Draw[drawName]?._layer?.getLatLngs?.() || [];
  const flatPts = Array.isArray(pts[0]) ? pts[0] : pts;
  return Array.isArray(flatPts) ? flatPts.length : 0;
}

function setPlansHandMode(active, { silent = false } = {}) {
  const container = plansMap?.getContainer?.();
  const topBtn = document.getElementById('btn-plans-hand-tool');
  const pickBtn = document.getElementById('btn-plans-pick-hand');
  const pickBtnSpan = pickBtn?.querySelector('span');
  const instr = document.getElementById('plans-pick-instruction');

  if (active) {
    if (pickMode && (pickMode.geomType === 'line' || pickMode.geomType === 'polygon') && getActivePickDrawPointCount() > 0) {
      plansMap?.dragging?.enable?.();
      if (!silent) {
        showToast('Anda dapat langsung menggeser peta sambil menggambar tanpa menghapus titik yang sudah dibuat.', 'info');
      }
      return;
    }
    plansHandMode = true;
    plansMap?.dragging?.enable?.();
    plansMap?.touchZoom?.enable?.();
    plansMap?.scrollWheelZoom?.enable?.();
    plansMap?.closePopup?.();

    if (pickMode) {
      pickModePausedForPan = true;
      if (container) container.style.cursor = '';
      if (pickMode.geomType !== 'point') {
        try {
          plansMap?.pm?.disableDraw?.();
        } catch {
          // ignore
        }
      }
      if (instr) {
        instr.textContent = 'Mode Geser Peta aktif — seret peta untuk mencari lokasi, lalu klik "Lanjut Pilih".';
      }
    }

    container?.classList.add('map-hand-pan-active');
    if (topBtn) {
      topBtn.classList.add('active-hand');
      topBtn.setAttribute('aria-pressed', 'true');
    }
    if (pickBtn) {
      pickBtn.classList.add('active-hand-pill');
      pickBtn.setAttribute('aria-pressed', 'true');
      if (pickBtnSpan) pickBtnSpan.textContent = 'Lanjut Pilih';
    }
    if (!silent && !pickMode) {
      showToast('Mode Hand Tool aktif — seret peta rencana pembangunan dengan bebas.', 'info');
    }
  } else {
    plansHandMode = false;
    plansMap?.dragging?.enable?.();
    container?.classList.remove('map-hand-pan-active', 'is-panning');
    if (topBtn) {
      topBtn.classList.remove('active-hand');
      topBtn.setAttribute('aria-pressed', 'false');
    }
    if (pickBtn) {
      pickBtn.classList.remove('active-hand-pill');
      pickBtn.setAttribute('aria-pressed', 'false');
      if (pickBtnSpan) pickBtnSpan.textContent = 'Geser Peta';
    }

    if (pickMode && pickModePausedForPan) {
      pickModePausedForPan = false;
      if (instr && pickMode.defaultInstruction) instr.textContent = pickMode.defaultInstruction;
      if (pickMode.geomType === 'point') {
        if (container) container.style.cursor = 'crosshair';
      } else if (pickMode.geomType === 'circle') {
        plansMap?.pm?.enableDraw('Circle', { snappable: false });
      } else if (pickMode.geomType === 'line') {
        plansMap?.pm?.enableDraw('Line', { finishOn: 'dblclick', allowSelfIntersection: true });
      } else if (pickMode.geomType === 'polygon') {
        plansMap?.pm?.enableDraw('Polygon', { allowSelfIntersection: false });
      }
    }
  }
}

function startPickMode({ target, geomType, modalId, onPickComplete }) {
  if (!plansMap) return;
  if (activeSubTab !== 'map') switchPlansSubTab('map');
  plansMap.invalidateSize();
  setTimeout(() => plansMap?.invalidateSize(), 120);

  setPlansHandMode(false, { silent: true });
  pickModePausedForPan = false;
  pickMode = { target, geomType, modalId, onPickComplete, defaultInstruction: '' };
  document.getElementById(modalId)?.classList.add('hidden');
  const banner = document.getElementById('plans-pick-banner');
  const instr = document.getElementById('plans-pick-instruction');
  const doneBtn = document.getElementById('btn-plans-pick-done');

  if (banner) banner.classList.remove('hidden');
  if (doneBtn) doneBtn.classList.add('hidden');

  if (geomType === 'point') {
    if (instr) instr.textContent = 'Klik langsung lokasi di Peta Kota Tegal untuk memasang titik koordinat.';
    plansMap.getContainer().style.cursor = 'crosshair';
  } else if (geomType === 'circle') {
    if (instr) instr.textContent = 'Klik titik pusat di peta lalu geser dan klik lagi untuk menentukan jangkauan Radius (atau tekan Batal).';
    plansMap.pm?.enableDraw('Circle', { snappable: false });
  } else if (geomType === 'line') {
    if (doneBtn) doneBtn.classList.remove('hidden');
    if (instr) instr.textContent = 'Klik titik-titik jalur jalan di peta, lalu klik dua kali atau tekan "Selesai Gambar".';
    plansMap.pm?.enableDraw('Line', { finishOn: 'dblclick', allowSelfIntersection: true });
  } else if (geomType === 'polygon') {
    if (doneBtn) doneBtn.classList.remove('hidden');
    if (instr) instr.textContent = 'Klik batas sudut kawasan di peta lalu tutup ke titik awal atau tekan "Selesai Gambar".';
    plansMap.pm?.enableDraw('Polygon', { allowSelfIntersection: false });
  }
  if (pickMode) pickMode.defaultInstruction = instr?.textContent || '';
}

function finishPickMode(coords, meta = {}) {
  const current = pickMode;
  cancelPickModeUI();
  if (!current) return;
  current.onPickComplete(coords, meta);
  document.getElementById(current.modalId)?.classList.remove('hidden');
}

function cancelPickModeUI() {
  const prev = pickMode;
  pickMode = null;
  pickModePausedForPan = false;
  setPlansHandMode(false, { silent: true });
  document.getElementById('plans-pick-banner')?.classList.add('hidden');
  if (plansMap) {
    plansMap.getContainer().style.cursor = '';
    try {
      plansMap.pm?.disableDraw();
    } catch {
      // ignore
    }
  }
  return prev;
}

/* =========================================================
   MODALS: CITIZEN PROPOSAL, FULL PLAN FORM, STAGE UPDATE
   ========================================================= */
function updateWilayahBadge(badgeId, geomType, geometry) {
  const el = document.getElementById(badgeId);
  if (!el) return;
  const det = detectKelurahan(geomType, geometry, appState.db.ssk_data);
  el.textContent = det
    ? `Wilayah Terdeteksi: Kel. ${det.kelurahan_name}, Kec. ${det.kecamatan}`
    : 'Wilayah: Kota Tegal (koordinat belum di dalam kelurahan)';
}

function setCitizenProposalGeomType(nextType) {
  const type = ['point', 'circle', 'line'].includes(nextType) ? nextType : 'point';
  const geomTypeEl = document.getElementById('cp-geom-type');
  const geomJsonEl = document.getElementById('cp-geometry-json');
  const pointWrap = document.getElementById('cp-point-wrap');
  const radiusWrap = document.getElementById('cp-radius-wrap');
  const lineWrap = document.getElementById('cp-line-wrap');
  const cpLatEl = document.getElementById('cp-lat');
  const cpLngEl = document.getElementById('cp-lng');
  const cpRadiusEl = document.getElementById('cp-radius');
  const cpLineDisplayEl = document.getElementById('cp-line-display');
  const pickLabelEl = document.getElementById('cp-pick-btn-label');
  const hintEl = document.getElementById('cp-geom-hint');

  if (geomTypeEl) geomTypeEl.value = type;

  document.querySelectorAll('#cp-geom-switcher [data-cp-geom]').forEach((btn) => {
    const active = btn.dataset.cpGeom === type;
    btn.classList.toggle('btn-primary', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  pointWrap?.classList.toggle('hidden', type === 'line');
  radiusWrap?.classList.toggle('hidden', type !== 'circle');
  lineWrap?.classList.toggle('hidden', type !== 'line');

  if (cpLatEl) cpLatEl.required = type !== 'line';
  if (cpLngEl) cpLngEl.required = type !== 'line';
  if (cpRadiusEl) cpRadiusEl.required = type === 'circle';

  if (pickLabelEl) {
    pickLabelEl.textContent =
      type === 'circle'
        ? 'Tentukan Pusat & Radius di Peta'
        : type === 'line'
          ? 'Gambar Garis Jalan di Peta'
          : 'Pilih Titik di Peta';
  }
  if (hintEl) {
    hintEl.textContent =
      type === 'circle'
        ? 'Klik titik pusat di peta lalu tarik radiusnya, atau atur angka meter di atas.'
        : type === 'line'
          ? 'Klik titik-titik ruas jalan di peta, lalu klik dua kali atau tekan "Selesai Gambar".'
          : 'Klik langsung satu titik lokasi usulan di peta Kota Tegal.';
  }

  if (type === 'line') {
    if (geomJsonEl) geomJsonEl.value = JSON.stringify(cpLineCoords);
    if (cpLineDisplayEl) {
      cpLineDisplayEl.value =
        cpLineCoords.length >= 2
          ? `Garis Jalan (${cpLineCoords.length} titik · ~${formatDistanceMeters(calcPolylineLengthMeters(cpLineCoords))})`
          : 'Belum ada garis jalan digambar';
    }
    if (cpLineCoords.length >= 2) {
      updateWilayahBadge('cp-wilayah-badge', 'line', cpLineCoords);
    } else {
      const badgeEl = document.getElementById('cp-wilayah-badge');
      if (badgeEl) badgeEl.textContent = 'Wilayah: Gambar minimal 2 titik Garis Jalan di peta';
    }
  } else {
    const lat = parseFloat(cpLatEl?.value);
    const lng = parseFloat(cpLngEl?.value);
    const center = Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : [...TEGAL_CENTER];
    if (geomJsonEl) geomJsonEl.value = JSON.stringify(center);
    updateWilayahBadge('cp-wilayah-badge', type, center);
  }
}

function ensureAuthenticatedForPokir() {
  if (appState.currentUser.role !== 'visitor') return true;
  try {
    sessionStorage.setItem('sinergi_pending_action', 'open_reses_pokir');
  } catch {
    // ignore storage errors
  }
  showToast('Masuk (Login) terlebih dahulu untuk mengajukan Usulan Reses / Pokir DPRD.', 'info');
  document.dispatchEvent(
    new CustomEvent('sinergi:auth-required', {
      detail: {
        role: 'user',
        info: 'Silakan masuk dengan Akun Google atau Email terlebih dahulu untuk mengajukan Usulan Reses / Pokir DPRD.',
      },
    })
  );
  return false;
}

function updateProposalDuplicateHint(geomType, geometry) {
  const hintEl = document.getElementById('cp-duplicate-hint');
  if (!hintEl) return;
  const nearby = findNearbyPlans(geomType, geometry, { thresholdMeters: 120 });
  if (!nearby.length) {
    hintEl.classList.add('hidden');
    hintEl.innerHTML = '';
    return;
  }
  const top = nearby[0];
  hintEl.classList.remove('hidden');
  hintEl.innerHTML = `<strong>Perhatian lokasi dekat (±${top.distanceMeters} m):</strong> Sudah terdapat "${escapeHtml(top.plan.title)}"${top.plan.tracking_code ? ` (${escapeHtml(top.plan.tracking_code)})` : ''}. Pastikan usulan Anda bukan duplikasi lokasi.`;
}

function setCitizenProposalChannel(nextChannel = 'warga') {
  const channel = nextChannel === 'reses_pokir' ? 'reses_pokir' : 'warga';
  if (channel === 'reses_pokir' && appState.currentUser.role === 'visitor') {
    document.getElementById('modal-citizen-proposal')?.classList.add('hidden');
    ensureAuthenticatedForPokir();
    return false;
  }

  const isPokir = channel === 'reses_pokir';
  const chInput = document.getElementById('cp-channel');
  if (chInput) chInput.value = channel;

  document.querySelectorAll('#cp-channel-switcher [data-cp-channel]').forEach((btn) => {
    const active = btn.dataset.cpChannel === channel;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  const modalTitle = document.getElementById('cp-modal-title');
  if (modalTitle) {
    modalTitle.innerHTML = isPokir
      ? '<i data-lucide="landmark" class="icon-sm" style="color:#f472b6;"></i> Ajukan Usulan Reses / Pokir DPRD'
      : '<i data-lucide="megaphone" class="icon-sm" style="color:#c084fc;"></i> Ajukan Usulan Pembangunan Warga';
  }

  const infoBanner = document.getElementById('cp-info-banner');
  if (infoBanner) {
    if (isPokir) {
      infoBanner.style.background = 'rgba(236,72,153,0.12)';
      infoBanner.style.borderColor = 'rgba(236,72,153,0.34)';
      infoBanner.innerHTML =
        'Usulan <strong>Reses / Pokir DPRD</strong> tercatat atas akun login Anda (kode lacak <strong>PKR-...</strong>) dan dinilai memakai rumus objektif 4 pilar setelah dimoderasi Admin/BAPPERIDA.';
    } else {
      infoBanner.style.background = 'rgba(139,92,246,0.12)';
      infoBanner.style.borderColor = 'rgba(139,92,246,0.3)';
      infoBanner.innerHTML =
        'Usulan Anda menjadi <strong>Tahap 1 (Usulan Warga)</strong>. Setelah dimoderasi oleh OPD/Admin, usulan dapat didukung warga lain dan dipertimbangkan masuk ke Rencana RKPD.';
    }
  }

  document.getElementById('cp-pokir-fields')?.classList.toggle('hidden', !isPokir);
  const dewanSelect = document.getElementById('cp-dewan-nama');
  const resesSelect = document.getElementById('cp-reses-masa');
  const phoneInput = document.getElementById('cp-phone');
  const phoneLabel = document.getElementById('cp-phone-label');
  if (dewanSelect) dewanSelect.required = isPokir;
  if (resesSelect) resesSelect.required = isPokir;
  if (phoneInput) {
    phoneInput.required = isPokir;
    phoneInput.placeholder = isPokir
      ? '08xxxxxxxxxx (Wajib · Privat Admin)'
      : '08xxxxxxxxxx (Opsional · Privat Admin)';
  }
  if (phoneLabel) {
    phoneLabel.textContent = isPokir
      ? 'Nomor HP / WA Pengusul (Wajib · Privat Admin)'
      : 'Nomor HP / WA Pengusul (Opsional)';
  }
  syncLockedDprdMeta(
    isPokir ? dewanSelect?.value || '' : '',
    document.getElementById('cp-dewan-fraksi'),
    document.getElementById('cp-dewan-dapil')
  );

  const accountBadge = document.getElementById('cp-submitter-account-badge');
  if (accountBadge) {
    const u = appState.currentUser;
    accountBadge.textContent =
      u.role !== 'visitor'
        ? `Akun: ${u.name || u.email || 'Terdaftar'}`
        : 'Akun: Belum Login';
  }

  const authorLabel = document.getElementById('cp-author-label');
  const authorInput = document.getElementById('cp-author');
  if (authorLabel) {
    authorLabel.textContent = isPokir ? 'Konstituen / Perwakilan Warga' : 'Nama / Perwakilan Pengusul';
  }
  if (authorInput) {
    authorInput.placeholder = isPokir
      ? 'Contoh: Warga RW 04 / Pokmas Maju'
      : 'Contoh: Warga RW 04 / Karang Taruna';
  }

  const submitBtn = document.getElementById('btn-cp-submit');
  const submitLabel = document.getElementById('btn-cp-submit-label');
  if (submitBtn) {
    const bg = isPokir ? '#db2777' : '#8b5cf6';
    submitBtn.style.background = bg;
    submitBtn.style.borderColor = bg;
  }
  if (submitLabel) {
    submitLabel.textContent = isPokir ? 'Kirim Usulan Reses / Pokir' : 'Kirim Usulan Warga';
  }

  refreshIcons(document.getElementById('modal-citizen-proposal'));
  return true;
}

export function openCitizenProposalModal({ channel = 'warga' } = {}) {
  const targetChannel = channel === 'reses_pokir' ? 'reses_pokir' : 'warga';
  if (targetChannel === 'reses_pokir' && !ensureAuthenticatedForPokir()) {
    return;
  }

  syncStaticFilterSelects();
  const modal = document.getElementById('modal-citizen-proposal');
  if (!modal) return;
  document.getElementById('form-citizen-proposal')?.reset();

  const authorEl = document.getElementById('cp-author');
  if (authorEl && appState.currentUser.role !== 'visitor') {
    authorEl.value = appState.currentUser.name;
  }
  cpLineCoords = [];
  document.getElementById('cp-lat').value = String(TEGAL_CENTER[0]);
  document.getElementById('cp-lng').value = String(TEGAL_CENTER[1]);
  const radiusEl = document.getElementById('cp-radius');
  if (radiusEl) radiusEl.value = '150';
  const dewanEl = document.getElementById('cp-dewan-nama');
  if (dewanEl) dewanEl.value = '';
  const resesMasaEl = document.getElementById('cp-reses-masa');
  if (resesMasaEl) resesMasaEl.value = 'Pokir RKPD 2027';
  const phoneEl = document.getElementById('cp-phone');
  if (phoneEl) phoneEl.value = '';
  document.getElementById('cp-photo-url').value = '';
  syncPhotoInputPreview({
    inputEl: document.getElementById('cp-photo-url'),
    previewEl: document.getElementById('cp-photo-preview'),
    statusEl: document.getElementById('cp-photo-status'),
  });
  setCitizenProposalChannel(targetChannel);
  setCitizenProposalGeomType('point');
  updateProposalDuplicateHint('point', [...TEGAL_CENTER]);

  modal.classList.remove('hidden');
  refreshIcons(modal);
}

function renderFormPhotosSummary() {
  const wrap = document.getElementById('dp-form-photos-summary');
  if (!wrap) return;
  const labels = { before: 'Eksisting', concept: 'Konsep', progress: 'Progres', after: 'Hasil' };
  const items = [];
  ['before', 'concept', 'progress', 'after'].forEach((ph) => {
    (formPhotosBuffer[ph] || []).forEach((item, idx) => {
      items.push({ ph, idx, label: labels[ph], item });
    });
  });

  if (items.length === 0) {
    wrap.innerHTML = '<span style="font-size:11px;color:var(--ink-muted);">Belum ada foto diunggah.</span>';
    return;
  }

  wrap.innerHTML = items
    .map(
      (x) => `
      <span class="badge-chip badge-sky" style="gap:6px;">
        ${x.label}: ${escapeHtml((x.item.caption || 'Foto').slice(0, 18))}
        <button type="button" data-rm-form-photo="${x.ph}:${x.idx}" style="background:none;border:0;color:#f87171;cursor:pointer;font-weight:800;padding:0 2px;">×</button>
      </span>
    `
    )
    .join('');

  wrap.querySelectorAll('[data-rm-form-photo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [ph, iStr] = btn.dataset.rmFormPhoto.split(':');
      formPhotosBuffer[ph].splice(Number(iStr), 1);
      renderFormPhotosSummary();
    });
  });
}

export function openDevPlanFormModal(editId = '') {
  if (appState.currentUser.role === 'visitor') {
    showToast('Ganti ke peran User (OPD) atau Admin untuk menginput rencana proyek Pemda.', 'info');
    return;
  }
  syncStaticFilterSelects();
  const modal = document.getElementById('modal-devplan-form');
  const form = document.getElementById('form-devplan');
  if (!modal || !form) return;
  form.reset();

  const existing = editId ? getActiveDevPlanList().find((p) => p.id === editId) : null;
  document.getElementById('dp-edit-id').value = existing ? existing.id : '';
  document.getElementById('dp-form-modal-title').innerHTML = existing
    ? '<i data-lucide="edit" class="icon-sm" style="color:var(--accent-sky);"></i> Edit Rencana Pembangunan'
    : '<i data-lucide="hard-hat" class="icon-sm" style="color:var(--accent-emerald);"></i> Tambah Rencana Pembangunan';

  if (existing) {
    document.getElementById('dp-title').value = existing.title || '';
    document.getElementById('dp-status').value = existing.status || 'rencana_rkpd';
    document.getElementById('dp-sector').value = existing.sector || DEV_PLAN_SECTORS[0];
    document.getElementById('dp-visibility').value = existing.visibility || 'public';
    document.getElementById('dp-year-start').value = String(existing.tahun_mulai || 2026);
    document.getElementById('dp-year-end').value = String(existing.tahun_selesai || 2026);
    document.getElementById('dp-progress').value = String(existing.progress_fisik || 0);
    document.getElementById('dp-geom-type').value = existing.geometry_type || 'point';
    document.getElementById('dp-geometry-json').value = JSON.stringify(existing.geometry || TEGAL_CENTER);
    document.getElementById('dp-coords-display').value =
      existing.geometry_type === 'point' && Array.isArray(existing.geometry)
        ? `${existing.geometry[0]}, ${existing.geometry[1]}`
        : existing.geometry_type === 'circle' && Array.isArray(existing.geometry)
          ? `${existing.geometry[0]}, ${existing.geometry[1]} (Radius ${Math.round(Number(existing.radius) || 150)} m)`
          : `${existing.geometry_type.toUpperCase()} (${(existing.geometry || []).length} titik)`;
    const dpRadiusEl = document.getElementById('dp-radius');
    if (dpRadiusEl) dpRadiusEl.value = String(Math.round(Number(existing.radius) || 150));
    document.getElementById('dp-radius-wrap')?.classList.toggle('hidden', existing.geometry_type !== 'circle');
    document.getElementById('dp-delay-reason').value = existing.alasan_tunda || '';
    document.getElementById('dp-pagu').value = String(existing.pagu || 0);
    document.getElementById('dp-serapan').value = String(existing.serapan || 0);
    document.getElementById('dp-funding').value = existing.sumber_dana || 'APBD Kota Tegal';
    document.getElementById('dp-opd').value = existing.opd || DEV_PLAN_OPDS[0];
    document.getElementById('dp-contractor').value = existing.pelaksana || '';
    const existingCh = isPokirProposal(existing)
      ? 'reses_pokir'
      : isCitizenOriginPlan(existing)
      ? 'warga'
      : 'pemda';
    const dpChannelEl = document.getElementById('dp-channel');
    if (dpChannelEl) dpChannelEl.value = existingCh;
    const dpDewanEl = document.getElementById('dp-dewan-nama');
    if (dpDewanEl) {
      populateDprdMemberSelect(dpDewanEl, {
        placeholder: '— Bukan Reses / Pokir (Kosongkan) —',
        fallbackName: existing.dewan_nama || '',
      });
    }
    const dpHpEl = document.getElementById('dp-pengusul-hp');
    if (dpHpEl) dpHpEl.value = existing.pengusul_hp || '';
    syncLockedDprdMeta(
      existing.dewan_nama || '',
      document.getElementById('dp-dewan-fraksi'),
      document.getElementById('dp-dewan-dapil'),
      existing
    );
    const dpResesEl = document.getElementById('dp-reses-masa');
    if (dpResesEl) {
      ensureSelectHasOption(dpResesEl, existing.reses_masa || 'Pokir RKPD 2027');
      dpResesEl.value = existing.reses_masa || 'Pokir RKPD 2027';
    }
    document.getElementById('dp-pokir-extra-wrap')?.classList.toggle('hidden', existingCh !== 'reses_pokir');
    document.getElementById('dp-desc').value = existing.deskripsi || '';
    document.getElementById('dp-benefit').value = existing.manfaat || '';
    document.getElementById('dp-internal-notes').value = existing.internal_notes || '';
    document.getElementById('dp-milestones').value = (existing.yearly_milestones || [])
      .map((m) => `${m.year}: ${m.target}`)
      .join('\n');
    document.getElementById('dp-docs').value = (existing.documents || [])
      .map((d) => `${d.title} | ${d.url}`)
      .join('\n');
    formPhotosBuffer = JSON.parse(
      JSON.stringify(existing.photos || { before: [], concept: [], progress: [], after: [] })
    );
    updateWilayahBadge('dp-wilayah-badge', existing.geometry_type, existing.geometry);
  } else {
    document.getElementById('dp-status').value = 'rencana_rkpd';
    document.getElementById('dp-geom-type').value = 'point';
    document.getElementById('dp-geometry-json').value = JSON.stringify(TEGAL_CENTER);
    document.getElementById('dp-coords-display').value = `${TEGAL_CENTER[0]}, ${TEGAL_CENTER[1]}`;
    const dpRadiusEl = document.getElementById('dp-radius');
    if (dpRadiusEl) dpRadiusEl.value = '150';
    document.getElementById('dp-radius-wrap')?.classList.add('hidden');
    const dpChannelEl = document.getElementById('dp-channel');
    if (dpChannelEl) dpChannelEl.value = 'pemda';
    const dpDewanEl = document.getElementById('dp-dewan-nama');
    if (dpDewanEl) populateDprdMemberSelect(dpDewanEl, { placeholder: '— Bukan Reses / Pokir (Kosongkan) —' });
    const dpHpEl = document.getElementById('dp-pengusul-hp');
    if (dpHpEl) dpHpEl.value = '';
    syncLockedDprdMeta('', document.getElementById('dp-dewan-fraksi'), document.getElementById('dp-dewan-dapil'));
    const dpResesEl = document.getElementById('dp-reses-masa');
    if (dpResesEl) dpResesEl.value = 'Pokir RKPD 2027';
    document.getElementById('dp-pokir-extra-wrap')?.classList.add('hidden');
    formPhotosBuffer = { before: [], concept: [], progress: [], after: [] };
    updateWilayahBadge('dp-wilayah-badge', 'point', TEGAL_CENTER);
  }

  document.getElementById('dp-delay-reason-wrap')?.classList.toggle(
    'hidden',
    document.getElementById('dp-status').value !== 'tertunda'
  );
  renderFormPhotosSummary();
  modal.classList.remove('hidden');
  refreshIcons(modal);
}

function openStageUpdateModal(planId) {
  syncStaticFilterSelects();
  const plan = getActiveDevPlanList().find((p) => p.id === planId);
  if (!plan) return;
  document.getElementById('dp-stage-id').value = plan.id;
  document.getElementById('dp-stage-project-name').textContent = plan.title;
  document.getElementById('dp-stage-status').value = plan.status;
  document.getElementById('dp-stage-progress').value = String(plan.progress_fisik || 0);
  document.getElementById('dp-stage-serapan').value = String(plan.serapan || 0);
  document.getElementById('dp-stage-delay-reason').value = plan.alasan_tunda || '';
  document.getElementById('dp-stage-note').value = '';
  document.getElementById('dp-stage-delay-wrap')?.classList.toggle('hidden', plan.status !== 'tertunda');
  document.getElementById('modal-devplan-stage')?.classList.remove('hidden');
  refreshIcons(document.getElementById('modal-devplan-stage'));
}

function clearAllPlanFilters() {
  activeYearFilter = 'all';
  const s = document.getElementById('plans-search-input');
  if (s) s.value = '';
  ['plans-filter-status', 'plans-filter-kec', 'plans-filter-sector', 'plans-filter-opd', 'plans-filter-channel'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = 'all';
  });
  renderYearPills();
  renderAllDevPlanSections();
}

export function getDevPlanShareState() {
  return {
    page: 'plans',
    mode: getDevPlanMode(),
    year: String(activeYearFilter),
    plan: selectedPlanId || undefined,
  };
}

export function applyDevPlanShareState(params) {
  if (!params) return;
  if (params.mode === 'demo' || params.mode === 'real') {
    setDevPlanMode(params.mode);
  }
  if (params.year) {
    activeYearFilter = String(params.year);
  }
  renderYearPills();
  renderAllDevPlanSections();
  if (params.plan) {
    setTimeout(() => openDevPlanDetailById(params.plan), 220);
  }
}

/* =========================================================
   EVENT BINDING
   ========================================================= */
export function bindDevPlanViewEvents() {
  syncStaticFilterSelects();

  // Real vs Demo switcher
  document.querySelectorAll('[data-plan-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.dataset.planMode;
      setDevPlanMode(m);
      showToast(
        m === 'demo' ? `Mode Contoh Demo diaktifkan (${getActiveDevPlanList('demo').length} proyek simulasi).` : 'Beralih ke ruang Data Riil BAPPERIDA.',
        'info'
      );
    });
  });

  document.getElementById('btn-switch-back-real')?.addEventListener('click', () => {
    setDevPlanMode('real');
    showToast('Beralih ke Data Riil BAPPERIDA.', 'info');
  });

  document.getElementById('btn-reset-demo-plans')?.addEventListener('click', () => {
    resetDemoDevPlans();
    showToast(`${getActiveDevPlanList('demo').length} proyek Contoh Demo dipulihkan seperti semula.`, 'success');
  });

  document.getElementById('btn-open-citizen-proposal')?.addEventListener('click', () => openCitizenProposalModal({ channel: 'warga' }));
  document.getElementById('btn-open-pokir-proposal')?.addEventListener('click', () => openCitizenProposalModal({ channel: 'reses_pokir' }));
  document.getElementById('btn-open-add-plan')?.addEventListener('click', () => openDevPlanFormModal());

  // Sub-tabs
  document.querySelectorAll('[data-plans-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchPlansSubTab(btn.dataset.plansTab, { scrollToPanel: true }));
  });

  // Play timeline
  document.getElementById('btn-plans-timeline-play')?.addEventListener('click', toggleTimelinePlay);

  // Filters
  document.getElementById('plans-search-input')?.addEventListener('input', renderAllDevPlanSections);
  ['plans-filter-status', 'plans-filter-kec', 'plans-filter-sector', 'plans-filter-opd', 'plans-filter-channel'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', renderAllDevPlanSections);
  });
  document.getElementById('btn-plans-clear-filters')?.addEventListener('click', clearAllPlanFilters);

  // Recap filter & Dewan sort
  document.getElementById('plans-recap-kel-filter')?.addEventListener('change', (e) => {
    kelRecapFilter = e.target.value;
    renderRecapView();
  });
  document.getElementById('plans-recap-dewan-sort')?.addEventListener('change', renderRecapView);

  // Map tools
  document.getElementById('btn-plans-hand-tool')?.addEventListener('click', () => {
    setPlansHandMode(!plansHandMode);
  });
  document.getElementById('btn-plans-pick-hand')?.addEventListener('click', () => {
    setPlansHandMode(!plansHandMode);
  });
  document.getElementById('btn-plans-center')?.addEventListener('click', () => {
    plansMap?.setView(TEGAL_CENTER, 13);
  });
  document.getElementById('btn-plans-toggle-bounds')?.addEventListener('click', (e) => {
    showPlanBoundaries = !showPlanBoundaries;
    e.currentTarget.classList.toggle('active-plan-tool', showPlanBoundaries);
    renderPlansBoundaryOverlay();
  });
  document.getElementById('plans-basemap-select')?.addEventListener('change', (e) => {
    const next = e.target.value;
    const maps = getPlansBasemaps();
    if (!plansMap || !maps[next]) return;
    if (plansActiveTile) plansMap.removeLayer(plansActiveTile);
    plansActiveTile = maps[next].addTo(plansMap);
    plansBasemapName = next;
    syncPlansBasemapThemeClass(next);
  });

  // Finish / Cancel pick mode
  document.getElementById('btn-plans-pick-done')?.addEventListener('click', () => {
    if (!pickMode || !plansMap?.pm?.Draw) return;
    const drawName = pickMode.geomType === 'line' ? 'Line' : pickMode.geomType === 'polygon' ? 'Polygon' : null;
    if (!drawName) return;
    const drawTool = plansMap.pm.Draw[drawName];
    const pts = drawTool?._layer?.getLatLngs?.() || [];
    const flatPts = Array.isArray(pts[0]) ? pts[0] : pts;
    const minPts = drawName === 'Line' ? 2 : 3;
    if (!Array.isArray(flatPts) || flatPts.length < minPts) {
      showToast(
        drawName === 'Line'
          ? 'Minimal klik 2 titik di peta untuk membuat Garis Jalan.'
          : 'Minimal klik 3 titik sudut di peta untuk membuat Area.',
        'warning'
      );
      return;
    }
    try {
      drawTool?._finishShape?.();
    } catch {
      // fallback handled below if pickMode still active
    }
    if (pickMode) {
      const coords = flatPts.map((ll) => [Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6))]);
      finishPickMode(coords);
    }
  });

  document.getElementById('btn-plans-pick-cancel')?.addEventListener('click', () => {
    const prev = cancelPickModeUI();
    if (prev?.modalId) document.getElementById(prev.modalId)?.classList.remove('hidden');
  });

  // Citizen Proposal Modal events
  const cpLatEl = document.getElementById('cp-lat');
  const cpLngEl = document.getElementById('cp-lng');
  const cpRadiusEl = document.getElementById('cp-radius');
  const cpGeomJsonEl = document.getElementById('cp-geometry-json');

  const updateCpBadge = () => {
    const geomType = document.getElementById('cp-geom-type')?.value || 'point';
    if (geomType === 'line') {
      if (cpLineCoords.length >= 2) {
        updateWilayahBadge('cp-wilayah-badge', 'line', cpLineCoords);
        updateProposalDuplicateHint('line', cpLineCoords);
      }
      return;
    }
    const lat = parseFloat(cpLatEl?.value);
    const lng = parseFloat(cpLngEl?.value);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      if (cpGeomJsonEl) cpGeomJsonEl.value = JSON.stringify([lat, lng]);
      updateWilayahBadge('cp-wilayah-badge', geomType, [lat, lng]);
      updateProposalDuplicateHint(geomType, [lat, lng]);
    }
  };
  cpLatEl?.addEventListener('change', updateCpBadge);
  cpLngEl?.addEventListener('change', updateCpBadge);

  document.querySelectorAll('#cp-channel-switcher [data-cp-channel]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setCitizenProposalChannel(btn.dataset.cpChannel);
    });
  });

  document.getElementById('cp-dewan-nama')?.addEventListener('change', (e) => {
    syncLockedDprdMeta(
      e.target.value,
      document.getElementById('cp-dewan-fraksi'),
      document.getElementById('cp-dewan-dapil')
    );
  });

  document.querySelectorAll('#cp-geom-switcher [data-cp-geom]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setCitizenProposalGeomType(btn.dataset.cpGeom);
      updateCpBadge();
    });
  });

  document.querySelectorAll('#cp-radius-wrap [data-cp-radius]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (cpRadiusEl) cpRadiusEl.value = btn.dataset.cpRadius;
      updateCpBadge();
    });
  });

  document.getElementById('btn-cp-line-clear')?.addEventListener('click', () => {
    cpLineCoords = [];
    setCitizenProposalGeomType('line');
    updateProposalDuplicateHint('line', []);
  });

  document.getElementById('btn-cp-pick-map')?.addEventListener('click', () => {
    const geomType = document.getElementById('cp-geom-type')?.value || 'point';
    startPickMode({
      target: 'proposal',
      geomType,
      modalId: 'modal-citizen-proposal',
      onPickComplete: (coords, meta = {}) => {
        if (geomType === 'line') {
          cpLineCoords = Array.isArray(coords) ? coords : [];
          setCitizenProposalGeomType('line');
          updateProposalDuplicateHint('line', cpLineCoords);
          const distText = formatDistanceMeters(calcPolylineLengthMeters(cpLineCoords));
          showToast(`Garis Jalan dipilih (${cpLineCoords.length} titik · ~${distText})`, 'success');
          return;
        }
        if (cpLatEl) cpLatEl.value = String(coords[0]);
        if (cpLngEl) cpLngEl.value = String(coords[1]);
        if (geomType === 'circle' && meta.radius && cpRadiusEl) {
          cpRadiusEl.value = String(meta.radius);
        }
        if (cpGeomJsonEl) cpGeomJsonEl.value = JSON.stringify(coords);
        updateWilayahBadge('cp-wilayah-badge', geomType, coords);
        updateProposalDuplicateHint(geomType, coords);
        showToast(
          geomType === 'circle'
            ? `Lokasi & Radius (${cpRadiusEl?.value || 150} m) dipilih (${coords[0].toFixed(5)}, ${coords[1].toFixed(5)})`
            : `Lokasi dipilih (${coords[0].toFixed(5)}, ${coords[1].toFixed(5)})`,
          'success'
        );
      },
    });
  });

  const syncCpPhoto = () =>
    syncPhotoInputPreview({
      inputEl: document.getElementById('cp-photo-url'),
      previewEl: document.getElementById('cp-photo-preview'),
      statusEl: document.getElementById('cp-photo-status'),
    });
  document.getElementById('cp-photo-url')?.addEventListener('input', syncCpPhoto);
  document.getElementById('cp-photo-url')?.addEventListener('change', syncCpPhoto);

  document.getElementById('form-citizen-proposal')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const proposalChannel = document.getElementById('cp-channel')?.value === 'reses_pokir' ? 'reses_pokir' : 'warga';
    const isPokir = proposalChannel === 'reses_pokir';
    if (isPokir && !ensureAuthenticatedForPokir()) {
      document.getElementById('modal-citizen-proposal')?.classList.add('hidden');
      return;
    }

    const dewanNama = document.getElementById('cp-dewan-nama')?.value.trim() || '';
    const selectedMember = isPokir ? findDprdMemberByName(dewanNama) : null;
    const dewanFraksi = selectedMember ? selectedMember.fraksi : document.getElementById('cp-dewan-fraksi')?.value || '';
    const dewanDapil = selectedMember ? selectedMember.dapil : document.getElementById('cp-dewan-dapil')?.value || '';
    const resesMasa = document.getElementById('cp-reses-masa')?.value || '';
    if (isPokir && !selectedMember) {
      showToast('Silakan pilih Nama Anggota DPRD Kota Tegal dari daftar resmi.', 'error');
      document.getElementById('cp-dewan-nama')?.focus();
      return;
    }

    const author = document.getElementById('cp-author').value.trim();
    const phoneRaw = document.getElementById('cp-phone')?.value || '';
    const { cleaned: pengusulHp, digits: hpDigits } = normalizePhoneInput(phoneRaw);
    if (isPokir && hpDigits.length < 8) {
      showToast('Nomor HP / WhatsApp pengusul wajib diisi (minimal 8 digit angka).', 'error');
      document.getElementById('cp-phone')?.focus();
      return;
    }
    if (!isPokir && pengusulHp && hpDigits.length < 8) {
      showToast('Nomor HP / WhatsApp minimal 8 digit angka.', 'error');
      document.getElementById('cp-phone')?.focus();
      return;
    }
    const sector = document.getElementById('cp-sector').value;
    const title = document.getElementById('cp-title').value.trim();
    const geomType = document.getElementById('cp-geom-type')?.value || 'point';
    const deskripsi = document.getElementById('cp-desc').value.trim();
    const rawPhotoUrl = document.getElementById('cp-photo-url').value.trim();

    if (isBase64ImageUrl(rawPhotoUrl)) {
      showToast('Foto harus berupa link Google Drive atau URL https:// (bukan unggahan base64).', 'error');
      return;
    }
    const photoUrl = rawPhotoUrl ? normalizeImageUrl(rawPhotoUrl) : '';
    if (rawPhotoUrl && !photoUrl) {
      showToast('Link foto tidak valid. Pastikan diawali https:// (maks 500 karakter).', 'error');
      return;
    }

    let geometry = null;
    let radius = null;

    if (geomType === 'line') {
      if (!Array.isArray(cpLineCoords) || cpLineCoords.length < 2) {
        showToast('Silakan gambar minimal 2 titik Garis Jalan di peta terlebih dahulu.', 'error');
        return;
      }
      geometry = cpLineCoords;
    } else {
      const lat = parseFloat(cpLatEl?.value);
      const lng = parseFloat(cpLngEl?.value);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        showToast('Koordinat lokasi belum valid.', 'error');
        return;
      }
      geometry = [lat, lng];
      if (geomType === 'circle') {
        const rad = parseFloat(cpRadiusEl?.value);
        if (!Number.isFinite(rad) || rad < 10 || rad > 5000) {
          showToast('Radius area harus antara 10 hingga 5000 meter.', 'error');
          return;
        }
        radius = Math.round(rad);
      }
    }

    let created;
    try {
      created = submitCitizenProposal({
        proposal_channel: proposalChannel,
        dewan_nama: dewanNama,
        dewan_fraksi: dewanFraksi,
        dewan_dapil: dewanDapil,
        reses_masa: resesMasa,
        title,
        sector,
        geometry_type: geomType,
        geometry,
        radius,
        deskripsi,
        pengusul: author,
        pengusul_hp: pengusulHp,
        photoUrl,
      });
    } catch (err) {
      showToast(err?.message || 'Gagal mengirim usulan.', 'error');
      return;
    }

    document.getElementById('modal-citizen-proposal')?.classList.add('hidden');
    showAlertModal(
      isPokir ? 'Usulan Reses / Pokir DPRD Tercatat' : 'Usulan Warga Tercatat',
      `Kode Lacak Usulan Anda: <strong>${escapeHtml(created.tracking_code)}</strong>${
        isPokir ? `<br>Anggota Dewan: <strong>${escapeHtml(created.dewan_nama)}</strong>` : ''
      }.<br><br>${
        created.moderation_status === 'pending'
          ? 'Usulan masuk antrean moderasi OPD/BAPPERIDA sebelum tampil di Peta &amp; Tabel Prioritas Publik.'
          : 'Usulan langsung tampil pada Peta Rencana &amp; Tabel Prioritas Usulan.'
      }`,
      'success',
      () => switchPlansSubTab('priority')
    );
  });

  // Priority Tab Filters & Actions
  document.querySelectorAll('#prio-channel-tabs [data-prio-channel]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activePriorityChannel = btn.dataset.prioChannel || 'all';
      if (activePriorityChannel === 'warga') {
        const dewanFilter = document.getElementById('prio-filter-dewan');
        if (dewanFilter) dewanFilter.value = 'all';
      }
      renderPriorityView();
    });
  });
  document.getElementById('prio-search-input')?.addEventListener('input', renderPriorityView);
  ['prio-filter-dewan', 'prio-sort-by', 'prio-filter-tier', 'prio-filter-decision', 'prio-filter-kec', 'prio-filter-sector'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', renderPriorityView);
  });
  document.getElementById('btn-priority-add-proposal')?.addEventListener('click', () => openCitizenProposalModal({ channel: 'warga' }));
  document.getElementById('btn-priority-add-pokir')?.addEventListener('click', () => openCitizenProposalModal({ channel: 'reses_pokir' }));
  document.getElementById('btn-open-priority-weights')?.addEventListener('click', openPriorityWeightsModal);

  document.getElementById('btn-priority-export-xlsx')?.addEventListener('click', async () => {
    const { items, weights } = getCurrentRankedPriorityResult();
    const yearLabel = activeYearFilter === 'all' ? 'Semua Tahun' : `Tahun ${activeYearFilter}`;
    const channelLabel = PROPOSAL_CHANNEL_META[activePriorityChannel]?.label || 'Semua Jalur';
    try {
      await exportPriorityProposalsXlsx(items, weights, yearLabel, channelLabel);
      showToast(`Daftar prioritas (${items.length} usulan) diekspor ke Excel (.xlsx).`, 'success');
    } catch (err) {
      showToast(err?.message || 'Gagal mengekspor Excel prioritas.', 'error');
    }
  });

  document.getElementById('btn-priority-print')?.addEventListener('click', () => {
    const layout = document.getElementById('print-bapperida-layout');
    if (!layout) return;
    const { items, weights } = getCurrentRankedPriorityResult();
    const yearLabel = activeYearFilter === 'all' ? 'Semua Tahun' : `Tahun ${activeYearFilter}`;
    const channelLabel = PROPOSAL_CHANNEL_META[activePriorityChannel]?.label || 'Semua Jalur';
    layout.innerHTML = buildPriorityPrintHtml(items, weights, yearLabel, channelLabel);
    window.print();
  });

  ['pe-urgensi', 'pe-kesiapan', 'pe-override', 'pe-decision'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', updatePriorityEvalLivePreview);
  });

  document.getElementById('form-priority-eval')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const planId = document.getElementById('pe-plan-id').value;
    try {
      const res = updateProposalPriorityEval(planId, {
        urgensi_level: document.getElementById('pe-urgensi').value,
        kesiapan_level: document.getElementById('pe-kesiapan').value,
        override_tier: document.getElementById('pe-override').value,
        decision_status: document.getElementById('pe-decision').value,
        decision_reason: document.getElementById('pe-reason').value,
        promote_rkpd: Boolean(document.getElementById('pe-promote-rkpd')?.checked),
      });
      document.getElementById('modal-priority-eval')?.classList.add('hidden');
      if (res) {
        showToast(
          `Prioritas "${res.plan.title}" disimpan (${res.priority.tierMeta.label} · ${res.priority.totalScore}/100).`,
          'success'
        );
        if (!document.getElementById('modal-devplan-detail')?.classList.contains('hidden')) {
          openDevPlanDetailById(res.plan.id);
        }
      }
    } catch (err) {
      showToast(err?.message || 'Gagal menyimpan penilaian prioritas.', 'error');
    }
  });

  ['pw-urgensi', 'pw-spasial', 'pw-dukungan', 'pw-kesiapan'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', updateWeightsSumPreview);
  });

  document.getElementById('btn-pw-reset')?.addEventListener('click', () => {
    document.getElementById('pw-urgensi').value = String(DEFAULT_PRIORITY_WEIGHTS.urgensi);
    document.getElementById('pw-spasial').value = String(DEFAULT_PRIORITY_WEIGHTS.spasial);
    document.getElementById('pw-dukungan').value = String(DEFAULT_PRIORITY_WEIGHTS.dukungan);
    document.getElementById('pw-kesiapan').value = String(DEFAULT_PRIORITY_WEIGHTS.kesiapan);
    updateWeightsSumPreview();
  });

  document.getElementById('form-priority-weights')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const saved = updatePriorityWeights({
      urgensi: document.getElementById('pw-urgensi').value,
      spasial: document.getElementById('pw-spasial').value,
      dukungan: document.getElementById('pw-dukungan').value,
      kesiapan: document.getElementById('pw-kesiapan').value,
    });
    if (!saved) {
      showToast('Total bobot minimal lebih dari 0%.', 'error');
      return;
    }
    document.getElementById('modal-priority-weights')?.classList.add('hidden');
    showToast(`Bobot 4 pilar diperbarui (${saved.urgensi}/${saved.spasial}/${saved.dukungan}/${saved.kesiapan}%).`, 'success');
  });

  // Full DevPlan Form Modal events
  document.getElementById('dp-status')?.addEventListener('change', (e) => {
    document.getElementById('dp-delay-reason-wrap')?.classList.toggle('hidden', e.target.value !== 'tertunda');
    if (e.target.value === 'selesai') {
      document.getElementById('dp-progress').value = '100';
    }
  });

  document.getElementById('dp-geom-type')?.addEventListener('change', (e) => {
    document.getElementById('dp-radius-wrap')?.classList.toggle('hidden', e.target.value !== 'circle');
  });

  document.getElementById('dp-channel')?.addEventListener('change', (e) => {
    const isPokir = e.target.value === 'reses_pokir';
    document.getElementById('dp-pokir-extra-wrap')?.classList.toggle('hidden', !isPokir);
    if (!isPokir) {
      const dpDewanEl = document.getElementById('dp-dewan-nama');
      if (dpDewanEl) dpDewanEl.value = '';
      syncLockedDprdMeta('', document.getElementById('dp-dewan-fraksi'), document.getElementById('dp-dewan-dapil'));
    }
  });

  document.getElementById('dp-dewan-nama')?.addEventListener('change', (e) => {
    const selectedName = e.target.value.trim();
    const chEl = document.getElementById('dp-channel');
    if (selectedName && chEl && chEl.value !== 'reses_pokir') {
      chEl.value = 'reses_pokir';
      document.getElementById('dp-pokir-extra-wrap')?.classList.remove('hidden');
    }
    syncLockedDprdMeta(
      selectedName,
      document.getElementById('dp-dewan-fraksi'),
      document.getElementById('dp-dewan-dapil')
    );
  });

  document.getElementById('btn-dp-pick-map')?.addEventListener('click', () => {
    const geomType = document.getElementById('dp-geom-type')?.value || 'point';
    startPickMode({
      target: 'devplan',
      geomType,
      modalId: 'modal-devplan-form',
      onPickComplete: (coords, meta = {}) => {
        document.getElementById('dp-geometry-json').value = JSON.stringify(coords);
        if (geomType === 'circle' && meta.radius) {
          const dpRadiusEl = document.getElementById('dp-radius');
          if (dpRadiusEl) dpRadiusEl.value = String(meta.radius);
        }
        const currentRad = Math.round(Number(document.getElementById('dp-radius')?.value) || 150);
        document.getElementById('dp-coords-display').value =
          geomType === 'point'
            ? `${coords[0]}, ${coords[1]}`
            : geomType === 'circle'
              ? `${coords[0]}, ${coords[1]} (Radius ${currentRad} m)`
              : `${geomType.toUpperCase()} (${coords.length} titik)`;
        updateWilayahBadge('dp-wilayah-badge', geomType, coords);
        showToast('Lokasi proyek berhasil ditangkap dari peta!', 'success');
      },
    });
  });

  document.getElementById('btn-dp-add-photo')?.addEventListener('click', () => {
    const phase = document.getElementById('dp-photo-phase-select')?.value || 'before';
    const urlInput = document.getElementById('dp-photo-url-input');
    const captionInput = document.getElementById('dp-photo-caption-input');
    const rawUrl = urlInput?.value.trim() || '';
    const caption = captionInput?.value.trim() || `Foto ${phase}`;

    if (!rawUrl) {
      showToast('Tempel link Google Drive atau URL foto terlebih dahulu.', 'warning');
      return;
    }
    if (isBase64ImageUrl(rawUrl)) {
      showToast('Unggahan base64 ditolak. Gunakan link Google Drive atau URL https://.', 'error');
      return;
    }
    const normalized = normalizeImageUrl(rawUrl);
    if (!normalized) {
      showToast('Link foto tidak valid. Pastikan diawali https:// (maks 500 karakter).', 'error');
      return;
    }

    formPhotosBuffer[phase].push({
      id: `ph-${Date.now()}`,
      url: normalized,
      caption,
      date: new Date().toISOString().slice(0, 10),
    });
    if (urlInput) urlInput.value = '';
    if (captionInput) captionInput.value = '';
    renderFormPhotosSummary();
    showToast(`Link foto fase "${phase}" siap disimpan.`, 'success');
  });

  document.getElementById('form-devplan')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const editId = document.getElementById('dp-edit-id').value;
    const geomType = document.getElementById('dp-geom-type').value;
    let geometry = null;

    if (geomType === 'point' || geomType === 'circle') {
      const text = document.getElementById('dp-coords-display').value;
      const parts = text.split(',').map((n) => parseFloat(n.trim()));
      if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
        geometry = [parts[0], parts[1]];
      }
    }
    if (!geometry) {
      try {
        geometry = JSON.parse(document.getElementById('dp-geometry-json').value);
      } catch {
        geometry = [...TEGAL_CENTER];
      }
    }
    const radius = geomType === 'circle' ? Math.max(10, Math.min(5000, Number(document.getElementById('dp-radius')?.value) || 150)) : null;

    const milestonesRaw = document.getElementById('dp-milestones').value.trim();
    const yearly_milestones = milestonesRaw
      ? milestonesRaw
          .split('\n')
          .map((line) => {
            const idx = line.indexOf(':');
            if (idx === -1) return null;
            return { year: line.slice(0, idx).trim(), target: line.slice(idx + 1).trim() };
          })
          .filter(Boolean)
      : [];

    const docsRaw = document.getElementById('dp-docs').value.trim();
    const documents = docsRaw
      ? docsRaw
          .split('\n')
          .map((line) => {
            const [t, u] = line.split('|').map((s) => s.trim());
            if (!t || !u) return null;
            return { title: t, url: u };
          })
          .filter(Boolean)
      : [];

    const dpChannelVal = document.getElementById('dp-channel')?.value || 'pemda';
    const dpDewanVal = document.getElementById('dp-dewan-nama')?.value.trim() || '';
    const finalDpChannel = dpDewanVal ? 'reses_pokir' : dpChannelVal;
    if (finalDpChannel === 'reses_pokir' && dpDewanVal.length < 2) {
      showToast('Isi Nama Anggota Dewan untuk proyek jalur Reses / Pokir DPRD.', 'error');
      document.getElementById('dp-dewan-nama')?.focus();
      return;
    }

    const saved = upsertDevPlan(
      {
        title: document.getElementById('dp-title').value,
        status: document.getElementById('dp-status').value,
        sector: document.getElementById('dp-sector').value,
        visibility: document.getElementById('dp-visibility').value,
        tahun_mulai: document.getElementById('dp-year-start').value,
        tahun_selesai: document.getElementById('dp-year-end').value,
        progress_fisik: document.getElementById('dp-progress').value,
        geometry_type: geomType,
        geometry,
        radius,
        alasan_tunda: document.getElementById('dp-delay-reason').value,
        pagu: document.getElementById('dp-pagu').value,
        serapan: document.getElementById('dp-serapan').value,
        sumber_dana: document.getElementById('dp-funding').value,
        opd: document.getElementById('dp-opd').value,
        pelaksana: document.getElementById('dp-contractor').value,
        proposal_channel: finalDpChannel,
        dewan_nama: dpDewanVal,
        dewan_fraksi: document.getElementById('dp-dewan-fraksi')?.value || '',
        dewan_dapil: document.getElementById('dp-dewan-dapil')?.value || '',
        reses_masa: document.getElementById('dp-reses-masa')?.value || '',
        pengusul_hp: document.getElementById('dp-pengusul-hp')?.value || '',
        deskripsi: document.getElementById('dp-desc').value,
        manfaat: document.getElementById('dp-benefit').value,
        internal_notes: document.getElementById('dp-internal-notes').value,
        yearly_milestones,
        documents,
        photos: formPhotosBuffer,
      },
      editId
    );

    document.getElementById('modal-devplan-form')?.classList.add('hidden');
    showToast(editId ? `Proyek "${saved.title}" diperbarui.` : `Proyek "${saved.title}" disimpan!`, 'success');
  });

  // Quick Stage Update Modal
  document.getElementById('dp-stage-status')?.addEventListener('change', (e) => {
    document.getElementById('dp-stage-delay-wrap')?.classList.toggle('hidden', e.target.value !== 'tertunda');
    if (e.target.value === 'selesai') {
      document.getElementById('dp-stage-progress').value = '100';
    }
  });

  document.getElementById('form-devplan-stage')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('dp-stage-id').value;
    const updated = updateDevPlanStage(id, {
      status: document.getElementById('dp-stage-status').value,
      progress_fisik: document.getElementById('dp-stage-progress').value,
      serapan: document.getElementById('dp-stage-serapan').value,
      alasan_tunda: document.getElementById('dp-stage-delay-reason').value,
      note: document.getElementById('dp-stage-note').value,
    });
    document.getElementById('modal-devplan-stage')?.classList.add('hidden');
    if (updated) {
      showToast('Tahap & progres proyek diperbarui!', 'success');
      if (!document.getElementById('modal-devplan-detail')?.classList.contains('hidden')) {
        openDevPlanDetailById(updated.id);
      }
    }
  });
}
