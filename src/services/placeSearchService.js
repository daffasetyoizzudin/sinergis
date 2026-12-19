import kotaTegalPOIs from '../data/kotaTegalPOIs.json';
import { calculateDistance, detectKelurahan } from '../utils/helpers.js';

export const POI_CATEGORY_META = {
  kesehatan: {
    id: 'cat-kesehatan',
    name: 'Fasilitas Kesehatan',
    icon: 'hospital',
    color: '#ef4444',
    description: 'Rumah sakit, puskesmas, klinik, dan layanan kesehatan Kota Tegal',
  },
  pendidikan: {
    id: 'cat-pendidikan',
    name: 'Pendidikan',
    icon: 'school',
    color: '#3b82f6',
    description: 'Sekolah, politeknik, universitas, dan fasilitas pendidikan',
  },
  pemerintahan: {
    id: 'cat-pemerintahan',
    name: 'Pemerintahan',
    icon: 'landmark',
    color: '#8b5cf6',
    description: 'Kantor pemerintahan, kecamatan, kelurahan, dan layanan publik',
  },
  transportasi: {
    id: 'cat-transportasi',
    name: 'Transportasi',
    icon: 'train-front',
    color: '#f59e0b',
    description: 'Stasiun, terminal bus, pelabuhan, dan simpul transportasi',
  },
  ekonomi: {
    id: 'cat-ekonomi',
    name: 'Pasar & Ekonomi',
    icon: 'store',
    color: '#10b981',
    description: 'Pasar rakyat, pusat perbelanjaan, dan sentra ekonomi kota',
  },
  publik: {
    id: 'cat-publik',
    name: 'Ruang Publik & Ibadah',
    icon: 'trees',
    color: '#06b6d4',
    description: 'Taman kota, wisata bahari, masjid agung, dan fasilitas olahraga',
  },
};

function isValidTegalCoord(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -6.93 &&
    lat <= -6.82 &&
    lng >= 109.05 &&
    lng <= 109.19
  );
}

/**
 * Parses raw coordinates ("-6.8675, 109.1376") or pasted Google Maps URLs
 * (/@lat,lng, ?q=lat,lng, ?ll=lat,lng, !3dlat!4dlng).
 */
export function parseGoogleMapsOrCoords(input) {
  if (!input || typeof input !== 'string') return null;
  const raw = input.trim();
  if (!raw) return null;

  // 1. Extract place name from Google Maps /place/<Name>/ URL if available
  let extractedName = '';
  const placeMatch = raw.match(/\/maps\/place\/([^/@?]+)/i);
  if (placeMatch && placeMatch[1]) {
    try {
      extractedName = decodeURIComponent(placeMatch[1].replace(/\+/g, ' ')).trim();
    } catch {
      extractedName = placeMatch[1].replace(/\+/g, ' ').trim();
    }
  }

  let lat = null;
  let lng = null;

  // 2. Match Google Maps !3d<lat>!4d<lng> (most accurate pin coordinates)
  const bangMatch = raw.match(/!3d(-?\d+\.\d+)[^!]*!4d(-?\d+\.\d+)/);
  if (bangMatch) {
    lat = parseFloat(bangMatch[1]);
    lng = parseFloat(bangMatch[2]);
  }

  // 3. Match /@<lat>,<lng>
  if (lat === null) {
    const atMatch = raw.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (atMatch) {
      lat = parseFloat(atMatch[1]);
      lng = parseFloat(atMatch[2]);
    }
  }

  // 4. Match ?q=<lat>,<lng> or ?ll=<lat>,<lng>
  if (lat === null) {
    const qMatch = raw.match(/[?&](?:q|ll)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/i);
    if (qMatch) {
      lat = parseFloat(qMatch[1]);
      lng = parseFloat(qMatch[2]);
    }
  }

  // 5. Match raw coordinate pair "-6.8675, 109.1376" or "-6.8675 109.1376"
  if (lat === null) {
    const rawMatch = raw.match(/^(-?\d+\.\d+)[,\s]+(-?\d+\.\d+)$/);
    if (rawMatch) {
      lat = parseFloat(rawMatch[1]);
      lng = parseFloat(rawMatch[2]);
    }
  }

  if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null;
  }

  const isUrl = /^https?:\/\//i.test(raw) || raw.includes('google.');
  return {
    name: extractedName || (isUrl ? 'Lokasi Google Maps' : `Titik ${lat.toFixed(5)}, ${lng.toFixed(5)}`),
    lat,
    lng,
    address: `Koordinat: ${lat.toFixed(6)}, ${lng.toFixed(6)}`,
    source: isUrl ? 'google_link' : 'coords',
  };
}

