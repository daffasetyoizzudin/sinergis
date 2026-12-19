import L from 'leaflet';
import '@geoman-io/leaflet-geoman-free';
import {
  appState,
  createCategory,
  deleteSpatialObject,
  getActiveTopic,
  getClusters,
  getUserContributionStats,
  setSpatialObjectVerification,
  switchRole,
  updateCategory,
  updateSpatialObjectGeometry,
  upsertSpatialObject,
} from '../services/dataService.js';
import {
  PRESET_ICONS,
  TEGAL_CENTER,
  calculateArea,
  calculateDistance,
  containsBlockedTerm,
  detectKelurahan,
  doesCircleIntersectPolygon,
  escapeHtml,
  getObjectCentroid,
  inferObjectIcon,
  isBase64ImageUrl,
  latLngToUTM49S,
  levenshteinDistance,
  normalizeImageUrl,
  resolveObjectIcon,
  safeUrl,
} from '../utils/helpers.js';
import { syncPhotoInputPreview } from '../services/mediaStoreService.js';
import { refreshIcons, showAlertModal, showToast } from '../ui/notifications.js';
import {
  parseGoogleMapsOrCoords,
  searchExternalPlaces,
} from '../services/placeSearchService.js';
import {
  createRainRadarController,
  fetchKotaTegalEnvironment,
} from '../services/weatherService.js';
import { openCctvModal } from '../services/cctvService.js';
import { createBriefingController } from '../services/briefingService.js';
import {
  formatMapShortLabel,
  resolveCollisionsForSimpleMarkers,
  selectVisiblePointsGoogleStyle,
} from '../services/mapLodService.js';
import {
  DEV_PLAN_STATUS_META,
  formatRupiahShort,
  getDevPlanMode,
  getRealizationBadgeInfo,
  getVisibleDevPlans,
  isPokirProposal,
} from '../services/devPlanService.js';
import { loadRtDataset } from '../services/rtBoundaryService.js';

let map = null;
let activeTileLayer = null;
let currentBasemapName = 'satellite';
let mapLayers = {};
let basemaps = null;
let selectedCategoryIcon = 'star';
let assetIconManual = false;

let boundaryLayerGroup = null;
let labelLayerGroup = null;
let rtBoundaryLayerGroup = null;
let rtLabelLayerGroup = null;
let rtBoundaryCanvasRenderer = null;
let rtOverlayDataset = null;
let gisOtherCanvasRenderer = null;
let gpsLayerGroup = null;
let searchPreviewGroup = null;
let cctvLayerGroup = null;
let bufferLayerGroup = null;
let briefingHighlightGroup = null;
let objectBadgeGroup = null;
let devPlanOverlayGroup = null;
const expandedClusters = new Set(['infra', 'pendidikan_budaya', 'kesehatan_sosial']);
const uncheckedCatIds = new Set();
const defaultHiddenCatIds = new Set();
const explicitlyEnabledCatIds = new Set();
const userTouchedCatIds = new Set();
let userFilteredCategories = false;
let allClustersExpanded = false;
let searchDebounceTimer = null;
let searchSeq = 0;

let measureActive = false;
let measurePoints = [];
let measureLayerGroup = null;

let bufferActive = false;
let bufferCenter = null;
let bufferSourceLabel = '';
let bufferRadiusMeters = 500;
let handModeActive = false;

let forceUnclusterForGeoman = false;
let focusedAssetId = null;
let gisRadarCtrl = null;
let briefingCtrl = null;

function getBasemaps() {
  if (basemaps) return basemaps;
  basemaps = {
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
  return basemaps;
}

export function initMapView() {
  if (map) {
    setTimeout(() => map.invalidateSize(), 120);
    renderBoundaryOverlay();
    renderMapData();
    renderCctvLayer();
    renderCategoryFilters();
    renderLeaderboard();
    renderUserHistoryWidget();
    configureGeomanControls();
    return;
  }

  map = L.map('map', { zoomControl: false, attributionControl: false }).setView(TEGAL_CENTER, 13);
  const layers = getBasemaps();
  activeTileLayer = layers.satellite;
  currentBasemapName = 'satellite';
  activeTileLayer.addTo(map);
  syncMapBasemapThemeClass('satellite');
  updateBasemapDots('satellite');

  boundaryLayerGroup = L.layerGroup().addTo(map);
  labelLayerGroup = L.layerGroup();
  rtBoundaryLayerGroup = L.layerGroup();
  rtLabelLayerGroup = L.layerGroup();
  rtBoundaryCanvasRenderer = L.canvas({ padding: 0.25 });
  gisOtherCanvasRenderer = L.canvas({ padding: 0.25 });
  gpsLayerGroup = L.layerGroup().addTo(map);
  searchPreviewGroup = L.layerGroup().addTo(map);
  measureLayerGroup = L.layerGroup().addTo(map);
  bufferLayerGroup = L.layerGroup().addTo(map);
  cctvLayerGroup = L.layerGroup().addTo(map);
  briefingHighlightGroup = L.layerGroup().addTo(map);
  objectBadgeGroup = L.layerGroup().addTo(map);
  devPlanOverlayGroup = L.layerGroup().addTo(map);

  gisRadarCtrl = createRainRadarController(map, updateGisRadarBar);
  briefingCtrl = createBriefingController({
    map,
    highlightLayerGroup: briefingHighlightGroup,
    openCctvById,
  });

  configureGeomanControls();
  renderBoundaryOverlay();
  renderCategoryFilters();
  renderLeaderboard();
  renderUserHistoryWidget();
  renderMapData();
  renderCctvLayer();
  renderDevPlanOverlay();
  loadMapEnvTelemetry();

  map.on('moveend zoomend', () => {
    if (!map.pm?.globalEditModeEnabled() && !map.pm?.globalRemovalModeEnabled()) {
      renderMapData();
      renderDevPlanOverlay();
      if (document.getElementById('toggle-gis-rt-boundaries')?.checked) {
        renderRtViewportLabels();
      }
    }
  });
  map.on('dragstart', () => {
    map?.getContainer()?.classList.add('is-panning');
  });
  map.on('dragend', () => {
    map?.getContainer()?.classList.remove('is-panning');
  });
  map.on('pm:drawstart', () => {
    if (handModeActive) setHandMode(false, { silent: true });
  });
  map.on('pm:globaleditmodetoggled', (e) => {
    if (e.enabled && handModeActive) setHandMode(false, { silent: true });
    forceUnclusterForGeoman = Boolean(e.enabled);
    renderMapData({ forceRedraw: true });
    if (e.enabled) {
      Object.values(mapLayers).forEach((l) => l.pm?.enable?.());
    }
  });
  map.on('pm:globalremovalmodetoggled', (e) => {
    if (e.enabled && handModeActive) setHandMode(false, { silent: true });
    forceUnclusterForGeoman = Boolean(e.enabled);
    renderMapData({ forceRedraw: true });
  });
  map.on('mousemove', updateCoordinateReadout);
  map.on('click', handleMapToolClick);
  map.on('popupopen', (e) => {
    const el = e.popup?.getElement() || document;
    refreshIcons(el);
    el.querySelectorAll('[data-gis-open-plan]').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.dispatchEvent(new CustomEvent('sinergi:open-devplan', { detail: { id: btn.dataset.gisOpenPlan } }));
      });
    });
  });
}

export function bindMapViewEvents() {
  document.getElementById('btn-toggle-sidebar')?.addEventListener('click', () => {
    toggleSidebarState(!appState.sidebarOpen);
  });
  document.getElementById('btn-close-sidebar')?.addEventListener('click', () => {
    toggleSidebarState(false);
  });
  document.getElementById('mobile-sidebar-backdrop')?.addEventListener('click', () => {
    toggleSidebarState(false);
  });
  document.getElementById('btn-toggle-clusters')?.addEventListener('click', () => {
    allClustersExpanded = !allClustersExpanded;
    if (allClustersExpanded) {
      getClusters().forEach((c) => expandedClusters.add(c.id));
    } else {
      expandedClusters.clear();
    }
    renderCategoryFilters();
  });
  document.getElementById('btn-toggle-all-cats')?.addEventListener('click', () => {
    const allOn =
      uncheckedCatIds.size === 0 &&
      (document.getElementById('toggle-gis-lines')?.checked ?? false) &&
      (document.getElementById('toggle-gis-polygons')?.checked ?? false);
    toggleAllCategoryFilters(!allOn);
  });
  document.getElementById('btn-open-new-cat')?.addEventListener('click', () => openAddCategoryModal(null));

  document.getElementById('toggle-gis-boundaries')?.addEventListener('change', renderBoundaryOverlay);
  document.getElementById('toggle-gis-labels')?.addEventListener('change', renderBoundaryOverlay);
  document.getElementById('toggle-gis-rt-boundaries')?.addEventListener('change', renderRtBoundaryOverlay);
  document.getElementById('toggle-gis-radar')?.addEventListener('change', (e) => toggleGisRadar(e.target.checked));
  document.getElementById('toggle-gis-cctv')?.addEventListener('change', renderCctvLayer);
  document.getElementById('toggle-gis-cluster')?.addEventListener('change', () => renderMapData({ forceRedraw: true }));
  document.getElementById('toggle-gis-lines')?.addEventListener('change', () => renderMapData({ forceRedraw: true }));
  document.getElementById('toggle-gis-polygons')?.addEventListener('change', () => renderMapData({ forceRedraw: true }));
  document.getElementById('toggle-gis-devplans')?.addEventListener('change', (e) => {
    renderDevPlanOverlay();
    if (e.target.checked && getVisibleDevPlans().length === 0) {
      showToast(
        getDevPlanMode() === 'real'
          ? 'Data Riil Rencana Pembangunan masih kosong. Buka menu Rencana Pembangunan untuk mengaktifkan Contoh Demo atau tambah proyek.'
          : 'Tidak ada proyek pembangunan untuk ditampilkan.',
        'info'
      );
    }
  });

  document.getElementById('gis-radar-play')?.addEventListener('click', () => gisRadarCtrl?.togglePlay());
  document.getElementById('gis-radar-slider')?.addEventListener('input', (e) => {
    gisRadarCtrl?.stopPlay();
    gisRadarCtrl?.setFrame(parseInt(e.target.value, 10) || 0);
  });
  document.getElementById('gis-radar-regional')?.addEventListener('click', () => {
    map?.flyTo(TEGAL_CENTER, 8, { duration: 0.9 });
  });
  document.getElementById('gis-radar-close')?.addEventListener('click', () => toggleGisRadar(false));

  document.getElementById('map-env-chip')?.addEventListener('click', () => {
    document.getElementById('map-env-popover')?.classList.toggle('hidden');
  });

  document.getElementById('btn-buffer-tool')?.addEventListener('click', toggleBufferTool);
  document.getElementById('btn-close-buffer')?.addEventListener('click', () => clearBufferTool(true));
  document.querySelectorAll('.buffer-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = parseInt(btn.dataset.bufferM, 10) || 500;
      setBufferRadiusMeters(m);
    });
  });
  document.getElementById('buffer-radius-range')?.addEventListener('input', (e) => {
    setBufferRadiusMeters(parseInt(e.target.value, 10) || 500);
  });
  document.getElementById('btn-save-buffer-circle')?.addEventListener('click', saveActiveBufferAsCircle);

  document.getElementById('btn-start-briefing')?.addEventListener('click', () => {
    setHandMode(false, { silent: true });
    clearMeasureTool(true);
    clearBufferTool(true);
    briefingCtrl?.start();
  });

  document.getElementById('btn-map-search')?.addEventListener('click', () => triggerSearch(true));
  const searchInput = document.getElementById('map-search-input');
  searchInput?.addEventListener('input', () => {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => triggerSearch(false), 360);
  });
  searchInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      clearTimeout(searchDebounceTimer);
      triggerSearch(true);
    } else if (e.key === 'Escape') {
      hideSearchDropdown();
    }
  });
  document.addEventListener('click', (e) => {
    const container = document.getElementById('map-search-container');
    if (container && !container.contains(e.target)) hideSearchDropdown();
  });
  document.getElementById('btn-center-tegal')?.addEventListener('click', () => {
    focusedAssetId = null;
    if (map) map.setView(TEGAL_CENTER, 13);
  });

  document.getElementById('btn-hand-tool')?.addEventListener('click', () => setHandMode(!handModeActive));
  document.getElementById('btn-close-hand-tool')?.addEventListener('click', () => setHandMode(false, { silent: true }));
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
    if (document.querySelector('.modal-overlay:not(.hidden)')) return;
    const mapPage = document.getElementById('map-page');
    if (!mapPage || mapPage.classList.contains('hidden')) return;
    if (e.key === 'h' || e.key === 'H') {
      e.preventDefault();
      setHandMode(!handModeActive);
    } else if (e.key === 'Escape' && handModeActive) {
      setHandMode(false, { silent: true });
    }
  });

  document.getElementById('btn-locate-gps')?.addEventListener('click', locateUserGPS);
  document.getElementById('btn-measure-tool')?.addEventListener('click', toggleMeasureTool);
  document.getElementById('btn-clear-measure')?.addEventListener('click', () => clearMeasureTool(true));

  document.getElementById('btn-basemap-toggle')?.addEventListener('click', () => {
    document.getElementById('basemap-dropdown')?.classList.toggle('hidden');
  });
  document.querySelectorAll('.basemap-option').forEach((btn) => {
    btn.addEventListener('click', () => changeBasemap(btn.dataset.basemap));
  });

  document.getElementById('btn-map-zoom-in')?.addEventListener('click', () => map?.zoomIn());
  document.getElementById('btn-map-zoom-out')?.addEventListener('click', () => map?.zoomOut());

  document.getElementById('btn-fab-trigger')?.addEventListener('click', toggleFABMenu);

  // Asset form & photo URL preview
  document.getElementById('form-asset')?.addEventListener('submit', handleSaveAsset);
  document.getElementById('form-asset-photo')?.addEventListener('input', syncPhotoPreview);
  document.getElementById('form-asset-photo')?.addEventListener('change', syncPhotoPreview);
  document.getElementById('btn-add-asset-attr')?.addEventListener('click', () => addAssetAttributeRow('', ''));
  document.getElementById('form-asset-name')?.addEventListener('input', syncAssetIconPreview);
  document.getElementById('form-asset-category')?.addEventListener('change', syncAssetIconPreview);
  document.getElementById('form-asset-color')?.addEventListener('input', syncAssetIconPreview);
  document.getElementById('btn-asset-icon-auto')?.addEventListener('click', () => {
    assetIconManual = false;
    const iconInp = document.getElementById('form-asset-icon');
    if (iconInp) iconInp.value = '';
    syncAssetIconPreview();
    renderAssetIconPicker();
  });
  document.getElementById('btn-asset-icon-toggle')?.addEventListener('click', () => {
    const box = document.getElementById('form-asset-icon-picker-box');
    if (!box) return;
    box.classList.toggle('hidden');
    if (!box.classList.contains('hidden')) {
      renderAssetIconPicker();
    }
  });
  document.getElementById('form-asset-icon-search')?.addEventListener('input', renderAssetIconPicker);

  // Category modal events
  document.getElementById('form-cat-icon-search')?.addEventListener('input', renderIconPicker);
  document.getElementById('form-category')?.addEventListener('submit', handleSaveCustomCategory);
}

