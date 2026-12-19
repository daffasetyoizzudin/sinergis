import { showToast } from '../ui/notifications.js';

const VALID_PAGES = new Set(['landing', 'map', 'plans', 'thematic', 'sectoral', 'admin']);
const VALID_BASEMAPS = new Set(['satellite', 'dark', 'osm', 'light']);

/**
 * Encode active SINERGI view state into a shareable deep-link URL.
 * Role/authentication state is intentionally omitted for security.
 */
export function encodeCurrentViewState(context = {}) {
  const params = new URLSearchParams();
  const page = VALID_PAGES.has(context.page) ? context.page : 'map';
  params.set('page', page);

  if (page === 'map') {
    if (Number.isFinite(context.lat) && Number.isFinite(context.lng)) {
      params.set('lat', Number(context.lat).toFixed(5));
      params.set('lng', Number(context.lng).toFixed(5));
    }
    if (Number.isFinite(context.z)) params.set('z', String(Math.round(context.z)));
    if (VALID_BASEMAPS.has(context.bm)) params.set('bm', context.bm);
    params.set('bnd', context.bnd ? '1' : '0');
    params.set('lbl', context.lbl ? '1' : '0');
    params.set('rad', context.rad ? '1' : '0');
    params.set('cctv', context.cctv ? '1' : '0');
    params.set('clu', context.clu ? '1' : '0');
    if (context.obj) params.set('obj', String(context.obj));
  } else if (page === 'plans') {
    if (context.mode) params.set('mode', String(context.mode));
    if (context.year) params.set('year', String(context.year));
    if (context.plan) params.set('plan', String(context.plan));
  } else if (page === 'thematic') {
    if (context.topic) params.set('topic', String(context.topic));
    if (context.year) params.set('year', String(context.year));
    if (context.kec) params.set('kec', String(context.kec));
    params.set('lbl', context.lbl ? '1' : '0');
    params.set('gis', context.gis ? '1' : '0');
    params.set('rad', context.rad ? '1' : '0');
  }

  const url = new URL(window.location.href);
  url.search = params.toString();
  url.hash = '';
  return url.toString();
}

export async function copyShareUrlToClipboard(urlStr) {
  try {
    const parsed = new URL(urlStr);
    window.history.replaceState({}, '', `${parsed.pathname}${parsed.search}`);
  } catch {
    // ignore history error
  }

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(urlStr);
      showToast('Link tampilan peta disalin ke clipboard!', 'success');
      return true;
    }
  } catch {
    // fallback below
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = urlStr;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast('Link tampilan peta disalin!', 'success');
    return true;
  } catch {
    showToast('URL diperbarui di address bar browser.', 'info');
    return false;
  }
}

export function parseShareStateFromUrl() {
  const sp = new URLSearchParams(window.location.search);
  const rawPage = sp.get('page');
  if (!rawPage || !VALID_PAGES.has(rawPage) || rawPage === 'admin') return null;

  const parseBool = (key, def) => {
    const v = sp.get(key);
    if (v === '1') return true;
    if (v === '0') return false;
    return def;
  };

  const lat = parseFloat(sp.get('lat'));
  const lng = parseFloat(sp.get('lng'));
  const z = parseInt(sp.get('z'), 10);
  const bm = sp.get('bm');

  return {
    page: rawPage,
    lat: Number.isFinite(lat) && Math.abs(lat) <= 90 ? lat : null,
    lng: Number.isFinite(lng) && Math.abs(lng) <= 180 ? lng : null,
    z: Number.isFinite(z) && z >= 3 && z <= 19 ? z : null,
    bm: VALID_BASEMAPS.has(bm) ? bm : null,
    bnd: parseBool('bnd', true),
    lbl: parseBool('lbl', false),
    rad: parseBool('rad', false),
    cctv: parseBool('cctv', true),
    clu: parseBool('clu', true),
    gis: parseBool('gis', false),
    obj: sp.get('obj') || null,
    mode: sp.get('mode') || null,
    plan: sp.get('plan') || null,
    topic: sp.get('topic') || null,
    year: sp.get('year') || null,
    kec: sp.get('kec') || null,
  };
}
