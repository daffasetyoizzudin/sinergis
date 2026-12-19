import 'leaflet/dist/leaflet.css';
import '@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css';
import './styles/main.css';

import { appState, subscribe } from './services/dataService.js';
import { EarthHeroScene } from './scene/earthScene.js';
import { refreshIcons, showAlertModal, showToast } from './ui/notifications.js';
import {
  applyMapShareState,
  bindMapViewEvents,
  configureGeomanControls,
  getMapShareState,
  initMapView,
  renderBoundaryOverlay,
  renderCategoryFilters,
  renderCctvLayer,
  renderDevPlanOverlay,
  renderLeaderboard,
  renderMapData,
  renderUserHistoryWidget,
  stopBriefingIfActive,
  syncGisMapWithTheme,
  toggleSidebarState,
} from './views/mapView.js';
import {
  applyDevPlanShareState,
  bindDevPlanViewEvents,
  getDevPlanShareState,
  initDevPlanView,
  openCitizenProposalModal,
  openDevPlanDetailById,
  refreshDevPlanIfVisible,
  stopPlanTimelineIfActive,
  syncDevPlanMapWithTheme,
} from './views/devPlanView.js';
import {
  applyThematicShareState,
  bindThematicViewEvents,
  getThematicShareState,
  initThematicView,
  renderThematicAll,
  syncThematicBasemapTheme,
} from './views/thematicView.js';
import {
  bindAdminViewEvents,
  initAdminView,
  refreshAdminIfVisible,
} from './views/adminView.js';
import {
  bindSectoralViewEvents,
  initSectoralView,
  refreshSectoralIfVisible,
} from './views/sectoralView.js';
import { closeCctvModal } from './services/cctvService.js';
import { initSupabase, isSupabaseReady } from './services/supabaseAdapter.js';
import { bindAuthViewEvents, updateAuthPill } from './views/authView.js';
import { fetchKotaTegalEnvironment } from './services/weatherService.js';
import {
  copyShareUrlToClipboard,
  encodeCurrentViewState,
  parseShareStateFromUrl,
} from './services/shareStateService.js';

const THEME_STORAGE_KEY = 'sinergi_tegal_theme_v1';
let earthScene = null;

function applyTheme(theme, { persist = true, announce = false } = {}) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }

  const btn = document.getElementById('btn-toggle-theme');
  if (btn) {
    const isLight = next === 'light';
    btn.innerHTML = `<i data-lucide="${isLight ? 'moon' : 'sun'}" class="icon-xs"></i>`;
    btn.title = isLight ? 'Ganti ke Mode Gelap (Dark)' : 'Ganti ke Mode Terang (Light)';
    btn.setAttribute('aria-label', btn.title);
    btn.classList.toggle('is-light', isLight);
    refreshIcons(btn);
  }

  syncThematicBasemapTheme(next);
  syncGisMapWithTheme(next);
  syncDevPlanMapWithTheme(next);

  if (announce) {
    showToast(next === 'light' ? 'Mode Terang (Light) aktif.' : 'Mode Gelap (Dark) aktif.', 'info');
  }
}

function updateLandingStats() {
  const list = appState.db.spatial_objects;
  const set = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.textContent = v;
  };
  set('stat-total-users', appState.db.users.length);
  set('stat-total-cats', appState.db.categories.length);
  set('stat-total-points', list.filter((o) => o.type === 'point').length);
  set('stat-total-lines', list.filter((o) => o.type === 'line').length);
  set('stat-total-polygons', list.filter((o) => o.type === 'polygon').length);
  set('stat-total-circles', list.filter((o) => o.type === 'circle').length);
}

function updateRoleUI() {
  const role = appState.currentUser.role;

  const adminNav = document.getElementById('nav-btn-admin');
  if (adminNav) {
    adminNav.classList.toggle('hidden', role !== 'admin');
  }

  document.getElementById('btn-fab-trigger')?.classList.toggle('hidden', role === 'visitor');
  document.getElementById('btn-open-new-cat')?.classList.toggle('hidden', role === 'visitor');
  updateAuthPill();

  if (appState.activePage === 'admin' && role !== 'admin') {
    navigateTo('landing');
  }
}

