import L from 'leaflet';

/**
 * Fast O(n) screen-space grid clustering for spatial point markers.
 * Keeps `cat-text` label annotations unclustered and bypasses clustering above `maxClusterZoom`.
 */
export function clusterPointObjects(pointObjs, map, { radiusPx = 56, maxClusterZoom = 15 } = {}) {
  if (!map || !Array.isArray(pointObjs) || pointObjs.length <= 1) {
    return { clusters: [], singles: pointObjs || [] };
  }

  const textLabels = [];
  const candidates = [];

  pointObjs.forEach((obj) => {
    if (obj.category_id === 'cat-text') {
      textLabels.push(obj);
    } else if (Array.isArray(obj.geometry) && obj.geometry.length >= 2) {
      candidates.push(obj);
    }
  });

  if (map.getZoom() > maxClusterZoom || candidates.length <= 1) {
    return { clusters: [], singles: pointObjs };
  }

  const buckets = new Map();
  const cellSize = Math.max(24, radiusPx);

  candidates.forEach((obj) => {
    const pt = map.latLngToLayerPoint(L.latLng(obj.geometry[0], obj.geometry[1]));
    const gx = Math.floor(pt.x / cellSize);
    const gy = Math.floor(pt.y / cellSize);
    const key = `${gx}:${gy}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(obj);
  });

  const clusters = [];
  const singles = [...textLabels];

  buckets.forEach((items) => {
    if (items.length === 1) {
      singles.push(items[0]);
      return;
    }

    let latSum = 0;
    let lngSum = 0;
    const bounds = L.latLngBounds([]);
    const colorCounts = new Map();

    items.forEach((item) => {
      const lat = item.geometry[0];
      const lng = item.geometry[1];
      latSum += lat;
      lngSum += lng;
      bounds.extend([lat, lng]);
      const c = item.color || '#38bdf8';
      colorCounts.set(c, (colorCounts.get(c) || 0) + 1);
    });

    let dominantColor = '#38bdf8';
    let bestCount = -1;
    colorCounts.forEach((cnt, color) => {
      if (cnt > bestCount) {
        bestCount = cnt;
        dominantColor = color;
      }
    });

    clusters.push({
      lat: latSum / items.length,
      lng: lngSum / items.length,
      items,
      bounds,
      dominantColor,
    });
  });

  return { clusters, singles };
}
