import tegalGeoJSON from '../data/kotaTegalKelurahan.json';
import {
  IPB_CLUSTERS,
  IPB_DEFAULT_CATEGORIES,
  IPB_DEFAULT_PARAMS,
  IPB_INDICATORS_2026,
} from '../data/ipbCatalog2026.js';
import kotaTegalIpbOsmSeed from '../data/kotaTegalIpbOsmSeed.json';
import kotaTegalRichObjectsSeed from '../data/kotaTegalRichObjectsSeed.json';
import { createDemoDevelopmentPlans } from '../data/devPlanDemoSeed.js';
import { calculateDistance, detectKelurahan, resolveObjectIcon } from '../utils/helpers.js';

const STORAGE_KEY = 'sinergi_tegal_local_v7';
const BOUNDARY_SOURCE = 'HDX-BPS-2020';

function extractLeafletCoords(geometry) {
  if (!geometry || !geometry.coordinates) return [];
  if (geometry.type === 'Polygon' && Array.isArray(geometry.coordinates[0])) {
    return geometry.coordinates[0].map((p) => [p[1], p[0]]);
  }
  if (geometry.type === 'MultiPolygon' && Array.isArray(geometry.coordinates)) {
    let largestRing = [];
    geometry.coordinates.forEach((poly) => {
      if (Array.isArray(poly?.[0]) && poly[0].length > largestRing.length) {
        largestRing = poly[0];
      }
    });
    return largestRing.map((p) => [p[1], p[0]]);
  }
  return [];
}

function generateTegalKelurahanData() {
  const features = Array.isArray(tegalGeoJSON?.features) ? [...tegalGeoJSON.features] : [];
  features.sort((a, b) => {
    const da = a.properties?.district_code || '';
    const db = b.properties?.district_code || '';
    if (da !== db) return da.localeCompare(db);
    const va = a.properties?.village_code || '';
    const vb = b.properties?.village_code || '';
    return va.localeCompare(vb);
  });

  return features.map((f, index) => {
    const props = f.properties || {};
    return {
      id: `kel-${index}`,
      kec: (props.district || '').toUpperCase().trim(),
      name: (props.village || '').toUpperCase().trim(),
      code: props.village_code || '',
      geometry: extractLeafletCoords(f.geometry),
    };
  });
}

export function createBuiltInRtTopics() {
  return [
    {
      id: 'topic-kumuh-rt',
      title: 'Status Kawasan Kumuh per RT (Data Riil)',
      unitLevel: 'rt',
      valueMode: 'category',
      sourceDefault: 'rt_kumuh_csv',
      primaryMetric: 'status',
      categories: [
        { key: 'tidak_kumuh', label: 'Tidak Kumuh', color: '#22c55e' },
        { key: 'kumuh_ringan', label: 'Kumuh Ringan', color: '#f59e0b' },
        { key: 'kumuh_sedang', label: 'Kumuh Sedang', color: '#ef4444' },
        { key: 'kumuh_berat', label: 'Kumuh Berat', color: '#991b1b' },
      ],
      indicators: [
        { key: 'status', name: 'Status Kumuh', weight: 100 },
        { key: 'lokasi_sk', name: 'Lokasi SK Kumuh', weight: 100 },
      ],
      years: ['2026'],
      activeYear: '2026',
      scoresByYear: { '2026': {} },
      scores: {},
    },
    {
      id: 'topic-penduduk-rt',
      title: 'Persebaran Penduduk & KK per RT',
      unitLevel: 'rt',
      valueMode: 'numeric',
      allowDensity: true,
      primaryMetric: 'ind_jiwa',
      unitLabel: 'Jiwa',
      indicators: [
        { key: 'ind_jiwa', name: 'Jumlah Penduduk', unit: 'Jiwa', weight: 100 },
        { key: 'ind_kk', name: 'Jumlah KK', unit: 'KK', weight: 100 },
        { key: 'ind_laki', name: 'Laki-laki', unit: 'Jiwa', weight: 100 },
        { key: 'ind_perempuan', name: 'Perempuan', unit: 'Jiwa', weight: 100 },
      ],
      years: ['2026'],
      activeYear: '2026',
      scoresByYear: { '2026': {} },
      scores: {},
    },
  ];
}