function updateCoordinateReadout(e) {
  const el = document.getElementById('map-coord-readout');
  if (!el || !e?.latlng) return;
  const { lat, lng } = e.latlng;
  const utm = latLngToUTM49S(lat, lng);
  el.textContent = `${lat.toFixed(5)}, ${lng.toFixed(5)} · ${utm.formatted}`;
}

export function renderBoundaryOverlay() {
  if (!map || !boundaryLayerGroup || !labelLayerGroup) return;
  boundaryLayerGroup.clearLayers();
  labelLayerGroup.clearLayers();

  const showBounds = document.getElementById('toggle-gis-boundaries')?.checked ?? true;
  const showLabels = document.getElementById('toggle-gis-labels')?.checked ?? false;

  if (showBounds) {
    appState.db.ssk_data.forEach((kel) => {
      if (!Array.isArray(kel.geometry) || kel.geometry.length < 3) return;
      L.polygon(kel.geometry, {
        color: '#38bdf8',
        weight: 1.2,
        dashArray: '4 4',
        opacity: 0.72,
        fillColor: '#38bdf8',
        fillOpacity: 0.03,
        interactive: false,
      }).addTo(boundaryLayerGroup);
    });
  }

  if (showLabels) {
    if (!map.hasLayer(labelLayerGroup)) labelLayerGroup.addTo(map);
    appState.db.ssk_data.forEach((kel) => {
      const center = getObjectCentroid('polygon', kel.geometry);
      if (!center) return;
      L.marker(center, {
        interactive: false,
        icon: L.divIcon({
          className: 'kel-boundary-label',
          html: `<span style="white-space:nowrap;font-size:9px;font-weight:800;letter-spacing:.04em;color:#e0f2fe;background:rgba(3,6,15,0.72);padding:2px 6px;border-radius:6px;border:1px solid rgba(56,189,248,0.35);">${escapeHtml(kel.name)}</span>`,
        }),
      }).addTo(labelLayerGroup);
    });
  } else if (map.hasLayer(labelLayerGroup)) {
    map.removeLayer(labelLayerGroup);
  }
}

function renderRtViewportLabels() {
  if (!map || !rtLabelLayerGroup) return;
  rtLabelLayerGroup.clearLayers();
  const enabled = document.getElementById('toggle-gis-rt-boundaries')?.checked ?? false;
  if (!enabled || !rtOverlayDataset || map.getZoom() < 15) {
    if (map.hasLayer(rtLabelLayerGroup)) map.removeLayer(rtLabelLayerGroup);
    return;
  }
  if (!map.hasLayer(rtLabelLayerGroup)) rtLabelLayerGroup.addTo(map);
  const bounds = map.getBounds();
  let added = 0;
  for (const rt of rtOverlayDataset.rts) {
    if (!rt.c || !bounds.contains(rt.c)) continue;
    L.marker(rt.c, {
      interactive: false,
      icon: L.divIcon({
        className: 'kel-boundary-label',
        html: `<span style="white-space:nowrap;font-size:8.5px;font-weight:800;color:#fde68a;background:rgba(3,6,15,0.78);padding:1px 5px;border-radius:4px;border:1px solid rgba(245,158,11,0.45);">${escapeHtml(rt.rt)}/${escapeHtml(rt.rw)}</span>`,
      }),
    }).addTo(rtLabelLayerGroup);
    added += 1;
    if (added >= 220) break;
  }
}

async function renderRtBoundaryOverlay() {
  if (!map || !rtBoundaryLayerGroup || !rtLabelLayerGroup) return;
  const enabled = document.getElementById('toggle-gis-rt-boundaries')?.checked ?? false;
  if (!enabled) {
    rtBoundaryLayerGroup.clearLayers();
    rtLabelLayerGroup.clearLayers();
    if (map.hasLayer(rtBoundaryLayerGroup)) map.removeLayer(rtBoundaryLayerGroup);
    if (map.hasLayer(rtLabelLayerGroup)) map.removeLayer(rtLabelLayerGroup);
    return;
  }

  if (!rtOverlayDataset) {
    showToast('Memuat 1.089 batas RT/RW Kota Tegal...', 'info');
    rtOverlayDataset = await loadRtDataset();
  }
  if (!(document.getElementById('toggle-gis-rt-boundaries')?.checked ?? false)) return;

  rtBoundaryLayerGroup.clearLayers();
  rtOverlayDataset.rts.forEach((rt) => {
    if (!Array.isArray(rt.g) || rt.g.length < 3) return;
    L.polygon(rt.g, {
      renderer: rtBoundaryCanvasRenderer,
      color: '#f59e0b',
      weight: 0.9,
      dashArray: '3 3',
      opacity: 0.72,
      fillColor: '#f59e0b',
      fillOpacity: 0.02,
      interactive: false,
    }).addTo(rtBoundaryLayerGroup);
  });
  if (!map.hasLayer(rtBoundaryLayerGroup)) rtBoundaryLayerGroup.addTo(map);
  renderRtViewportLabels();
  showToast(`Batas ${rtOverlayDataset.rts.length} RT Kota Tegal ditampilkan (zoom ≥15 untuk label RT).`, 'success');
}

function locateUserGPS() {
  if (!navigator.geolocation) {
    showToast('Browser tidak mendukung fitur GPS Geolocation.', 'error');
    return;
  }
  showToast('Mencari koordinat GPS perangkat...', 'info');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const { latitude, longitude, accuracy } = pos.coords;
      if (gpsLayerGroup && map) {
        gpsLayerGroup.clearLayers();
        L.circle([latitude, longitude], {
          radius: Math.min(accuracy || 30, 250),
          color: '#34d399',
          fillColor: '#34d399',
          fillOpacity: 0.16,
          weight: 1.5,
        }).addTo(gpsLayerGroup);

        L.circleMarker([latitude, longitude], {
          radius: 7,
          color: '#ffffff',
          weight: 2,
          fillColor: '#10b981',
          fillOpacity: 1,
        })
          .bindPopup(
            `<strong>Lokasi GPS Anda</strong><br>${latitude.toFixed(6)}, ${longitude.toFixed(6)}<br>Akurasi ±${Math.round(accuracy || 0)} m`
          )
          .addTo(gpsLayerGroup)
          .openPopup();

        map.setView([latitude, longitude], 16);
      }
      showToast('Lokasi GPS berhasil dikunci!', 'success');
    },
    (err) => {
      showToast(`Gagal membaca GPS: ${err.message || 'Izin ditolak'}`, 'error');
    },
    { enableHighAccuracy: true, timeout: 9000 }
  );
}

function disableActiveGeomanModes() {
  if (!map?.pm) return;
  try {
    map.pm.disableDraw?.();
    if (map.pm.globalEditModeEnabled?.()) map.pm.disableGlobalEditMode();
    if (map.pm.globalRemovalModeEnabled?.()) map.pm.disableGlobalRemovalMode();
  } catch {
    // ignore
  }
}

function setHandMode(active, { silent = false } = {}) {
  handModeActive = Boolean(active);
  const container = map?.getContainer?.();
  const btn = document.getElementById('btn-hand-tool');
  const chip = document.getElementById('map-hand-chip');

  if (handModeActive) {
    clearMeasureTool(true);
    clearBufferTool(true);
    disableActiveGeomanModes();
    map?.closePopup?.();
    map?.dragging?.enable?.();
    map?.touchZoom?.enable?.();
    map?.scrollWheelZoom?.enable?.();
    if (container) {
      container.style.cursor = '';
      container.classList.add('map-hand-pan-active');
    }
    if (btn) {
      btn.classList.add('active-hand');
      btn.setAttribute('aria-pressed', 'true');
    }
    chip?.classList.remove('hidden');
    if (!silent) {
      showToast('Mode Hand Tool (Geser Peta) aktif — seret peta bebas tanpa terganggu popup.', 'info');
    }
  } else {
    map?.dragging?.enable?.();
    if (container) {
      container.classList.remove('map-hand-pan-active', 'is-panning');
    }
    if (btn) {
      btn.classList.remove('active-hand');
      btn.setAttribute('aria-pressed', 'false');
    }
    chip?.classList.add('hidden');
  }
}

function toggleMeasureTool() {
  if (measureActive) {
    clearMeasureTool(true);
    return;
  }
  setHandMode(false, { silent: true });
  clearBufferTool(true);
  measureActive = true;
  measurePoints = [];
  measureLayerGroup?.clearLayers();
  document.getElementById('btn-measure-tool')?.classList.add('active-tool');
  document.getElementById('map-measure-chip')?.classList.remove('hidden');
  const txt = document.getElementById('map-measure-text');
  if (txt) txt.textContent = 'Klik peta untuk mulai mengukur jarak / luas';
  if (map) map.getContainer().style.cursor = 'crosshair';
  showToast('Mode ukur cepat aktif. Klik titik-titik pada peta.', 'info');
}

function handleMapToolClick(e) {
  if (handModeActive) return;
  if (measureActive) {
    handleMapMeasureClick(e);
    return;
  }
  if (bufferActive && e?.latlng) {
    runBufferAnalysis(e.latlng.lat, e.latlng.lng, bufferRadiusMeters, 'Titik Pilihan Peta');
  }
}

function handleMapMeasureClick(e) {
  if (!measureActive || !map || !measureLayerGroup) return;
  measurePoints.push([e.latlng.lat, e.latlng.lng]);
  measureLayerGroup.clearLayers();

  measurePoints.forEach((pt) => {
    L.circleMarker(pt, {
      radius: 5,
      color: '#03060f',
      weight: 2,
      fillColor: '#fbbf24',
      fillOpacity: 1,
    }).addTo(measureLayerGroup);
  });

  if (measurePoints.length >= 2) {
    L.polyline(measurePoints, { color: '#fbbf24', weight: 3, dashArray: '6 4' }).addTo(measureLayerGroup);
  }
  if (measurePoints.length >= 3) {
    L.polygon(measurePoints, {
      color: '#fbbf24',
      weight: 1.5,
      fillColor: '#fbbf24',
      fillOpacity: 0.14,
    }).addTo(measureLayerGroup);
  }

  const dist = calculateDistance(measurePoints);
  const distStr = dist >= 1000 ? `${(dist / 1000).toFixed(2)} km` : `${Math.round(dist)} m`;
  let label = `${measurePoints.length} titik · Jarak: ${distStr}`;
  if (measurePoints.length >= 3) {
    const area = calculateArea(measurePoints);
    const areaStr = area >= 10000 ? `${(area / 10000).toFixed(2)} Ha` : `${Math.round(area)} m²`;
    label += ` · Luas: ${areaStr}`;
  }
  const txt = document.getElementById('map-measure-text');
  if (txt) txt.textContent = label;
}

function clearMeasureTool(deactivate = true) {
  measurePoints = [];
  measureLayerGroup?.clearLayers();
  if (deactivate) {
    measureActive = false;
    document.getElementById('btn-measure-tool')?.classList.remove('active-tool');
    document.getElementById('map-measure-chip')?.classList.add('hidden');
    if (map) map.getContainer().style.cursor = '';
  }
}

export function toggleSidebarState(open) {
  appState.sidebarOpen = open;
  const sidebar = document.getElementById('map-sidebar');
  const backdrop = document.getElementById('mobile-sidebar-backdrop');
  const searchBar = document.getElementById('map-search-container');
  const coordReadout = document.getElementById('map-coord-readout');
  const envChip = document.getElementById('map-env-chip');
  const envPopover = document.getElementById('map-env-popover');
  const isMobile = window.innerWidth < 768;

  if (open) {
    sidebar?.classList.add('open');
    if (isMobile) backdrop?.classList.remove('hidden');
    else {
      searchBar?.classList.add('shifted');
      coordReadout?.classList.add('shifted');
      envChip?.classList.add('shifted');
      envPopover?.classList.add('shifted');
    }
  } else {
    sidebar?.classList.remove('open');
    backdrop?.classList.add('hidden');
    searchBar?.classList.remove('shifted');
    coordReadout?.classList.remove('shifted');
    envChip?.classList.remove('shifted');
    envPopover?.classList.remove('shifted');
  }
  setTimeout(() => map?.invalidateSize(), 300);
}

function syncMapBasemapThemeClass(name) {
  const el = document.getElementById('map');
  if (!el) return;
  const isLight = name === 'osm' || name === 'light';
  el.classList.toggle('basemap-light', isLight);
  el.classList.toggle('basemap-dark', !isLight);
}

function changeBasemap(name) {
  if (!map) return;
  const layers = getBasemaps();
  if (!layers[name]) return;
  if (activeTileLayer) map.removeLayer(activeTileLayer);
  activeTileLayer = layers[name];
  currentBasemapName = name;
  activeTileLayer.addTo(map);
  syncMapBasemapThemeClass(name);
  updateBasemapDots(name);
  document.getElementById('basemap-dropdown')?.classList.add('hidden');
}

export function syncGisMapWithTheme(theme = 'dark') {
  if (!map) return;
  if (theme === 'light' && currentBasemapName === 'dark') {
    changeBasemap('light');
  } else if (theme === 'dark' && currentBasemapName === 'light') {
    changeBasemap('dark');
  }
}

function updateBasemapDots(activeName) {
  const mapDot = { satellite: 'dot-sat', dark: 'dot-dark', osm: 'dot-osm', light: 'dot-light' };
  Object.entries(mapDot).forEach(([key, id]) => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('active', key === activeName);
  });
}

