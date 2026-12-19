import L from 'leaflet';

export const TEGAL_CENTER = [-6.8694, 109.1256];

export const PRESET_ICONS = [
  'mosque', 'temple', 'church', 'hospital', 'stethoscope', 'ambulance', 'pill',
  'heart-pulse', 'school', 'graduation-cap', 'accessibility', 'book-open',
  'microscope', 'archive', 'train-front', 'bus', 'ship', 'anchor', 'fish',
  'parking-circle', 'footprints', 'bike', 'car', 'wrench', 'store',
  'shopping-bag', 'shopping-cart', 'banknote', 'utensils', 'coffee', 'hotel',
  'factory', 'warehouse', 'briefcase', 'landmark', 'building-2', 'shield',
  'scale', 'fire-extinguisher', 'shield-alert', 'flame', 'tent', 'radio',
  'fuel', 'zap', 'dam', 'droplets', 'waves', 'recycle', 'trash-2', 'trees',
  'umbrella', 'trophy', 'dumbbell', 'theater', 'palette', 'flower-2', 'sprout',
  'wheat', 'leaf', 'heart-handshake', 'users', 'home', 'wifi', 'compass',
  'navigation', 'flag', 'star', 'type', 'map-pin'
];

const OBJECT_ICON_RULES = [
  // Worship (highest priority so "Masjid Terminal" / "Masjid RSUI" stay mosque)
  [/masjid|mushola|musholla|surau|ponpes|pesantren/, 'mosque'],
  [/gereja|katedral|kapel|paroki|\bgki\b|\bgkj\b|\bgpdi\b|\bgbi\b|\bgpib\b/, 'church'],
  [/klenteng|kelenteng|vihara|vihāra|wihara|\bpura\b/, 'temple'],
  // Specific Civic & Gov Agencies (before generic health/home/road keywords)
  [/damkar|pemadam|hidran/, 'fire-extinguisher'],
  [/perpustakaan|perpusda|taman baca/, 'book-open'],
  [/rumah singgah|panti|\bppa\b|perlindungan perempuan|dinas sosial|dinsos/, 'heart-handshake'],
  [/kantor kecamatan|kantor kelurahan|dinas kesehatan|dinas lingkungan|dinas perhubungan|uptd pengelolaan|uptd metrologi|bappeda|bapperida|\bmpp\b|mal pelayanan/, 'building-2'],
  [/balaikota lama park/, 'trees'],
  [/balaikota|balai kota|dprd|setda|pemkot|\btugu\b/, 'landmark'],
  // Police, Law & Disaster (before pelabuhan / jalan)
  [/polres|polsek|polisi|satpol|linmas|kodim|koramil|lanal|lapas/, 'shield'],
  [/pengadilan|kejaksaan|\blbh\b|bantuan hukum/, 'scale'],
  [/jalur evakuasi|bpbd|pusdalops|bencana/, 'shield-alert'],
  [/evakuasi|\btes\b|\btea\b|pengungsian|posko/, 'tent'],
  [/\bews\b|peringatan dini|bmkg|meteorologi|stasiun cuaca/, 'radio'],
  // Health
  [/\bpmi\b|palang merah|ambulans|donor darah/, 'ambulance'],
  [/apotek|apotik|farmasi/, 'pill'],
  [/puskesmas|pustu|posyandu|klinik|bp4|\bkpm\b|balai pengobatan|bidan|dokter|praktek|gigi|khitan|fisioterapi|optik/, 'stethoscope'],
  [/rsud|rsu|rsia|\brsi\b|rumah sakit|\brs\b/, 'hospital'],
  [/labkesda|rehabilitasi|napza|karantina/, 'heart-pulse'],
  // Education & Research (before jalan / halte)
  [/riset|laboratorium|penelitian|\brnd\b/, 'microscope'],
  [/universitas|politeknik|poltek|poltekkes|stibisnis|lp3i|\bpktj\b|harkat negeri|institut|insitut|akademi|stikes|stie|unnes|kampus|perguruan tinggi/, 'graduation-cap'],
  [/\bslb\b|sekolah luar biasa/, 'accessibility'],
  [/terminal|halte|\bbus\b|trans jateng/, 'bus'],
  [/\bskb\b|\bsma\b|\bsmk\b|\bsmp\b|\bsdn\b|\bsd\b|\btk\b|\bmi\b|\bmtsn\b|raudhatul|sd\s*it|smp\s*it|sd\s*negeri|\bsd\s+|\bman\b|\bmts\b|madrasah|sekolah|paud/, 'school'],
  // Transport & Maritime
  [/balai yasa|bengkel|depo/, 'wrench'],
  [/stasiun|kereta|\bkai\b|rel kereta/, 'train-front'],
  [/\btpi\b|pelelangan ikan/, 'fish'],
  [/pelabuhan perikanan|\bppp\b|\bppn\b/, 'anchor'],
  [/pelabuhan|dermaga|syahbandar/, 'ship'],
  [/parkiran|parkir/, 'parking-circle'],
  [/\bjpo\b|pejalan kaki|trotoar/, 'footprints'],
  [/sepeda/, 'bike'],
  // Energy & Fuel
  [/spbu|pertamina|pom bensin|\bbbm\b/, 'fuel'],
  [/spklu|\bpln\b|gardu induk|listrik|ebt|surya/, 'zap'],
  [/spbg|lpg|agen gas|gas kota/, 'flame'],
  // Waste, Water & Drainage
  [/tps\s*3r|tps3r|bank sampah|daur ulang/, 'recycle'],
  [/tpst|\btpa\b|\btps\b|sampah|limbah/, 'trash-2'],
  [/rumah pompa|pompa banjir|pintu air|kolam retensi|bendung|embung/, 'dam'],
  [/pdam|tirta bahari|spam|ipal|air minum|reservoir/, 'droplets'],
  // Finance, Commerce, Hospitality & Culinary (before jalan / jalingkut / taman)
  [/\bbank\b|\bbjb\b|maybank|cimb|permata|mega|\bbtn\b|\bbsi\b|\bbca\b|\bbri\b|\bbni\b|mandiri|\bbpr\b|\batm\b|koperasi|pegadaian/, 'banknote'],
  [/hotel|penginapan|inn\b|wisma|guest house|reddoorz|redpartner|urbanview|kotta go|primebiz/, 'hotel'],
  [/warteg|warung tegal|warung makan|kuliner|pujasera|restoran|rumah makan|\bresto\b|soto|bakso|\bmie\b|sate|ayam|bebek|seafood|nasi|padang|martabak|bakery|roti|pecel|kupat/, 'utensils'],
  [/teh poci|kafe|cafe|kedai kopi|roastery|kopi|angkringan|\btea\b/, 'coffee'],
  [/trans studio/, 'compass'],
  [/mall|supermall|plaza|pacific|rita|yogya|toserba/, 'shopping-bag'],
  [/transmart|supermarket|swalayan|minimarket|indomaret|alfamart|alfamidi|mutiara cahaya|\bmart\b/, 'shopping-cart'],
  [/pasar|sentra pangan/, 'store'],
  [/industri|pabrik|galangan/, 'factory'],
  [/gudang|pergudangan|logistik|bulog/, 'warehouse'],
  // Connectivity, Culture, Parks, Tourism, Sports, Cemeteries & Housing
  [/wi-?fi|hotspot|internet/, 'wifi'],
  [/museum|kearsipan|arsip/, 'archive'],
  [/gedung kesenian|taman budaya|gedung serbaguna|gedung wanita|teater/, 'theater'],
  [/dewan kesenian|sanggar|galeri|seni/, 'palette'],
  [/pantai|\bpai\b|alam indah|muarareja indah|batam sari/, 'umbrella'],
  [/taman|alun-alun|\brth\b|hutan|mangrove|konservasi/, 'trees'],
  [/monumen/, 'archive'],
  [/\bgym\b|fitness/, 'dumbbell'],
  [/\bgor\b|stadion|lapangan|olahraga|futsal|badminton|bulutangkis|kolam renang|tenis|voli|basket/, 'trophy'],
  [/\btpu\b|makam|pemakaman|kuburan|kerkhoff/, 'flower-2'],
  [/urban farming|hidroponik|\bkwt\b|kebun/, 'sprout'],
  [/sawah|lahan pangan|pertanian|irigasi/, 'wheat'],
  [/rusunawa|\brusun\b|perumahan|permukiman/, 'home'],
  // Water & Roads
  [/drainase|sungai|\bkali\b|kanal|saluran|\brob\b|waterpark/, 'waves'],
  [/jalan|koridor|pantura|lingkar|jalingkut|jembatan/, 'navigation'],
  // Employment & Generic Gov
  [/\bblk\b|\blpk\b|\blsp\b|pelatihan kerja|kursus|inkubator|umkm|maxim/, 'briefcase'],
  [/kecamatan|kelurahan|kantor/, 'building-2'],
];