function getDeletedBuiltInRtIds() {
  try {
    const raw = localStorage.getItem('sinergi_rt_deleted_ids_v1');
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function markBuiltInRtDeleted(id) {
  if (id !== 'topic-kumuh-rt' && id !== 'topic-penduduk-rt') return;
  try {
    const set = getDeletedBuiltInRtIds();
    set.add(id);
    localStorage.setItem('sinergi_rt_deleted_ids_v1', JSON.stringify([...set]));
  } catch {
    // ignore
  }
}

export function normalizeThematicTopicsList(topics) {
  if (!Array.isArray(topics)) return false;
  let changed = false;
  topics.forEach((topic) => {
    if (!topic.unitLevel) {
      topic.unitLevel = 'kelurahan';
      changed = true;
    }
    if (!topic.valueMode) {
      topic.valueMode = 'index_1_4';
      changed = true;
    }
    if (!Array.isArray(topic.indicators)) topic.indicators = [];
    const defaultW = Math.max(1, Math.round(100 / Math.max(1, topic.indicators.length)));
    topic.indicators.forEach((ind) => {
      if (ind.weight === undefined) {
        ind.weight = defaultW;
        changed = true;
      }
    });
    if (!topic.scoresByYear || !Array.isArray(topic.years)) {
      changed = true;
      const baseScores = JSON.parse(JSON.stringify(topic.scores || {}));
      if (topic.unitLevel === 'kelurahan' && topic.valueMode === 'index_1_4') {
        const prevScores = {};
        Object.entries(baseScores).forEach(([kelId, map]) => {
          prevScores[kelId] = {};
          Object.entries(map).forEach(([k, v]) => {
            prevScores[kelId][k] = Math.min(4, Math.max(1, Number(v) + (k.length % 2 === 0 ? 1 : 0)));
          });
        });
        topic.years = ['2025', '2026'];
        topic.activeYear = '2026';
        topic.scoresByYear = { '2025': prevScores, '2026': baseScores };
      } else {
        topic.years = ['2026'];
        topic.activeYear = '2026';
        topic.scoresByYear = { '2026': baseScores };
      }
      topic.scores = topic.scoresByYear[topic.activeYear];
    } else {
      if (!topic.activeYear || !topic.scoresByYear[topic.activeYear]) {
        topic.activeYear = topic.years[topic.years.length - 1] || '2026';
      }
      topic.scores = topic.scoresByYear[topic.activeYear] || {};
    }
  });

  const deleted = getDeletedBuiltInRtIds();
  createBuiltInRtTopics().forEach((rtTopic) => {
    if (!deleted.has(rtTopic.id) && !topics.some((t) => t.id === rtTopic.id)) {
      topics.push(rtTopic);
      changed = true;
    }
  });
  return changed;
}

function createInitialThematicTopics(sskData) {
  const topics = [
    {
      id: 'topic-ssk',
      title: 'Strategi Sanitasi Kota (SSK) 2025-2029',
      unitLevel: 'kelurahan',
      valueMode: 'index_1_4',
      indicators: [
        { key: 'ind_drainase', name: 'Drainase Perkotaan', weight: 40 },
        { key: 'ind_limbah', name: 'Air Limbah Domestik', weight: 35 },
        { key: 'ind_sampah', name: 'Pengelolaan Sampah', weight: 25 },
      ],
      years: ['2025', '2026'],
      activeYear: '2026',
      scoresByYear: { '2025': {}, '2026': {} },
      scores: {},
    },
    {
      id: 'topic-banjir',
      title: 'Risiko Genangan Banjir & Rob Tahunan',
      unitLevel: 'kelurahan',
      valueMode: 'index_1_4',
      indicators: [
        { key: 'ind_frek', name: 'Frekuensi Genangan', weight: 40 },
        { key: 'ind_tinggi', name: 'Ketinggian Air', weight: 35 },
        { key: 'ind_resap', name: 'Daya Resap Tanah', weight: 25 },
      ],
      years: ['2025', '2026'],
      activeYear: '2026',
      scoresByYear: { '2025': {}, '2026': {} },
      scores: {},
    },
  ];

  sskData.forEach((item, idx) => {
    const coastalBias = item.kec === 'TEGAL BARAT' || item.kec === 'TEGAL TIMUR' ? 1 : 0;
    const ssk2026 = {
      ind_drainase: ((idx * 3 + coastalBias) % 4) + 1,
      ind_limbah: ((idx * 5 + 1) % 4) + 1,
      ind_sampah: ((idx * 7 + coastalBias) % 4) + 1,
    };
    const ssk2025 = {
      ind_drainase: Math.min(4, ssk2026.ind_drainase + (idx % 2)),
      ind_limbah: ssk2026.ind_limbah,
      ind_sampah: Math.min(4, ssk2026.ind_sampah + ((idx + 1) % 2)),
    };
    topics[0].scoresByYear['2025'][item.id] = ssk2025;
    topics[0].scoresByYear['2026'][item.id] = ssk2026;

    const banjir2026 = {
      ind_frek: Math.min(4, ((idx * 2 + coastalBias * 2) % 4) + 1),
      ind_tinggi: Math.min(4, ((idx * 3 + coastalBias) % 4) + 1),
      ind_resap: ((idx * 4 + 2) % 4) + 1,
    };
    const banjir2025 = {
      ind_frek: Math.min(4, banjir2026.ind_frek + (coastalBias ? 1 : 0)),
      ind_tinggi: banjir2026.ind_tinggi,
      ind_resap: banjir2026.ind_resap,
    };
    topics[1].scoresByYear['2025'][item.id] = banjir2025;
    topics[1].scoresByYear['2026'][item.id] = banjir2026;
  });

  topics.forEach((t) => {
    t.scores = t.scoresByYear[t.activeYear];
  });

  topics.push(...createBuiltInRtTopics());

  return topics;
}

function attachKelurahanMeta(obj, sskData) {
  const det = detectKelurahan(obj.type, obj.geometry, sskData);
  return {
    ...obj,
    attributes: obj.attributes && typeof obj.attributes === 'object' ? obj.attributes : {},
    kelurahan_id: det ? det.kelurahan_id : null,
    kelurahan_name: det ? det.kelurahan_name : 'Luar Batas / Umum',
    kecamatan: det ? det.kecamatan : '-',
    village_code: det ? det.village_code : '',
  };
}

const SECTORAL_PENDIDIKAN_CAT = {
  id: 'cat-pendidikan',
  name: 'Pendidikan',
  icon: 'school',
  color: '#3b82f6',
  description: 'Sekolah, madrasah, politeknik, universitas, dan sarana pendidikan',
};

function createInitialPendidikanObjects(sskData) {
  const now = '2026-08-15T08:00:00.000Z';
  const rows = [
    {
      id: 'so-edu-1',
      name: 'SMA Negeri 1 Tegal',
      geometry: [-6.8726739, 109.1418089],
      desc_text: 'Jl. Menteri Supeno No. 16, Kel. Kejambon, Kec. Tegal Timur, Kota Tegal (Sumber: Google Maps).',
      attributes: { Jenjang: 'SMA', Status: 'Negeri', Jumlah_Siswa: 1120, Jumlah_Guru: 64, Kondisi: 'Baik' },
    },
    {
      id: 'so-edu-2',
      name: 'SMA Negeri 2 Tegal',
      geometry: [-6.8590091, 109.1261297],
      desc_text: 'Jl. Cinde Kencana No. 1 / Jl. Lumba-Lumba, Kel. Tegalsari, Kec. Tegal Barat, Kota Tegal (Sumber: Google Maps).',
      attributes: { Jenjang: 'SMA', Status: 'Negeri', Jumlah_Siswa: 980, Jumlah_Guru: 58, Kondisi: 'Baik' },
    },
    {
      id: 'so-edu-3',
      name: 'SMK Negeri 3 Tegal',
      geometry: [-6.8648686, 109.1337139],
      desc_text: 'Jl. Gajah Mada No. 72D, Kel. Pekauman, Kec. Tegal Barat, Kota Tegal (Sumber: Google Maps).',
      attributes: { Jenjang: 'SMK', Status: 'Negeri', Jumlah_Siswa: 1340, Jumlah_Guru: 76, Kondisi: 'Baik' },
    },
    {
      id: 'so-edu-4',
      name: 'SMP Negeri 1 Tegal',
      geometry: [-6.869922, 109.14134],
      desc_text: 'Jl. Tentara Pelajar, Kel. Panggung, Kec. Tegal Timur, Kota Tegal.',
      attributes: { Jenjang: 'SMP', Status: 'Negeri', Jumlah_Siswa: 890, Jumlah_Guru: 52, Kondisi: 'Baik' },
    },
    {
      id: 'so-edu-5',
      name: 'SMP Negeri 2 Tegal',
      geometry: [-6.874151, 109.142076],
      desc_text: 'Jl. Menteri Supeno, Kel. Kejambon, Kec. Tegal Timur, Kota Tegal.',
      attributes: { Jenjang: 'SMP', Status: 'Negeri', Jumlah_Siswa: 860, Jumlah_Guru: 49, Kondisi: 'Baik' },
    },
    {
      id: 'so-edu-6',
      name: 'Universitas Pancasakti Tegal',
      geometry: [-6.8515873, 109.1479113],
      desc_text: 'Jl. Halmahera KM 01, Kel. Mintaragen, Kec. Tegal Timur, Kota Tegal (Sumber: Google Maps).',
      attributes: { Jenjang: 'Perguruan Tinggi', Status: 'Swasta', Jumlah_Siswa: 4850, Jumlah_Guru: 215, Kondisi: 'Baik' },
    },
    {
      id: 'so-edu-7',
      name: 'Politeknik Harapan Bersama',
      geometry: [-6.8684774, 109.1079199],
      desc_text: 'Jl. Mataram No. 9, Kel. Pesurungan Lor, Kec. Margadana, Kota Tegal (Sumber: Google Maps).',
      attributes: { Jenjang: 'Perguruan Tinggi', Status: 'Swasta', Jumlah_Siswa: 3420, Jumlah_Guru: 162, Kondisi: 'Baik' },
    },
    {
      id: 'so-edu-8',
      name: 'MAN Kota Tegal',
      geometry: [-6.8683, 109.115],
      desc_text: 'Jl. Pendidikan, Kel. Pesurungan Kidul, Kec. Tegal Barat, Kota Tegal.',
      attributes: { Jenjang: 'MA / SMA', Status: 'Negeri', Jumlah_Siswa: 790, Jumlah_Guru: 48, Kondisi: 'Perlu Rehabilitasi Ringan' },
    },
  ];

  return rows.map((r) =>
    attachKelurahanMeta(
      {
        id: r.id,
        name: r.name,
        type: 'point',
        category_id: SECTORAL_PENDIDIKAN_CAT.id,
        color: SECTORAL_PENDIDIKAN_CAT.color,
        geometry: r.geometry,
        radius: null,
        desc_text: r.desc_text,
        attributes: r.attributes,
        photo_url: '',
        ref_url: '',
        verification_status: 'verified',
        user_id: 'usr-2',
        created_at: now,
        updated_at: now,
      },
      sskData
    )
  );
}

function attachCctvKelurahanMeta(cam, sskData) {
  const det = detectKelurahan('point', [Number(cam.lat), Number(cam.lng)], sskData);
  return {
    ...cam,
    kelurahan_name: det ? det.kelurahan_name : cam.kelurahan_name || 'Luar Batas / Umum',
    kecamatan: det ? det.kecamatan : cam.kecamatan || '-',
  };
}

const LIVE_SEMARANG_CCTV_SEEDS = [
  {
    id: 'cctv-smg-tugumuda-1',
    name: 'CCTV Tugu Muda Semarang (Wide Live)',
    agency: 'Dishub Kota Semarang (Pantau Semar)',
    category: 'lalu_lintas',
    lat: -6.9840857,
    lng: 110.4095746,
    feed_type: 'hls',
    stream_url: 'https://livepantau.semarangkota.go.id/72ac41a6-da53-48c9-8fa3-33eb80663787/index.m3u8',
    status: 'online',
    kelurahan_name: 'Barusari',
    kecamatan: 'SEMARANG TENGAH',
    notes: 'Kamera wide-angle kawasan Bundaran Tugu Muda Semarang (Resmi Pantau Semar).',
    updated_at: '2026-11-28T04:38:00.000Z',
  },
  {
    id: 'cctv-smg-tugumuda-2',
    name: 'CCTV Tugu Muda 3 Semarang (Live)',
    agency: 'Dishub Kota Semarang (Pantau Semar)',
    category: 'lalu_lintas',
    lat: -6.9835526,
    lng: 110.4100717,
    feed_type: 'hls',
    stream_url: 'https://livepantau.semarangkota.go.id/6a4c4610-66da-43f7-bb39-e1a0f094b8d6/index.m3u8',
    status: 'online',
    kelurahan_name: 'Pendrikan Kidul',
    kecamatan: 'SEMARANG TENGAH',
    notes: 'Pantauan arus lalu lintas persimpangan Tugu Muda - Jl. Imam Bonjol.',
    updated_at: '2026-11-28T04:38:00.000Z',
  },
  {
    id: 'cctv-smg-tugumuda-3',
    name: 'CCTV Bundaran Tugu Muda Semarang (Live)',
    agency: 'Dishub Kota Semarang (Pantau Semar)',
    category: 'ruang_publik',
    lat: -6.9843574,
    lng: 110.40915,
    feed_type: 'hls',
    stream_url: 'https://livepantau.semarangkota.go.id/320601fe-c44a-4355-a79d-aab5853638f9/index.m3u8',
    status: 'online',
    kelurahan_name: 'Pendrikan Kidul',
    kecamatan: 'SEMARANG TENGAH',
    notes: 'Pantauan Monumen Tugu Muda & Jl. Mgr. Sugiyopranoto Semarang.',
    updated_at: '2026-11-28T04:38:00.000Z',
  },
];

function createInitialCctvCameras(sskData) {
  const seeds = [
    {
      id: 'cctv-1',
      name: 'CCTV Alun-Alun Kota Tegal',
      agency: 'Dishub / ATCS Kota Tegal',
      category: 'ruang_publik',
      lat: -6.8676,
      lng: 109.1372,
      feed_type: 'simulation',
      stream_url: '',
      status: 'standby',
      notes: 'Pemantauan aktivitas publik alun-alun & Masjid Agung Kota Tegal.',
      updated_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'cctv-2',
      name: 'CCTV Simpang Maya / Pantura',
      agency: 'Dishub / ATCS Kota Tegal',
      category: 'lalu_lintas',
      lat: -6.8669,
      lng: 109.1243,
      feed_type: 'simulation',
      stream_url: '',
      status: 'standby',
      notes: 'Titik pantau kepadatan arus kendaraan jalur arteri Pantura.',
      updated_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'cctv-3',
      name: 'CCTV Stasiun Tegal & Jl. Pancasila',
      agency: 'Diskominfo / Dishub',
      category: 'lalu_lintas',
      lat: -6.8673,
      lng: 109.1426,
      feed_type: 'simulation',
      stream_url: '',
      status: 'standby',
      notes: 'Pemantauan akses stasiun kereta api dan koridor Jl. Pancasila.',
      updated_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'cctv-4',
      name: 'CCTV Pelabuhan & Pesisir Tegalsari',
      agency: 'BPBD / Pemantau Rob',
      category: 'banjir_rob',
      lat: -6.8518,
      lng: 109.1342,
      feed_type: 'simulation',
      stream_url: '',
      status: 'standby',
      notes: 'Pemantauan elevasi pasang laut, genangan rob, dan kawasan pelabuhan.',
      updated_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'cctv-5',
      name: 'CCTV Simpang Terminal Tegal',
      agency: 'Dishub / ATCS Barat',
      category: 'lalu_lintas',
      lat: -6.8692,
      lng: 109.0989,
      feed_type: 'simulation',
      stream_url: '',
      status: 'standby',
      notes: 'Pemantauan simpang utama Terminal Tipe A Kota Tegal & pintu barat.',
      updated_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'cctv-6',
      name: 'CCTV Rumah Pompa & Drainase Kaligangsa',
      agency: 'DPU-PR / BPBD Kota Tegal',
      category: 'banjir_rob',
      lat: -6.8661,
      lng: 109.0865,
      feed_type: 'simulation',
      stream_url: '',
      status: 'standby',
      notes: 'Pantauan rumah pompa banjir dan tinggi muka air saluran drainase barat.',
      updated_at: '2026-08-01T08:00:00.000Z',
    },
    ...LIVE_SEMARANG_CCTV_SEEDS,
  ];
  return seeds.map((c) => attachCctvKelurahanMeta(c, sskData));
}

function buildDefaultDatabase() {
  const sskData = generateTegalKelurahanData();
  const now = new Date().toISOString();

  const rawObjects = [
    {
      id: 'so-1',
      name: 'Alun-Alun Kota Tegal',
      type: 'point',
      category_id: 'cat-fasum',
      icon: 'trees',
      color: '#38bdf8',
      geometry: [-6.8674524, 109.1379123],
      radius: null,
      desc_text: 'Ruang terbuka publik pusat Kota Tegal & titik nol koordinat kota (Sumber: Google Maps).',
      photo_url: '',
      ref_url: '',
      verification_status: 'verified',
      user_id: 'usr-2',
      created_at: '2026-07-15T09:00:00.000Z',
      updated_at: '2026-07-15T09:00:00.000Z',
    },
    {
      id: 'so-2',
      name: 'Koridor Jalan Pantura Tegal',
      type: 'line',
      category_id: 'cat-infrastruktur',
      icon: 'navigation',
      color: '#f59e0b',
      geometry: [
        [-6.87785, 109.0769],
        [-6.87502, 109.10773],
        [-6.8694, 109.11835],
        [-6.86841, 109.12304],
        [-6.86963, 109.12932],
        [-6.8687, 109.138],
        [-6.87043, 109.14551],
        [-6.8682, 109.1535],
      ],
      radius: null,
      desc_text: 'Jalur arteri primer penghubung lintas utara Jawa wilayah Kota Tegal.',
      photo_url: '',
      ref_url: '',
      verification_status: 'verified',
      user_id: 'usr-1',
      created_at: '2026-07-18T11:20:00.000Z',
      updated_at: '2026-07-18T11:20:00.000Z',
    },
    {
      id: 'so-3',
      name: 'Kawasan Lahan Pangan Margadana',
      type: 'polygon',
      category_id: 'cat-sawah',
      icon: 'wheat',
      color: '#10b981',
      geometry: [
        [-6.8745, 109.0992],
        [-6.8745, 109.1088],
        [-6.8812, 109.1088],
        [-6.8812, 109.0992],
      ],
      radius: null,
      desc_text: 'Zona persawahan produktif irigasi teknis Kecamatan Margadana.',
      photo_url: '',
      ref_url: '',
      verification_status: 'pending',
      user_id: 'usr-1',
      created_at: '2026-07-20T14:15:00.000Z',
      updated_at: '2026-07-20T14:15:00.000Z',
    },
    {
      id: 'so-4',
      name: 'Radius Layanan RSUD Kardinah',
      type: 'circle',
      category_id: 'cat-fasum',
      icon: 'hospital',
      color: '#38bdf8',
      geometry: [-6.885217, 109.1348453],
      radius: 650,
      desc_text: 'Cakupan layanan darurat radius 650 meter sekitar RSUD Kardinah (Sumber: Google Maps).',
      photo_url: '',
      ref_url: '',
      verification_status: 'verified',
      user_id: 'usr-2',
      created_at: '2026-07-22T08:40:00.000Z',
      updated_at: '2026-07-22T08:40:00.000Z',
    },
  ];

  const db = {
    users: [
      {
        id: 'usr-1',
        name: 'Daffa',
        email: 'daffa@sinergi-tegal.id',
        role: 'user',
        created_at: '2026-07-10T10:00:00.000Z',
        is_blocked: false,
      },
      {
        id: 'usr-2',
        name: 'Rizky',
        email: 'rizky@sinergi-tegal.id',
        role: 'admin',
        created_at: '2026-07-01T08:00:00.000Z',
        is_blocked: false,
      },
    ],
    categories: [
      {
        id: 'cat-sawah',
        name: 'Sawah & Tani',
        icon: 'leaf',
        color: '#10b981',
        description: 'Kawasan persawahan produktif dan lahan pangan',
      },
      {
        id: 'cat-fasum',
        name: 'Fasilitas Umum',
        icon: 'building-2',
        color: '#38bdf8',
        description: 'Fasilitas umum publik, taman, dan layanan warga',
      },
      {
        id: 'cat-infrastruktur',
        name: 'Infrastruktur & Drainase',
        icon: 'waves',
        color: '#f59e0b',
        description: 'Jaringan jalan, saluran primer, dan zona pengendali rob',
      },
      {
        id: 'cat-text',
        name: 'Teks Label / Tulisan',
        icon: 'type',
        color: '#a78bfa',
        description: 'Teks keterangan anotasi di peta',
      },
      SECTORAL_PENDIDIKAN_CAT,
    ],
    spatial_objects: [
      ...rawObjects.map((o) => attachKelurahanMeta(o, sskData)),
      ...createInitialPendidikanObjects(sskData),
    ],
    sectoral_seed_v1: true,
    activities: [
      {
        id: 'act-seed-1',
        user_id: 'usr-2',
        user_name: 'Rizky',
        role: 'admin',
        action: 'add_point',
        target_name: 'Alun-Alun Kota Tegal',
        category_name: 'Fasilitas Umum',
        object_id: 'so-1',
        status: 'success',
        time: now,
      },
      {
        id: 'act-seed-2',
        user_id: 'usr-1',
        user_name: 'Daffa',
        role: 'user',
        action: 'add_polygon',
        target_name: 'Kawasan Lahan Pangan Margadana',
        category_name: 'Sawah & Tani',
        object_id: 'so-3',
        status: 'success',
        time: now,
      },
    ],
    ssk_data: sskData,
    boundary_source: BOUNDARY_SOURCE,
    thematic_topics: createInitialThematicTopics(sskData),
    cctv_cameras: createInitialCctvCameras(sskData),
    development_plans: [],
    development_plans_demo: createDemoDevelopmentPlans(sskData),
    dev_plan_mode: 'real',
    dev_plans_v1: true,
    dev_plan_priority_weights: { urgensi: 35, spasial: 25, dukungan: 20, kesiapan: 20 },
    dev_plans_priority_v3: true,
    dev_plans_pokir_v1: true,
    dev_plans_pokir_v2: true,
  };
  seedAndSyncIpbCatalog(db);
  syncRichObjectsAndIcons(db);
  db.enriched_objects_icons_v1 = true;
  db.gmaps_verified_v2 = true;
  db.gmaps_verified_v3 = true;
  return db;
}

function migrateSquareBoundariesIfNeeded(parsed) {
  const needsMigration =
    parsed.boundary_source !== BOUNDARY_SOURCE ||
    parsed.ssk_data.some((k) => !Array.isArray(k.geometry) || k.geometry.length <= 6);

  if (!needsMigration) return false;

  const official = generateTegalKelurahanData();
  const byName = new Map(official.map((o) => [o.name.toUpperCase(), o]));

  parsed.ssk_data.forEach((item) => {
    const match = byName.get((item.name || '').toUpperCase().trim());
    if (match && match.geometry.length > 6) {
      item.geometry = match.geometry;
      item.kec = match.kec;
      item.code = match.code;
    }
  });
  parsed.boundary_source = BOUNDARY_SOURCE;
  return true;
}

function inferIpbTagForObject(obj) {
  if (obj.ipb_code) return null;
  const n = (obj.name || '').toLowerCase();
  const cat = obj.category_id;
  if (cat === 'cat-pendidikan' || /sma|smk|smp|sd|man |madrasah|slb|universitas|politeknik/.test(n)) {
    if (/\bslb\b/.test(n)) return { ipb_code: '12.4', opd: 'DISDIKBUD' };
    if (/universitas|politeknik|akademi|institut|stikes/.test(n)) return { ipb_code: '12.3', opd: 'DISDIKBUD' };
    if (/\b(sma|smk|man)\b/.test(n)) return { ipb_code: '12.1', opd: 'DISDIKBUD' };
    return { ipb_code: '12.2', opd: 'DISDIKBUD' };
  }
  if (cat === 'cat-kesehatan' || /rumah sakit|rsud|rsi /.test(n)) return { ipb_code: '13.1', opd: 'DINKES' };
  if (/terminal/.test(n)) return { ipb_code: '7.1', opd: 'DISHUB' };
  if (/stasiun/.test(n)) return { ipb_code: '7.2', opd: 'DISHUB' };
  if (cat === 'cat-ekonomi' || /pasar/.test(n)) return { ipb_code: '16.1', opd: 'DINKOPUKMPERDAG' };
  if (cat === 'cat-keuangan' || /\bbank\b|\bbpr\b/.test(n)) return { ipb_code: '18.2', opd: 'BAG. PEREKONOMIAN' };
  if (cat === 'cat-ibadah' || /masjid|gereja|klenteng|vihara|mushola/.test(n)) return { ipb_code: '15.1', opd: 'BAG. KESRA' };
  if (/alun-alun|taman/.test(n)) return { ipb_code: '19.1', opd: 'DLH' };
  if (cat === 'cat-pemerintahan' || /balai kota|kantor|bapperida|kecamatan|kelurahan/.test(n)) return { ipb_code: '11.3', opd: 'DISPERKIM' };
  return null;
}

function createInitialOsmIpbObjects(sskData) {
  const now = '2026-12-01T08:00:00.000Z';
  const items = Array.isArray(kotaTegalIpbOsmSeed?.items) ? kotaTegalIpbOsmSeed.items : [];
  const catColors = new Map(IPB_DEFAULT_CATEGORIES.map((c) => [c.id, c.color]));
  return items.map((item) =>
    attachKelurahanMeta(
      {
        id: item.id,
        name: item.name,
        type: 'point',
        category_id: item.category_id,
        color: catColors.get(item.category_id) || '#38bdf8',
        geometry: [item.lat, item.lng],
        radius: null,
        desc_text: item.desc_text,
        ipb_code: item.ipb_code,
        opd: item.opd,
        attributes: item.attributes || { Sumber: 'OpenStreetMap (Draf)', Kode_IPB: item.ipb_code, OPD: item.opd },
        photo_url: '',
        ref_url: '',
        verification_status: 'verified',
        user_id: 'usr-2',
        created_at: now,
        updated_at: now,
      },
      sskData
    )
  );
}

function ensureClustersInitialized(db) {
  if (!Array.isArray(db.clusters) || db.clusters.length === 0) {
    db.clusters = IPB_CLUSTERS.map((c) => ({ ...c }));
  }
  const clusterIds = new Set(db.clusters.map((c) => c.id));
  const fallbackId = db.clusters.find((c) => c.id === 'ekonomi_pemerintahan')?.id || db.clusters[0].id;
  const defaultCatById = new Map(IPB_DEFAULT_CATEGORIES.map((c) => [c.id, c]));
  (db.categories || []).forEach((c) => {
    const def = defaultCatById.get(c.id);
    if (!c.cluster_id || !clusterIds.has(c.cluster_id)) {
      c.cluster_id = def?.cluster_id && clusterIds.has(def.cluster_id) ? def.cluster_id : fallbackId;
    }
  });
}

function seedAndSyncIpbCatalog(db) {
  ensureClustersInitialized(db);
  const defaultCatById = new Map(IPB_DEFAULT_CATEGORIES.map((c) => [c.id, c]));
  db.categories.forEach((c) => {
    const def = defaultCatById.get(c.id);
    if (def && !c.cluster_id) c.cluster_id = def.cluster_id;
    else if (!c.cluster_id) c.cluster_id = 'ekonomi_pemerintahan';
  });
  IPB_DEFAULT_CATEGORIES.forEach((def) => {
    if (!db.categories.some((c) => c.id === def.id)) {
      db.categories.push({ ...def });
    }
  });

  if (!Array.isArray(db.ipb_indicators) || db.ipb_indicators.length === 0) {
    db.ipb_indicators = IPB_INDICATORS_2026.map((i) => ({ ...i }));
  }
  if (!db.ipb_params) {
    db.ipb_params = { ...IPB_DEFAULT_PARAMS };
  }

  db.spatial_objects.forEach((obj) => {
    const tag = inferIpbTagForObject(obj);
    if (tag) {
      obj.ipb_code = tag.ipb_code;
      obj.opd = tag.opd;
    }
  });

  if (!db.ipb_osm_seed_v1) {
    db.ipb_osm_seed_v1 = true;
    createInitialOsmIpbObjects(db.ssk_data).forEach((osmObj) => {
      const match = db.spatial_objects.find((existing) => {
        if (existing.name.toLowerCase() === osmObj.name.toLowerCase()) return true;
        if (existing.type === 'point' && Array.isArray(existing.geometry)) {
          return calculateDistance([existing.geometry, osmObj.geometry]) <= 35;
        }
        return false;
      });
      if (match) {
        if (!match.ipb_code) match.ipb_code = osmObj.ipb_code;
        if (!match.opd) match.opd = osmObj.opd;
      } else {
        db.spatial_objects.push(osmObj);
      }
    });
  }
}

function syncRichObjectsAndIcons(db) {
  const defaultCatById = new Map(IPB_DEFAULT_CATEGORIES.map((c) => [c.id, c]));
  const updatedIconCatIds = new Set([
    'cat-ibadah',
    'cat-keuangan',
    'cat-persampahan',
    'cat-pemakaman',
    'cat-sosial',
  ]);
  (db.categories || []).forEach((cat) => {
    const def = defaultCatById.get(cat.id);
    if (def && updatedIconCatIds.has(cat.id)) {
      cat.icon = def.icon;
    }
  });

  // Remove duplicate RS Kardinah (so-osm-1) if RSUD Kardinah Tegal (so-osm-4) is present
  const hasFullKardinah = db.spatial_objects.some(
    (o) => o.id === 'so-osm-4' || o.name.toLowerCase() === 'rsud kardinah tegal'
  );
  if (hasFullKardinah) {
    db.spatial_objects = db.spatial_objects.filter((o) => o.id !== 'so-osm-1');
  }

  // Strip legacy unverified so-rich-* seed items before applying Google-Maps-verified v2 seed
  db.spatial_objects = (db.spatial_objects || []).filter(
    (o) => !String(o.id || '').startsWith('so-rich-')
  );

  // Fix misclassified OSM seed items and refine default coordinates to Google-Maps-verified pins
  const osmFixes = {
    'so-osm-23': { category_id: 'cat-ekonomi', color: '#10b981', ipb_code: '', opd: 'DINKOPUKMPERDAG', icon: 'briefcase' },
    'so-osm-24': { category_id: 'cat-transportasi', color: '#0ea5e9', ipb_code: '7.2', opd: 'DISHUB', icon: 'wrench' },
    'so-osm-26': { category_id: 'cat-pendidikan', color: '#3b82f6', ipb_code: '12.3', opd: 'DISDIKBUD', icon: 'graduation-cap' },
    'so-osm-27': { category_id: 'cat-pendidikan', color: '#3b82f6', ipb_code: '12.3', opd: 'DISDIKBUD', icon: 'graduation-cap' },
    'so-1': { icon: 'trees', geometry: [-6.8674524, 109.1379123] },
    'so-2': {
      icon: 'navigation',
      geometry: [
        [-6.87785, 109.0769],
        [-6.87502, 109.10773],
        [-6.8694, 109.11835],
        [-6.86841, 109.12304],
        [-6.86963, 109.12932],
        [-6.8687, 109.138],
        [-6.87043, 109.14551],
        [-6.8682, 109.1535],
      ],
    },
    'so-3': { icon: 'wheat' },
    'so-4': { icon: 'hospital', geometry: [-6.885217, 109.1348453] },
    'so-edu-1': { geometry: [-6.8726739, 109.1418089] },
    'so-edu-2': { geometry: [-6.8590091, 109.1261297] },
    'so-edu-3': { geometry: [-6.8648686, 109.1337139] },
    'so-edu-6': { geometry: [-6.8515873, 109.1479113] },
    'so-edu-7': { geometry: [-6.8684774, 109.1079199] },
  };
  db.spatial_objects = db.spatial_objects.map((obj) => {
    const fix = osmFixes[obj.id];
    if (!fix) return obj;
    return attachKelurahanMeta({ ...obj, ...fix }, db.ssk_data);
  });

  // Append Google-Maps-verified Kota Tegal spatial objects (Points, Lines, Polygons, Circles)
  const now = '2026-12-05T10:30:00.000Z';
  const existingIds = new Set(db.spatial_objects.map((o) => o.id));
  const existingNames = new Set(db.spatial_objects.map((o) => (o.name || '').toLowerCase().trim()));
  const richItems = Array.isArray(kotaTegalRichObjectsSeed?.items) ? kotaTegalRichObjectsSeed.items : [];

  richItems.forEach((item) => {
    const normName = (item.name || '').toLowerCase().trim();
    if (existingIds.has(item.id) || existingNames.has(normName)) return;
    if ((item.type || 'point') === 'point' && Array.isArray(item.geometry)) {
      const tooCloseSameCat = db.spatial_objects.some(
        (existing) =>
          existing.type === 'point' &&
          existing.category_id === item.category_id &&
          Array.isArray(existing.geometry) &&
          calculateDistance([existing.geometry, item.geometry]) <= 20
      );
      if (tooCloseSameCat) return;
    }
    const cat = defaultCatById.get(item.category_id);
    const created = attachKelurahanMeta(
      {
        id: item.id,
        name: item.name,
        type: item.type || 'point',
        category_id: item.category_id,
        icon: item.icon || '',
        color: item.color || cat?.color || '#38bdf8',
        geometry: item.geometry,
        radius: item.radius ?? null,
        desc_text: item.desc_text || '',
        ipb_code: item.ipb_code || undefined,
        opd: item.opd || undefined,
        attributes: item.attributes || {},
        photo_url: '',
        ref_url: '',
        verification_status: 'verified',
        user_id: 'usr-2',
        created_at: now,
        updated_at: now,
      },
      db.ssk_data
    );
    db.spatial_objects.push(created);
    existingIds.add(created.id);
    existingNames.add(normName);
  });

  // Resolve and persist matching per-object icons for every spatial object
  const catById = new Map((db.categories || []).map((c) => [c.id, c]));
  db.spatial_objects.forEach((obj) => {
    const cat = catById.get(obj.category_id);
    obj.icon = resolveObjectIcon(obj, cat);
  });
}

function migrateV8SchemasIfNeeded(parsed) {
  let changed = false;

  // Migrate spatial_objects with verification_status, attributes & auto-detected kelurahan
  parsed.spatial_objects = parsed.spatial_objects.map((o) => {
    let next = o;
    if (!next.verification_status || next.kelurahan_name === undefined || !next.attributes) {
      changed = true;
      next = attachKelurahanMeta(
        { ...next, verification_status: next.verification_status || 'verified' },
        parsed.ssk_data
      );
    }
    return next;
  });

  if (!parsed.sectoral_seed_v1) {
    parsed.sectoral_seed_v1 = true;
    changed = true;
    if (!parsed.categories.some((c) => c.id === SECTORAL_PENDIDIKAN_CAT.id)) {
      parsed.categories.push(SECTORAL_PENDIDIKAN_CAT);
    }
    const existingIds = new Set(parsed.spatial_objects.map((o) => o.id));
    const existingNames = new Set(parsed.spatial_objects.map((o) => o.name.toLowerCase()));
    createInitialPendidikanObjects(parsed.ssk_data).forEach((eduObj) => {
      if (!existingIds.has(eduObj.id) && !existingNames.has(eduObj.name.toLowerCase())) {
        parsed.spatial_objects.push(eduObj);
      }
    });
  }

  if (!parsed.sectoral_enrich_v2) {
    parsed.sectoral_enrich_v2 = true;
    changed = true;
    if (!parsed.categories.some((c) => c.id === SECTORAL_PENDIDIKAN_CAT.id)) {
      parsed.categories.push(SECTORAL_PENDIDIKAN_CAT);
    }
    const eduSeedByName = new Map(
      createInitialPendidikanObjects(parsed.ssk_data).map((e) => [e.name.toLowerCase(), e])
    );
    parsed.spatial_objects.forEach((obj) => {
      const seed = eduSeedByName.get((obj.name || '').toLowerCase());
      if (seed && Object.keys(obj.attributes || {}).length === 0) {
        obj.attributes = { ...seed.attributes };
        if (!obj.category_id || obj.category_id === 'cat-fasum') {
          obj.category_id = SECTORAL_PENDIDIKAN_CAT.id;
          obj.color = SECTORAL_PENDIDIKAN_CAT.color;
        }
      }
    });
  }

  // Migrate thematic_topics with weights, multi-level & multi-mode schemas
  if (normalizeThematicTopicsList(parsed.thematic_topics)) {
    changed = true;
  }

  if (!Array.isArray(parsed.cctv_cameras)) {
    parsed.cctv_cameras = createInitialCctvCameras(parsed.ssk_data);
    changed = true;
  } else {
    parsed.cctv_cameras = parsed.cctv_cameras.map((cam) =>
      cam.kelurahan_name !== undefined ? cam : attachCctvKelurahanMeta(cam, parsed.ssk_data)
    );
    const existingIds = new Set(parsed.cctv_cameras.map((c) => c.id));
    LIVE_SEMARANG_CCTV_SEEDS.forEach((seed) => {
      if (!existingIds.has(seed.id)) {
        parsed.cctv_cameras.push(attachCctvKelurahanMeta(seed, parsed.ssk_data));
        changed = true;
      }
    });
  }

  if (!parsed.ipb_2026_seed_v1) {
    parsed.ipb_2026_seed_v1 = true;
    changed = true;
    seedAndSyncIpbCatalog(parsed);
  }

  if (!parsed.enriched_objects_icons_v1 || !parsed.gmaps_verified_v2 || !parsed.gmaps_verified_v3) {
    parsed.enriched_objects_icons_v1 = true;
    parsed.gmaps_verified_v2 = true;
    parsed.gmaps_verified_v3 = true;
    changed = true;
    syncRichObjectsAndIcons(parsed);
  }

  if (!Array.isArray(parsed.clusters) || parsed.clusters.length === 0) {
    ensureClustersInitialized(parsed);
    changed = true;
  }

  if (!parsed.dev_plans_v1) {
    parsed.dev_plans_v1 = true;
    if (!Array.isArray(parsed.development_plans)) parsed.development_plans = [];
    if (!Array.isArray(parsed.development_plans_demo) || parsed.development_plans_demo.length === 0) {
      parsed.development_plans_demo = createDemoDevelopmentPlans(parsed.ssk_data);
    }
    if (parsed.dev_plan_mode !== 'real' && parsed.dev_plan_mode !== 'demo') {
      parsed.dev_plan_mode = 'real';
    }
    changed = true;
  }

  if (!parsed.dev_plans_priority_v3) {
    parsed.dev_plans_priority_v3 = true;
    if (!parsed.dev_plan_priority_weights || typeof parsed.dev_plan_priority_weights !== 'object') {
      parsed.dev_plan_priority_weights = { urgensi: 35, spasial: 25, dukungan: 20, kesiapan: 20 };
    }
    parsed.development_plans_demo = createDemoDevelopmentPlans(parsed.ssk_data);
    if (Array.isArray(parsed.development_plans)) {
      let seq = 1;
      parsed.development_plans.forEach((p) => {
        if (p && (p.status === 'usulan_warga' || String(p.id || '').startsWith('dp-usulan-'))) {
          p.is_citizen_origin = true;
          if (!p.tracking_code) {
            const yr = Number(p.tahun_mulai) || new Date().getFullYear();
            p.tracking_code = `USL-${yr}-${String(seq++).padStart(3, '0')}`;
          }
          if (!p.priority_eval) {
            p.priority_eval = {
              urgensi_level: 3,
              kesiapan_level: 2,
              override_tier: '',
              decision_status: p.status === 'usulan_warga' ? 'menunggu_kajian' : 'diterima_rkpd',
              decision_reason: 'Tercatat otomatis pada sistem prioritas usulan warga.',
              evaluated_by: '',
              evaluated_at: '',
            };
          }
        }
      });
    }
    changed = true;
  }

  if (!parsed.dev_plans_pokir_v1 || !parsed.dev_plans_pokir_v2) {
    parsed.dev_plans_pokir_v1 = true;
    parsed.dev_plans_pokir_v2 = true;
    parsed.development_plans_demo = createDemoDevelopmentPlans(parsed.ssk_data);
    changed = true;
  }

  return changed;
}

function loadDatabase() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.spatial_objects) && Array.isArray(parsed.ssk_data)) {
        if (!Array.isArray(parsed.thematic_topics) || parsed.thematic_topics.length === 0) {
          parsed.thematic_topics = createInitialThematicTopics(parsed.ssk_data);
        }
        const m1 = migrateSquareBoundariesIfNeeded(parsed);
        const m2 = migrateV8SchemasIfNeeded(parsed);
        if (m1 || m2) {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
        }
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Gagal membaca storage lokal, memuat data awal.', err);
  }
  const fresh = buildDefaultDatabase();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
  return fresh;
}