export function configureGeomanControls() {
  if (!map || !map.pm) return;
  const canDraw = appState.currentUser.role !== 'visitor';
  map.off('pm:create', handleGeomanDrawCreation);
  map.off('pm:remove', handleGeomanLayerRemove);
  map.pm.removeControls();

  if (canDraw) {
    map.pm.addControls({
      position: 'topleft',
      drawMarker: true,
      drawPolygon: true,
      drawPolyline: true,
      drawCircle: true,
      drawCircleMarker: false,
      drawRectangle: false,
      editMode: true,
      dragMode: false,
      cutPolygon: false,
      removalMode: true,
    });
    map.on('pm:create', handleGeomanDrawCreation);
    map.on('pm:remove', handleGeomanLayerRemove);
  }
}

function extractEditedGeometry(layer, type) {
  if (type === 'point') {
    const ll = layer.getLatLng();
    return { geometry: [ll.lat, ll.lng], radius: null };
  }
  if (type === 'circle') {
    const ll = layer.getLatLng();
    return { geometry: [ll.lat, ll.lng], radius: layer.getRadius() };
  }
  if (type === 'line') {
    const pts = layer.getLatLngs().map((p) => [p.lat, p.lng]);
    return { geometry: pts, radius: null };
  }
  if (type === 'polygon') {
    const raw = layer.getLatLngs();
    const ring = Array.isArray(raw[0]) ? raw[0] : raw;
    return { geometry: ring.map((p) => [p.lat, p.lng]), radius: null };
  }
  return null;
}

function handleGeomanLayerEdit(e) {
  const layer = e.layer || e.target;
  const id = layer?._sinergiId;
  if (!id) return;

  const obj = appState.db.spatial_objects.find((o) => o.id === id);
  if (!obj) return;

  const canModify = obj.user_id === appState.currentUser.id || appState.currentUser.role === 'admin';
  if (!canModify) {
    showToast('Tidak memiliki izin mengubah geometri objek milik pengguna lain.', 'error');
    renderMapData();
    return;
  }

  const extracted = extractEditedGeometry(layer, obj.type);
  if (!extracted) return;

  const updated = updateSpatialObjectGeometry(id, extracted.geometry, extracted.radius);
  if (updated) {
    showToast(`Geometri "${updated.name}" (${updated.kelurahan_name}) disimpan.`, 'success');
  }
}

function handleGeomanLayerRemove(e) {
  const layer = e.layer;
  const id = layer?._sinergiId;
  if (!id) return;

  const obj = appState.db.spatial_objects.find((o) => o.id === id);
  if (!obj) return;

  const canModify = obj.user_id === appState.currentUser.id || appState.currentUser.role === 'admin';
  if (!canModify) {
    showToast('Tidak memiliki izin menghapus objek milik pengguna lain.', 'error');
    renderMapData();
    return;
  }

  deleteSpatialObject(id);
  showToast(`Objek "${obj.name}" dihapus dari peta.`, 'success');
}

function handleGeomanDrawCreation(e) {
  const layer = e.layer;
  const shape = e.shape;
  map.removeLayer(layer);

  if (appState.currentUser.role === 'visitor') {
    showAlertModal('Akses Terbatas', 'Ganti peran ke User atau Admin di pojok kanan atas untuk mulai memetakan.', 'error');
    return;
  }

  if (shape === 'Marker') {
    const latlng = layer.getLatLng();
    if (appState.pendingTextDraw) {
      appState.pendingTextDraw = false;
      openAssetFormModal('point', [latlng.lat, latlng.lng], null, null, true);
    } else {
      openAssetFormModal('point', [latlng.lat, latlng.lng]);
    }
  } else if (shape === 'Line') {
    const latlngs = layer.getLatLngs().map((p) => [p.lat, p.lng]);
    openAssetFormModal('line', latlngs);
  } else if (shape === 'Polygon') {
    const raw = layer.getLatLngs();
    const ring = Array.isArray(raw[0]) ? raw[0] : raw;
    const latlngs = ring.map((p) => [p.lat, p.lng]);
    openAssetFormModal('polygon', latlngs);
  } else if (shape === 'Circle') {
    const latlng = layer.getLatLng();
    openAssetFormModal('circle', [latlng.lat, latlng.lng], layer.getRadius());
  }
}

function toggleFABMenu() {
  const menu = document.getElementById('fab-categories-list');
  const trigger = document.getElementById('btn-fab-trigger');
  if (!menu || !trigger) return;

  if (menu.classList.contains('hidden')) {
    populateFABOptions();
    menu.classList.remove('hidden');
    trigger.classList.add('open');
  } else {
    menu.classList.add('hidden');
    trigger.classList.remove('open');
  }
}

function populateFABOptions() {
  const container = document.getElementById('fab-categories-list');
  if (!container) return;

  if (appState.currentUser.role === 'visitor') {
    container.innerHTML = `
      <button type="button" class="fab-option" id="fab-switch-user">
        <i data-lucide="user-check" class="icon-xs" style="color:var(--accent-sky);"></i> Masuk Mode User Untuk Memetakan
      </button>
    `;
    container.querySelector('#fab-switch-user')?.addEventListener('click', () => {
      toggleFABMenu();
      switchRole('user');
      if (appState.currentUser.role !== 'visitor') showToast('Berhasil beralih ke mode User (Daffa).', 'success');
    });
  } else {
    container.innerHTML = `
      <button type="button" class="fab-option" data-draw="point"><span style="width:9px;height:9px;border-radius:50%;background:#38bdf8;"></span> Point (Titik Tempat)</button>
      <button type="button" class="fab-option" data-draw="text"><i data-lucide="type" class="icon-xs" style="color:#a78bfa;"></i> Teks Label</button>
      <button type="button" class="fab-option" data-draw="line"><span style="width:14px;height:3px;border-radius:2px;background:#f59e0b;"></span> Line (Garis / Jalan)</button>
      <button type="button" class="fab-option" data-draw="polygon"><span style="width:11px;height:11px;border-radius:3px;background:#10b981;"></span> Polygon (Area / Sawah)</button>
      <button type="button" class="fab-option" data-draw="circle"><span style="width:12px;height:12px;border-radius:50%;border:2px solid #c084fc;"></span> Circle (Radius)</button>
    `;
    container.querySelectorAll('[data-draw]').forEach((btn) => {
      btn.addEventListener('click', () => startDrawing(btn.dataset.draw));
    });
  }
  refreshIcons(container);
}

function startDrawing(shape) {
  toggleFABMenu();
  if (!map || !map.pm) return;
  setHandMode(false, { silent: true });
  clearMeasureTool(true);
  showToast(`Klik pada peta untuk menggambar ${shape.toUpperCase()}.`, 'info');
  if (shape === 'point') {
    appState.pendingTextDraw = false;
    map.pm.enableDraw('Marker');
  } else if (shape === 'text') {
    appState.pendingTextDraw = true;
    map.pm.enableDraw('Marker');
  } else if (shape === 'line') {
    map.pm.enableDraw('Line');
  } else if (shape === 'polygon') {
    map.pm.enableDraw('Polygon');
  } else if (shape === 'circle') {
    map.pm.enableDraw('Circle');
  }
}

function syncPhotoPreview() {
  syncPhotoInputPreview({
    inputEl: document.getElementById('form-asset-photo'),
    previewEl: document.getElementById('form-asset-photo-preview'),
    statusEl: document.getElementById('form-asset-photo-status'),
  });
}

export function openAssetFormModal(type, geometry, radius = null, editId = null, isText = false, prefill = null) {
  const modal = document.getElementById('modal-asset-form');
  const title = document.getElementById('asset-form-title');
  if (!modal) return;

  document.getElementById('form-asset-id').value = editId || '';
  document.getElementById('form-asset-type').value = type;
  document.getElementById('form-asset-geometry').value = JSON.stringify(geometry);
  document.getElementById('form-asset-radius').value = radius || '';

  document.getElementById('form-asset-name').value = '';
  document.getElementById('form-asset-desc').value = '';
  document.getElementById('form-asset-photo').value = '';
  document.getElementById('form-asset-ref').value = '';
  document.getElementById('form-asset-color').value = '#38bdf8';
  document.getElementById('form-asset-icon').value = '';
  assetIconManual = false;
  document.getElementById('form-asset-icon-picker-box')?.classList.add('hidden');
  const iconSearchInp = document.getElementById('form-asset-icon-search');
  if (iconSearchInp) iconSearchInp.value = '';

  syncPhotoPreview();

  const det = detectKelurahan(type, geometry, appState.db.ssk_data);
  const wilayahEl = document.getElementById('form-asset-wilayah-badge');
  if (wilayahEl) {
    wilayahEl.textContent = det
      ? `Terdeteksi otomatis: Kel. ${det.kelurahan_name}, Kec. ${det.kecamatan}`
      : 'Wilayah: Luar batas 27 kelurahan Kota Tegal';
  }

  const select = document.getElementById('form-asset-category');
  select.innerHTML = '';
  appState.db.categories.forEach((cat) => {
    const opt = document.createElement('option');
    opt.value = cat.id;
    opt.textContent = cat.name;
    select.appendChild(opt);
  });

  const ipbSelect = document.getElementById('form-asset-ipb-code');
  if (ipbSelect) {
    ipbSelect.innerHTML = '<option value="">(Tidak tertaut ke kode IPB)</option>';
    (appState.db.ipb_indicators || []).forEach((ind) => {
      const opt = document.createElement('option');
      opt.value = ind.code;
      opt.textContent = `${ind.code} · ${ind.indicator.slice(0, 48)}`;
      ipbSelect.appendChild(opt);
    });
    ipbSelect.value = '';
  }

  if (editId) {
    const obj = appState.db.spatial_objects.find((o) => o.id === editId);
    if (obj) {
      title.textContent = `Edit Objek: ${obj.name}`;
      document.getElementById('form-asset-name').value = obj.name;
      select.value = obj.category_id || '';
      if (ipbSelect) ipbSelect.value = obj.ipb_code || '';
      document.getElementById('form-asset-desc').value = obj.desc_text || '';
      document.getElementById('form-asset-photo').value = obj.photo_url || '';
      document.getElementById('form-asset-ref').value = obj.ref_url || '';
      document.getElementById('form-asset-color').value = obj.color || '#38bdf8';
      const cat = appState.db.categories.find((c) => c.id === obj.category_id);
      const inferred = inferObjectIcon(obj, cat);
      if (obj.icon && obj.icon !== inferred) {
        assetIconManual = true;
        document.getElementById('form-asset-icon').value = obj.icon;
      } else {
        assetIconManual = false;
        document.getElementById('form-asset-icon').value = '';
      }
      renderAssetAttributesForm(obj.attributes || {});
    }
  } else if (isText) {
    select.value = 'cat-text';
    title.textContent = 'Buat Teks Label Peta';
    document.getElementById('form-asset-desc').value = 'Anotasi Teks Peta';
    renderAssetAttributesForm({});
  } else {
    title.textContent = `Buat Objek ${type.toUpperCase()} Baru`;
    if (prefill) {
      if (prefill.name) document.getElementById('form-asset-name').value = prefill.name;
      if (prefill.desc_text) document.getElementById('form-asset-desc').value = prefill.desc_text;
      if (prefill.category_id) select.value = prefill.category_id;
      if (ipbSelect && prefill.ipb_code) ipbSelect.value = prefill.ipb_code;
      if (prefill.color) document.getElementById('form-asset-color').value = prefill.color;
      if (prefill.icon) {
        assetIconManual = true;
        document.getElementById('form-asset-icon').value = prefill.icon;
      }
    }
    renderAssetAttributesForm(prefill?.attributes || {});
  }

  syncAssetIconPreview();
  syncPhotoPreview();
  modal.classList.remove('hidden');
}

function getCurrentAssetFormResolvedIcon() {
  const manualVal = document.getElementById('form-asset-icon')?.value?.trim();
  if (assetIconManual && manualVal) return manualVal;
  const name = document.getElementById('form-asset-name')?.value?.trim() || '';
  const desc_text = document.getElementById('form-asset-desc')?.value?.trim() || '';
  const category_id = document.getElementById('form-asset-category')?.value || '';
  const cat = appState.db.categories.find((c) => c.id === category_id);
  return inferObjectIcon({ name, desc_text, category_id }, cat);
}

function syncAssetIconPreview() {
  const previewBox = document.getElementById('form-asset-icon-preview');
  const nameEl = document.getElementById('form-asset-icon-name');
  const modeEl = document.getElementById('form-asset-icon-mode');
  if (!previewBox || !nameEl || !modeEl) return;

  const iconName = getCurrentAssetFormResolvedIcon();
  const color = document.getElementById('form-asset-color')?.value || '#38bdf8';
  previewBox.style.background = `${color}22`;
  previewBox.style.borderColor = `${color}55`;
  previewBox.innerHTML = `<i data-lucide="${escapeHtml(iconName)}" class="icon-sm" style="color:${color};"></i>`;
  nameEl.textContent = iconName;
  modeEl.textContent = assetIconManual
    ? 'Pilihan manual pengguna'
    : 'Deteksi otomatis dari nama & kategori';
  refreshIcons(previewBox);
}

function renderAssetIconPicker() {
  const list = document.getElementById('form-asset-icon-list');
  if (!list) return;
  const query = (document.getElementById('form-asset-icon-search')?.value || '').toLowerCase().trim();
  const activeIcon = getCurrentAssetFormResolvedIcon();
  list.innerHTML = '';

  const filtered = PRESET_ICONS.filter((ic) => ic.includes(query));
  filtered.forEach((icon) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `icon-pick-btn ${icon === activeIcon ? 'selected' : ''}`;
    btn.title = icon;
    btn.innerHTML = `<i data-lucide="${escapeHtml(icon)}" class="icon-sm"></i>`;
    btn.addEventListener('click', () => {
      assetIconManual = true;
      const hidden = document.getElementById('form-asset-icon');
      if (hidden) hidden.value = icon;
      list.querySelectorAll('.icon-pick-btn').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
      syncAssetIconPreview();
    });
    list.appendChild(btn);
  });
  refreshIcons(list);
}

function renderAssetAttributesForm(attrs = {}) {
  const container = document.getElementById('form-asset-attrs-container');
  if (!container) return;
  container.innerHTML = '';
  Object.entries(attrs).forEach(([k, v]) => addAssetAttributeRow(k, v));
}