function matchIconRules(text) {
  if (!text) return null;
  const norm = text.toLowerCase();
  for (const [pattern, icon] of OBJECT_ICON_RULES) {
    if (pattern.test(norm)) return icon;
  }
  return null;
}

export function inferObjectIcon(obj, category = null) {
  if (!obj) return category?.icon || 'map-pin';
  if (obj.category_id === 'cat-text') return 'type';

  const byName = matchIconRules(obj.name || '');
  if (byName) return byName;

  const combined = [
    obj.name,
    obj.desc_text,
    obj.attributes?.Tipe_OSM,
    obj.attributes?.Jenis,
  ]
    .filter(Boolean)
    .join(' ');
  const byCombined = matchIconRules(combined);
  if (byCombined) return byCombined;

  return category?.icon || 'map-pin';
}

export function resolveObjectIcon(obj, category = null) {
  if (typeof obj?.icon === 'string' && obj.icon.trim()) {
    return obj.icon.trim();
  }
  return inferObjectIcon(obj, category);
}

export const BLOCKED_CATEGORY_TERMS = [
  'anjing', 'babi', 'bangsat', 'bajingan', 'kontol', 'memek', 'ngentot',
  'tolol', 'goblok', 'idiot', 'kafir', 'pribumi', 'cina', 'inlander'
];

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeXML(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function isBase64ImageUrl(url) {
  return /^data:image\//i.test(String(url || '').trim());
}

export function extractGoogleDriveFileId(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return '';
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase();
    if (host === 'drive.google.com' || host === 'docs.google.com') {
      const mPath = u.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,120})/);
      if (mPath) return mPath[1];
      const qId = u.searchParams.get('id');
      if (qId && /^[a-zA-Z0-9_-]{10,120}$/.test(qId)) return qId;
    }
    if (host === 'lh3.googleusercontent.com') {
      const mLh = u.pathname.match(/\/d\/([a-zA-Z0-9_-]{10,120})/);
      if (mLh) return mLh[1];
    }
  } catch {
    return '';
  }
  return '';
}