const listeners = new Set();

export const appState = {
  db: loadDatabase(),
  currentUser: {
    id: 'visitor-id',
    name: 'Visitor',
    email: 'visitor@sinergi-tegal.id',
    role: 'visitor',
  },
  activePage: 'landing',
  adminActiveTab: 'overview',
  activeTopicId: null,
  sidebarOpen: false,
  pendingTextDraw: false,
  pendingImportData: [],
};

appState.activeTopicId = appState.db.thematic_topics[0]?.id || null;

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notifyChange(scope = 'all') {
  persistDB();
  listeners.forEach((fn) => fn(scope));
}

/**
 * Kait integrasi backend (Supabase). Tanpa kait, aplikasi berjalan murni lokal.
 *  - onPersist():  dipanggil setelah setiap simpan lokal (sinkronisasi ke server)
 *  - roleGuard(r): kembalikan false untuk membatalkan pergantian peran lokal
 *  - beforeReset()/afterReset(): membungkus reset database lokal
 */
let remoteHooks = {};

export function registerRemoteHooks(hooks = {}) {
  remoteHooks = { ...hooks };
}

export function persistDB() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appState.db));
  } catch (err) {
    console.error('Gagal menyimpan database lokal:', err);
  }
  try {
    remoteHooks.onPersist?.();
  } catch (err) {
    console.error('Kait sinkronisasi gagal:', err);
  }
}