export function navigateTo(pageId) {
  if (pageId === 'admin' && appState.currentUser.role !== 'admin') {
    showAlertModal('Akses Ditolak', 'Silakan masuk dengan akun yang memiliki hak akses untuk membuka halaman ini.', 'error');
    return;
  }

  if (appState.activePage === 'map' && pageId !== 'map') {
    stopBriefingIfActive();
  }
  if (appState.activePage === 'plans' && pageId !== 'plans') {
    stopPlanTimelineIfActive();
  }

  appState.activePage = pageId;
  ['landing', 'map', 'plans', 'thematic', 'sectoral', 'admin'].forEach((p) => {
    document.getElementById(`${p}-page`)?.classList.toggle('hidden', p !== pageId);
    document.getElementById(`nav-btn-${p}`)?.classList.toggle('active', p === pageId);
  });

  const header = document.getElementById('app-header');
  if (header) {
    header.classList.toggle('header-cosmic', pageId === 'landing');
    header.classList.toggle('header-solid', pageId !== 'landing');
  }

  if (pageId === 'landing') {
    updateLandingStats();
    earthScene?._onResize?.();
    earthScene?.start();
  } else {
    earthScene?.stop();
  }

  if (pageId === 'map') {
    initMapView();
    toggleSidebarState(false);
  } else if (pageId === 'plans') {
    initDevPlanView();
  } else if (pageId === 'thematic') {
    initThematicView();
  } else if (pageId === 'sectoral') {
    initSectoralView(navigateTo);
  } else if (pageId === 'admin') {
    initAdminView(navigateTo);
  }

  refreshIcons();
}

function initEarthHero() {
  const canvas = document.getElementById('earth-canvas');
  if (!canvas) return;
  const lonEl = document.getElementById('earth-telemetry-lon');

  earthScene = new EarthHeroScene(canvas, ({ lon }) => {
    if (!lonEl) return;
    const dir = lon >= 0 ? 'E' : 'W';
    lonEl.textContent = `6.87°S · ${Math.abs(lon).toFixed(2)}°${dir}`;
  });

  document.getElementById('btn-focus-tegal-globe')?.addEventListener('click', () => {
    earthScene?.focusOnTegal();
    showToast('Menyorot koordinat Kota Tegal (6.87°S, 109.13°E)', 'info');
  });

  const spinBtn = document.getElementById('btn-toggle-earth-spin');
  spinBtn?.addEventListener('click', () => {
    const paused = earthScene?.togglePause();
    spinBtn.innerHTML = paused
      ? '<i data-lucide="play" class="icon-xs"></i> Putar Bumi'
      : '<i data-lucide="pause" class="icon-xs"></i> Jeda Rotasi';
    refreshIcons(spinBtn);
  });
}