export function normalizeImageUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || isBase64ImageUrl(trimmed)) return '';
  if (!/^https?:\/\//i.test(trimmed)) return '';
  const driveId = extractGoogleDriveFileId(trimmed);
  if (driveId) {
    return `https://drive.google.com/thumbnail?id=${driveId}&sz=w1000`;
  }
  if (trimmed.length > 500) return '';
  return trimmed;
}

export function safeUrl(url) {
  if (!url) return '';
  const trimmed = String(url).trim();
  if (/^https?:\/\//i.test(trimmed)) return escapeHtml(trimmed);
  return '';
}

export function levenshteinDistance(a, b) {
  a = a.toLowerCase().trim();
  b = b.toLowerCase().trim();
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array(n + 1);
  let curr = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[n];
}

export function containsBlockedTerm(name) {
  const normalized = name.toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
  const words = normalized.split(/\s+/).filter(Boolean);
  return BLOCKED_CATEGORY_TERMS.some((term) => words.includes(term));
}

export function calculateDistance(latlngs) {
  if (!Array.isArray(latlngs) || latlngs.length < 2) return 0;
  let dist = 0;
  for (let i = 0; i < latlngs.length - 1; i++) {
    dist += L.latLng(latlngs[i][0], latlngs[i][1]).distanceTo(L.latLng(latlngs[i + 1][0], latlngs[i + 1][1]));
  }
  return dist;
}

export function calculateArea(latlngs) {
  if (!Array.isArray(latlngs) || latlngs.length < 3) return 0;
  let area = 0;
  const points = latlngs.map((p) => L.latLng(p[0], p[1]));
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    area +=
      ((p2.lng - p1.lng) * Math.PI) / 180 *
      (2 + Math.sin((p1.lat * Math.PI) / 180) + Math.sin((p2.lat * Math.PI) / 180));
  }
  return Math.abs((area * 6378137.0 * 6378137.0) / 2.0);
}

