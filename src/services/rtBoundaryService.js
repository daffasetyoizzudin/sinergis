let cachedRtDataset = null;
let pendingLoadPromise = null;

export const NUMERIC_RAMP = ['#0ea5e9', '#14b8a6', '#eab308', '#f97316', '#ef4444'];
export const UNFILLED_COLOR = '#475569';

export const DEFAULT_KUMUH_CATEGORIES = [
  { key: 'tidak_kumuh', label: 'Tidak Kumuh', color: '#22c55e' },
  { key: 'kumuh_ringan', label: 'Kumuh Ringan', color: '#f59e0b' },
  { key: 'kumuh_sedang', label: 'Kumuh Sedang', color: '#ef4444' },
  { key: 'kumuh_berat', label: 'Kumuh Berat', color: '#991b1b' },
];

export function formatNumberId(val, maxDec = 0) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDec,
  });
}

export function normalizeRtCode(val, prefix = 'RT') {
  const digits = String(val || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  return digits.padStart(3, '0');
}

export function normalizeRtLookupKey(kel, rw, rt) {
  const kelNorm = String(kel || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const rwNorm = normalizeRtCode(rw, 'RW');
  const rtNorm = normalizeRtCode(rt, 'RT');
  if (!kelNorm || !rwNorm || !rtNorm) return '';
  return `${kelNorm}|${rwNorm}|${rtNorm}`;
}

export async function loadRtDataset() {
  if (cachedRtDataset) return cachedRtDataset;
  if (pendingLoadPromise) return pendingLoadPromise;

  pendingLoadPromise = import('../data/kotaTegalRT.json')
    .then((mod) => {
      const raw = mod.default || mod;
      const rts = Array.isArray(raw.rts) ? raw.rts : [];
      const nonRtZones = Array.isArray(raw.nonRtZones) ? raw.nonRtZones : [];
      const byId = Object.create(null);
      const byLookupKey = Object.create(null);
      const kelsByKec = Object.create(null);
      const rwsByKel = Object.create(null);

      rts.forEach((item) => {
        byId[item.id] = item;
        const lk = normalizeRtLookupKey(item.kel, item.rw, item.rt);
        if (lk) byLookupKey[lk] = item;

        if (!kelsByKec[item.kec]) kelsByKec[item.kec] = new Set();
        kelsByKec[item.kec].add(item.kel);

        if (!rwsByKel[item.kel]) rwsByKel[item.kel] = new Set();
        rwsByKel[item.kel].add(item.rw);
      });

      const sortedKelsByKec = {};
      Object.entries(kelsByKec).forEach(([kec, set]) => {
        sortedKelsByKec[kec] = [...set].sort();
      });

      const sortedRwsByKel = {};
      Object.entries(rwsByKel).forEach(([kel, set]) => {
        sortedRwsByKel[kel] = [...set].sort();
      });

      cachedRtDataset = {
        version: raw.version || '2026-12-13',
        source: raw.source || 'BATAS WILAYAH RT RW- KOTA TEGAL PER RT',
        rts,
        nonRtZones,
        byId,
        byLookupKey,
        kelsByKec: sortedKelsByKec,
        rwsByKel: sortedRwsByKel,
      };
      return cachedRtDataset;
    })
    .finally(() => {
      pendingLoadPromise = null;
    });

  return pendingLoadPromise;
}

export function getTopicUnitLevel(topic) {
  return topic?.unitLevel === 'rt' ? 'rt' : 'kelurahan';
}

export function getTopicValueMode(topic) {
  const m = topic?.valueMode;
  return m === 'numeric' || m === 'category' || m === 'index_1_4' ? m : 'index_1_4';
}

export function getUnitRecord(topic, unitItem) {
  const saved = topic?.scores?.[unitItem.id];
  if (topic?.sourceDefault === 'rt_kumuh_csv') {
    return {
      status: unitItem.status_kum || 'tidak_kumuh',
      lokasi_sk: unitItem.lokasi_sk ? 1 : 0,
      ...(saved || {}),
    };
  }
  return saved || {};
}

export function getNumericMetricValue(topic, unitItem, metricKey) {
  const rec = getUnitRecord(topic, unitItem);
  if (metricKey === '__density') {
    const primaryKey = topic?.primaryMetric || topic?.indicators?.[0]?.key || '';
    if (!primaryKey) return null;
    const raw = rec[primaryKey];
    if (raw === undefined || raw === null || raw === '') return null;
    const val = Number(raw);
    const area = Number(unitItem?.luas_ha);
    if (!Number.isFinite(val) || val < 0 || !Number.isFinite(area) || area <= 0) return null;
    return val / area;
  }

  const raw = rec[metricKey];
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

export function computeNumericClasses(values, dec = 0) {
  const nums = (values || [])
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v) && v >= 0)
    .sort((a, b) => a - b);

  if (!nums.length) return [];

  const minVal = nums[0];
  const maxVal = nums[nums.length - 1];
  if (minVal === maxVal) {
    return [
      {
        min: minVal,
        max: maxVal,
        color: NUMERIC_RAMP[2],
        label: `${formatNumberId(minVal, dec)}`,
      },
    ];
  }

  const uniqueCount = new Set(nums).size;
  const numClasses = Math.min(5, uniqueCount);
  const rawBounds = [minVal];

  for (let i = 1; i < numClasses; i++) {
    const pos = (i * (nums.length - 1)) / numClasses;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    const interp = nums[lo] + (nums[hi] - nums[lo]) * (pos - lo);
    const rounded = dec > 0 ? Math.round(interp * 10 ** dec) / 10 ** dec : Math.round(interp);
    if (rounded > rawBounds[rawBounds.length - 1] && rounded < maxVal) {
      rawBounds.push(rounded);
    }
  }
  rawBounds.push(maxVal);

  // Fallback to equal intervals if quantile boundaries collapsed too much
  if (rawBounds.length <= 2 && uniqueCount > 2) {
    const step = (maxVal - minVal) / numClasses;
    const equalBounds = [minVal];
    for (let i = 1; i < numClasses; i++) {
      const val = minVal + step * i;
      const rounded = dec > 0 ? Math.round(val * 10 ** dec) / 10 ** dec : Math.round(val);
      if (rounded > equalBounds[equalBounds.length - 1] && rounded < maxVal) {
        equalBounds.push(rounded);
      }
    }
    equalBounds.push(maxVal);
    if (equalBounds.length > rawBounds.length) {
      rawBounds.splice(0, rawBounds.length, ...equalBounds);
    }
  }

  const count = rawBounds.length - 1;
  const classes = [];
  for (let i = 0; i < count; i++) {
    const lo = rawBounds[i];
    const hi = rawBounds[i + 1];
    const rampIdx =
      count === 1 ? 2 : Math.round((i / (count - 1)) * (NUMERIC_RAMP.length - 1));
    const loStr = formatNumberId(lo, dec);
    const hiStr = formatNumberId(hi, dec);
    classes.push({
      min: lo,
      max: hi,
      inclusiveMin: i === 0,
      color: NUMERIC_RAMP[rampIdx],
      label: loStr === hiStr ? loStr : `${loStr} – ${hiStr}`,
    });
  }
  return classes;
}

export function getColorForNumericValue(val, classes) {
  if (val === null || val === undefined || val === '') return UNFILLED_COLOR;
  const num = Number(val);
  if (!Number.isFinite(num) || !Array.isArray(classes) || !classes.length) return UNFILLED_COLOR;
  for (let i = 0; i < classes.length; i++) {
    const cls = classes[i];
    if (i === classes.length - 1) {
      if (num <= cls.max || num >= cls.min) return cls.color;
    } else if (num <= cls.max) {
      return cls.color;
    }
  }
  return classes[classes.length - 1].color;
}

export function getCategoryMeta(topic, statusKey) {
  const list =
    Array.isArray(topic?.categories) && topic.categories.length
      ? topic.categories
      : DEFAULT_KUMUH_CATEGORIES;
  const found = list.find((c) => c.key === statusKey);
  if (found) return found;
  return {
    key: statusKey || '',
    label: statusKey || 'Belum Diisi',
    color: UNFILLED_COLOR,
  };
}