export function resetLocalDatabase() {
  remoteHooks.beforeReset?.();
  appState.db = buildDefaultDatabase();
  appState.activeTopicId = appState.db.thematic_topics[0]?.id || null;
  notifyChange('reset');
  remoteHooks.afterReset?.();
}

const VISITOR_USER = {
  id: 'visitor-id',
  name: 'Visitor',
  email: 'visitor@sinergi-tegal.id',
  role: 'visitor',
};

/** Menetapkan pengguna aktif dari sesi autentikasi (null = Visitor). */
export function setCurrentUser(user) {
  appState.currentUser = user ? { ...user } : { ...VISITOR_USER };
  notifyChange('role');
}

/** Memastikan topik tematik aktif masih valid setelah data diganti dari server. */
export function ensureActiveTopicValid() {
  if (!Array.isArray(appState.db.thematic_topics)) {
    appState.db.thematic_topics = createInitialThematicTopics(appState.db.ssk_data);
  }
  normalizeThematicTopicsList(appState.db.thematic_topics);
  const topics = appState.db.thematic_topics || [];
  if (!topics.some((t) => t.id === appState.activeTopicId)) {
    appState.activeTopicId = topics[0]?.id || null;
  }
}

export function getActiveTopic() {
  if (!appState.db.thematic_topics.length) {
    appState.db.thematic_topics = createInitialThematicTopics(appState.db.ssk_data);
  }
  const found = appState.db.thematic_topics.find((t) => t.id === appState.activeTopicId);
  const active = found || appState.db.thematic_topics[0];
  appState.activeTopicId = active.id;
  if (active.scoresByYear && active.activeYear) {
    active.scores = active.scoresByYear[active.activeYear] || {};
  }
  return active;
}

