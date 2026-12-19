import L from 'leaflet';

const TIER1_RULES = [
  [/^alun-?alun kota tegal$|\balun-alun kota tegal\b/, 100],
  [/^pantai alam indah|^pantai muarareja indah|^pantai pulo kodok/, 98],
  [/^stasiun (?:besar )?tegal|^terminal (?:induk |tipe a )?tegal|^pelabuhan tegal/, 97],
  [/^rsud kardinah/, 96],
  [/^komplek balaikota|^balai kota tegal/, 95],
  [/^gor wisanggeni|^stadion yos sudarso/, 94],
  [/^masjid agung kota tegal/, 93],
  [/^pasar pagi/, 92],
  [/^rita supermall|^rita mall|^pacific mall|^transmart/, 91],
  [/^universitas pancasakti|^politeknik harapan bersama|^poltek harber|^politeknik keselamatan/, 90],
  [/^polres tegal kota|^taman pancasila|^taman poci|^balai yasa|^poltekkes/, 89],
];

const TIER2_RULES = [
  [/rsud|rsu |rsia|\brsi\b|rumah sakit|\brs\b/, 82],
  [/dprd|bappeda|bapperida|mal pelayanan|kantor kecamatan/, 80],
  [/sma negeri|smk negeri|man kota/, 78],
  [/\bpasar\b/, 75],
  [/klenteng|kelenteng|vihara|gereja|museum|perpustakaan|taman budaya|gedung kesenian/, 73],
  [/polder|rumah pompa|\bspbu\b|pengadilan|kejaksaan|kodim|lanal|hotel |pelabuhan perikanan/, 70],
];

const TIER3_RULES = [
  [/puskesmas(?! pembantu)/, 62],
  [/polsek|bpbd|damkar|pemadam|\bpmi\b|bmkg|satpol/, 58],
  [/smp negeri|\bsma\b|\bsmk\b|\bslb\b/, 55],
  [/\bbank\b|pdam|tirta bahari|\bpln\b|telkom/, 52],
  [/kantor kelurahan/, 50],
  [/masjid |pesantren/, 48],
  [/gedung |lapangan |\btaman\b|\brth\b|\btpi\b|goreng|wisata/, 46],
];

/**
 * Determine Google Maps-style landmark importance tier, minimum display zoom, and sort score.
 */
export function getLandmarkPriority(obj, category = null) {
  if (!obj) return { tier: 4, minZoom: 16, score: 20 };
  if (obj.category_id === 'cat-text') {
    return { tier: 1, minZoom: 10, score: 110 };
  }

  // Newly added or pending objects stay visible right away so contributors see their edits immediately
  if (obj.verification_status === 'pending' || /^so-1\d{11,}/.test(String(obj.id || ''))) {
    return { tier: 1, minZoom: 10, score: 99 };
  }

  const name = String(obj.name || '').toLowerCase();

  for (const [pattern, score] of TIER1_RULES) {
    if (pattern.test(name)) return { tier: 1, minZoom: 11, score };
  }
  for (const [pattern, score] of TIER2_RULES) {
    if (pattern.test(name)) return { tier: 2, minZoom: 14, score };
  }
  for (const [pattern, score] of TIER3_RULES) {
    if (pattern.test(name)) return { tier: 3, minZoom: 15, score };
  }

  // Category tie-breaker within Tier 4
  let base = 30;
  if (category?.id === 'cat-kesehatan' || category?.id === 'cat-pemerintahan') base = 38;
  else if (category?.id === 'cat-transportasi' || category?.id === 'cat-pendidikan') base = 35;
  else if (category?.id === 'cat-ekonomi' || category?.id === 'cat-rth' || category?.id === 'cat-publik') base = 32;

  return { tier: 4, minZoom: 16, score: base };
}

/**
 * Clean place name for compact Google Maps-style side labels.
 */
