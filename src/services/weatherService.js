import L from 'leaflet';
import {
  decodeWeatherCodeId,
  formatWIBTime,
  getAQICategoryId,
  getRobStatusFromMarine,
} from '../utils/helpers.js';

const CACHE_TTL_MS = 5 * 60 * 1000;

let envCache = null;
let envCacheTime = 0;

let radarCache = null;
let radarCacheTime = 0;

const FORECAST_URL =
  'https://api.open-meteo.com/v1/forecast?latitude=-6.8694&longitude=109.1256&current=temperature_2m,relative_humidity_2m,precipitation,rain,weather_code,wind_speed_10m,wind_direction_10m&hourly=precipitation_probability,precipitation&forecast_days=1&timezone=Asia%2FJakarta';
const AQI_URL =
  'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=-6.8694&longitude=109.1256&current=european_aqi,us_aqi,pm10,pm2_5&timezone=Asia%2FJakarta';
const MARINE_URL =
  'https://marine-api.open-meteo.com/v1/marine?latitude=-6.845&longitude=109.135&current=wave_height,sea_level_height_msl&timezone=Asia%2FJakarta';

function windDirectionCompass(deg) {
  const dirs = ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'];
  const idx = Math.round((((Number(deg) || 0) % 360) / 45)) % 8;
  return dirs[idx];
}

/**
 * Fetch live weather, air quality, and coastal marine telemetry for Kota Tegal.
 * Keyless Open-Meteo endpoints with 5-minute cache & resilient fallback.
 */
export async function fetchKotaTegalEnvironment(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && envCache && now - envCacheTime < CACHE_TTL_MS) {
    return envCache;
  }

  const [wRes, aRes, mRes] = await Promise.allSettled([
    fetch(FORECAST_URL, { signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.json() : null)),
    fetch(AQI_URL, { signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.json() : null)),
    fetch(MARINE_URL, { signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.json() : null)),
  ]);

  const wJson = wRes.status === 'fulfilled' ? wRes.value : null;
  const aJson = aRes.status === 'fulfilled' ? aRes.value : null;
  const mJson = mRes.status === 'fulfilled' ? mRes.value : null;

  const isFallback = !wJson && !aJson && !mJson;

  const curW = wJson?.current || {};
  const hourly = wJson?.hourly || {};
  const nextRainProb = Array.isArray(hourly.precipitation_probability)
    ? Math.max(...hourly.precipitation_probability.slice(0, 6).map((v) => Number(v) || 0))
    : 20;

  const curA = aJson?.current || {};
  const usAqi = curA.us_aqi ?? 48;
  const aqiMeta = getAQICategoryId(usAqi);

  const curM = mJson?.current || {};
  const waveHeight = curM.wave_height ?? 0.35;
  const seaLevel = curM.sea_level_height_msl ?? 0.12;
  const robMeta = getRobStatusFromMarine(waveHeight, seaLevel);

  const data = {
    weather: {
      tempC: Number.isFinite(Number(curW.temperature_2m)) ? Number(curW.temperature_2m) : 30.2,
      humidity: Number.isFinite(Number(curW.relative_humidity_2m)) ? Number(curW.relative_humidity_2m) : 74,
      precipitationMm: Number.isFinite(Number(curW.precipitation)) ? Number(curW.precipitation) : 0,
      weatherCode: curW.weather_code ?? 2,
      conditionLabel: decodeWeatherCodeId(curW.weather_code ?? 2),
      windSpeedKmh: Number.isFinite(Number(curW.wind_speed_10m)) ? Number(curW.wind_speed_10m) : 11,
      windDirDeg: curW.wind_direction_10m ?? 45,
      windCompass: windDirectionCompass(curW.wind_direction_10m ?? 45),
      next6hRainProb: nextRainProb,
    },
    airQuality: {
      usAqi: Number(usAqi),
      euAqi: Number(curA.european_aqi ?? 28),
      pm25: Number(curA.pm2_5 ?? 12.4),
      pm10: Number(curA.pm10 ?? 21.0),
      label: aqiMeta.label,
      color: aqiMeta.color,
    },
    marine: {
      waveHeightM: Number(waveHeight),
      seaLevelM: Number(seaLevel),
      robLabel: robMeta.label,
      robColor: robMeta.color,
    },
    fetchedAt: new Date().toISOString(),
    isFallback,
  };

  envCache = data;
  envCacheTime = now;
  return data;
}