function bindGlobalEvents() {
  document.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', () => {
      const target = el.dataset.nav;
      if (target === 'map' && appState.activePage === 'landing' && earthScene && el.classList.contains('btn-hero-pill')) {
        earthScene.flyToTegal(() => navigateTo('map'));
      } else {
        navigateTo(target);
      }
    });
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.closeModal)?.classList.add('hidden');
    });
  });

  document.getElementById('btn-close-cctv-viewer')?.addEventListener('click', closeCctvModal);

  document.getElementById('btn-open-credits')?.addEventListener('click', () => {
    document.getElementById('modal-data-credits')?.classList.remove('hidden');
    refreshIcons(document.getElementById('modal-data-credits'));
  });

  document.getElementById('btn-toggle-theme')?.addEventListener('click', () => {
    const current = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
    applyTheme(current === 'light' ? 'dark' : 'light', { persist: true, announce: true });
  });

  document.getElementById('btn-share-view')?.addEventListener('click', async () => {
    let ctx = { page: appState.activePage };
    if (appState.activePage === 'map') ctx = getMapShareState();
    else if (appState.activePage === 'plans') ctx = getDevPlanShareState();
    else if (appState.activePage === 'thematic') ctx = getThematicShareState();
    const url = encodeCurrentViewState(ctx);
    await copyShareUrlToClipboard(url);
  });

  window.addEventListener('sinergi:open-devplan', (e) => {
    const id = e.detail?.id;
    navigateTo('plans');
    if (id) {
      setTimeout(() => openDevPlanDetailById(id), 180);
    }
  });

  document.addEventListener('sinergi:resume-pending-action', (e) => {
    if (e.detail?.action === 'open_reses_pokir' && appState.currentUser.role !== 'visitor') {
      navigateTo('plans');
      setTimeout(() => openCitizenProposalModal({ channel: 'reses_pokir' }), 180);
    }
  });

  // Close modal on backdrop click
  document.querySelectorAll('.modal-overlay').forEach((overlay) => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        if (overlay.id === 'modal-auth') {
          try {
            sessionStorage.removeItem('sinergi_pending_action');
          } catch {
            // ignore
          }
        }
        if (overlay.id === 'modal-cctv-viewer') closeCctvModal();
        else overlay.classList.add('hidden');
      }
    });
  });

  // Keyboard Escape closes open modal or active executive briefing
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeCctvModal();
      stopBriefingIfActive();
      const authModal = document.getElementById('modal-auth');
      if (authModal && !authModal.classList.contains('hidden')) {
        try {
          sessionStorage.removeItem('sinergi_pending_action');
        } catch {
          // ignore
        }
      }
      document.querySelectorAll('.modal-overlay:not(.hidden)').forEach((m) => m.classList.add('hidden'));
    }
  });
}

async function hydrateLandingTelemetry() {
  const pill = document.getElementById('landing-env-telemetry');
  if (!pill) return;
  const env = await fetchKotaTegalEnvironment().catch(() => null);
  if (!env) {
    pill.textContent = 'Telemetri Kota Tegal · Siap';
    return;
  }
  pill.textContent = `${env.weather.tempC.toFixed(1)}°C · ${env.weather.conditionLabel} · AQI ${env.airQuality.usAqi} · Laut ${env.marine.waveHeightM.toFixed(1)}m`;
}

function bootstrap() {
  bindGlobalEvents();
  bindMapViewEvents();
  bindDevPlanViewEvents();
  bindThematicViewEvents();
  bindSectoralViewEvents(navigateTo);
  bindAdminViewEvents(navigateTo);
  bindAuthViewEvents();

  subscribe(() => {
    updateRoleUI();
    updateLandingStats();
    renderBoundaryOverlay();
    renderMapData();
    renderCctvLayer();
    renderDevPlanOverlay();
    renderCategoryFilters();
    renderLeaderboard();
    renderUserHistoryWidget();
    configureGeomanControls();
    refreshDevPlanIfVisible();
    renderThematicAll();
    refreshSectoralIfVisible();
    refreshAdminIfVisible();
  });

  updateRoleUI();
  updateLandingStats();
  applyTheme(document.documentElement.dataset.theme || 'dark', { persist: false, announce: false });
  initEarthHero();
  if (isSupabaseReady()) {
    initSupabase().catch((err) => console.error('Supabase gagal diinisialisasi:', err));
  }
  hydrateLandingTelemetry();
  refreshIcons();

  const shared = parseShareStateFromUrl();
  if (shared && shared.page && shared.page !== 'landing') {
    navigateTo(shared.page);
    if (shared.page === 'map') {
      setTimeout(() => applyMapShareState(shared), 180);
    } else if (shared.page === 'plans') {
      setTimeout(() => applyDevPlanShareState(shared), 180);
    } else if (shared.page === 'thematic') {
      setTimeout(() => applyThematicShareState(shared), 180);
    }
  }
}

window.addEventListener('DOMContentLoaded', bootstrap);