export function getUserContributionStats(userId) {
  const list = appState.db.spatial_objects.filter((o) => o.user_id === userId);
  const points = list.filter((o) => o.type === 'point').length;
  const lines = list.filter((o) => o.type === 'line').length;
  const polygons = list.filter((o) => o.type === 'polygon').length;
  const circles = list.filter((o) => o.type === 'circle').length;
  return { points, lines, polygons, circles, total: points + lines + polygons + circles };
}

export function logActivity(action, targetName, categoryName = '', objectId = null) {
  const user = appState.currentUser;
  const entry = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    user_id: user.id === 'visitor-id' ? null : user.id,
    user_name: user.name,
    role: user.role,
    action,
    target_name: targetName,
    category_name: categoryName,
    object_id: objectId ? String(objectId) : null,
    status: 'success',
    time: new Date().toISOString(),
  };
  appState.db.activities.unshift(entry);
  persistDB();
  return entry;
}

export function switchRole(role) {
  if (remoteHooks.roleGuard && remoteHooks.roleGuard(role) === false) return;
  if (role === 'admin') {
    const adminUser = appState.db.users.find((u) => u.role === 'admin') || {
      id: 'usr-2',
      name: 'Rizky',
      email: 'rizky@sinergi-tegal.id',
      role: 'admin',
    };
    appState.currentUser = { ...adminUser };
  } else if (role === 'user') {
    const regUser = appState.db.users.find((u) => u.role === 'user' && !u.is_blocked) || {
      id: 'usr-1',
      name: 'Daffa',
      email: 'daffa@sinergi-tegal.id',
      role: 'user',
    };
    appState.currentUser = { ...regUser };
  } else {
    appState.currentUser = {
      id: 'visitor-id',
      name: 'Visitor',
      email: 'visitor@sinergi-tegal.id',
      role: 'visitor',
    };
  }
  notifyChange('role');
}