function addAssetAttributeRow(key = '', val = '') {
  const container = document.getElementById('form-asset-attrs-container');
  if (!container) return;
  const row = document.createElement('div');
  row.style.cssText = 'display:grid;grid-template-columns:1fr 1fr auto;gap:6px;align-items:center;';
  row.innerHTML = `
    <input type="text" class="field-input asset-attr-key" style="padding:6px 8px;font-size:11px;" placeholder="Nama Kolom (misal: Jenjang)" value="${escapeHtml(key)}" />
    <input type="text" class="field-input asset-attr-val" style="padding:6px 8px;font-size:11px;" placeholder="Nilai (misal: SMA)" value="${escapeHtml(String(val ?? ''))}" />
    <button type="button" class="btn-icon danger" style="width:28px;height:28px;border-radius:7px;" title="Hapus Atribut"><i data-lucide="x" class="icon-xs"></i></button>
  `;
  row.querySelector('button').addEventListener('click', () => row.remove());
  container.appendChild(row);
  refreshIcons(row);
}

function handleSaveAsset(e) {
  e.preventDefault();
  const editId = document.getElementById('form-asset-id').value;
  const type = document.getElementById('form-asset-type').value;
  const name = document.getElementById('form-asset-name').value.trim();
  const category_id = document.getElementById('form-asset-category').value;
  const desc_text = document.getElementById('form-asset-desc').value.trim();
  const rawPhoto = document.getElementById('form-asset-photo').value.trim();
  if (isBase64ImageUrl(rawPhoto)) {
    showToast('Foto harus berupa link Google Drive atau URL https:// (bukan unggahan base64).', 'error');
    return;
  }
  const photo_url = rawPhoto ? normalizeImageUrl(rawPhoto) : '';
  if (rawPhoto && !photo_url) {
    showToast('Link foto tidak valid. Pastikan diawali https:// (maks 500 karakter).', 'error');
    return;
  }
  const ref_url = document.getElementById('form-asset-ref').value.trim();
  const color = document.getElementById('form-asset-color').value;
  const ipb_code = document.getElementById('form-asset-ipb-code')?.value || '';
  const ipbInd = ipb_code ? (appState.db.ipb_indicators || []).find((i) => i.code === ipb_code) : null;
  const geometry = JSON.parse(document.getElementById('form-asset-geometry').value);
  const radius = parseFloat(document.getElementById('form-asset-radius').value) || null;

  const attributes = {};
  document.querySelectorAll('#form-asset-attrs-container > div').forEach((row) => {
    const k = row.querySelector('.asset-attr-key')?.value?.trim();
    const rawV = row.querySelector('.asset-attr-val')?.value?.trim();
    if (k && rawV !== '') {
      const n = Number(rawV.replace(',', '.'));
      attributes[k] = /^-?\d+([.,]\d+)?$/.test(rawV) && Number.isFinite(n) ? n : rawV;
    }
  });

  const category = appState.db.categories.find((c) => c.id === category_id);
  const manualIcon = document.getElementById('form-asset-icon')?.value?.trim() || '';
  const icon = assetIconManual && manualIcon
    ? manualIcon
    : resolveObjectIcon({ name, desc_text, category_id, attributes }, category);

  const saved = upsertSpatialObject(
    {
      name,
      type,
      category_id,
      icon,
      ipb_code: ipb_code || undefined,
      opd: ipbInd?.opd || undefined,
      desc_text,
      attributes,
      photo_url,
      ref_url,
      color,
      geometry,
      radius,
    },
    editId
  );

  focusedAssetId = saved.id;
  if (saved.category_id) {
    userTouchedCatIds.add(saved.category_id);
    uncheckedCatIds.delete(saved.category_id);
    explicitlyEnabledCatIds.add(saved.category_id);
  }
  const lnEl = document.getElementById('toggle-gis-lines');
  if (saved.type === 'line' && lnEl && !lnEl.checked) lnEl.checked = true;
  const pgEl = document.getElementById('toggle-gis-polygons');
  if ((saved.type === 'polygon' || saved.type === 'circle') && pgEl && !pgEl.checked) pgEl.checked = true;

  document.getElementById('modal-asset-form')?.classList.add('hidden');
  const statusMsg =
    saved.verification_status === 'pending' ? ' (menunggu verifikasi Admin)' : '';
  showToast(
    editId ? `Objek "${name}" diperbarui.` : `Objek "${name}" dipetakan${statusMsg}!`,
    'success'
  );
}

export function triggerEditAsset(id) {
  const obj = appState.db.spatial_objects.find((o) => o.id === id);
  if (!obj) return;
  const canModify = obj.user_id === appState.currentUser.id || appState.currentUser.role === 'admin';
  if (!canModify) {
    showToast('Tidak memiliki akses edit untuk objek ini.', 'error');
    return;
  }
  openAssetFormModal(obj.type, obj.geometry, obj.radius, obj.id, obj.category_id === 'cat-text');
}

export function triggerDeleteAsset(id) {
  const obj = appState.db.spatial_objects.find((o) => o.id === id);
  if (!obj) return;
  const canModify = obj.user_id === appState.currentUser.id || appState.currentUser.role === 'admin';
  if (!canModify) {
    showToast('Tidak memiliki akses hapus untuk objek ini.', 'error');
    return;
  }
  showAlertModal(
    'Hapus Objek Spasial',
    `Hapus objek <strong>"${escapeHtml(obj.name)}"</strong> dari peta?`,
    'error',
    () => {
      deleteSpatialObject(id);
      map?.closePopup();
      showToast(`Objek "${obj.name}" dihapus.`, 'success');
    },
    true
  );
}

function isDefaultHiddenNetworkCategory(cat, objs) {
  if (!cat) return false;
  if (cat.id === 'cat-infrastruktur') return true;
  if (/drainase|jaringan air|air minum|pipa|saluran|jaringan jalan/i.test(cat.name || '')) return true;
  const catObjs = (objs || []).filter((o) => o.category_id === cat.id);
  if (catObjs.length >= 5) {
    const nonPointCount = catObjs.filter((o) => o.type && o.type !== 'point').length;
    if (nonPointCount / catObjs.length >= 0.8) return true;
  }
  return false;
}

function recomputeUserFilteredFlag() {
  userFilteredCategories = [...uncheckedCatIds].some((id) => !defaultHiddenCatIds.has(id));
}

function syncDefaultCleanCategoryFilters() {
  defaultHiddenCatIds.clear();
  const objs = appState.db.spatial_objects || [];
  (appState.db.categories || []).forEach((cat) => {
    if (isDefaultHiddenNetworkCategory(cat, objs)) {
      defaultHiddenCatIds.add(cat.id);
      if (!userTouchedCatIds.has(cat.id)) {
        uncheckedCatIds.add(cat.id);
      }
    }
  });
  recomputeUserFilteredFlag();
}

export function renderMapData(options = {}) {
  if (!map) return;
  if (!options.forceRedraw && map.pm && (map.pm.globalEditModeEnabled() || map.pm.globalRemovalModeEnabled())) {
    return;
  }

  Object.values(mapLayers).forEach((l) => map.removeLayer(l));
  mapLayers = {};
  objectBadgeGroup?.clearLayers();

  syncDefaultCleanCategoryFilters();

  const showLinesGlobal = document.getElementById('toggle-gis-lines')?.checked ?? false;
  const showPolygonsGlobal = document.getElementById('toggle-gis-polygons')?.checked ?? false;
  const viewportBounds = map.getBounds().pad(0.25);
  const visiblePointObjs = [];
  const visibleOtherObjs = [];

  appState.db.spatial_objects.forEach((obj) => {
    const isFocused = obj.id === focusedAssetId;
    if (!isFocused) {
      if (obj.category_id && uncheckedCatIds.has(obj.category_id)) return;
      const cb = obj.category_id ? document.getElementById(`filter-cat-${obj.category_id}`) : null;
      if (cb && !cb.checked) return;

      if (!forceUnclusterForGeoman) {
        const isCatExplicit = Boolean(obj.category_id && explicitlyEnabledCatIds.has(obj.category_id));
        if (obj.type === 'line' && !showLinesGlobal && !isCatExplicit) return;
        if ((obj.type === 'polygon' || obj.type === 'circle') && !showPolygonsGlobal && !isCatExplicit) return;
      }
    }

    let inside = false;
    if (obj.type === 'point' || obj.type === 'circle') {
      inside = viewportBounds.contains(L.latLng(obj.geometry[0], obj.geometry[1]));
    } else if (Array.isArray(obj.geometry) && obj.geometry.length > 0) {
      const polyBounds = L.latLngBounds(obj.geometry);
      inside = viewportBounds.intersects(polyBounds);
    }
    if (!inside) return;

    if (obj.type === 'point') visiblePointObjs.push(obj);
    else visibleOtherObjs.push(obj);
  });

  const categoriesById = new Map(appState.db.categories.map((c) => [c.id, c]));
  const useCanvasForOthers = !forceUnclusterForGeoman && visibleOtherObjs.length > 40;

  const renderSingleObject = (obj, showLabel = true, useCanvas = false) => {
    const category = categoriesById.get(obj.category_id);
    const color = obj.color || category?.color || '#38bdf8';
    const iconName = resolveObjectIcon(obj, category);
    const shortName = formatMapShortLabel(obj.name);

    let layer = null;
    if (obj.type === 'point') {
      if (obj.category_id === 'cat-text') {
        layer = L.marker(obj.geometry, {
          icon: L.divIcon({
            html: `<div style="white-space:nowrap;font-weight:800;font-size:11px;padding:4px 9px;border-radius:8px;background:#070d1d;border:1px solid ${color};color:#f8fafc;box-shadow:0 6px 16px rgba(0,0,0,.45);">${escapeHtml(obj.name)}</div>`,
            className: 'custom-text-icon',
          }),
        });
      } else {
        layer = L.marker(obj.geometry, {
          zIndexOffset: obj.id === focusedAssetId ? 900 : showLabel ? 120 : 0,
          icon: L.divIcon({
            html: `<div class="gmaps-poi-wrap" style="--poi-color:${color};">
              <span class="gmaps-poi-dot"><i data-lucide="${escapeHtml(iconName)}"></i></span>
              ${showLabel ? `<span class="gmaps-poi-label">${escapeHtml(shortName)}</span>` : ''}
            </div>`,
            className: 'gmaps-poi-icon',
            iconSize: [22, 22],
            iconAnchor: [11, 11],
          }),
        });
        if (!showLabel || shortName !== obj.name) {
          layer.bindTooltip(escapeHtml(obj.name), { direction: 'top', offset: [0, -14] });
        }
      }
    } else if (obj.type === 'line') {
      layer = L.polyline(obj.geometry, {
        ...(useCanvas && gisOtherCanvasRenderer ? { renderer: gisOtherCanvasRenderer } : {}),
        color,
        weight: 3.5,
        opacity: 0.88,
      });
    } else if (obj.type === 'polygon') {
      layer = L.polygon(obj.geometry, {
        ...(useCanvas && gisOtherCanvasRenderer ? { renderer: gisOtherCanvasRenderer } : {}),
        color,
        fillColor: color,
        fillOpacity: 0.16,
        weight: 2,
      });
    } else if (obj.type === 'circle') {
      layer = L.circle(obj.geometry, {
        ...(useCanvas && gisOtherCanvasRenderer ? { renderer: gisOtherCanvasRenderer } : {}),
        radius: obj.radius || 250,
        color,
        fillColor: color,
        fillOpacity: 0.1,
        weight: 1.5,
      });
    }

    if (layer) {
      layer._sinergiId = obj.id;
      layer._sinergiType = obj.type;
      layer.on('pm:edit', handleGeomanLayerEdit);
      layer.addTo(map);
      layer.bindPopup(() => createPopupElement(obj));
      mapLayers[obj.id] = layer;

      if (obj.type !== 'point' && objectBadgeGroup && (!useCanvas || obj.id === focusedAssetId)) {
        const center = getObjectCentroid(obj.type, obj.geometry);
        if (center) {
          const showAreaLabel = map.getZoom() >= 14;
          const badgeMarker = L.marker(center, {
            pmIgnore: true,
            icon: L.divIcon({
              className: 'gmaps-poi-icon',
              html: `<div class="gmaps-poi-wrap" style="--poi-color:${color};">
                <span class="gmaps-poi-dot"><i data-lucide="${escapeHtml(iconName)}"></i></span>
                ${showAreaLabel ? `<span class="gmaps-poi-label">${escapeHtml(shortName)}</span>` : ''}
              </div>`,
              iconSize: [22, 22],
              iconAnchor: [11, 11],
            }),
          });
          if (!showAreaLabel || shortName !== obj.name) {
            badgeMarker.bindTooltip(escapeHtml(obj.name), { direction: 'top', offset: [0, -14] });
          }
          badgeMarker.on('click', () => layer.openPopup(center));
          badgeMarker.addTo(objectBadgeGroup);
        }
      }
    }
  };

  visibleOtherObjs.forEach((o) => renderSingleObject(o, map.getZoom() >= 14, useCanvasForOthers));

  const clusterToggle = document.getElementById('toggle-gis-cluster')?.checked ?? true;
  const progressiveLod = !forceUnclusterForGeoman && clusterToggle;
  const { visibleEntries, hiddenCount } = selectVisiblePointsGoogleStyle(visiblePointObjs, map, {
    categoriesById,
    progressiveLod,
    bypassTierFilter: userFilteredCategories,
    focusedId: focusedAssetId,
  });

  visibleEntries.forEach(({ obj, showLabel }) => renderSingleObject(obj, showLabel, false));

  const lodPill = document.getElementById('map-lod-pill');
  if (lodPill) {
    if (visiblePointObjs.length === 0) {
      lodPill.classList.add('hidden');
    } else if (hiddenCount > 0) {
      lodPill.textContent = `${visibleEntries.length} landmark ditampilkan · Zoom in untuk +${hiddenCount} tempat`;
      lodPill.classList.remove('hidden');
    } else {
      lodPill.textContent = `Semua ${visibleEntries.length} tempat di area ini ditampilkan`;
      lodPill.classList.remove('hidden');
    }
  }

  refreshIcons(document.getElementById('map'));
}