export function pointInPolygon(lat, lng, ring) {
  if (!Array.isArray(ring) || ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const yi = ring[i][0];
    const xi = ring[i][1];
    const yj = ring[j][0];
    const xj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function getObjectCentroid(type, geometry) {
  if (!geometry) return null;
  if (type === 'point' || type === 'circle') {
    return Array.isArray(geometry) && geometry.length >= 2 ? [geometry[0], geometry[1]] : null;
  }
  if (type === 'line' && Array.isArray(geometry) && geometry.length > 0) {
    const mid = geometry[Math.floor(geometry.length / 2)];
    return Array.isArray(mid) ? [mid[0], mid[1]] : null;
  }
  if (type === 'polygon' && Array.isArray(geometry) && geometry.length > 0) {
    let latSum = 0;
    let lngSum = 0;
    geometry.forEach((p) => {
      latSum += p[0];
      lngSum += p[1];
    });
    return [latSum / geometry.length, lngSum / geometry.length];
  }
  return null;
}

export function detectKelurahan(type, geometry, sskData) {
  const centroid = getObjectCentroid(type, geometry);
  if (!centroid || !Array.isArray(sskData)) return null;
  const [lat, lng] = centroid;
  for (const kel of sskData) {
    if (pointInPolygon(lat, lng, kel.geometry)) {
      return {
        kelurahan_id: kel.id,
        kelurahan_name: kel.name,
        kecamatan: kel.kec,
        village_code: kel.code || '',
      };
    }
  }
  return null;
}

// WGS84 -> UTM Zone 49S (EPSG:32749, standard coordinate grid for Central Java / Kota Tegal)
export function latLngToUTM49S(lat, lng) {
  const a = 6378137.0;
  const f = 1 / 298.257223563;
  const k0 = 0.9996;
  const e2 = f * (2 - f);
  const ep2 = e2 / (1 - e2);

  const phi = (lat * Math.PI) / 180;
  const lam = (lng * Math.PI) / 180;
  const lam0 = (111 * Math.PI) / 180; // Central meridian for UTM Zone 49 = 111°E

  const N = a / Math.sqrt(1 - e2 * Math.sin(phi) * Math.sin(phi));
  const T = Math.tan(phi) * Math.tan(phi);
  const C = ep2 * Math.cos(phi) * Math.cos(phi);
  const A = Math.cos(phi) * (lam - lam0);

  const M =
    a *
    ((1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 * e2 * e2) / 256) * phi -
      ((3 * e2) / 8 + (3 * e2 * e2) / 32 + (45 * e2 * e2 * e2) / 1024) * Math.sin(2 * phi) +
      ((15 * e2 * e2) / 256 + (45 * e2 * e2 * e2) / 1024) * Math.sin(4 * phi) -
      ((35 * e2 * e2 * e2) / 3072) * Math.sin(6 * phi));

  const easting =
    500000 +
    k0 *
      N *
      (A +
        ((1 - T + C) * Math.pow(A, 3)) / 6 +
        ((5 - 18 * T + T * T + 72 * C - 58 * ep2) * Math.pow(A, 5)) / 120);

  let northing =
    k0 *
    (M +
      N *
        Math.tan(phi) *
        ((A * A) / 2 +
          ((5 - T + 9 * C + 4 * C * C) * Math.pow(A, 4)) / 24 +
          ((61 - 58 * T + T * T + 600 * C - 330 * ep2) * Math.pow(A, 6)) / 720));

  if (lat < 0) northing += 10000000;

  return {
    easting: Math.round(easting),
    northing: Math.round(northing),
    formatted: `UTM 49S ${Math.round(easting)}E ${Math.round(northing)}N`,
  };
}

export function compressImageToDataURL(file, maxWidth = 960, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca berkas foto.'));
    reader.onload = (evt) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak valid.'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = evt.target.result;
    };
    reader.readAsDataURL(file);
  });
}

export function circleToPolygonCoords(centerLat, centerLng, radiusMeters, pointsCount = 32) {
  const coords = [];
  const earthRadius = 6378137;
  const latRad = (centerLat * Math.PI) / 180;
  const lngRad = (centerLng * Math.PI) / 180;
  const dDivR = radiusMeters / earthRadius;

  for (let i = 0; i < pointsCount; i++) {
    const angle = (i * 2 * Math.PI) / pointsCount;
    const radialLat = Math.asin(
      Math.sin(latRad) * Math.cos(dDivR) + Math.cos(latRad) * Math.sin(dDivR) * Math.cos(angle)
    );
    const radialLng =
      lngRad +
      Math.atan2(
        Math.sin(angle) * Math.sin(dDivR) * Math.cos(latRad),
        Math.cos(dDivR) - Math.sin(latRad) * Math.sin(radialLat)
      );
    coords.push([(radialLng * 180) / Math.PI, (radialLat * 180) / Math.PI]);
  }
  coords.push(coords[0]);
  return [coords];
}