export function upsertSpatialObject(record, editId = '') {
  const now = new Date().toISOString();
  const category = appState.db.categories.find((c) => c.id === record.category_id);
  const resolvedIcon = (typeof record.icon === 'string' && record.icon.trim())
    ? record.icon.trim()
    : resolveObjectIcon(record, category);

  if (editId) {
    const idx = appState.db.spatial_objects.findIndex((o) => o.id === editId);
    if (idx !== -1) {
      const updated = attachKelurahanMeta(
        {
          ...appState.db.spatial_objects[idx],
          ...record,
          icon: resolvedIcon,
          updated_at: now,
        },
        appState.db.ssk_data
      );
      appState.db.spatial_objects[idx] = updated;
      logActivity('edit_object', record.name, category?.name || 'Unknown', editId);
      notifyChange('spatial');
      return updated;
    }
  }

  const verification_status = appState.currentUser.role === 'admin' ? 'verified' : 'pending';
  const created = attachKelurahanMeta(
    {
      id: `so-${Date.now()}`,
      ...record,
      icon: resolvedIcon,
      verification_status,
      user_id: appState.currentUser.id,
      created_at: now,
      updated_at: now,
    },
    appState.db.ssk_data
  );
  appState.db.spatial_objects.push(created);
  logActivity(`add_${record.type}`, record.name, category?.name || 'Unknown', created.id);
  notifyChange('spatial');
  return created;
}

export function updateSpatialObjectGeometry(id, geometry, radius = null) {
  const idx = appState.db.spatial_objects.findIndex((o) => o.id === id);
  if (idx === -1) return null;

  const existing = appState.db.spatial_objects[idx];
  const updated = attachKelurahanMeta(
    {
      ...existing,
      geometry,
      radius: radius !== null ? radius : existing.radius,
      updated_at: new Date().toISOString(),
    },
    appState.db.ssk_data
  );
  appState.db.spatial_objects[idx] = updated;
  logActivity('edit_geometry', existing.name, updated.kelurahan_name || '', id);
  notifyChange('spatial');
  return updated;
}

export function setSpatialObjectVerification(id, status) {
  const obj = appState.db.spatial_objects.find((o) => o.id === id);
  if (!obj) return null;
  obj.verification_status = status;
  obj.updated_at = new Date().toISOString();
  logActivity('verify_object', `${obj.name} (${status.toUpperCase()})`, obj.kelurahan_name || '', id);
  notifyChange('spatial');
  return obj;
}

export function deleteSpatialObject(id) {
  const obj = appState.db.spatial_objects.find((o) => o.id === id);
  if (!obj) return null;
  appState.db.spatial_objects = appState.db.spatial_objects.filter((o) => o.id !== id);
  logActivity(`delete_${obj.type}`, obj.name, '', id);
  notifyChange('spatial');
  return obj;
}

export function bulkImportSpatialObjects(items) {
  const now = new Date().toISOString();
  const status = appState.currentUser.role === 'admin' ? 'verified' : 'pending';
  const catById = new Map((appState.db.categories || []).map((c) => [c.id, c]));
  const created = items.map((item, idx) => {
    const category = catById.get(item.category_id);
    const icon = (typeof item.icon === 'string' && item.icon.trim())
      ? item.icon.trim()
      : resolveObjectIcon(item, category);
    return attachKelurahanMeta(
      {
        ...item,
        icon,
        id: `so-imp-${Date.now()}-${idx}`,
        verification_status: status,
        user_id: appState.currentUser.id,
        created_at: now,
        updated_at: now,
      },
      appState.db.ssk_data
    );
  });
  appState.db.spatial_objects.push(...created);
  logActivity('add_import', `${created.length} Objek GIS`, 'Impor Batch');
  notifyChange('spatial');
  return created;
}

export function getClusters() {
  return Array.isArray(appState.db.clusters) && appState.db.clusters.length
    ? appState.db.clusters
    : IPB_CLUSTERS;
}

function resolveValidClusterId(clusterId) {
  const clusters = getClusters();
  if (clusterId && clusters.some((c) => c.id === clusterId)) return clusterId;
  return clusters.find((c) => c.id === 'ekonomi_pemerintahan')?.id || clusters[0]?.id || 'ekonomi_pemerintahan';
}

export function createCategory({ name, color, icon, description, cluster_id }) {
  const cat = {
    id: `cat-${Date.now()}`,
    name,
    icon,
    color,
    cluster_id: resolveValidClusterId(cluster_id),
    description,
  };
  appState.db.categories.push(cat);
  logActivity('create_category', name, name);
  notifyChange('categories');
  return cat;
}

export function updateCategory(catId, { name, color, icon, description, cluster_id }) {
  const cat = appState.db.categories.find((c) => c.id === catId);
  if (!cat) return null;
  if (name !== undefined) cat.name = String(name).trim();
  if (color !== undefined) cat.color = color;
  if (icon !== undefined) cat.icon = icon;
  if (description !== undefined) cat.description = description;
  if (cluster_id !== undefined) cat.cluster_id = resolveValidClusterId(cluster_id);
  logActivity('edit_category', cat.name, cat.name, cat.id);
  notifyChange('categories');
  return cat;
}

export function updateCategoryCluster(catId, clusterId) {
  const cat = appState.db.categories.find((c) => c.id === catId);
  const cluster = getClusters().find((cl) => cl.id === clusterId);
  if (!cat || !cluster) return null;
  cat.cluster_id = cluster.id;
  logActivity('edit_category_cluster', `${cat.name} -> ${cluster.name}`, cluster.name, cat.id);
  notifyChange('categories');
  return { cat, cluster };
}

export function upsertCluster({ name, icon, color, description }, editId = '') {
  ensureClustersInitialized(appState.db);
  const cleanName = String(name || '').trim();
  if (!cleanName) return null;

  if (editId) {
    const existing = appState.db.clusters.find((c) => c.id === editId);
    if (existing) {
      existing.name = cleanName;
      existing.icon = icon || existing.icon || 'folder-tree';
      existing.color = color || existing.color || '#38bdf8';
      existing.description = description !== undefined ? String(description).trim() : existing.description || '';
      logActivity('edit_cluster', cleanName, cleanName, existing.id);
      notifyChange('categories');
      return existing;
    }
  }

  const created = {
    id: `cl-${Date.now()}`,
    name: cleanName,
    icon: icon || 'folder-tree',
    color: color || '#38bdf8',
    description: String(description || '').trim(),
  };
  appState.db.clusters.push(created);
  logActivity('create_cluster', cleanName, cleanName, created.id);
  notifyChange('categories');
  return created;
}

export function moveClusterOrder(clusterId, delta) {
  ensureClustersInitialized(appState.db);
  const list = appState.db.clusters;
  const idx = list.findIndex((c) => c.id === clusterId);
  const nextIdx = idx + delta;
  if (idx === -1 || nextIdx < 0 || nextIdx >= list.length) return false;
  [list[idx], list[nextIdx]] = [list[nextIdx], list[idx]];
  notifyChange('categories');
  return true;
}

export function deleteClusterById(clusterId, fallbackClusterId = '') {
  ensureClustersInitialized(appState.db);
  if (appState.db.clusters.length <= 1) return null;
  const removed = appState.db.clusters.find((c) => c.id === clusterId);
  if (!removed) return null;

  const remaining = appState.db.clusters.filter((c) => c.id !== clusterId);
  const target = remaining.find((c) => c.id === fallbackClusterId) || remaining[0];
  let reassignedCount = 0;
  appState.db.categories.forEach((cat) => {
    if (cat.cluster_id === clusterId) {
      cat.cluster_id = target.id;
      reassignedCount++;
    }
  });
  appState.db.clusters = remaining;
  logActivity('delete_cluster', `${removed.name} -> ${target.name}`, target.name, clusterId);
  notifyChange('categories');
  return { removed, target, reassignedCount };
}

