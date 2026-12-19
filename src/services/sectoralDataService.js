import {
  calculateDistance,
  detectKelurahan,
  downloadFile,
  escapeHtml,
  getObjectCentroid,
} from '../utils/helpers.js';
import { parseGoogleMapsOrCoords, searchExternalPlaces } from './placeSearchService.js';

/**
 * Parse delimited text (CSV with comma or semicolon) into { headers, rows }.
 */
function parseCsvText(text) {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  const lines = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '"') {
      if (inQuotes && clean[i + 1] === '"') {
        cur += '""';
        i++;
      } else {
        inQuotes = !inQuotes;
        cur += ch;
      }
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      if (cur.trim().length > 0) lines.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim().length > 0) lines.push(cur);
  if (!lines.length) return { headers: [], rows: [] };

  const headerLine = lines[0];
  let commaCnt = 0;
  let semiCnt = 0;
  let q = false;
  for (const ch of headerLine) {
    if (ch === '"') q = !q;
    else if (!q && ch === ',') commaCnt++;
    else if (!q && ch === ';') semiCnt++;
  }
  const delim = semiCnt > commaCnt ? ';' : ',';

  const splitRow = (line) => {
    const cells = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"') {
          if (line[i + 1] === '"') {
            cell += '"';
            i++;
          } else {
            quoted = false;
          }
        } else {
          cell += ch;
        }
      } else if (ch === '"') {
        quoted = true;
      } else if (ch === delim) {
        cells.push(cell.trim());
        cell = '';
      } else {
        cell += ch;
      }
    }
    cells.push(cell.trim());
    return cells;
  };

  const rawHeaders = splitRow(lines[0]);
  const headers = rawHeaders.map((h, i) => h || `Kolom_${i + 1}`);
  const rows = [];
  for (let r = 1; r < lines.length; r++) {
    const cols = splitRow(lines[r]);
    if (cols.every((c) => c === '')) continue;
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] !== undefined ? cols[idx] : '';
    });
    rows.push(obj);
  }
  return { headers, rows };
}

/**
 * Parse .xlsx, .xls, or .csv file into { headers, rows }.
 * Loads `xlsx` lazily so initial app startup stays lightweight.
 */