function getVerificationBadgeHtml(status) {
  if (status === 'verified') {
    return '<span style="font-size:10px;font-weight:800;padding:2px 8px;border-radius:999px;background:rgba(16,185,129,0.2);color:#34d399;">Terverifikasi</span>';
  }
  if (status === 'rejected') {
    return '<span style="font-size:10px;font-weight:800;padding:2px 8px;border-radius:999px;background:rgba(244,63,94,0.2);color:#fb7185;">Ditolak</span>';
  }
  return '<span style="font-size:10px;font-weight:800;padding:2px 8px;border-radius:999px;background:rgba(245,158,11,0.2);color:#fbbf24;">Menunggu Verifikasi</span>';
}

function createPopupElement(obj) {
  const category = appState.db.categories.find((c) => c.id === obj.category_id);
  const author = appState.db.users.find((u) => u.id === obj.user_id) || { name: 'Kontributor' };
  const isAdmin = appState.currentUser.role === 'admin';
  const canModify = obj.user_id === appState.currentUser.id || isAdmin;
  const iconName = resolveObjectIcon(obj, category);
  const objColor = obj.color || category?.color || '#38bdf8';

  let statsHtml = '';
  if (obj.type === 'line') {
    const km = (calculateDistance(obj.geometry) / 1000).toFixed(2);
    statsHtml = `<div style="font-size:11px;font-weight:700;color:var(--accent-amber);background:var(--bg-surface);padding:6px 10px;border-radius:8px;border:1px solid var(--line-subtle);">Panjang: ${km} km</div>`;
  } else if (obj.type === 'polygon') {
    const area = calculateArea(obj.geometry);
    const label = area > 10000 ? `${(area / 10000).toFixed(2)} Ha` : `${area.toFixed(1)} m²`;
    statsHtml = `<div style="font-size:11px;font-weight:700;color:var(--accent-emerald);background:var(--bg-surface);padding:6px 10px;border-radius:8px;border:1px solid var(--line-subtle);">Luas Area: ${label}</div>`;
  } else if (obj.type === 'circle') {
    const rad = obj.radius || 0;
    const area = Math.PI * rad * rad;
    const label = area > 10000 ? `${(area / 10000).toFixed(2)} Ha` : `${area.toFixed(1)} m²`;
    statsHtml = `<div style="font-size:11px;font-weight:700;color:#a855f7;background:var(--bg-surface);padding:6px 10px;border-radius:8px;border:1px solid var(--line-subtle);">Radius: ${Math.round(rad)} m · Luas: ${label}</div>`;
  }

  const safePhoto = escapeHtml(normalizeImageUrl(obj.photo_url));
  const safeRef = safeUrl(obj.ref_url);
  const centroid = getObjectCentroid(obj.type, obj.geometry);
  const gsvUrl = centroid
    ? `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${centroid[0]},${centroid[1]}`
    : '';
  const wilayahText =
    obj.kelurahan_name && obj.kelurahan_name !== 'Luar Batas / Umum'
      ? `Kel. ${obj.kelurahan_name} · ${obj.kecamatan}`
      : obj.kelurahan_name || 'Kota Tegal';

  const attrsEntries = obj.attributes && typeof obj.attributes === 'object' ? Object.entries(obj.attributes) : [];
  const attrsHtml = attrsEntries.length
    ? `<div class="attr-chip-row">${attrsEntries
        .slice(0, 6)
        .map(([k, v]) => `<span class="attr-chip"><strong>${escapeHtml(k.replace(/_/g, ' '))}:</strong> ${escapeHtml(String(v))}</span>`)
        .join('')}</div>`
    : '';

  const wrap = document.createElement('div');
  wrap.style.cssText = 'min-width:245px;max-width:295px;display:flex;flex-direction:column;gap:8px;font-family:var(--font-sans);';
  wrap.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;border-bottom:1px solid rgba(148,163,184,0.16);padding-bottom:6px;">
      <span style="font-size:10px;font-weight:800;padding:2px 8px;border-radius:999px;background:${category ? category.color + '25' : '#1e293b'};color:${category ? category.color : '#94a3b8'};">${escapeHtml(category?.name || 'Uncategorized')}</span>
      ${obj.ipb_code ? `<span style="font-size:9.5px;font-weight:800;padding:2px 7px;border-radius:999px;background:rgba(56,189,248,0.18);color:#7dd3fc;">IPB ${escapeHtml(obj.ipb_code)}${obj.opd ? ` · ${escapeHtml(obj.opd)}` : ''}</span>` : ''}
      ${getVerificationBadgeHtml(obj.verification_status)}
    </div>
    ${safePhoto ? `<img src="${safePhoto}" alt="${escapeHtml(obj.name)}" style="width:100%;height:105px;object-fit:cover;border-radius:10px;" onerror="this.style.display='none'" />` : ''}
    <div>
      <div style="display:flex;align-items:flex-start;gap:8px;">
        <span style="width:28px;height:28px;border-radius:8px;background:${objColor}22;border:1px solid ${objColor}55;display:flex;align-items:center;justify-content:center;flex-shrink:0;margin-top:1px;">
          <i data-lucide="${escapeHtml(iconName)}" style="width:15px;height:15px;color:${objColor};"></i>
        </span>
        <div>
          <div style="font-weight:800;font-size:14px;color:var(--ink-primary);line-height:1.25;">${escapeHtml(obj.name)}</div>
          <div style="font-size:11px;font-weight:700;color:var(--accent-sky);margin-top:2px;">${escapeHtml(wilayahText)}</div>
        </div>
      </div>
      <div style="font-size:12px;color:var(--ink-secondary);margin-top:6px;line-height:1.45;">${escapeHtml(obj.desc_text)}</div>
      ${attrsHtml}
    </div>
    ${statsHtml}
    <div style="font-size:11px;color:var(--ink-muted);display:flex;justify-content:space-between;align-items:center;border-top:1px solid var(--line-subtle);padding-top:6px;">
      <span>Oleh: <strong style="color:var(--ink-primary);">${escapeHtml(author.name)}</strong></span>
      <div style="display:flex;align-items:center;gap:8px;">
        ${gsvUrl ? `<a href="${gsvUrl}" target="_blank" rel="noopener noreferrer" style="color:var(--accent-emerald);font-weight:700;text-decoration:none;">Street View ↗</a>` : ''}
        ${safeRef ? `<a href="${safeRef}" target="_blank" rel="noopener noreferrer" style="color:var(--accent-sky);font-weight:700;text-decoration:none;">Referensi ↗</a>` : ''}
      </div>
    </div>
    <div style="display:flex;justify-content:flex-end;gap:6px;flex-wrap:wrap;">
      ${centroid ? `<button type="button" class="btn btn-ghost popup-buffer-btn" style="padding:5px 10px;font-size:11px;border-color:rgba(168,85,247,0.45);color:#a855f7;">Radius</button>` : ''}
      ${isAdmin ? `<button type="button" class="btn btn-emerald popup-verify-btn" style="padding:5px 10px;font-size:11px;">${obj.verification_status === 'verified' ? 'Set Pending' : 'Verifikasi'}</button>` : ''}
      ${canModify ? `<button type="button" class="btn btn-ghost popup-edit-btn" style="padding:5px 10px;font-size:11px;">Edit</button>` : ''}
      ${canModify ? `<button type="button" class="btn btn-danger popup-del-btn" style="padding:5px 10px;font-size:11px;">Hapus</button>` : ''}
    </div>
  `;

  wrap.querySelector('.popup-buffer-btn')?.addEventListener('click', () => {
    if (!centroid) return;
    map?.closePopup();
    if (!bufferActive) toggleBufferTool();
    runBufferAnalysis(centroid[0], centroid[1], bufferRadiusMeters, obj.name);
  });
  wrap.querySelector('.popup-verify-btn')?.addEventListener('click', () => {
    const nextStatus = obj.verification_status === 'verified' ? 'pending' : 'verified';
    setSpatialObjectVerification(obj.id, nextStatus);
    map?.closePopup();
    showToast(`Status "${obj.name}" diubah ke ${nextStatus.toUpperCase()}.`, 'success');
  });
  wrap.querySelector('.popup-edit-btn')?.addEventListener('click', () => triggerEditAsset(obj.id));
  wrap.querySelector('.popup-del-btn')?.addEventListener('click', () => triggerDeleteAsset(obj.id));
  refreshIcons(wrap);
  return wrap;
}

function hideSearchDropdown() {
  document.getElementById('map-search-results')?.classList.add('hidden');
}

function showSearchPreviewPin(item) {
  if (!map || !searchPreviewGroup) return;
  searchPreviewGroup.clearLayers();
  hideSearchDropdown();

  const det = detectKelurahan('point', [item.lat, item.lng], appState.db.ssk_data);
  const utm = latLngToUTM49S(item.lat, item.lng);
  const wilayahText = det
    ? `Kel. ${det.kelurahan_name} · ${det.kecamatan}`
    : 'Luar Batas 27 Kelurahan Kota Tegal';
  const sourceLabel =
    item.source === 'google_link'
      ? 'Link Google Maps'
      : item.source === 'coords'
        ? 'Koordinat Langsung'
        : 'OpenStreetMap';

  const marker = L.marker([item.lat, item.lng], {
    icon: L.divIcon({
      className: 'search-preview-pin',
      html: `<div style="width:36px;height:36px;border-radius:50%;background:rgba(245,158,11,0.22);border:2px solid #f59e0b;display:flex;align-items:center;justify-content:center;box-shadow:0 0 20px rgba(245,158,11,0.55);"><div style="width:12px;height:12px;border-radius:50%;background:#fbbf24;border:2px solid #fff;"></div></div>`,
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    }),
  });

  const popupEl = document.createElement('div');
  popupEl.style.cssText = 'min-width:235px;max-width:280px;display:flex;flex-direction:column;gap:8px;font-family:var(--font-sans);';
  popupEl.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
      <span style="font-size:10px;font-weight:800;padding:2px 8px;border-radius:999px;background:rgba(245,158,11,0.2);color:#fbbf24;">${escapeHtml(sourceLabel)}</span>
      <span style="font-size:10px;color:#94a3b8;" class="tabular">${item.lat.toFixed(5)}, ${item.lng.toFixed(5)}</span>
    </div>
    <div>
      <div style="font-weight:800;font-size:14px;color:var(--ink-primary);">${escapeHtml(item.name)}</div>
      <div style="font-size:11px;font-weight:700;color:var(--accent-sky);margin-top:2px;">${escapeHtml(wilayahText)}</div>
      <div style="font-size:11px;color:var(--ink-secondary);margin-top:4px;line-height:1.4;">${escapeHtml(item.address || '')}</div>
      <div style="font-size:10px;color:var(--ink-muted);margin-top:4px;" class="tabular">${escapeHtml(utm.formatted)}</div>
    </div>
    <button type="button" class="btn btn-primary btn-save-preview-pin" style="width:100%;">
      <i data-lucide="plus" class="icon-xs"></i> Simpan ke SINERGIS Tegal
    </button>
  `;

  popupEl.querySelector('.btn-save-preview-pin')?.addEventListener('click', () => {
    if (appState.currentUser.role === 'visitor') {
      switchRole('user');
      if (appState.currentUser.role === 'visitor') return;
      showToast('Beralih ke mode User untuk menyimpan lokasi.', 'info');
    }
    map.closePopup();
    openAssetFormModal('point', [item.lat, item.lng], null, null, false, {
      name: item.name,
      desc_text: item.address || `Sumber: ${sourceLabel}`,
    });
  });

  marker.addTo(searchPreviewGroup);
  marker.bindPopup(popupEl);
  map.setView([item.lat, item.lng], 16);
  setTimeout(() => {
    marker.openPopup();
    refreshIcons(popupEl);
  }, 220);
}

function renderSearchDropdown({ parsedCoord, localMatches, externalMatches, loadingExternal }) {
  const box = document.getElementById('map-search-results');
  if (!box) return;
  box.innerHTML = '';

  const hasAny = parsedCoord || localMatches.length > 0 || externalMatches.length > 0 || loadingExternal;
  if (!hasAny) {
    box.innerHTML = '<div style="padding:12px 14px;font-size:12px;color:var(--ink-muted);">Tidak ada lokasi ditemukan. Coba kata kunci lain atau tempel link Google Maps.</div>';
    box.classList.remove('hidden');
    return;
  }

  if (parsedCoord) {
    const grp = document.createElement('div');
    grp.className = 'search-result-group';
    grp.innerHTML = '<div class="search-group-title">Link Google Maps / Koordinat Terdeteksi</div>';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'search-result-item';
    btn.innerHTML = `
      <div>
        <div style="font-weight:700;color:var(--ink-primary);">${escapeHtml(parsedCoord.name)}</div>
        <div style="font-size:11px;color:var(--ink-muted);">${escapeHtml(parsedCoord.address)}</div>
      </div>
      <span class="search-pill pill-amber">Lompat &amp; Simpan</span>
    `;
    btn.addEventListener('click', () => showSearchPreviewPin(parsedCoord));
    grp.appendChild(btn);
    box.appendChild(grp);
  }

  if (localMatches.length > 0) {
    const grp = document.createElement('div');
    grp.className = 'search-result-group';
    grp.innerHTML = '<div class="search-group-title">Objek Peta SINERGIS Tegal</div>';
    localMatches.slice(0, 4).forEach((obj) => {
      const cat = appState.db.categories.find((c) => c.id === obj.category_id);
      const iconName = resolveObjectIcon(obj, cat);
      const color = obj.color || cat?.color || '#38bdf8';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-result-item';
      btn.innerHTML = `
        <div style="display:flex;align-items:center;gap:8px;min-width:0;">
          <span style="width:24px;height:24px;border-radius:7px;background:${color}22;border:1px solid ${color}44;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
            <i data-lucide="${escapeHtml(iconName)}" style="width:13px;height:13px;color:${color};"></i>
          </span>
          <div style="min-width:0;">
            <div style="font-weight:700;color:var(--ink-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(obj.name)}</div>
            <div style="font-size:11px;color:var(--ink-muted);">${escapeHtml(obj.kelurahan_name || 'Kota Tegal')} · ${escapeHtml(obj.type.toUpperCase())}</div>
          </div>
        </div>
        <span class="search-pill pill-sky">Tersimpan</span>
      `;
      btn.addEventListener('click', () => {
        hideSearchDropdown();
        zoomToAssetOnMap(obj.id);
      });
      grp.appendChild(btn);
    });
    box.appendChild(grp);
  }

  if (externalMatches.length > 0 || loadingExternal) {
    const grp = document.createElement('div');
    grp.className = 'search-result-group';
    grp.innerHTML = '<div class="search-group-title">Tempat Kota Tegal (OpenStreetMap)</div>';
    if (loadingExternal && externalMatches.length === 0) {
      const msg = document.createElement('div');
      msg.style.cssText = 'padding:8px 12px;font-size:11px;color:var(--ink-muted);';
      msg.textContent = 'Mencari tempat nyata di Kota Tegal...';
      grp.appendChild(msg);
    } else {
      externalMatches.forEach((item) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'search-result-item';
        btn.innerHTML = `
          <div>
            <div style="font-weight:700;color:var(--ink-primary);">${escapeHtml(item.name)}</div>
            <div style="font-size:11px;color:var(--ink-muted);">${escapeHtml(item.address)}</div>
          </div>
          <span class="search-pill pill-emerald">OSM</span>
        `;
        btn.addEventListener('click', () => showSearchPreviewPin(item));
        grp.appendChild(btn);
      });
    }
    box.appendChild(grp);
  }

  box.classList.remove('hidden');
  refreshIcons(box);
}