/**
 * Searches real places in Kota Tegal via OpenStreetMap Photon (primary)
 * with Nominatim fallback. 100% free & ODbL-compliant.
 */
export async function searchExternalPlaces(query) {
  const q = (query || '').trim();
  if (q.length < 3) return [];

  const photonQuery = q.toLowerCase().includes('tegal') ? q : `${q} Tegal`;
  const results = [];
  const seen = new Set();

  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(photonQuery)}&lat=-6.8694&lon=109.1256&bbox=109.05,-6.93,109.19,-6.82&limit=6`;
    const res = await fetch(url, { signal: AbortSignal.timeout(6500) });
    if (res.ok) {
      const data = await res.json();
      (data.features || []).forEach((f) => {
        const [lng, lat] = f.geometry?.coordinates || [];
        const p = f.properties || {};
        if (!isValidTegalCoord(lat, lng) || !p.name) return;
        const key = `${p.name.toLowerCase()}_${lat.toFixed(4)}_${lng.toFixed(4)}`;
        if (seen.has(key)) return;
        seen.add(key);
        const addr = [p.street, p.district, p.city || 'Kota Tegal'].filter(Boolean).join(', ');
        results.push({
          name: p.name,
          address: addr || 'Kota Tegal, Jawa Tengah',
          lat,
          lng,
          osmType: p.osm_value || p.osm_key || 'place',
          source: 'osm',
        });
      });
    }
  } catch {
    // Fallback to Nominatim below
  }

  if (results.length > 0) return results;

  try {
    const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&viewbox=109.05,-6.82,109.19,-6.93&bounded=1&limit=6&addressdetails=1`;
    const res = await fetch(nomUrl, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(6500),
    });
    if (res.ok) {
      const data = await res.json();
      (data || []).forEach((item) => {
        const lat = parseFloat(item.lat);
        const lng = parseFloat(item.lon);
        const name = item.name || item.display_name?.split(',')[0]?.trim();
        if (!isValidTegalCoord(lat, lng) || !name) return;
        const key = `${name.toLowerCase()}_${lat.toFixed(4)}_${lng.toFixed(4)}`;
        if (seen.has(key)) return;
        seen.add(key);
        results.push({
          name,
          address: item.display_name || 'Kota Tegal, Jawa Tengah',
          lat,
          lng,
          osmType: item.type || 'place',
          source: 'osm',
        });
      });
    }
  } catch {
    // Silent network fallback
  }

  return results;
}

export function getKotaTegalPOICandidates(selectedGroups, existingObjects, sskData) {
  const groups = new Set(selectedGroups);
  const pois = Array.isArray(kotaTegalPOIs?.pois) ? kotaTegalPOIs.pois : [];

  return pois
    .filter((p) => groups.has(p.group))
    .map((p, idx) => {
      const det = detectKelurahan('point', [p.lat, p.lng], sskData);
      const alreadyExists = existingObjects.some((o) => {
        if (o.name.toLowerCase() === p.name.toLowerCase()) return true;
        if (o.type === 'point' && Array.isArray(o.geometry)) {
          return calculateDistance([o.geometry, [p.lat, p.lng]]) <= 35;
        }
        return false;
      });

      return {
        id: `poi-${idx}`,
        ...p,
        meta: POI_CATEGORY_META[p.group] || POI_CATEGORY_META.publik,
        kelurahan_name: det ? det.kelurahan_name : 'Kota Tegal',
        kecamatan: det ? det.kecamatan : '-',
        alreadyExists,
      };
    });
}