export function getColorByScore(score) {
  if (score >= 3.5) return '#ef4444';
  if (score >= 2.5) return '#eab308';
  if (score >= 1.5) return '#22c55e';
  return '#0ea5e9';
}

export function getRiskLabel(score) {
  if (score >= 3.5) return '4 - Sangat Tinggi';
  if (score >= 2.5) return '3 - Tinggi';
  if (score >= 1.5) return '2 - Rendah';
  return '1 - Sangat Rendah';
}

export function parseCSVLine(line) {
  const cols = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        cols.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
  }
  cols.push(cur);
  return cols.map((c) => c.trim());
}

export function downloadFile(content, filename, contentType) {
  const blob = new Blob([content], { type: contentType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Shortest distance (meters) from a point to a line segment using local equirectangular projection.
 */
export function distancePointToSegmentMeters(lat, lng, aLat, aLng, bLat, bLng) {
  const radLat = (lat * Math.PI) / 180;
  const mPerDegLat = 111320;
  const mPerDegLng = 111320 * Math.cos(radLat);

  const px = (lng - aLng) * mPerDegLng;
  const py = (lat - aLat) * mPerDegLat;
  const bx = (bLng - aLng) * mPerDegLng;
  const by = (bLat - aLat) * mPerDegLat;

  const lenSq = bx * bx + by * by;
  const t = lenSq > 0 ? Math.max(0, Math.min(1, (px * bx + py * by) / lenSq)) : 0;
  const dx = px - t * bx;
  const dy = py - t * by;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Check whether a circle intersects or overlaps a polygon ring.
 */
export function doesCircleIntersectPolygon(centerLat, centerLng, radiusMeters, ring) {
  if (!Array.isArray(ring) || ring.length < 3) return false;
  if (pointInPolygon(centerLat, centerLng, ring)) return true;

  const centerLL = L.latLng(centerLat, centerLng);
  for (let i = 0; i < ring.length; i++) {
    const p1 = ring[i];
    if (centerLL.distanceTo(L.latLng(p1[0], p1[1])) <= radiusMeters) {
      return true;
    }
    const p2 = ring[(i + 1) % ring.length];
    if (distancePointToSegmentMeters(centerLat, centerLng, p1[0], p1[1], p2[0], p2[1]) <= radiusMeters) {
      return true;
    }
  }
  return false;
}

export function formatWIBTime(unixSeconds) {
  if (!Number.isFinite(Number(unixSeconds))) return '--:-- WIB';
  const d = new Date(Number(unixSeconds) * 1000);
  const str = d.toLocaleTimeString('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${str.replace('.', ':')} WIB`;
}

export function decodeWeatherCodeId(code) {
  const c = Number(code);
  if (c === 0) return 'Cerah';
  if (c === 1 || c === 2) return 'Cerah Berawan';
  if (c === 3) return 'Berawan';
  if (c === 45 || c === 48) return 'Kabut';
  if (c >= 51 && c <= 57) return 'Gerimis';
  if (c === 61 || c === 80) return 'Hujan Ringan';
  if (c === 63 || c === 66 || c === 81) return 'Hujan Sedang';
  if (c === 65 || c === 67 || c === 82) return 'Hujan Lebat';
  if (c >= 95) return 'Badai Petir';
  return 'Berawan';
}

export function getAQICategoryId(usAqi) {
  const v = Number(usAqi);
  if (!Number.isFinite(v)) return { label: 'N/A', color: '#94a3b8' };
  if (v <= 50) return { label: 'Baik', color: '#34d399' };
  if (v <= 100) return { label: 'Sedang', color: '#fbbf24' };
  if (v <= 150) return { label: 'Sensitif', color: '#fb923c' };
  if (v <= 200) return { label: 'Tidak Sehat', color: '#f87171' };
  return { label: 'Sangat Tidak Sehat', color: '#e11d48' };
}

export function getRobStatusFromMarine(waveHeight, seaLevel) {
  const w = Number(waveHeight) || 0;
  const s = Number(seaLevel) || 0;
  if (w >= 1.5 || s >= 0.85) return { label: 'Waspada Rob', color: '#f87171' };
  if (w >= 0.9 || s >= 0.55) return { label: 'Siaga Pesisir', color: '#fbbf24' };
  return { label: 'Pesisir Kondusif', color: '#34d399' };
}