export async function parseTabularFile(file) {
  if (!file) throw new Error('Berkas tidak ditemukan.');
  const ext = (file.name.split('.').pop() || '').toLowerCase();

  if (ext === 'csv' || ext === 'txt') {
    const text = await file.text();
    return parseCsvText(text);
  }

  if (ext === 'xlsx' || ext === 'xls') {
    const XLSX = await import('xlsx');
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const firstSheetName = wb.SheetNames[0];
    if (!firstSheetName) return { headers: [], rows: [] };
    const sheet = wb.Sheets[firstSheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
    if (!rows.length) return { headers: [], rows: [] };
    const headerSet = new Set();
    rows.forEach((r) => Object.keys(r).forEach((k) => headerSet.add(String(k))));
    return { headers: [...headerSet], rows };
  }

  throw new Error('Format file harus .xlsx, .xls, atau .csv');
}

const IMPORT_CATEGORY_RULES = [
  [/masjid|mushola|musholla|gereja|klenteng|kelenteng|vihara|wihara|\bpura\b|ponpes|pesantren|mosque|church|temple|place of worship|shrine/, 'cat-ibadah'],
  [/damkar|pemadam|bpbd|posko|evakuasi|bencana|bmkg|fire station/, 'cat-kebencanaan'],
  [/polres|polsek|polisi|kejaksaan|pengadilan|kodim|koramil|lanal|lapas|satpol|police|courthouse|prison/, 'cat-hukum-keamanan'],
  [/rumah sakit|\brsud\b|\brsu\b|\brsi\b|rsia|puskesmas|pustu|klinik|apotek|apotik|bidan|dokter|farmasi|faskes|\bpmi\b|hospital|clinic|pharmacy|medical|doctor|dentist|health/, 'cat-kesehatan'],
  [/sekolah|\bsd\b|\bsdn\b|\bsmp\b|\bsma\b|\bsmk\b|\bman\b|\bmts|\bmi\b|\bslb\b|paud|madrasah|universitas|politeknik|poltek|kampus|institut|akademi|stikes|bimbel|kursus|school|university|college|kindergarten|education/, 'cat-pendidikan'],
  [/perpustakaan|perpusda|museum|riset|laboratorium|taman baca|library|research/, 'cat-perpustakaan'],
  [/\bbank\b|\bbpr\b|\bbca\b|\bbri\b|\bbni\b|mandiri|\bbtn\b|\bbsi\b|koperasi|pegadaian|\batm\b|banknote|credit union|finance/, 'cat-keuangan'],
  [/balai kota|balaikota|kantor kelurahan|kantor kecamatan|dinas |bapperida|bappeda|dprd|pemkot|mal pelayanan|government|city hall|local government|district office|post office/, 'cat-pemerintahan'],
  [/spbu|pertamina|pom bensin|pln|gardu|spklu|lpg|agen gas|gas station|electric/, 'cat-energi-bbm'],
  [/stasiun|terminal|halte|pelabuhan|dermaga|parkir|train station|bus station|transit|ferry/, 'cat-transportasi'],
  [/tps\s*3r|tpst|\btpa\b|\btps\b|bank sampah|limbah|recycling|waste/, 'cat-persampahan'],
  [/\btpu\b|makam|pemakaman|kuburan|cemetery|funeral/, 'cat-pemakaman'],
  [/panti|rumah singgah|dinas sosial|dinsos|lpk|blk|tenaga kerja|social services/, 'cat-sosial'],
  [/gor\b|stadion|lapangan|futsal|badminton|kolam renang|gym|fitness|kesenian|budaya|sanggar|teater|sports|stadium|theater|art gallery/, 'cat-olahraga-budaya'],
  [/pantai|wisata|alun-alun|alam indah|muarareja indah|waterpark|kolam renang wisata|tourist attraction|beach|recreation/, 'cat-publik'],
  [/taman|rth|hutan|mangrove|konservasi|park\b|garden/, 'cat-rth'],
  [/sawah|pertanian|urban farming|hidroponik|irigasi|farm|agriculture/, 'cat-sawah'],
  [/drainase|pompa banjir|polder|pintu air|pdam|spam|ipal|bendung|jembatan|sungai|water utility/, 'cat-infrastruktur'],
  [/pasar|mall|plaza|supermarket|swalayan|minimarket|indomaret|alfamart|alfamidi|toko|warung|warteg|restoran|rumah makan|kafe|cafe|kopi|hotel|penginapan|wisma|kuliner|bakery|roti|umkm|market|store|shop|restaurant|coffee|bakery|hotel|lodging|shopping/, 'cat-ekonomi'],
];

/**
 * Infer SINERGIS Tegal category ID from place name, scraped Google Maps category, and description.
 */
export function inferCategoryIdForImportedRow(name = '', rawCategoryText = '', descText = '') {
  const haystack = `${rawCategoryText || ''} ${name || ''} ${descText || ''}`.toLowerCase();
  for (const [pattern, catId] of IMPORT_CATEGORY_RULES) {
    if (pattern.test(haystack)) return catId;
  }
  return 'cat-fasum';
}

function normHeader(h) {
  return String(h || '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectColumnMapping(headers, sampleRows = []) {
  const findCol = (patterns, exclude = []) => {
    for (const h of headers) {
      if (exclude.includes(h)) continue;
      const n = normHeader(h);
      if (patterns.some((p) => p.test(n))) return h;
    }
    return '';
  };

  const nameCol = findCol([
    /\bnama\b/,
    /\bname\b/,
    /\btitle\b/,
    /\bplace\s*name\b/,
    /\bbusiness\s*name\b/,
    /\bstore\s*name\b/,
    /\bqbf1pd\b/,
    /\bsekolah\b/,
    /\bfaskes\b/,
    /\bfasilitas\b/,
    /\bobjek\b/,
    /\blokasi\b/,
    /\btempat\b/,
    /\binstansi\b/,
    /\bjudul\b/,
  ]) || headers[0] || '';

  const latCol = findCol([/\blat\b/, /\blatitude\b/, /\blintang\b/], [nameCol]);
  const lngCol = findCol([/\blng\b/, /\blon\b/, /\blong\b/, /\blongitude\b/, /\bbujur\b/], [nameCol, latCol]);
  let gmapsCol = findCol(
    [
      /google\s*maps/,
      /\bgmaps\b/,
      /\bplace\s*url\b/,
      /\bmaps?\s*url\b/,
      /\bgoogle\s*url\b/,
      /link\s*(maps|lokasi|peta)/,
      /\bhref\b/,
      /\blink\b/,
      /\bhfpxzc\b/,
      /\bkoordinat\b/,
      /\burl\b/,
    ],
    [nameCol, latCol, lngCol]
  );

  const previewSlice = Array.isArray(sampleRows) ? sampleRows.slice(0, 6) : [];
  const mapsUrlRx = /google\.[^/]+\/maps|maps\.google|!3d-?\d+\.\d+[^!]*!4d-?\d+\.\d+/i;
  if (!gmapsCol && previewSlice.length > 0) {
    for (const h of headers) {
      if ([nameCol, latCol, lngCol].includes(h)) continue;
      if (previewSlice.some((row) => mapsUrlRx.test(String(row?.[h] || '')))) {
        gmapsCol = h;
        break;
      }
    }
  }

  const addressCol = findCol(
    [/\balamat\b/, /\bfull\s*address\b/, /\baddress\b/, /\bstreet\b/, /\bvicinity\b/, /\bjalan\b/, /\bjl\b/],
    [nameCol, latCol, lngCol, gmapsCol]
  );
  const catCol = findCol(
    [/\bkategori\b/, /\bcategory\b/, /\bsubtypes?\b/, /\btype\b/, /\bjenis\b/, /\bsektor\b/],
    [nameCol, latCol, lngCol, gmapsCol, addressCol]
  );
  const descCol = findCol(
    [/\bketerangan\b/, /\bdeskripsi\b/, /\bdesc\b/, /\bcatatan\b/, /\bnotes\b/],
    [nameCol, latCol, lngCol, gmapsCol, addressCol, catCol]
  ) || addressCol;
  const kelCol = findCol(
    [/\bkelurahan\b/, /\bdesa\b/, /\bkel\b/, /\bwilayah\b/],
    [nameCol, latCol, lngCol, gmapsCol, descCol, addressCol, catCol]
  );

  const hasMapsUrlInSample =
    Boolean(gmapsCol) && previewSlice.some((row) => mapsUrlRx.test(String(row?.[gmapsCol] || '')));
  const hasScraperHeader = headers.some((h) =>
    /^(title|href|place[_\s]?url|gmaps|hfpxzc|qbf1pd|rating|reviews|subtypes?)$/i.test(String(h || '').trim())
  );
  const isMapsScraperFormat = hasMapsUrlInSample || (hasScraperHeader && Boolean(catCol || gmapsCol));

  return { nameCol, latCol, lngCol, gmapsCol, descCol, addressCol, kelCol, catCol, isMapsScraperFormat };
}

function parseCoordNumber(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  const s = String(raw || '').trim().replace(',', '.');
  if (!s) return NaN;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : NaN;
}

function normalizeKelName(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/^(KEL\.?|KELURAHAN|DESA)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildPointImportPreview(rows, mapping, categoryId, existingObjects, sskData) {
  const reserved = new Set(
    [
      mapping.nameCol,
      mapping.latCol,
      mapping.lngCol,
      mapping.gmapsCol,
      mapping.descCol,
      mapping.addressCol,
      mapping.kelCol,
    ].filter(Boolean)
  );
  const attrCols = Object.keys(rows[0] || {}).filter((h) => !reserved.has(h) && !normHeader(h).startsWith('empty'));

  const kelByName = new Map(
    (sskData || []).map((k) => [normalizeKelName(k.name), k])
  );
  const seenNamesInBatch = new Set();
  const seenPointsInBatch = [];

  return rows.map((row, idx) => {
    let name = String(row[mapping.nameCol] || '').trim();
    const addressText = mapping.addressCol ? String(row[mapping.addressCol] || '').trim() : '';
    const kelHintText = mapping.kelCol ? String(row[mapping.kelCol] || '').trim() : '';
    const rawCatText = mapping.catCol ? String(row[mapping.catCol] || '').trim() : '';
    let lat = mapping.latCol ? parseCoordNumber(row[mapping.latCol]) : NaN;
    let lng = mapping.lngCol ? parseCoordNumber(row[mapping.lngCol]) : NaN;
    let estimatedCoord = false;
    let needsGeocode = false;
    let parsedGmaps = null;

    if ((!Number.isFinite(lat) || !Number.isFinite(lng)) && mapping.gmapsCol) {
      parsedGmaps = parseGoogleMapsOrCoords(String(row[mapping.gmapsCol] || ''));
      if (parsedGmaps) {
        lat = parsedGmaps.lat;
        lng = parsedGmaps.lng;
      }
    }

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      for (const val of Object.values(row || {})) {
        const s = String(val || '');
        if (/google\.[^/]+\/maps|maps\.google|!3d-?\d+\.\d+/i.test(s)) {
          parsedGmaps = parseGoogleMapsOrCoords(s);
          if (parsedGmaps) {
            lat = parsedGmaps.lat;
            lng = parsedGmaps.lng;
            break;
          }
        }
      }
    }

    if (!name && parsedGmaps?.name && parsedGmaps.name !== 'Lokasi Google Maps') {
      name = parsedGmaps.name;
    }

    if ((!Number.isFinite(lat) || !Number.isFinite(lng)) && mapping.kelCol) {
      const matchedKel = kelByName.get(normalizeKelName(row[mapping.kelCol]));
      if (matchedKel) {
        const centroid = getObjectCentroid('polygon', matchedKel.geometry);
        if (centroid) {
          lat = centroid[0];
          lng = centroid[1];
          estimatedCoord = true;
          needsGeocode = true;
        }
      }
    }

    const validCoords =
      Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;

    const attributes = {};
    attrCols.forEach((col) => {
      const rawVal = row[col];
      if (rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== '') {
        const strVal = String(rawVal).trim();
        const numCheck = Number(strVal.replace(',', '.'));
        attributes[col] = /^-?\d+([.,]\d+)?$/.test(strVal) && Number.isFinite(numCheck) ? numCheck : strVal;
      }
    });

    const explicitDesc = mapping.descCol ? String(row[mapping.descCol] || '').trim() : '';
    const desc_text =
      (explicitDesc && explicitDesc !== addressText
        ? explicitDesc
        : [rawCatText, addressText || explicitDesc].filter(Boolean).join(' · ')) ||
      Object.entries(attributes)
        .slice(0, 3)
        .map(([k, v]) => `${k}: ${v}`)
        .join(' · ') ||
      'Impor Data Sektoral';

    const resolvedCategoryId =
      categoryId === 'auto'
        ? inferCategoryIdForImportedRow(name, rawCatText, `${addressText} ${desc_text}`)
        : categoryId;

    if (!name || !validCoords) {
      const canGeocode = Boolean(name && !validCoords);
      return {
        rowIdx: idx + 1,
        name: name || `Baris ${idx + 1}`,
        lat: null,
        lng: null,
        addressText,
        kelHintText,
        rawCatText,
        desc_text,
        attributes,
        category_id: resolvedCategoryId,
        kelurahan_name: kelHintText || '-',
        kecamatan: '-',
        status: canGeocode ? 'needs_geocode' : 'invalid',
        reason: !name ? 'Nama kosong' : 'Perlu Auto-Lacak Koordinat',
        estimatedCoord: false,
        needsGeocode: canGeocode,
        geocodeSource: '',
        checked: false,
      };
    }

    const det = detectKelurahan('point', [lat, lng], sskData);
    const normName = name.toLowerCase();
    const dupExisting = (existingObjects || []).some((o) => {
      if ((o.name || '').toLowerCase() === normName) return true;
      if (o.type === 'point' && Array.isArray(o.geometry)) {
        return calculateDistance([o.geometry, [lat, lng]]) <= 25;
      }
      return false;
    });
    const dupBatch =
      seenNamesInBatch.has(normName) ||
      seenPointsInBatch.some((pt) => calculateDistance([pt, [lat, lng]]) <= 25);
    const duplicate = dupExisting || dupBatch;
    if (!duplicate) {
      seenNamesInBatch.add(normName);
      seenPointsInBatch.push([lat, lng]);
    }

    const status = duplicate ? 'duplicate' : det ? 'valid' : 'outside';
    return {
      rowIdx: idx + 1,
      name,
      lat,
      lng,
      addressText,
      kelHintText,
      rawCatText,
      desc_text,
      attributes,
      category_id: resolvedCategoryId,
      kelurahan_name: det ? det.kelurahan_name : 'Luar Batas Kota Tegal',
      kecamatan: det ? det.kecamatan : '-',
      status,
      reason: duplicate ? (dupBatch ? 'Duplikat di dalam file' : 'Sudah ada di peta') : estimatedCoord ? 'Koordinat pusat kelurahan (bisa dilacak)' : '',
      estimatedCoord,
      needsGeocode,
      geocodeSource: '',
      checked: status === 'valid' || status === 'outside',
    };
  });
}

/**
 * Batch geocodes preview rows missing exact coordinates via Photon + Nominatim (bounded to Kota Tegal),
 * falling back to matched kelurahan centroid if OSM returns no exact hit.
 */
export async function batchGeocodePreviewRows(previewRows, sskData, existingObjects, onProgress = null) {
  const targets = previewRows.filter((r) => r.needsGeocode || r.status === 'needs_geocode' || r.estimatedCoord);
  const kelByName = new Map((sskData || []).map((k) => [normalizeKelName(k.name), k]));
  let found = 0;
  let fallback = 0;
  let failed = 0;

  for (let i = 0; i < targets.length; i++) {
    const r = targets[i];
    if (onProgress) {
      onProgress({ current: i + 1, total: targets.length, found, fallback, failed, currentName: r.name });
    }

    const queries = [
      [r.name, r.addressText, 'Tegal'].filter(Boolean).join(' '),
      `${r.name} Tegal`,
      r.addressText ? `${r.addressText} Kota Tegal` : '',
    ].filter((q, idx, arr) => q && arr.indexOf(q) === idx);

    let hit = null;
    for (const q of queries) {
      const res = await searchExternalPlaces(q).catch(() => []);
      if (res && res.length > 0) {
        hit = res[0];
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }

    if (hit) {
      r.lat = Number(hit.lat);
      r.lng = Number(hit.lng);
      r.estimatedCoord = false;
      r.needsGeocode = false;
      r.geocodeSource = 'osm_auto';
      r.attributes = { ...(r.attributes || {}), Sumber_Koordinat: 'Auto-Lacak OSM' };
      const det = detectKelurahan('point', [r.lat, r.lng], sskData);
      const duplicate = (existingObjects || []).some((o) => {
        if (o.name.toLowerCase() === r.name.toLowerCase()) return true;
        if (o.type === 'point' && Array.isArray(o.geometry)) {
          return calculateDistance([o.geometry, [r.lat, r.lng]]) <= 30;
        }
        return false;
      });
      r.kelurahan_name = det ? det.kelurahan_name : 'Luar Batas Kota Tegal';
      r.kecamatan = det ? det.kecamatan : '-';
      r.status = duplicate ? 'duplicate' : det ? 'valid' : 'outside';
      r.reason = duplicate ? 'Sudah ada di peta' : 'Auto-Lacak OSM';
      r.checked = r.status === 'valid' || r.status === 'outside';
      found++;
    } else if (r.kelHintText && kelByName.has(normalizeKelName(r.kelHintText))) {
      const matchedKel = kelByName.get(normalizeKelName(r.kelHintText));
      const centroid = getObjectCentroid('polygon', matchedKel.geometry);
      if (centroid) {
        r.lat = centroid[0];
        r.lng = centroid[1];
        r.estimatedCoord = true;
        r.needsGeocode = false;
        r.geocodeSource = 'kelurahan_centroid';
        r.attributes = { ...(r.attributes || {}), Sumber_Koordinat: 'Estimasi Pusat Kelurahan' };
        r.kelurahan_name = matchedKel.name;
        r.kecamatan = matchedKel.kec;
        r.status = 'valid';
        r.reason = 'Estimasi pusat kelurahan';
        r.checked = true;
        fallback++;
      } else {
        failed++;
      }
    } else if (r.estimatedCoord && Number.isFinite(r.lat)) {
      r.needsGeocode = false;
      fallback++;
    } else {
      r.status = 'invalid';
      r.reason = 'Koordinat tidak ditemukan di OSM';
      r.checked = false;
      failed++;
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  return { total: targets.length, found, fallback, failed };
}

export function buildKelurahanAggregatePreview(rows, kelCol, numericCols, sskData) {
  const kelByName = new Map(
    (sskData || []).map((k) => [normalizeKelName(k.name), k])
  );

  const matched = [];
  rows.forEach((row, idx) => {
    const rawKel = row[kelCol];
    const norm = normalizeKelName(rawKel);
    const kel =
      kelByName.get(norm) ||
      (sskData || []).find((k) => norm && (normalizeKelName(k.name).includes(norm) || norm.includes(normalizeKelName(k.name))));

    if (!kel) {
      matched.push({ rowIdx: idx + 1, rawName: String(rawKel || ''), kel: null, values: {}, matched: false });
      return;
    }

    const values = {};
    numericCols.forEach((col) => {
      const n = parseCoordNumber(row[col]);
      values[col] = Number.isFinite(n) ? n : 0;
    });
    matched.push({ rowIdx: idx + 1, rawName: String(rawKel || ''), kel, values, matched: true });
  });

  const indicators = numericCols.map((col, idx) => ({
    key: `ind_imp_${Date.now()}_${idx}`,
    name: col,
    weight: Math.max(1, Math.round(100 / Math.max(1, numericCols.length))),
  }));

  const scoresByKelId = {};
  (sskData || []).forEach((k) => {
    scoresByKelId[k.id] = {};
    indicators.forEach((ind) => {
      scoresByKelId[k.id][ind.key] = 1;
    });
  });

  numericCols.forEach((col, cIdx) => {
    const vals = matched.filter((m) => m.matched).map((m) => m.values[col] || 0);
    const min = vals.length ? Math.min(...vals) : 0;
    const max = vals.length ? Math.max(...vals) : 1;
    const span = max > min ? max - min : 1;
    const indKey = indicators[cIdx].key;

    matched
      .filter((m) => m.matched)
      .forEach((m) => {
        const v = m.values[col] || 0;
        const score = max === min ? (v > 0 ? 3 : 1) : 1 + Math.round(((v - min) / span) * 3);
        scoresByKelId[m.kel.id][indKey] = Math.max(1, Math.min(4, score));
      });
  });

  return { matched, indicators, scoresByKelId };
}

export async function downloadSectoralTemplate(templateKey, format = 'xlsx', sskData = []) {
  const templates = {
    sekolah: {
      filename: 'template_data_sekolah_sinergi',
      sheet: 'Data Sekolah',
      rows: [
        {
          Nama_Sekolah: 'SMA Negeri 4 Tegal',
          Jenjang: 'SMA',
          Status: 'Negeri',
          NPSN: '20329844',
          Jumlah_Siswa: 940,
          Jumlah_Guru: 54,
          Kondisi: 'Baik',
          Latitude: -6.8669,
          Longitude: 109.1468,
          Keterangan: 'Jl. Dr. Sutomo, Kel. Panggung, Kec. Tegal Timur',
        },
        {
          Nama_Sekolah: 'SMK Negeri 2 Tegal',
          Jenjang: 'SMK',
          Status: 'Negeri',
          NPSN: '20329858',
          Jumlah_Siswa: 1210,
          Jumlah_Guru: 68,
          Kondisi: 'Baik',
          Latitude: -6.8691,
          Longitude: 109.1422,
          Keterangan: 'Jl. Wisanggeni, Kel. Kejambon, Kec. Tegal Timur',
        },
      ],
    },
    kesehatan: {
      filename: 'template_faskes_sinergi',
      sheet: 'Fasilitas Kesehatan',
      rows: [
        {
          Nama_Faskes: 'Puskesmas Tegal Barat',
          Jenis: 'Puskesmas',
          Kepemilikan: 'Pemkot Tegal',
          Tenaga_Medis: 38,
          Tempat_Tidur: 12,
          Akreditasi: 'Paripurna',
          Latitude: -6.8665,
          Longitude: 109.1248,
          Keterangan: 'Jl. Hang Tuah, Kel. Tegalsari, Kec. Tegal Barat',
        },
      ],
    },
    umum: {
      filename: 'template_aset_umum_sinergi',
      sheet: 'Data Objek',
      rows: [
        {
          Nama_Objek: 'Contoh Lokasi Aset',
          Sub_Kategori: 'Fasilitas Publik',
          Penanggung_Jawab: 'Dinas Terkait',
          Kapasitas: 100,
          Kondisi: 'Baik',
          Latitude: -6.8675,
          Longitude: 109.1376,
          Keterangan: 'Contoh keterangan lokasi Kota Tegal',
        },
      ],
    },
    rekap_kelurahan: {
      filename: 'template_rekap_27_kelurahan_tegal',
      sheet: 'Rekap 27 Kelurahan',
      rows: (sskData || []).map((k, i) => ({
        Kecamatan: k.kec,
        Kelurahan: k.name,
        Jumlah_Unit: (i % 5) + 1,
        Prioritas_Kebutuhan: (i % 4) + 1,
        Keterangan: 'Isi angka agregat per kelurahan',
      })),
    },
  };

  const tpl = templates[templateKey] || templates.umum;
  if (format === 'csv') {
    const headers = Object.keys(tpl.rows[0] || {});
    let csv = headers.join(',') + '\n';
    tpl.rows.forEach((r) => {
      csv += headers.map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(',') + '\n';
    });
    downloadFile(csv, `${tpl.filename}.csv`, 'text/csv;charset=utf-8');
    return;
  }

  const XLSX = await import('xlsx');
  const ws = XLSX.utils.json_to_sheet(tpl.rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, tpl.sheet.slice(0, 31));
  XLSX.writeFile(wb, `${tpl.filename}.xlsx`);
}

export function computeSectoralSummary(rawObjects, sskData) {
  const objects = Array.isArray(rawObjects) ? rawObjects : [];
  const attrKeySet = new Set();
  objects.forEach((o) => {
    if (o.attributes && typeof o.attributes === 'object') {
      Object.keys(o.attributes).forEach((k) => {
        if (k) attrKeySet.add(k);
      });
    }
  });
  const attributeKeys = [...attrKeySet];

  const numericTotals = {};
  attributeKeys.forEach((key) => {
    let numCount = 0;
    let nonEmpty = 0;
    let sum = 0;
    objects.forEach((o) => {
      const v = o.attributes?.[key];
      if (v === undefined || v === null || String(v).trim() === '') return;
      nonEmpty++;
      const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
      if (Number.isFinite(n)) {
        numCount++;
        sum += n;
      }
    });
    if (nonEmpty > 0 && numCount / nonEmpty >= 0.6) {
      numericTotals[key] = sum;
    }
  });

  const kecList = ['TEGAL BARAT', 'TEGAL TIMUR', 'TEGAL SELATAN', 'MARGADANA'];
  const byKecamatan = {};
  kecList.forEach((k) => (byKecamatan[k] = 0));
  byKecamatan['LAINNYA'] = 0;

  let verifiedCount = 0;
  let pendingCount = 0;

  objects.forEach((o) => {
    if ((o.verification_status || 'verified') === 'verified') verifiedCount++;
    else if (o.verification_status === 'pending') pendingCount++;

    const kec = (o.kecamatan || '').toUpperCase().trim();
    if (kecList.includes(kec)) byKecamatan[kec]++;
    else byKecamatan['LAINNYA']++;
  });

  const byKelurahan = (sskData || []).map((kel) => {
    const items = objects.filter(
      (o) => o.kelurahan_id === kel.id || (o.kelurahan_name || '').toUpperCase() === kel.name.toUpperCase()
    );
    const numericSums = {};
    Object.keys(numericTotals).forEach((nk) => {
      numericSums[nk] = items.reduce((acc, it) => {
        const n = Number(String(it.attributes?.[nk] ?? '').replace(',', '.'));
        return acc + (Number.isFinite(n) ? n : 0);
      }, 0);
    });
    return {
      id: kel.id,
      name: kel.name,
      kec: kel.kec,
      code: kel.code || '',
      count: items.length,
      verified: items.filter((i) => (i.verification_status || 'verified') === 'verified').length,
      isBlankSpot: items.length === 0,
      numericSums,
    };
  });

  const blankSpotCount = byKelurahan.filter((k) => k.isBlankSpot).length;

  return {
    totalCount: objects.length,
    verifiedCount,
    pendingCount,
    attributeKeys,
    numericTotals,
    byKecamatan,
    byKelurahan,
    blankSpotCount,
    coveredKelCount: byKelurahan.length - blankSpotCount,
  };
}

export async function exportSectoralXlsx(categoryName, objects, summary, filename) {
  const XLSX = await import('xlsx');
  const numericKeys = Object.keys(summary.numericTotals || {});

  const rekapRows = summary.byKelurahan.map((k, idx) => {
    const row = {
      No: idx + 1,
      Kode_Wilayah: k.code || k.id,
      Kecamatan: k.kec,
      Kelurahan: k.name,
      Jumlah_Objek: k.count,
      Terverifikasi: k.verified,
      Status_Cakupan: k.isBlankSpot ? 'Blank Spot (0 Unit)' : 'Tercakup',
    };
    numericKeys.forEach((nk) => {
      row[`Total_${nk}`] = k.numericSums[nk] ?? 0;
    });
    return row;
  });

  const detailRows = objects.map((o, idx) => {
    const centroid = getObjectCentroid(o.type, o.geometry);
    const row = {
      No: idx + 1,
      Nama: o.name,
      Tipe_Geometri: o.type.toUpperCase(),
      Kecamatan: o.kecamatan || '-',
      Kelurahan: o.kelurahan_name || '-',
      Status_Verifikasi: o.verification_status || 'verified',
      Latitude: centroid ? Number(centroid[0].toFixed(6)) : '',
      Longitude: centroid ? Number(centroid[1].toFixed(6)) : '',
    };
    (summary.attributeKeys || []).forEach((ak) => {
      row[ak] = o.attributes?.[ak] ?? '';
    });
    row.Keterangan = o.desc_text || '';
    return row;
  });

  const wb = XLSX.utils.book_new();
  const wsRekap = XLSX.utils.json_to_sheet(rekapRows);
  const wsDetail = XLSX.utils.json_to_sheet(
    detailRows.length ? detailRows : [{ Info: `Belum ada objek untuk kategori ${categoryName}` }]
  );
  XLSX.utils.book_append_sheet(wb, wsRekap, 'Rekap 27 Kelurahan');
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Daftar Rincian');
  XLSX.writeFile(wb, `${filename}.xlsx`);
}

export function exportSectoralCsv(objects, attributeKeys, filename) {
  const headers = [
    'No',
    'Nama',
    'Tipe',
    'Kecamatan',
    'Kelurahan',
    'Status',
    'Latitude',
    'Longitude',
    ...attributeKeys,
    'Keterangan',
  ];
  let csv = headers.map((h) => `"${String(h).replace(/"/g, '""')}"`).join(',') + '\n';
  objects.forEach((o, idx) => {
    const centroid = getObjectCentroid(o.type, o.geometry);
    const row = [
      idx + 1,
      o.name,
      o.type.toUpperCase(),
      o.kecamatan || '-',
      o.kelurahan_name || '-',
      o.verification_status || 'verified',
      centroid ? centroid[0].toFixed(6) : '',
      centroid ? centroid[1].toFixed(6) : '',
      ...attributeKeys.map((k) => o.attributes?.[k] ?? ''),
      o.desc_text || '',
    ];
    csv += row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',') + '\n';
  });
  downloadFile(csv, `${filename}.csv`, 'text/csv;charset=utf-8');
}

export function exportSectoralGeoJSON(objects, filename) {
  const features = objects.map((o) => {
    const centroid = getObjectCentroid(o.type, o.geometry);
    const geometry =
      o.type === 'point' || o.type === 'circle'
        ? { type: 'Point', coordinates: [o.geometry[1], o.geometry[0]] }
        : o.type === 'line'
          ? { type: 'LineString', coordinates: o.geometry.map((p) => [p[1], p[0]]) }
          : {
              type: 'Polygon',
              coordinates: [[...o.geometry.map((p) => [p[1], p[0]]), [o.geometry[0][1], o.geometry[0][0]]]],
            };
    return {
      type: 'Feature',
      geometry,
      properties: {
        id: o.id,
        name: o.name,
        type: o.type,
        kecamatan: o.kecamatan || '',
        kelurahan: o.kelurahan_name || '',
        status: o.verification_status || 'verified',
        ...(o.attributes || {}),
        keterangan: o.desc_text || '',
        centroid_lat: centroid ? centroid[0] : null,
        centroid_lng: centroid ? centroid[1] : null,
      },
    };
  });
  downloadFile(JSON.stringify({ type: 'FeatureCollection', features }, null, 2), `${filename}.geojson`, 'application/json');
}

export function buildSectoralPrintHtml(categoryName, objects, summary) {
  const attrCols = (summary.attributeKeys || []).slice(0, 5);
  const numericEntries = Object.entries(summary.numericTotals || {}).slice(0, 4);

  const detailRowsHtml = objects
    .map(
      (o, idx) => `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td><strong>${escapeHtml(o.name)}</strong></td>
        <td>${escapeHtml(o.kelurahan_name || '-')}</td>
        <td>${escapeHtml(o.kecamatan || '-')}</td>
        ${attrCols.map((k) => `<td>${escapeHtml(String(o.attributes?.[k] ?? '-'))}</td>`).join('')}
        <td>${escapeHtml(o.desc_text || '-')}</td>
      </tr>
    `
    )
    .join('');

  return `
    <div style="font-family:Arial,sans-serif;color:#0f172a;">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:10px;">
        <div>
          <div style="font-size:14px;font-weight:900;">PEMERINTAH KOTA TEGAL · BAPPERIDA</div>
          <div style="font-size:11px;font-weight:700;">LAPORAN REKAP DATA SEKTORAL: ${escapeHtml(categoryName.toUpperCase())}</div>
        </div>
        <div style="text-align:right;font-size:10px;">
          <div>Total Unit: <strong>${summary.totalCount}</strong> (${summary.verifiedCount} Terverifikasi)</div>
          <div>Kelurahan Tercakup: <strong>${summary.coveredKelCount}/27</strong> · Blank Spot: <strong>${summary.blankSpotCount}</strong></div>
          <div>Dicetak: ${new Date().toLocaleDateString('id-ID')}</div>
        </div>
      </div>

      ${numericEntries.length
        ? `<div style="display:flex;gap:12px;margin-bottom:10px;font-size:10px;background:#f1f5f9;padding:6px 10px;border-radius:4px;">
            ${numericEntries.map(([k, sum]) => `<div><strong>${escapeHtml(k)}:</strong> ${sum.toLocaleString('id-ID')}</div>`).join('')}
           </div>`
        : ''}

      <table style="width:100%;border-collapse:collapse;font-size:9.5px;">
        <thead>
          <tr style="background:#e2e8f0;">
            <th style="border:1px solid #94a3b8;padding:4px;">No</th>
            <th style="border:1px solid #94a3b8;padding:4px;text-align:left;">Nama</th>
            <th style="border:1px solid #94a3b8;padding:4px;text-align:left;">Kelurahan</th>
            <th style="border:1px solid #94a3b8;padding:4px;text-align:left;">Kecamatan</th>
            ${attrCols.map((k) => `<th style="border:1px solid #94a3b8;padding:4px;text-align:left;">${escapeHtml(k)}</th>`).join('')}
            <th style="border:1px solid #94a3b8;padding:4px;text-align:left;">Keterangan</th>
          </tr>
        </thead>
        <tbody>
          ${detailRowsHtml || '<tr><td colspan="10" style="padding:10px;text-align:center;">Tidak ada data</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}