/**
 * Fetch available RainViewer past + nowcast precipitation radar frames.
 */
const JATENG_RADAR_BOUNDS = [
  [-7.75, 108.35],
  [-6.25, 110.75],
];
const GRID_ROWS = 7;
const GRID_COLS = 9;

function precipitationColorRgba(mm) {
  if (mm < 0.05) return [0, 0, 0, 0];
  if (mm < 0.5) {
    const t = (mm - 0.05) / 0.45;
    return [56, 189, 248, Math.round(60 + t * 95)];
  }
  if (mm < 1.8) {
    const t = (mm - 0.5) / 1.3;
    return [
      Math.round(34 + t * (163 - 34)),
      Math.round(197 + t * (230 - 197)),
      Math.round(94 + t * (53 - 94)),
      Math.round(155 + t * 40),
    ];
  }
  if (mm < 4.5) {
    const t = (mm - 1.8) / 2.7;
    return [
      Math.round(250 - t * 11),
      Math.round(204 - t * 115),
      Math.round(21 + t * 15),
      Math.round(195 + t * 25),
    ];
  }
  return [239, 68, 68, 225];
}

function renderPrecipitationCanvasDataUrl(values, rows, cols) {
  const W = 240;
  const H = 150;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(W, H);
  const data = imgData.data;

  const smoothstep = (t) => t * t * (3 - 2 * t);

  for (let py = 0; py < H; py++) {
    const vNorm = py / (H - 1);
    const latFrac = 1 - vNorm; // top pixel (py=0) is north (rows-1)
    const gy = latFrac * (rows - 1);
    const y0 = Math.min(rows - 2, Math.floor(gy));
    const sy = smoothstep(gy - y0);

    const edgeY = Math.min(vNorm / 0.08, (1 - vNorm) / 0.08, 1);

    for (let px = 0; px < W; px++) {
      const uNorm = px / (W - 1);
      const gx = uNorm * (cols - 1);
      const x0 = Math.min(cols - 2, Math.floor(gx));
      const sx = smoothstep(gx - x0);

      const v00 = values[y0 * cols + x0] || 0;
      const v10 = values[y0 * cols + x0 + 1] || 0;
      const v01 = values[(y0 + 1) * cols + x0] || 0;
      const v11 = values[(y0 + 1) * cols + x0 + 1] || 0;

      const top = v00 + (v10 - v00) * sx;
      const bot = v01 + (v11 - v01) * sx;
      const mm = top + (bot - top) * sy;

      const [r, g, b, a] = precipitationColorRgba(mm);
      const edgeX = Math.min(uNorm / 0.08, (1 - uNorm) / 0.08, 1);
      const idx = (py * W + px) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = Math.round(a * edgeX * edgeY);
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

/**
 * Fetch real-time + 5-hour forecast Open-Meteo precipitation grid across Central Java & Kota Tegal.
 */
export async function fetchRainRadarFrames(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && radarCache && now - radarCacheTime < CACHE_TTL_MS) {
    return radarCache;
  }

  const [[south, west], [north, east]] = JATENG_RADAR_BOUNDS;
  const lats = [];
  const lngs = [];
  for (let r = 0; r < GRID_ROWS; r++) {
    const lat = south + (r / (GRID_ROWS - 1)) * (north - south);
    for (let c = 0; c < GRID_COLS; c++) {
      const lng = west + (c / (GRID_COLS - 1)) * (east - west);
      lats.push(lat.toFixed(3));
      lngs.push(lng.toFixed(3));
    }
  }

  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats.join(',')}&longitude=${lngs.join(',')}&hourly=precipitation,precipitation_probability&past_hours=3&forecast_hours=6&timezone=Asia%2FJakarta`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Open-Meteo Grid HTTP ${res.status}`);
  const grid = await res.json();
  if (!Array.isArray(grid) || !grid[0]?.hourly?.time?.length) {
    throw new Error('Data grid curah hujan tidak tersedia.');
  }

  const times = grid[0].hourly.time;
  const nowJakartaHour = new Date()
    .toLocaleString('sv-SE', { timeZone: 'Asia/Jakarta' })
    .replace(' ', 'T')
    .slice(0, 13);
  const nowUtcMs = Date.parse(`${nowJakartaHour}:00:00Z`);

  const frames = times.map((timeStr, tIdx) => {
    const values = grid.map((pt) => Number(pt?.hourly?.precipitation?.[tIdx]) || 0);
    const frameHourKey = String(timeStr).slice(0, 13);
    const hh = frameHourKey.slice(11, 13);
    const frameUtcMs = Date.parse(`${frameHourKey}:00:00Z`);
    const diffH = Number.isFinite(frameUtcMs) && Number.isFinite(nowUtcMs)
      ? Math.round((frameUtcMs - nowUtcMs) / 3600000)
      : 0;

    const isLive = diffH === 0;
    const isForecast = diffH > 0;
    const labelWIB = isLive
      ? `${hh}:00 WIB (LIVE)`
      : isForecast
        ? `${hh}:00 WIB (+${diffH}j)`
        : `${hh}:00 WIB`;

    return {
      time: timeStr,
      isLive,
      isForecast,
      labelWIB,
      bounds: JATENG_RADAR_BOUNDS,
      dataUrl: renderPrecipitationCanvasDataUrl(values, GRID_ROWS, GRID_COLS),
    };
  });

  radarCache = frames;
  radarCacheTime = now;
  return frames;
}