export function ensureCategoryExists(catDef) {
  if (!catDef) return 'cat-fasum';
  const existing = appState.db.categories.find(
    (c) => c.id === catDef.id || c.name.toLowerCase() === catDef.name.toLowerCase()
  );
  if (existing) return existing.id;

  const created = {
    id: catDef.id || `cat-${Date.now()}`,
    name: catDef.name,
    icon: catDef.icon || 'map-pin',
    color: catDef.color || '#38bdf8',
    cluster_id: resolveValidClusterId(catDef.cluster_id),
    description: catDef.description || '',
  };
  appState.db.categories.push(created);
  logActivity('create_category', created.name, created.name);
  notifyChange('categories');
  return created.id;
}

export function deleteCategoryById(catId) {
  const cat = appState.db.categories.find((c) => c.id === catId);
  if (!cat) return null;
  appState.db.spatial_objects.forEach((o) => {
    if (o.category_id === catId) o.category_id = null;
  });
  appState.db.categories = appState.db.categories.filter((c) => c.id !== catId);
  logActivity('delete_category', cat.name);
  notifyChange('categories');
  return cat;
}

export function mergeCategories(srcId, targetId) {
  const srcCat = appState.db.categories.find((c) => c.id === srcId);
  const targetCat = appState.db.categories.find((c) => c.id === targetId);
  if (!srcCat || !targetCat || srcId === targetId) return null;

  appState.db.spatial_objects.forEach((o) => {
    if (o.category_id === srcId) o.category_id = targetId;
  });
  appState.db.categories = appState.db.categories.filter((c) => c.id !== srcId);
  logActivity('merge_category', `${srcCat.name} -> ${targetCat.name}`);
  notifyChange('categories');
  return { srcCat, targetCat };
}

export function toggleUserBlockById(userId) {
  const user = appState.db.users.find((u) => u.id === userId);
  if (!user) return null;
  user.is_blocked = !user.is_blocked;
  logActivity('block_user', `${user.name} (${user.is_blocked ? 'Blocked' : 'Active'})`);
  notifyChange('users');
  return user;
}

export function saveThematicScoresForActive(scoreMap, { replaceYear = false } = {}) {
  const topic = getActiveTopic();
  const year = topic.activeYear || '2026';
  const mode = topic.valueMode || 'index_1_4';
  if (!topic.scoresByYear) topic.scoresByYear = {};
  if (replaceYear || !topic.scoresByYear[year]) topic.scoresByYear[year] = {};

  Object.entries(scoreMap || {}).forEach(([unitId, indScores]) => {
    if (!topic.scoresByYear[year][unitId]) topic.scoresByYear[year][unitId] = {};
    const target = topic.scoresByYear[year][unitId];

    Object.entries(indScores || {}).forEach(([key, rawVal]) => {
      if (mode === 'index_1_4') {
        target[key] = Math.max(1, Math.min(4, parseInt(rawVal, 10) || 1));
      } else if (mode === 'numeric') {
        if (rawVal === '' || rawVal === null || rawVal === undefined) {
          delete target[key];
        } else {
          const num = Number(rawVal);
          if (Number.isFinite(num) && num >= 0) {
            target[key] = Math.round(num * 100) / 100;
          } else {
            delete target[key];
          }
        }
      } else {
        // category
        if (rawVal === '' || rawVal === null || rawVal === undefined) {
          delete target[key];
        } else if (key === 'lokasi_sk') {
          target[key] = Number(rawVal) ? 1 : 0;
        } else {
          target[key] = String(rawVal).trim();
        }
      }
    });

    if (Object.keys(target).length === 0) {
      delete topic.scoresByYear[year][unitId];
    }
  });

  topic.scores = topic.scoresByYear[year];
  logActivity('edit_matrix', `Data ${topic.title} (${year})`);
  notifyChange('thematic');
  return topic;
}

export function setActiveTopicYear(year) {
  const topic = getActiveTopic();
  if (!topic.scoresByYear) topic.scoresByYear = {};
  if (!topic.scoresByYear[year]) topic.scoresByYear[year] = {};
  topic.activeYear = year;
  topic.scores = topic.scoresByYear[year];
  notifyChange('thematic');
  return topic;
}

export function addYearToActiveTopic(newYear) {
  const topic = getActiveTopic();
  const yrStr = String(newYear).trim();
  if (!yrStr) return null;
  if (!Array.isArray(topic.years)) topic.years = [];
  if (!topic.years.includes(yrStr)) {
    topic.years.push(yrStr);
    topic.years.sort();
  }
  if (!topic.scoresByYear) topic.scoresByYear = {};
  if (!topic.scoresByYear[yrStr]) {
    topic.scoresByYear[yrStr] = JSON.parse(JSON.stringify(topic.scores || {}));
  }
  topic.activeYear = yrStr;
  topic.scores = topic.scoresByYear[yrStr];
  logActivity('create_matrix', `${topic.title} (Tahun ${yrStr})`);
  notifyChange('thematic');
  return topic;
}

export function createThematicTopic(title, indicatorDefs, options = {}) {
  const unitLevel = options.unitLevel === 'rt' ? 'rt' : 'kelurahan';
  const valueMode = ['index_1_4', 'numeric', 'category'].includes(options.valueMode)
    ? options.valueMode
    : 'index_1_4';
  const unitLabel = String(options.unitLabel || 'Unit').trim() || 'Unit';
  const allowDensity = Boolean(options.allowDensity && valueMode === 'numeric');

  let indicators;
  if (valueMode === 'category') {
    indicators = [
      { key: 'status', name: indicatorDefs?.[0]?.name || 'Kategori Wilayah', weight: 100 },
    ];
  } else {
    indicators = (indicatorDefs || []).map((item, idx) => {
      const name = typeof item === 'string' ? item : item.name;
      const weight = typeof item === 'object' && item.weight ? Number(item.weight) : 100;
      const indUnit = typeof item === 'object' && item.unit ? String(item.unit).trim() : unitLabel;
      return {
        key: `ind_${Date.now()}_${idx}`,
        name,
        ...(valueMode === 'numeric' ? { unit: indUnit } : {}),
        weight: Math.max(1, weight),
      };
    });
  }

  const year = String(new Date().getFullYear());
  const yearScores = {};
  if (unitLevel === 'kelurahan' && valueMode === 'index_1_4') {
    appState.db.ssk_data.forEach((item, rIdx) => {
      yearScores[item.id] = {};
      indicators.forEach((ind, cIdx) => {
        yearScores[item.id][ind.key] = ((rIdx + cIdx) % 4) + 1;
      });
    });
  }

  const newTopic = {
    id: `topic-${Date.now()}`,
    title,
    unitLevel,
    valueMode,
    ...(valueMode === 'numeric'
      ? { unitLabel, allowDensity, primaryMetric: indicators[0]?.key || '' }
      : {}),
    ...(valueMode === 'category'
      ? {
          primaryMetric: 'status',
          categories: Array.isArray(options.categories) && options.categories.length
            ? options.categories
            : [
                { key: 'tidak_ada', label: 'Aman / Tidak Ada', color: '#22c55e' },
                { key: 'ringan', label: 'Kategori Ringan / Rendah', color: '#f59e0b' },
                { key: 'sedang', label: 'Kategori Sedang / Menengah', color: '#ef4444' },
                { key: 'tinggi', label: 'Kategori Tinggi / Berat', color: '#991b1b' },
              ],
        }
      : {}),
    indicators,
    years: [year],
    activeYear: year,
    scoresByYear: { [year]: yearScores },
    scores: yearScores,
  };

  appState.db.thematic_topics.push(newTopic);
  appState.activeTopicId = newTopic.id;
  logActivity('create_matrix', title);
  notifyChange('thematic');
  return newTopic;
}

export function createOrUpdateThematicTopicFromAggregate({
  id,
  title,
  indicators,
  scoresByKelId,
  year = String(new Date().getFullYear()),
}) {
  const yrStr = String(year);
  const existing = appState.db.thematic_topics.find((t) => t.id === id);

  if (existing) {
    existing.title = title;
    existing.indicators = indicators;
    if (!Array.isArray(existing.years)) existing.years = [];
    if (!existing.years.includes(yrStr)) existing.years.push(yrStr);
    if (!existing.scoresByYear) existing.scoresByYear = {};
    existing.scoresByYear[yrStr] = scoresByKelId;
    existing.activeYear = yrStr;
    existing.scores = scoresByKelId;
    appState.activeTopicId = existing.id;
    logActivity('edit_matrix', `${title} (${yrStr})`);
    notifyChange('thematic');
    return existing;
  }

  const created = {
    id: id || `topic-agg-${Date.now()}`,
    title,
    indicators,
    years: [yrStr],
    activeYear: yrStr,
    scoresByYear: { [yrStr]: scoresByKelId },
    scores: scoresByKelId,
  };
  appState.db.thematic_topics.push(created);
  appState.activeTopicId = created.id;
  logActivity('create_matrix', title);
  notifyChange('thematic');
  return created;
}

export function updateActiveTopicIndicators(newTitle, indicatorEntries) {
  const topic = getActiveTopic();
  topic.title = newTitle;
  const oldByKey = Object.fromEntries((topic.indicators || []).map((i) => [i.key, i]));
  const updatedIndicators = indicatorEntries.map((entry, idx) => ({
    key: entry.key || `ind_${Date.now()}_${idx}`,
    name: entry.name,
    ...(entry.unit || oldByKey[entry.key]?.unit
      ? { unit: entry.unit || oldByKey[entry.key]?.unit }
      : {}),
    weight: Math.max(1, Number(entry.weight) || 1),
  }));
  topic.indicators = updatedIndicators;
  if (!topic.primaryMetric || !updatedIndicators.some((i) => i.key === topic.primaryMetric)) {
    topic.primaryMetric = updatedIndicators[0]?.key || '';
  }

  const years = Array.isArray(topic.years) && topic.years.length ? topic.years : ['2026'];
  years.forEach((yr) => {
    if (!topic.scoresByYear[yr]) topic.scoresByYear[yr] = {};
    if ((topic.unitLevel || 'kelurahan') === 'kelurahan' && (topic.valueMode || 'index_1_4') === 'index_1_4') {
      appState.db.ssk_data.forEach((item) => {
        if (!topic.scoresByYear[yr][item.id]) topic.scoresByYear[yr][item.id] = {};
        updatedIndicators.forEach((ind) => {
          if (topic.scoresByYear[yr][item.id][ind.key] === undefined) {
            topic.scoresByYear[yr][item.id][ind.key] = 1;
          }
        });
      });
    }
  });
  topic.scores = topic.scoresByYear[topic.activeYear] || {};

  logActivity('edit_matrix', topic.title);
  notifyChange('thematic');
  return topic;
}