export function formatMapShortLabel(name, maxChars = 28) {
  const cleaned = String(name || '')
    .replace(/\s*\(Sumber:[^)]*\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, maxChars - 1).trimEnd()}…`;
}

function boxesOverlap(a, b) {
  return !(a[2] <= b[0] || a[0] >= b[2] || a[3] <= b[1] || a[1] >= b[3]);
}

function estimateLabelWidth(label) {
  const lineChars = Math.min(Math.max(label.length, 6), 19);
  return Math.round(Math.min(130, Math.max(44, lineChars * 6.3)));
}

function getZoomLayoutParams(zoom) {
  if (zoom <= 13) {
    return {
      pinPad: 10,
      labelPad: 3,
      allowIconOnlyOnLabelCollision: true,
      forceShowAllPins: false,
    };
  }
  if (zoom === 14) {
    return {
      pinPad: 8,
      labelPad: 3,
      allowIconOnlyOnLabelCollision: true,
      forceShowAllPins: false,
    };
  }
  if (zoom === 15) {
    return {
      pinPad: 5,
      labelPad: 3,
      allowIconOnlyOnLabelCollision: true,
      forceShowAllPins: false,
    };
  }
  if (zoom === 16) {
    return {
      pinPad: 2,
      labelPad: 2,
      allowIconOnlyOnLabelCollision: true,
      forceShowAllPins: false,
    };
  }
  return {
    pinPad: 0,
    labelPad: 2,
    allowIconOnlyOnLabelCollision: true,
    forceShowAllPins: true,
  };
}

/**
 * Select and de-conflict spatial points progressively by zoom level (Google Maps style).
 * Never groups points into large numbered bubbles; instead shows major landmarks at overview zoom
 * and reveals deeper tiers + compact side labels as the user zooms in.
 */
export function selectVisiblePointsGoogleStyle(
  pointObjs,
  map,
  {
    categoriesById = null,
    progressiveLod = true,
    bypassTierFilter = false,
    focusedId = null,
  } = {}
) {
  const list = Array.isArray(pointObjs) ? pointObjs : [];
  if (!map || list.length === 0) {
    return { visibleEntries: [], hiddenCount: 0, totalCandidates: list.length };
  }

  const zoom = map.getZoom();
  const textLabels = [];
  const candidates = [];

  list.forEach((obj) => {
    if (obj.category_id === 'cat-text') {
      textLabels.push(obj);
      return;
    }
    if (!Array.isArray(obj.geometry) || obj.geometry.length < 2) return;
    const cat = categoriesById ? categoriesById.get(obj.category_id) : null;
    const prio = getLandmarkPriority(obj, cat);
    candidates.push({ obj, ...prio });
  });

  // Sort deterministically: focused item first, then priority score descending, then name ascending
  candidates.sort((a, b) => {
    const aFocus = a.obj.id === focusedId ? 1 : 0;
    const bFocus = b.obj.id === focusedId ? 1 : 0;
    if (aFocus !== bFocus) return bFocus - aFocus;
    if (b.score !== a.score) return b.score - a.score;
    return String(a.obj.name || '').localeCompare(String(b.obj.name || ''));
  });

  const layout = getZoomLayoutParams(zoom);
  const occupiedBoxes = [];
  const visibleEntries = [];

  textLabels.forEach((obj) => {
    visibleEntries.push({ obj, showLabel: true, tier: 1, score: 110 });
  });

  candidates.forEach((entry) => {
    const { obj, tier, minZoom, score } = entry;
    const isFocused = obj.id === focusedId;

    if (progressiveLod && !bypassTierFilter && !isFocused && zoom < minZoom) {
      return;
    }

    const pt = map.latLngToContainerPoint(L.latLng(obj.geometry[0], obj.geometry[1]));
    const shortLabel = formatMapShortLabel(obj.name);
    const pinHalf = 11;
    const pinBox = [
      pt.x - pinHalf - layout.pinPad,
      pt.y - pinHalf - layout.pinPad,
      pt.x + pinHalf + layout.pinPad,
      pt.y + pinHalf + layout.pinPad,
    ];

    const estW = estimateLabelWidth(shortLabel);
    const labelHalfH = shortLabel.length > 15 ? 14 : 9;
    const labelBox = [
      pt.x + 14 - layout.labelPad,
      pt.y - labelHalfH - layout.labelPad,
      pt.x + 14 + estW + layout.labelPad,
      pt.y + labelHalfH + layout.labelPad,
    ];

    const pinCollides = !isFocused && occupiedBoxes.some((b) => boxesOverlap(pinBox, b));

    if (!progressiveLod) {
      // Geoman Edit/Removal or smart LOD disabled: always render the pin, deconflict labels only
      const labelCollides = !isFocused && occupiedBoxes.some((b) => boxesOverlap(labelBox, b));
      const showLabel = isFocused || !labelCollides;
      occupiedBoxes.push([pt.x - 10, pt.y - 10, pt.x + 10, pt.y + 10]);
      if (showLabel) occupiedBoxes.push(labelBox);
      visibleEntries.push({ obj, showLabel, tier, score });
      return;
    }

    if (pinCollides && !layout.forceShowAllPins) {
      return;
    }

    const labelCollides = !isFocused && occupiedBoxes.some((b) => boxesOverlap(labelBox, b));
    if (labelCollides && !layout.allowIconOnlyOnLabelCollision && !isFocused) {
      return;
    }

    const showLabel = isFocused || !labelCollides;
    occupiedBoxes.push([pt.x - 11, pt.y - 11, pt.x + 11, pt.y + 11]);
    if (showLabel) {
      occupiedBoxes.push([pt.x + 13, pt.y - labelHalfH, pt.x + 15 + estW, pt.y + labelHalfH]);
    }

    visibleEntries.push({ obj, showLabel, tier, score });
  });

  const shownRegularCount = visibleEntries.length - textLabels.length;
  const hiddenCount = Math.max(0, candidates.length - shownRegularCount);

  return {
    visibleEntries,
    hiddenCount,
    totalCandidates: candidates.length,
  };
}

/**
 * Lightweight side-label collision avoidance for project / overlay markers.
 * Always keeps every marker icon visible; hides overlapping text labels cleanly.
 */
export function resolveCollisionsForSimpleMarkers(items, map, { getLatLng, getLabel }) {
  if (!map || !Array.isArray(items)) return new Map();
  const zoom = map.getZoom();
  const labelPad = zoom >= 16 ? 2 : zoom >= 14 ? 4 : 6;
  const occupied = [];
  const showLabelMap = new Map();

  items.forEach((item) => {
    const ll = getLatLng(item);
    if (!ll || !Number.isFinite(ll[0]) || !Number.isFinite(ll[1])) return;
    const pt = map.latLngToContainerPoint(L.latLng(ll[0], ll[1]));
    occupied.push({ id: item.id, box: [pt.x - 12, pt.y - 12, pt.x + 12, pt.y + 12] });
  });

  items.forEach((item) => {
    const ll = getLatLng(item);
    if (!ll || !Number.isFinite(ll[0]) || !Number.isFinite(ll[1])) {
      showLabelMap.set(item.id, false);
      return;
    }
    const label = formatMapShortLabel(getLabel(item), 24);
    const pt = map.latLngToContainerPoint(L.latLng(ll[0], ll[1]));
    const estW = estimateLabelWidth(label);
    const labelHalfH = label.length > 14 ? 14 : 9;
    const box = [
      pt.x + 14,
      pt.y - labelHalfH - labelPad,
      pt.x + 15 + estW + labelPad,
      pt.y + labelHalfH + labelPad,
    ];
    const collides = occupied.some((entry) => entry.id !== item.id && boxesOverlap(box, entry.box));
    if (!collides) {
      occupied.push({ id: item.id, box: [pt.x + 14, pt.y - labelHalfH, pt.x + 16 + estW, pt.y + labelHalfH] });
      showLabelMap.set(item.id, true);
    } else {
      showLabelMap.set(item.id, false);
    }
  });

  return showLabelMap;
}