async function triggerSearch(autoJumpFirst = false) {
  const raw = (document.getElementById('map-search-input')?.value || '').trim();
  if (!raw || !map) {
    hideSearchDropdown();
    return;
  }

  const parsedCoord = parseGoogleMapsOrCoords(raw);
  if (parsedCoord && autoJumpFirst) {
    showSearchPreviewPin(parsedCoord);
    return;
  }

  const q = raw.toLowerCase();
  const localMatches = appState.db.spatial_objects.filter(
    (o) =>
      o.name.toLowerCase().includes(q) ||
      (o.desc_text || '').toLowerCase().includes(q) ||
      (o.kelurahan_name || '').toLowerCase().includes(q)
  );

  const shouldQueryExternal = !parsedCoord && raw.length >= 3;
  renderSearchDropdown({
    parsedCoord,
    localMatches,
    externalMatches: [],
    loadingExternal: shouldQueryExternal,
  });

  if (!shouldQueryExternal) return;

  const seq = ++searchSeq;
  const externalMatches = await searchExternalPlaces(raw);
  if (seq !== searchSeq) return;

  renderSearchDropdown({
    parsedCoord,
    localMatches,
    externalMatches,
    loadingExternal: false,
  });

  if (autoJumpFirst) {
    if (localMatches[0]) {
      hideSearchDropdown();
      zoomToAssetOnMap(localMatches[0].id);
    } else if (externalMatches[0]) {
      showSearchPreviewPin(externalMatches[0]);
    }
  }
}

export function zoomToAssetOnMap(id) {
  const obj = appState.db.spatial_objects.find((o) => o.id === id);
  if (!obj || !map) return;
  focusedAssetId = obj.id;

  if (obj.category_id) {
    userTouchedCatIds.add(obj.category_id);
    uncheckedCatIds.delete(obj.category_id);
    explicitlyEnabledCatIds.add(obj.category_id);
    recomputeUserFilteredFlag();
    const cb = document.getElementById(`filter-cat-${obj.category_id}`);
    if (cb && !cb.checked) cb.checked = true;
    const cat = appState.db.categories.find((c) => c.id === obj.category_id);
    if (cat?.cluster_id) expandedClusters.add(cat.cluster_id);
  }

  map.invalidateSize();
  if (obj.type === 'point' || obj.type === 'circle') {
    map.setView(obj.geometry, 16, { animate: false });
  } else if (Array.isArray(obj.geometry) && obj.geometry.length) {
    map.fitBounds(L.latLngBounds(obj.geometry), { padding: [40, 40], maxZoom: 16, animate: false });
  }

  renderMapData();
  mapLayers[id]?.openPopup();

  setTimeout(() => {
    if (!mapLayers[id]) renderMapData();
    if (mapLayers[id] && !mapLayers[id].isPopupOpen?.()) {
      mapLayers[id].openPopup();
    }
  }, 180);
}

export function filterMapByCategoryOrIpb({ categoryId = '', ipbCode = '', title = '' } = {}) {
  if (!map) return;
  uncheckedCatIds.clear();
  explicitlyEnabledCatIds.clear();
  appState.db.categories.forEach((c) => {
    userTouchedCatIds.add(c.id);
    if (categoryId && c.id !== categoryId) {
      uncheckedCatIds.add(c.id);
    } else if (categoryId && c.id === categoryId) {
      explicitlyEnabledCatIds.add(c.id);
      if (c.cluster_id) expandedClusters.add(c.cluster_id);
    } else if (!categoryId) {
      explicitlyEnabledCatIds.add(c.id);
    }
  });
  userFilteredCategories = Boolean(categoryId);
  const lnEl = document.getElementById('toggle-gis-lines');
  const pgEl = document.getElementById('toggle-gis-polygons');
  if (lnEl) lnEl.checked = !categoryId;
  if (pgEl) pgEl.checked = !categoryId;
  renderCategoryFilters();

  const matches = appState.db.spatial_objects.filter(
    (o) => (ipbCode && o.ipb_code === ipbCode) || (categoryId && o.category_id === categoryId)
  );

  map.invalidateSize();
  const coords = matches
    .map((m) => getObjectCentroid(m.type, m.geometry))
    .filter((c) => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]));

  if (coords.length === 1) {
    map.setView(coords[0], 15, { animate: false });
  } else if (coords.length > 1) {
    map.fitBounds(L.latLngBounds(coords), { padding: [50, 50], maxZoom: 15, animate: false });
  } else {
    map.setView(TEGAL_CENTER, 13, { animate: false });
  }

  renderMapData({ forceRedraw: true });
  showToast(
    matches.length
      ? `Menampilkan ${matches.length} objek (${title || ipbCode || categoryId}). Klik "Semua" untuk lihat seluruh layer.`
      : `Belum ada objek terpetakan untuk "${title || ipbCode}". Anda bisa impor atau gambar di peta.`,
    matches.length ? 'success' : 'info'
  );
}

/* Custom Category Modal (Create / Edit Category + Cluster Assignment) */
export function openAddCategoryModal(editCat = null) {
  if (appState.currentUser.role === 'visitor') {
    showToast('Ganti ke peran User atau Admin untuk membuat atau mengubah kategori.', 'error');
    return;
  }
  const cat = editCat && typeof editCat === 'object' && editCat.id ? editCat : null;
  const clusters = getClusters();
  const fallbackClusterId =
    clusters.find((c) => c.id === 'ekonomi_pemerintahan')?.id || clusters[0]?.id || 'ekonomi_pemerintahan';

  selectedCategoryIcon = cat?.icon || 'star';
  const idEl = document.getElementById('form-cat-id');
  const titleEl = document.getElementById('modal-category-title');
  const nameEl = document.getElementById('form-cat-name');
  const clusterEl = document.getElementById('form-cat-cluster');
  const colorEl = document.getElementById('form-cat-color');
  const descEl = document.getElementById('form-cat-desc');
  const searchEl = document.getElementById('form-cat-icon-search');

  if (idEl) idEl.value = cat ? cat.id : '';
  if (titleEl) titleEl.textContent = cat ? 'Edit Kategori & Klaster' : 'Buat Kategori Baru';
  if (nameEl) nameEl.value = cat ? cat.name : '';
  if (colorEl) colorEl.value = cat?.color || '#38bdf8';
  if (descEl) descEl.value = cat?.description || '';
  if (searchEl) searchEl.value = '';
  if (clusterEl) {
    clusterEl.innerHTML = '';
    clusters.forEach((cl) => {
      const opt = document.createElement('option');
      opt.value = cl.id;
      opt.textContent = cl.name;
      clusterEl.appendChild(opt);
    });
    const targetCl = cat?.cluster_id && clusters.some((cl) => cl.id === cat.cluster_id) ? cat.cluster_id : fallbackClusterId;
    clusterEl.value = targetCl;
  }

  document.getElementById('modal-category-form')?.classList.remove('hidden');
  renderIconPicker();
}

function renderIconPicker() {
  const list = document.getElementById('form-cat-icon-list');
  if (!list) return;
  const query = (document.getElementById('form-cat-icon-search')?.value || '').toLowerCase().trim();
  list.innerHTML = '';

  const filtered = PRESET_ICONS.filter((ic) => ic.includes(query));
  filtered.forEach((icon) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `icon-pick-btn ${icon === selectedCategoryIcon ? 'selected' : ''}`;
    btn.title = icon;
    btn.innerHTML = `<i data-lucide="${icon}" class="icon-sm"></i>`;
    btn.addEventListener('click', () => {
      selectedCategoryIcon = icon;
      list.querySelectorAll('.icon-pick-btn').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
    });
    list.appendChild(btn);
  });
  refreshIcons(list);
}

function handleSaveCustomCategory(e) {
  e.preventDefault();
  const editId = document.getElementById('form-cat-id')?.value || '';
  const name = document.getElementById('form-cat-name').value.trim();
  const cluster_id = document.getElementById('form-cat-cluster')?.value || '';
  const color = document.getElementById('form-cat-color').value;
  const description = document.getElementById('form-cat-desc').value.trim();

  if (name.length < 3) {
    showToast('Nama kategori minimal 3 karakter.', 'error');
    return;
  }
  if (containsBlockedTerm(name)) {
    showToast('Nama kategori mengandung kata yang tidak diperbolehkan.', 'error');
    return;
  }
  const exact = appState.db.categories.find(
    (c) => c.id !== editId && c.name.toLowerCase() === name.toLowerCase()
  );
  if (exact) {
    showToast('Kategori dengan nama tersebut sudah ada.', 'error');
    return;
  }
  const similar = appState.db.categories.find((c) => {
    if (c.id === editId) return false;
    const d = levenshteinDistance(c.name, name);
    return d > 0 && d <= 2;
  });
  if (similar) {
    showToast(`Nama terlalu mirip dengan kategori "${similar.name}".`, 'error');
    return;
  }

  if (editId) {
    updateCategory(editId, { name, color, icon: selectedCategoryIcon, description, cluster_id });
    if (cluster_id) expandedClusters.add(cluster_id);
    document.getElementById('modal-category-form')?.classList.add('hidden');
    showToast(`Kategori "${name}" diperbarui!`, 'success');
    return;
  }

  createCategory({ name, color, icon: selectedCategoryIcon, description, cluster_id });
  if (cluster_id) expandedClusters.add(cluster_id);
  document.getElementById('modal-category-form')?.classList.add('hidden');
  showToast(`Kategori "${name}" berhasil dibuat!`, 'success');
}

export function renderCategoryFilters() {
  const container = document.getElementById('categories-filter-container');
  if (!container) return;
  container.innerHTML = '';

  syncDefaultCleanCategoryFilters();

  const clusters = getClusters();
  const clusterIds = new Set(clusters.map((c) => c.id));
  const fallbackClusterId =
    clusters.find((c) => c.id === 'ekonomi_pemerintahan')?.id || clusters[0]?.id || 'ekonomi_pemerintahan';

  const headingEl = document.getElementById('sidebar-cluster-heading');
  if (headingEl) {
    headingEl.textContent = `${clusters.length} Klaster & Kategori`;
  }

  const objs = appState.db.spatial_objects || [];
  const inds = appState.db.ipb_indicators || [];

  clusters.forEach((cluster) => {
    const clusterCats = appState.db.categories.filter((c) => {
      const cid = c.cluster_id && clusterIds.has(c.cluster_id) ? c.cluster_id : fallbackClusterId;
      return cid === cluster.id;
    });
    if (!clusterCats.length) return;

    const clusterObjCount = clusterCats.reduce(
      (sum, cat) => sum + objs.filter((o) => o.category_id === cat.id).length,
      0
    );
    const allChecked = clusterCats.every((cat) => !uncheckedCatIds.has(cat.id));
    const isExpanded = expandedClusters.has(cluster.id);

    const acc = document.createElement('div');
    acc.className = 'cluster-accordion';

    const head = document.createElement('div');
    head.className = 'cluster-head';
    head.innerHTML = `
      <div class="cluster-head-left">
        <i data-lucide="${escapeHtml(isExpanded ? 'chevron-down' : 'chevron-right')}" class="icon-xs" style="color:var(--ink-muted);flex-shrink:0;"></i>
        <i data-lucide="${escapeHtml(cluster.icon)}" class="icon-xs" style="color:${cluster.color};flex-shrink:0;"></i>
        <span class="cluster-title" title="${escapeHtml(cluster.description)}">${escapeHtml(cluster.name)}</span>
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
        <span class="tabular" style="font-size:10px;font-weight:700;color:${clusterObjCount > 0 ? 'var(--accent-sky)' : 'var(--ink-muted)'};background:rgba(15,23,42,0.85);padding:1px 6px;border-radius:999px;">${clusterObjCount}</span>
        <input type="checkbox" class="cluster-master-cb" ${allChecked ? 'checked' : ''} style="width:15px;height:15px;accent-color:var(--accent-sky);cursor:pointer;" title="Aktifkan / sembunyikan seluruh klaster" />
      </div>
    `;

    const body = document.createElement('div');
    body.className = `cluster-body${isExpanded ? '' : ' hidden'}`;

    const masterCb = head.querySelector('.cluster-master-cb');
    masterCb?.addEventListener('change', (e) => {
      e.stopPropagation();
      clusterCats.forEach((cat) => {
        userTouchedCatIds.add(cat.id);
        if (masterCb.checked) {
          uncheckedCatIds.delete(cat.id);
          explicitlyEnabledCatIds.add(cat.id);
        } else {
          uncheckedCatIds.add(cat.id);
          explicitlyEnabledCatIds.delete(cat.id);
        }
        const childCb = document.getElementById(`filter-cat-${cat.id}`);
        if (childCb) childCb.checked = masterCb.checked;
      });
      recomputeUserFilteredFlag();
      updateToggleAllCatsBtn();
      renderMapData({ forceRedraw: true });
    });

    head.addEventListener('click', (e) => {
      if (e.target === masterCb) return;
      if (expandedClusters.has(cluster.id)) expandedClusters.delete(cluster.id);
      else expandedClusters.add(cluster.id);
      renderCategoryFilters();
    });

    clusterCats.forEach((cat) => {
      const catObjs = objs.filter((o) => o.category_id === cat.id);
      const count = catObjs.length;
      const linkedInds = inds.filter((i) => i.categoryId === cat.id && i.trackingTier !== 'tier3_opd');
      const opdTarget = linkedInds.reduce((accSum, i) => accSum + (Number(i.denVal) > 0 && i.formulaType === 'per_capita' ? Number(i.denVal) : 0), 0);
      const ipbHint = linkedInds.length
        ? `${linkedInds.slice(0, 2).map((i) => i.code).join(',')}${opdTarget > 0 ? ` · ${count}/${Math.round(opdTarget)}` : ''}`
        : '';

      const isChecked = !uncheckedCatIds.has(cat.id);
      const row = document.createElement('div');
      row.className = 'cat-filter-row';
      row.style.marginBottom = '0';
      row.innerHTML = `
        <div style="display:flex;align-items:center;gap:8px;min-width:0;">
          <div class="cat-icon-box" style="width:26px;height:26px;background:${cat.color}22;flex-shrink:0;">
            <i data-lucide="${escapeHtml(cat.icon)}" class="icon-xs" style="color:${cat.color};"></i>
          </div>
          <div style="min-width:0;">
            <div style="font-size:11.5px;font-weight:700;color:var(--ink-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(cat.name)}</div>
            <div style="font-size:9.5px;color:var(--ink-muted);" class="tabular">${count} Objek${ipbHint ? ` · IPB ${escapeHtml(ipbHint)}` : ''}</div>
          </div>
        </div>
        <input type="checkbox" id="filter-cat-${cat.id}" ${isChecked ? 'checked' : ''} style="width:15px;height:15px;accent-color:var(--accent-sky);cursor:pointer;flex-shrink:0;" />
      `;

      const cb = row.querySelector('input');
      const applyCatToggle = (checked) => {
        userTouchedCatIds.add(cat.id);
        if (checked) {
          uncheckedCatIds.delete(cat.id);
          explicitlyEnabledCatIds.add(cat.id);
        } else {
          uncheckedCatIds.add(cat.id);
          explicitlyEnabledCatIds.delete(cat.id);
        }
        masterCb.checked = clusterCats.every((c) => !uncheckedCatIds.has(c.id));
        recomputeUserFilteredFlag();
        updateToggleAllCatsBtn();
        renderMapData({ forceRedraw: true });
      };
      cb.addEventListener('change', () => applyCatToggle(cb.checked));
      row.addEventListener('click', (e) => {
        if (e.target !== cb) {
          cb.checked = !cb.checked;
          applyCatToggle(cb.checked);
        }
      });

      body.appendChild(row);
    });

    acc.appendChild(head);
    acc.appendChild(body);
    container.appendChild(acc);
  });

  refreshIcons(container);
  updateToggleAllCatsBtn();
}