export function deleteActiveTopic() {
  if (appState.db.thematic_topics.length <= 1) return null;
  const topic = getActiveTopic();
  markBuiltInRtDeleted(topic.id);
  appState.db.thematic_topics = appState.db.thematic_topics.filter((t) => t.id !== topic.id);
  appState.activeTopicId = appState.db.thematic_topics[0].id;
  logActivity('delete_matrix', topic.title);
  notifyChange('thematic');
  return topic;
}

export function addKelurahan(kec, name) {
  const baseLat = -6.8694;
  const baseLng = 109.1256;
  const id = `kel-${Date.now()}`;
  const item = {
    id,
    kec: kec.toUpperCase(),
    name: name.toUpperCase(),
    code: '',
    geometry: [
      [baseLat, baseLng],
      [baseLat + 0.005, baseLng],
      [baseLat + 0.005, baseLng + 0.005],
      [baseLat, baseLng + 0.005],
      [baseLat, baseLng],
    ],
  };
  appState.db.ssk_data.push(item);
  appState.db.thematic_topics.forEach((t) => {
    if ((t.unitLevel || 'kelurahan') === 'rt') return;
    const years = Array.isArray(t.years) ? t.years : ['2026'];
    years.forEach((yr) => {
      if (!t.scoresByYear[yr]) t.scoresByYear[yr] = {};
      if ((t.valueMode || 'index_1_4') === 'index_1_4') {
        t.scoresByYear[yr][id] = {};
        t.indicators.forEach((ind) => {
          t.scoresByYear[yr][id][ind.key] = 1;
        });
      }
    });
    t.scores = t.scoresByYear[t.activeYear] || {};
  });
  logActivity('add_kelurahan', item.name, item.kec);
  notifyChange('thematic');
  return item;
}

export function deleteKelurahan(id) {
  const item = appState.db.ssk_data.find((k) => k.id === id);
  if (!item) return null;
  appState.db.ssk_data = appState.db.ssk_data.filter((k) => k.id !== id);
  logActivity('delete_kelurahan', item.name);
  notifyChange('thematic');
  return item;
}

export function updateKelurahanBoundariesFromGeoJSON(geo) {
  if (!geo || !Array.isArray(geo.features)) return 0;
  let updatedCount = 0;

  geo.features.forEach((f) => {
    const props = f.properties || {};
    const kelName = (
      props.name ||
      props.village ||
      props.WADMKD ||
      props.NAMOBJ ||
      props.KELURAHAN ||
      props.DESA ||
      ''
    )
      .toUpperCase()
      .trim();
    if (!kelName || !f.geometry) return;

    const match = appState.db.ssk_data.find(
      (k) => k.name.toUpperCase() === kelName || kelName.includes(k.name.toUpperCase())
    );
    if (!match) return;

    const polyCoords = extractLeafletCoords(f.geometry);

    if (polyCoords.length > 2) {
      match.geometry = polyCoords;
      updatedCount++;
    }
  });

  if (updatedCount > 0) {
    appState.db.spatial_objects = appState.db.spatial_objects.map((o) =>
      attachKelurahanMeta(o, appState.db.ssk_data)
    );
    if (Array.isArray(appState.db.cctv_cameras)) {
      appState.db.cctv_cameras = appState.db.cctv_cameras.map((c) =>
        attachCctvKelurahanMeta(c, appState.db.ssk_data)
      );
    }
    ['development_plans', 'development_plans_demo'].forEach((bucket) => {
      if (Array.isArray(appState.db[bucket])) {
        appState.db[bucket] = appState.db[bucket].map((p) => {
          const det = detectKelurahan(p.geometry_type, p.geometry, appState.db.ssk_data);
          return {
            ...p,
            kelurahan_id: det ? det.kelurahan_id : null,
            kelurahan_name: det ? det.kelurahan_name : p.kelurahan_name || 'Kota Tegal',
            kecamatan: det ? det.kecamatan : p.kecamatan || '-',
            village_code: det ? det.village_code : p.village_code || '',
          };
        });
      }
    });
    logActivity('edit_boundary', `${updatedCount} Batas Kelurahan`);
    notifyChange('thematic');
  }
  return updatedCount;
}

export function upsertCctvCamera(record, editId = '') {
  if (!Array.isArray(appState.db.cctv_cameras)) appState.db.cctv_cameras = [];
  const now = new Date().toISOString();
  const payload = attachCctvKelurahanMeta(
    {
      name: String(record.name || '').trim(),
      agency: String(record.agency || 'Dishub / Diskominfo Kota Tegal').trim(),
      category: record.category || 'lalu_lintas',
      lat: Number(record.lat),
      lng: Number(record.lng),
      feed_type: record.feed_type || 'simulation',
      stream_url: String(record.stream_url || '').trim(),
      status: record.status || (record.stream_url ? 'online' : 'standby'),
      notes: String(record.notes || '').trim(),
      updated_at: now,
    },
    appState.db.ssk_data
  );

  if (editId) {
    const idx = appState.db.cctv_cameras.findIndex((c) => c.id === editId);
    if (idx !== -1) {
      const updated = { ...appState.db.cctv_cameras[idx], ...payload };
      appState.db.cctv_cameras[idx] = updated;
      logActivity('edit_cctv', updated.name, updated.agency, editId);
      notifyChange('cctv');
      return updated;
    }
  }

  const created = {
    id: `cctv-${Date.now()}`,
    ...payload,
  };
  appState.db.cctv_cameras.push(created);
  logActivity('add_cctv', created.name, created.agency, created.id);
  notifyChange('cctv');
  return created;
}

export function updateIpbIndicator(code, patch) {
  const list = appState.db.ipb_indicators || [];
  const item = list.find((i) => i.code === code);
  if (!item) return null;
  Object.assign(item, patch);
  logActivity('edit_ipb', `${item.code} ${item.indicator}`, item.opd);
  notifyChange('ipb');
  return item;
}

export function bulkUpdateIpbIndicators(updates) {
  const list = appState.db.ipb_indicators || [];
  const byCode = new Map(list.map((i) => [i.code, i]));
  let count = 0;
  (updates || []).forEach(({ code, patch }) => {
    const target = byCode.get(code);
    if (target && patch) {
      Object.assign(target, patch);
      count++;
    }
  });
  if (count > 0) {
    logActivity('import_ipb', `${count} Indikator IPB`, 'Form IPB 2026');
    notifyChange('ipb');
  }
  return count;
}

export function updateIpbParams(paramsPatch, applyToPopulationRows = true) {
  appState.db.ipb_params = { ...(appState.db.ipb_params || {}), ...paramsPatch };
  if (applyToPopulationRows && Array.isArray(appState.db.ipb_indicators)) {
    const pop = Number(appState.db.ipb_params.population);
    const area = Number(appState.db.ipb_params.urbanAreaHa);
    const poor = Number(appState.db.ipb_params.poorPopulation);
    appState.db.ipb_indicators.forEach((ind) => {
      if (/^Jumlah Penduduk/i.test(ind.numLabel)) ind.numVal = pop;
      if (/^Total Penduduk$/i.test(ind.denLabel) || /^Total Penduduk Perkotaan$/i.test(ind.denLabel) || /^Jumlah Penduduk Perkotaan$/i.test(ind.denLabel)) {
        ind.denVal = pop;
      }
      if (/Luas.*Perkotaan/i.test(ind.numLabel)) ind.numVal = area;
      if (/Total Penduduk Miskin/i.test(ind.denLabel)) ind.denVal = poor;
    });
  }
  logActivity('edit_ipb_params', `Penduduk ${appState.db.ipb_params.population}`, 'IPB 2026');
  notifyChange('ipb');
  return appState.db.ipb_params;
}

export function deleteCctvCamera(id) {
  if (!Array.isArray(appState.db.cctv_cameras)) return null;
  const cam = appState.db.cctv_cameras.find((c) => c.id === id);
  if (!cam) return null;
  appState.db.cctv_cameras = appState.db.cctv_cameras.filter((c) => c.id !== id);
  logActivity('delete_cctv', cam.name, cam.agency, id);
  notifyChange('cctv');
  return cam;
}

/**
 * Pluggable async repository facade (Local -> Supabase -> Server Pemkot Tegal).
 */
export const repository = {
  getSnapshot: async () => appState.db,
  saveSpatialObject: async (rec, editId = '') => upsertSpatialObject(rec, editId),
  updateGeometry: async (id, geom, radius = null) => updateSpatialObjectGeometry(id, geom, radius),
  verifySpatialObject: async (id, status) => setSpatialObjectVerification(id, status),
  removeSpatialObject: async (id) => deleteSpatialObject(id),
  importSpatialObjects: async (items) => bulkImportSpatialObjects(items),
  saveThematicScores: async (scoreMap) => saveThematicScoresForActive(scoreMap),
  saveCctvCamera: async (rec, editId = '') => upsertCctvCamera(rec, editId),
  removeCctvCamera: async (id) => deleteCctvCamera(id),
};