/**
 * Reusable Leaflet precipitation overlay & timeline controller (shared by Map & Thematic views).
 */
export function createRainRadarController(mapInstance, onFrameChange = () => {}) {
  let enabled = false;
  let enableSeq = 0;
  let frames = [];
  let currentIndex = 0;
  let playTimer = null;
  const radarGroup = L.layerGroup();

  function emitState() {
    onFrameChange({
      enabled,
      playing: Boolean(playTimer),
      index: currentIndex,
      total: frames.length,
      frame: frames[currentIndex] || null,
    });
  }

  function clearLayer() {
    radarGroup.clearLayers();
    if (mapInstance && mapInstance.hasLayer(radarGroup)) {
      mapInstance.removeLayer(radarGroup);
    }
  }

  function stopPlay() {
    if (playTimer) {
      clearInterval(playTimer);
      playTimer = null;
      emitState();
    }
  }

  function setFrame(idx) {
    if (!frames.length || !enabled || !mapInstance) return;
    const bounded = Math.max(0, Math.min(frames.length - 1, idx));
    currentIndex = bounded;
    const frame = frames[bounded];

    radarGroup.clearLayers();
    L.imageOverlay(frame.dataUrl, frame.bounds, {
      opacity: 0.72,
      interactive: false,
      zIndex: 420,
    }).addTo(radarGroup);

    if (!mapInstance.hasLayer(radarGroup)) {
      radarGroup.addTo(mapInstance);
    }

    emitState();
  }

  async function setEnabled(nextEnabled) {
    const seq = ++enableSeq;
    enabled = Boolean(nextEnabled);
    if (!enabled) {
      stopPlay();
      clearLayer();
      emitState();
      return false;
    }

    try {
      const loaded = await fetchRainRadarFrames();
      if (seq !== enableSeq || !enabled) {
        clearLayer();
        return false;
      }
      frames = loaded;
      if (!frames.length) throw new Error('Data frame curah hujan kosong.');
      const liveIdx = frames.findIndex((f) => f.isLive);
      setFrame(liveIdx >= 0 ? liveIdx : Math.floor(frames.length / 2));
      return true;
    } catch (err) {
      if (seq === enableSeq) {
        enabled = false;
        clearLayer();
        emitState();
      }
      throw err;
    }
  }

  function togglePlay() {
    if (!enabled || frames.length < 2) return false;
    if (playTimer) {
      stopPlay();
      return false;
    }
    playTimer = setInterval(() => {
      const next = (currentIndex + 1) % frames.length;
      setFrame(next);
    }, 900);
    emitState();
    return true;
  }

  function destroy() {
    enableSeq++;
    stopPlay();
    clearLayer();
    enabled = false;
    frames = [];
  }

  return {
    setEnabled,
    setFrame,
    togglePlay,
    stopPlay,
    destroy,
    isEnabled: () => enabled,
    getFrames: () => frames,
    getCurrentIndex: () => currentIndex,
  };
}