function updateToggleAllCatsBtn() {
  const toggleAllBtn = document.getElementById('btn-toggle-all-cats');
  if (!toggleAllBtn) return;
  const allOn =
    uncheckedCatIds.size === 0 &&
    (document.getElementById('toggle-gis-lines')?.checked ?? false) &&
    (document.getElementById('toggle-gis-polygons')?.checked ?? false);
  toggleAllBtn.textContent = allOn ? 'Kosongkan' : 'Semua';
}

function toggleAllCategoryFilters(checked) {
  appState.db.categories.forEach((cat) => {
    userTouchedCatIds.add(cat.id);
    if (checked) {
      uncheckedCatIds.delete(cat.id);
      explicitlyEnabledCatIds.add(cat.id);
    } else {
      uncheckedCatIds.add(cat.id);
      explicitlyEnabledCatIds.delete(cat.id);
    }
    const cb = document.getElementById(`filter-cat-${cat.id}`);
    if (cb) cb.checked = checked;
  });
  document.querySelectorAll('.cluster-master-cb').forEach((m) => {
    m.checked = checked;
  });
  const lnEl = document.getElementById('toggle-gis-lines');
  const pgEl = document.getElementById('toggle-gis-polygons');
  if (lnEl) lnEl.checked = checked;
  if (pgEl) pgEl.checked = checked;
  userFilteredCategories = !checked;
  updateToggleAllCatsBtn();
  renderMapData({ forceRedraw: true });
}

export function renderLeaderboard() {
  const container = document.getElementById('leaderboard-sidebar-container');
  if (!container) return;
  container.innerHTML = '';

  const ranked = appState.db.users
    .map((u) => ({ ...u, score: getUserContributionStats(u.id).total }))
    .sort((a, b) => b.score - a.score);

  ranked.forEach((u, idx) => {
    const rankClass = idx === 0 ? 'rank-1' : idx === 1 ? 'rank-2' : idx === 2 ? 'rank-3' : '';
    const row = document.createElement('div');
    row.className = 'leaderboard-row';
    row.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;">
        <span class="rank-badge ${rankClass}">#${idx + 1}</span>
        <div>
          <div style="font-size:12px;font-weight:700;color:var(--ink-primary);">${escapeHtml(u.name)}</div>
          <div style="font-size:10px;color:var(--ink-muted);text-transform:uppercase;">${escapeHtml(u.role)}</div>
        </div>
      </div>
      <span class="tabular" style="font-size:11px;font-weight:800;color:var(--accent-sky);">${u.score} poin</span>
    `;
    container.appendChild(row);
  });
}

export function renderUserHistoryWidget() {
  const container = document.getElementById('sidebar-user-history');
  if (!container) return;

  const user = appState.currentUser;
  if (user.role === 'visitor') {
    container.innerHTML = `
      <div style="text-align:center;">
        <div style="font-size:12px;color:var(--ink-secondary);margin-bottom:8px;">Ingin berkontribusi memetakan Kota Tegal?</div>
        <button type="button" id="btn-sidebar-switch-user" class="btn btn-primary" style="width:100%;">Masuk Mode User (Demo)</button>
      </div>
    `;
    container.querySelector('#btn-sidebar-switch-user')?.addEventListener('click', () => {
      switchRole('user');
      if (appState.currentUser.role !== 'visitor') showToast('Masuk sebagai User (Daffa).', 'success');
    });
  } else {
    const stats = getUserContributionStats(user.id);
    container.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <span style="font-size:11px;font-weight:700;color:var(--ink-muted);">Kontribusi ${escapeHtml(user.name)}</span>
        <span class="tabular" style="font-size:11px;font-weight:800;color:var(--accent-emerald);">${stats.total} Poin</span>
      </div>
      <div class="tabular" style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;text-align:center;font-size:10px;font-weight:700;">
        <div style="background:var(--bg-deep);padding:6px 4px;border-radius:8px;">PT: ${stats.points}</div>
        <div style="background:var(--bg-deep);padding:6px 4px;border-radius:8px;">LN: ${stats.lines}</div>
        <div style="background:var(--bg-deep);padding:6px 4px;border-radius:8px;">PL: ${stats.polygons}</div>
        <div style="background:var(--bg-deep);padding:6px 4px;border-radius:8px;">CR: ${stats.circles}</div>
      </div>
    `;
  }
}

/* =========================================================
   COMMAND CENTER EXTENSIONS: CCTV, WEATHER, RADAR, BUFFER, BRIEFING, SHARE
   ========================================================= */
export function openCctvById(camId) {
  const cam = (appState.db.cctv_cameras || []).find((c) => c.id === camId);
  if (!cam) return;
  openCctvModal(cam, {
    isAdmin: appState.currentUser.role === 'admin',
    onEditCamera: (c) => {
      window.dispatchEvent(new CustomEvent('sinergi:edit-cctv', { detail: c }));
    },
  });
}

export function renderCctvLayer() {
  if (!map || !cctvLayerGroup) return;
  cctvLayerGroup.clearLayers();

  const showCctv = document.getElementById('toggle-gis-cctv')?.checked ?? true;
  if (!showCctv) return;

  (appState.db.cctv_cameras || []).forEach((cam) => {
    const isLive = cam.feed_type === 'hls' && Boolean(cam.stream_url);
    const marker = L.marker([cam.lat, cam.lng], {
      icon: L.divIcon({
        className: 'sinergi-cctv-icon',
        html: `<div class="cctv-marker-badge ${isLive ? 'cctv-live' : ''}"><i data-lucide="video" style="width:12px;height:12px;"></i></div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      }),
    });
    const modeLabel = isLive ? '<span style="color:#34d399;font-weight:800;">● LIVE HLS</span>' : '<span style="color:#fbbf24;font-weight:700;">Standby</span>';
    marker.bindTooltip(
      `<strong>${escapeHtml(cam.name)}</strong><br>${escapeHtml(cam.agency)} · ${modeLabel}`
    );
    marker.on('click', () => openCctvById(cam.id));
    marker.addTo(cctvLayerGroup);
  });

  refreshIcons(document.getElementById('map'));
}

export function focusCctvOnMap(camId) {
  const cam = (appState.db.cctv_cameras || []).find((c) => c.id === camId);
  if (!cam || !map) return;
  const cb = document.getElementById('toggle-gis-cctv');
  if (cb && !cb.checked) {
    cb.checked = true;
    renderCctvLayer();
  }
  map.setView([cam.lat, cam.lng], 16);
  setTimeout(() => openCctvById(cam.id), 250);
}

export function renderDevPlanOverlay() {
  if (!map || !devPlanOverlayGroup) return;
  devPlanOverlayGroup.clearLayers();
  const enabled = document.getElementById('toggle-gis-devplans')?.checked;
  if (!enabled) return;

  const plans = getVisibleDevPlans();
  const labelMap = resolveCollisionsForSimpleMarkers(plans, map, {
    getLatLng: (p) => getObjectCentroid(p.geometry_type, p.geometry),
    getLabel: (p) => p.title,
  });

  plans.forEach((plan) => {
    const meta = DEV_PLAN_STATUS_META[plan.status] || DEV_PLAN_STATUS_META.rencana_rkpd;
    const badge = getRealizationBadgeInfo(plan);
    const color = badge.color || meta.color;
    const isPokir = isPokirProposal(plan);
    const pinIcon = isPokir ? 'landmark' : 'hard-hat';
    const shortName = formatMapShortLabel(plan.title, 24);
    const showLabel = Boolean(labelMap.get(plan.id));
    const yearStr = plan.is_multi_year ? `${plan.tahun_mulai}–${plan.tahun_selesai}` : String(plan.tahun_mulai);
    const popupHtml = `
      <div style="min-width:225px;font-family:var(--font-sans);">
        <div style="font-size:10px;font-weight:800;color:${color};margin-bottom:4px;">${isPokir ? 'RESES / POKIR DPRD' : 'RENCANA PEMBANGUNAN'} · ${escapeHtml(badge.short)}</div>
        <div style="font-size:12.5px;font-weight:800;color:var(--ink-primary);margin-bottom:4px;">${escapeHtml(plan.title)}</div>
        ${isPokir && plan.dewan_nama ? `<div style="font-size:11px;font-weight:700;color:#f472b6;margin-bottom:4px;">Dewan: ${escapeHtml(plan.dewan_nama)}</div>` : ''}
        <div style="font-size:11px;color:var(--ink-muted);margin-bottom:6px;">Tahun ${escapeHtml(yearStr)} · Progres ${plan.progress_fisik || 0}% · ${formatRupiahShort(plan.pagu)}</div>
        <button type="button" data-gis-open-plan="${escapeHtml(plan.id)}" class="btn btn-primary" style="width:100%;padding:6px 10px;font-size:11px;justify-content:center;">
          Buka di Rencana Pembangunan
        </button>
      </div>
    `;

    let layer = null;
    if (plan.geometry_type === 'point' && Array.isArray(plan.geometry)) {
      layer = L.marker(plan.geometry, {
        pmIgnore: true,
        icon: L.divIcon({
          className: 'gmaps-poi-icon',
          html: `<div class="gmaps-poi-wrap gmaps-plan-pin" style="--poi-color:${color};">
            <span class="gmaps-poi-dot"><i data-lucide="${pinIcon}"></i></span>
            ${showLabel ? `<span class="gmaps-poi-label">${escapeHtml(shortName)}</span>` : ''}
          </div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        }),
      });
    } else if (plan.geometry_type === 'circle' && Array.isArray(plan.geometry)) {
      layer = L.circle(plan.geometry, {
        pmIgnore: true,
        radius: Math.max(10, Number(plan.radius) || 150),
        color,
        weight: 2.2,
        dashArray: '6 5',
        fillColor: color,
        fillOpacity: 0.18,
      });
    } else if (plan.geometry_type === 'line' && Array.isArray(plan.geometry) && plan.geometry.length >= 2) {
      layer = L.polyline(plan.geometry, { pmIgnore: true, color, weight: 4, dashArray: '8 6', opacity: 0.9 });
    } else if (plan.geometry_type === 'polygon' && Array.isArray(plan.geometry) && plan.geometry.length >= 3) {
      layer = L.polygon(plan.geometry, { pmIgnore: true, color, weight: 2, dashArray: '6 5', fillColor: color, fillOpacity: 0.2 });
    }

    if (layer) {
      layer.bindTooltip(`<strong>[Rencana] ${escapeHtml(plan.title)}</strong> (${plan.progress_fisik || 0}%)`);
      layer.bindPopup(popupHtml);
      layer.addTo(devPlanOverlayGroup);
    }
  });
  refreshIcons(document.getElementById('map'));
}

async function loadMapEnvTelemetry(force = false) {
  const chipText = document.getElementById('map-env-chip-text');
  const popover = document.getElementById('map-env-popover');
  if (!chipText || !popover) return;

  const env = await fetchKotaTegalEnvironment(force).catch(() => null);
  if (!env) {
    chipText.textContent = 'Telemetri Kota Tegal tidak tersedia';
    return;
  }

  chipText.textContent = `${env.weather.tempC.toFixed(1)}°C · ${env.weather.conditionLabel} · AQI ${env.airQuality.usAqi} · Laut ${env.marine.waveHeightM.toFixed(1)}m`;

  popover.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;border-bottom:1px solid var(--line-subtle);padding-bottom:8px;">
      <strong style="font-family:var(--font-display);font-size:13px;">Telemetri Lingkungan Kota Tegal</strong>
      <button type="button" id="btn-refresh-env" class="btn-icon" style="width:26px;height:26px;border-radius:7px;" title="Muat Ulang"><i data-lucide="refresh-cw" class="icon-xs"></i></button>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:11px;">
      <div style="background:var(--bg-surface);padding:8px;border-radius:9px;">
        <span style="color:var(--ink-muted);display:block;">Cuaca &amp; Suhu</span>
        <strong style="color:var(--ink-primary);">${env.weather.tempC.toFixed(1)}°C · ${escapeHtml(env.weather.conditionLabel)}</strong>
      </div>
      <div style="background:var(--bg-surface);padding:8px;border-radius:9px;">
        <span style="color:var(--ink-muted);display:block;">Hujan &amp; Peluang 6j</span>
        <strong style="color:var(--accent-sky);">${env.weather.precipitationMm.toFixed(1)} mm · ${env.weather.next6hRainProb}%</strong>
      </div>
      <div style="background:var(--bg-surface);padding:8px;border-radius:9px;">
        <span style="color:var(--ink-muted);display:block;">Kualitas Udara (US AQI)</span>
        <strong style="color:${env.airQuality.color};">${env.airQuality.usAqi} (${escapeHtml(env.airQuality.label)})</strong>
      </div>
      <div style="background:var(--bg-surface);padding:8px;border-radius:9px;">
        <span style="color:var(--ink-muted);display:block;">Pesisir &amp; Rob Laut Jawa</span>
        <strong style="color:${env.marine.robColor};">${env.marine.waveHeightM.toFixed(2)} m (${escapeHtml(env.marine.robLabel)})</strong>
      </div>
      <div style="background:var(--bg-surface);padding:8px;border-radius:9px;">
        <span style="color:var(--ink-muted);display:block;">Angin &amp; Kelembapan</span>
        <strong>${Math.round(env.weather.windSpeedKmh)} km/j ${escapeHtml(env.weather.windCompass)} · ${env.weather.humidity}%</strong>
      </div>
      <div style="background:var(--bg-surface);padding:8px;border-radius:9px;">
        <span style="color:var(--ink-muted);display:block;">Partikulat Udara</span>
        <strong>PM2.5 ${env.airQuality.pm25.toFixed(1)} µg/m³</strong>
      </div>
    </div>
    <div style="margin-top:8px;font-size:10px;color:var(--ink-muted);">
      Sumber: Open-Meteo Forecast, Air Quality &amp; Marine (${env.isFallback ? 'Mode Cadangan' : 'Live'})
    </div>
  `;

  popover.querySelector('#btn-refresh-env')?.addEventListener('click', (e) => {
    e.stopPropagation();
    loadMapEnvTelemetry(true);
    showToast('Telemetri cuaca & AQI Kota Tegal diperbarui.', 'info');
  });
  refreshIcons(popover);
}

async function toggleGisRadar(nextState) {
  const cb = document.getElementById('toggle-gis-radar');
  if (cb) cb.checked = Boolean(nextState);
  if (!gisRadarCtrl) return;

  try {
    await gisRadarCtrl.setEnabled(Boolean(nextState));
    showToast(nextState ? 'Radar Hujan Real-Time & Prakiraan aktif.' : 'Radar Hujan dimatikan.', 'info');
  } catch {
    if (cb) cb.checked = false;
    showToast('Gagal memuat data Radar Hujan real-time.', 'error');
  }
}

function updateGisRadarBar({ enabled, playing, index, total, frame }) {
  const bar = document.getElementById('gis-radar-bar');
  const playBtn = document.getElementById('gis-radar-play');
  const slider = document.getElementById('gis-radar-slider');
  const timeEl = document.getElementById('gis-radar-time');
  const cb = document.getElementById('toggle-gis-radar');
  if (cb) cb.checked = enabled;
  if (!bar) return;

  bar.classList.toggle('hidden', !enabled);
  if (!enabled) return;

  if (slider) {
    slider.max = String(Math.max(0, total - 1));
    slider.value = String(index);
  }
  if (timeEl) {
    timeEl.textContent = frame ? frame.labelWIB : '--:-- WIB';
  }
  if (playBtn) {
    playBtn.innerHTML = playing
      ? '<i data-lucide="pause" class="icon-xs"></i>'
      : '<i data-lucide="play" class="icon-xs"></i>';
    refreshIcons(playBtn);
  }
}

function toggleBufferTool() {
  if (bufferActive) {
    clearBufferTool(true);
    return;
  }
  setHandMode(false, { silent: true });
  clearMeasureTool(true);
  bufferActive = true;
  document.getElementById('btn-buffer-tool')?.classList.add('active-buffer');
  document.getElementById('map-buffer-panel')?.classList.remove('hidden');
  if (map) map.getContainer().style.cursor = 'crosshair';
  showToast('Klik peta atau pilih tombol Radius pada popup objek.', 'info');
}

function clearBufferTool(deactivate = true) {
  bufferLayerGroup?.clearLayers();
  bufferCenter = null;
  document.getElementById('buffer-results-body')?.classList.add('hidden');
  document.getElementById('btn-save-buffer-circle')?.classList.add('hidden');
  if (deactivate) {
    bufferActive = false;
    document.getElementById('btn-buffer-tool')?.classList.remove('active-buffer');
    document.getElementById('map-buffer-panel')?.classList.add('hidden');
    if (map && !measureActive) map.getContainer().style.cursor = '';
  }
}

function setBufferRadiusMeters(m) {
  bufferRadiusMeters = Math.max(100, Math.min(5000, m));
  const rangeEl = document.getElementById('buffer-radius-range');
  const labelEl = document.getElementById('buffer-radius-label');
  if (rangeEl) rangeEl.value = String(bufferRadiusMeters);
  if (labelEl) {
    labelEl.textContent =
      bufferRadiusMeters >= 1000
        ? `${(bufferRadiusMeters / 1000).toFixed(2).replace(/\.00$/, '')} km`
        : `${bufferRadiusMeters} m`;
  }
  document.querySelectorAll('.buffer-preset-btn').forEach((btn) => {
    btn.classList.toggle('active', parseInt(btn.dataset.bufferM, 10) === bufferRadiusMeters);
  });
  if (bufferCenter) {
    runBufferAnalysis(bufferCenter[0], bufferCenter[1], bufferRadiusMeters, bufferSourceLabel);
  }
}

function isObjectInsideRadius(obj, centerLL, radiusMeters) {
  if (obj.type === 'point') {
    return centerLL.distanceTo(L.latLng(obj.geometry[0], obj.geometry[1])) <= radiusMeters;
  }
  if (obj.type === 'circle') {
    const dist = centerLL.distanceTo(L.latLng(obj.geometry[0], obj.geometry[1]));
    return dist <= radiusMeters + (obj.radius || 0);
  }
  if (Array.isArray(obj.geometry) && obj.geometry.length > 0) {
    if (obj.type === 'polygon' && doesCircleIntersectPolygon(centerLL.lat, centerLL.lng, radiusMeters, obj.geometry)) {
      return true;
    }
    return obj.geometry.some((pt) => centerLL.distanceTo(L.latLng(pt[0], pt[1])) <= radiusMeters);
  }
  return false;
}

function runBufferAnalysis(lat, lng, radiusMeters, sourceName = 'Titik Pilihan Peta') {
  if (!map || !bufferLayerGroup) return;
  bufferActive = true;
  bufferCenter = [lat, lng];
  bufferSourceLabel = sourceName;
  bufferRadiusMeters = radiusMeters;

  document.getElementById('btn-buffer-tool')?.classList.add('active-buffer');
  document.getElementById('map-buffer-panel')?.classList.remove('hidden');

  bufferLayerGroup.clearLayers();
  L.circle([lat, lng], {
    radius: radiusMeters,
    color: '#c084fc',
    weight: 2,
    dashArray: '6 4',
    fillColor: '#c084fc',
    fillOpacity: 0.16,
  }).addTo(bufferLayerGroup);

  L.circleMarker([lat, lng], {
    radius: 6,
    color: '#ffffff',
    weight: 2,
    fillColor: '#a855f7',
    fillOpacity: 1,
  }).addTo(bufferLayerGroup);

  const centerLL = L.latLng(lat, lng);
  const topic = getActiveTopic();
  const totalWeight = topic.indicators.reduce((acc, i) => acc + (Number(i.weight) || 1), 0) || 1;
  const scoreForKel = (kelId) => {
    const s = topic.scores?.[kelId] || {};
    let sum = 0;
    topic.indicators.forEach((ind) => {
      sum += (s[ind.key] !== undefined ? Number(s[ind.key]) : 1) * (Number(ind.weight) || 1);
    });
    return sum / totalWeight;
  };

  const coveredKels = appState.db.ssk_data
    .filter((kel) => doesCircleIntersectPolygon(lat, lng, radiusMeters, kel.geometry))
    .map((kel) => ({ ...kel, score: scoreForKel(kel.id) }))
    .sort((a, b) => b.score - a.score);

  const coveredObjs = appState.db.spatial_objects.filter((o) => isObjectInsideRadius(o, centerLL, radiusMeters));
  const coveredCctv = (appState.db.cctv_cameras || []).filter(
    (c) => centerLL.distanceTo(L.latLng(c.lat, c.lng)) <= radiusMeters
  );

  const areaSqM = Math.PI * radiusMeters * radiusMeters;
  const areaLabel = areaSqM >= 10000 ? `${(areaSqM / 10000).toFixed(2)} Ha` : `${Math.round(areaSqM)} m²`;
  const kelTags = coveredKels
    .slice(0, 8)
    .map(
      (k) =>
        `<span style="font-size:10px;padding:2px 7px;border-radius:999px;background:rgba(56,189,248,0.14);color:var(--ink-primary);">${escapeHtml(k.name)} (${k.score.toFixed(1)})</span>`
    )
    .join('');

  const resultsEl = document.getElementById('buffer-results-body');
  if (resultsEl) {
    resultsEl.innerHTML = `
      <div style="font-size:11px;font-weight:700;color:var(--ink-primary);">Pusat: ${escapeHtml(sourceName)}</div>
      <div class="tabular" style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px;font-size:11px;">
        <div style="background:var(--bg-surface);padding:7px 9px;border-radius:8px;"><span style="color:var(--ink-muted);display:block;font-size:10px;">Luas Zona</span><strong>${areaLabel}</strong></div>
        <div style="background:var(--bg-surface);padding:7px 9px;border-radius:8px;"><span style="color:var(--ink-muted);display:block;font-size:10px;">Kelurahan</span><strong>${coveredKels.length} Wilayah</strong></div>
        <div style="background:var(--bg-surface);padding:7px 9px;border-radius:8px;"><span style="color:var(--ink-muted);display:block;font-size:10px;">Objek Spasial</span><strong>${coveredObjs.length} Objek</strong></div>
        <div style="background:var(--bg-surface);padding:7px 9px;border-radius:8px;"><span style="color:var(--ink-muted);display:block;font-size:10px;">Kamera CCTV</span><strong>${coveredCctv.length} Titik</strong></div>
      </div>
      ${coveredKels.length ? `<div style="display:flex;flex-wrap:wrap;gap:4px;">${kelTags}${coveredKels.length > 8 ? `<span style="font-size:10px;color:var(--ink-muted);">+${coveredKels.length - 8} lainnya</span>` : ''}</div>` : ''}
    `;
    resultsEl.classList.remove('hidden');
  }

  document.getElementById('btn-save-buffer-circle')?.classList.remove('hidden');
}

function saveActiveBufferAsCircle() {
  if (!bufferCenter) return;
  if (appState.currentUser.role === 'visitor') {
    switchRole('user');
    if (appState.currentUser.role === 'visitor') return;
    showToast('Beralih ke mode User untuk menyimpan zona radius.', 'info');
  }
  openAssetFormModal('circle', [...bufferCenter], bufferRadiusMeters, null, false, {
    name: `Zona Radius ${bufferRadiusMeters}m (${bufferSourceLabel})`,
    desc_text: `Hasil analisis buffer radius ${bufferRadiusMeters} meter pada koordinat ${bufferCenter[0].toFixed(5)}, ${bufferCenter[1].toFixed(5)}.`,
  });
}

export function stopBriefingIfActive() {
  briefingCtrl?.stop();
}

export function getMapShareState() {
  const c = map ? map.getCenter() : { lat: TEGAL_CENTER[0], lng: TEGAL_CENTER[1] };
  return {
    page: 'map',
    lat: c.lat,
    lng: c.lng,
    z: map ? map.getZoom() : 14,
    bm: currentBasemapName,
    bnd: document.getElementById('toggle-gis-boundaries')?.checked ?? true,
    lbl: document.getElementById('toggle-gis-labels')?.checked ?? false,
    rad: Boolean(gisRadarCtrl?.isEnabled()),
    cctv: document.getElementById('toggle-gis-cctv')?.checked ?? true,
    clu: document.getElementById('toggle-gis-cluster')?.checked ?? true,
    ln: document.getElementById('toggle-gis-lines')?.checked ?? false,
    pg: document.getElementById('toggle-gis-polygons')?.checked ?? false,
  };
}

export async function applyMapShareState(params) {
  if (!params || !map) return;
  if (params.bm) changeBasemap(params.bm);

  const bndEl = document.getElementById('toggle-gis-boundaries');
  const lblEl = document.getElementById('toggle-gis-labels');
  const cctvEl = document.getElementById('toggle-gis-cctv');
  const cluEl = document.getElementById('toggle-gis-cluster');
  const lnEl = document.getElementById('toggle-gis-lines');
  const pgEl = document.getElementById('toggle-gis-polygons');

  if (bndEl) bndEl.checked = Boolean(params.bnd);
  if (lblEl) lblEl.checked = Boolean(params.lbl);
  if (cctvEl) cctvEl.checked = Boolean(params.cctv);
  if (cluEl) cluEl.checked = Boolean(params.clu);
  if (lnEl) lnEl.checked = Boolean(params.ln);
  if (pgEl) pgEl.checked = Boolean(params.pg);

  renderBoundaryOverlay();
  renderCctvLayer();

  if (Number.isFinite(params.lat) && Number.isFinite(params.lng)) {
    map.setView([params.lat, params.lng], params.z || 14);
  }
  renderMapData({ forceRedraw: true });

  if (params.rad) {
    await toggleGisRadar(true);
  }
  if (params.obj) {
    setTimeout(() => zoomToAssetOnMap(params.obj), 350);
  }
}
