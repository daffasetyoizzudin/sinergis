import { detectKelurahan, resolveObjectIcon } from '../utils/helpers.js';

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const PHASE_PALETTE = {
  before: {
    skyTop: '#1e293b',
    skyBot: '#334155',
    ground: '#292524',
    accent: '#94a3b8',
    badgeBg: '#475569',
    badgeFg: '#f8fafc',
    badgeText: 'KONDISI EKSISTING (BEFORE)',
  },
  concept: {
    skyTop: '#082f49',
    skyBot: '#0c4a6e',
    ground: '#0f172a',
    accent: '#38bdf8',
    badgeBg: '#0284c7',
    badgeFg: '#f0f9ff',
    badgeText: 'DESAIN KONSEP / DED',
  },
  progress: {
    skyTop: '#292014',
    skyBot: '#451a03',
    ground: '#1c1917',
    accent: '#f59e0b',
    badgeBg: '#d97706',
    badgeFg: '#fffbeb',
    badgeText: 'PROGRES LAPANGAN',
  },
  after: {
    skyTop: '#064e3b',
    skyBot: '#0f172a',
    ground: '#0b192c',
    accent: '#10b981',
    badgeBg: '#059669',
    badgeFg: '#ecfdf5',
    badgeText: 'HASIL AKHIR (TEREALISASI)',
  },
};

const THEME_LABELS = {
  pedestrian: { title: 'Koridor Pedestrian & PJU', sub: 'Alun-Alun Kota Tegal' },
  drainage: { title: 'Saluran Drainase Primer', sub: 'Kolonel Sugiono - Panggung' },
  health: { title: 'Gedung Layanan Puskesmas', sub: 'IGD & Rawat Inap Margadana' },
  polder: { title: 'Kolam Polder & Rumah Pompa', sub: 'Pengendalian Rob Tegalsari' },
  road: { title: 'Betonisasi Jalan Perkotaan', sub: 'Koridor Teuku Umar - Randugunting' },
  market: { title: 'Revitalisasi Pasar Tradisional', sub: 'Pasar Kejambon & Parkir' },
  coastal: { title: 'Sabuk Mangrove & Bahari', sub: 'Pantai Muarareja Indah' },
  hospital: { title: 'Gedung Terpadu & ICU', sub: 'RSUD Kardinah Tahap II' },
  park: { title: 'RTH & Taman Ramah Anak', sub: 'Kelurahan Tunon' },
  waste: { title: 'TPS 3R & Sentra Daur Ulang', sub: 'Wilayah Tegal Selatan' },
  bridge: { title: 'JPO & Halte Integrasi', sub: 'Koridor Ahmad Yani Kraton' },
  civic: { title: 'Usulan Infrastruktur Warga', sub: 'Aspirasi Musrenbang Masyarakat' },
};

function buildSceneArtwork(theme, phase, pal) {
  const isClean = phase === 'concept' || phase === 'after';
  const isBefore = phase === 'before';
  const isProgress = phase === 'progress';

  let scene = '';

  if (theme === 'pedestrian' || theme === 'park' || theme === 'road' || theme === 'bridge') {
    scene = `
      <rect x="0" y="275" width="800" height="175" fill="${pal.ground}"/>
      <polygon points="160,450 320,275 480,275 640,450" fill="${isClean ? '#1e293b' : '#3f3f46'}" stroke="${pal.accent}" stroke-width="2" stroke-opacity="0.45"/>
      ${isClean ? '<line x1="400" y1="285" x2="400" y2="440" stroke="#e2e8f0" stroke-width="4" stroke-dasharray="18 14"/>' : ''}
      ${isBefore ? '<path d="M290 385 Q340 370 390 395 M420 340 Q460 355 505 335" stroke="#78716c" stroke-width="4" fill="none"/>' : ''}
      ${isClean ? `
        <g fill="#10b981" fill-opacity="0.85">
          <circle cx="130" cy="230" r="34"/><circle cx="105" cy="245" r="24"/><circle cx="155" cy="245" r="24"/>
          <circle cx="670" cy="230" r="34"/><circle cx="645" cy="245" r="24"/><circle cx="695" cy="245" r="24"/>
        </g>
        <rect x="125" y="255" width="10" height="45" fill="#78350f"/>
        <rect x="665" y="255" width="10" height="45" fill="#78350f"/>
        <line x1="230" y1="295" x2="230" y2="170" stroke="#cbd5e1" stroke-width="5"/>
        <circle cx="230" cy="166" r="10" fill="${pal.accent}"/>
        <line x1="570" y1="295" x2="570" y2="170" stroke="#cbd5e1" stroke-width="5"/>
        <circle cx="570" cy="166" r="10" fill="${pal.accent}"/>
      ` : ''}
      ${theme === 'bridge' && isClean ? `
        <rect x="170" y="165" width="460" height="24" rx="6" fill="#0f172a" stroke="${pal.accent}" stroke-width="2.5"/>
        <rect x="200" y="189" width="22" height="95" fill="#475569"/>
        <rect x="578" y="189" width="22" height="95" fill="#475569"/>
      ` : ''}
    `;
  } else if (theme === 'drainage' || theme === 'polder' || theme === 'coastal') {
    const waterColor = isClean ? '#0284c7' : isBefore ? '#44403c' : '#92400e';
    scene = `
      <rect x="0" y="250" width="800" height="200" fill="${pal.ground}"/>
      <polygon points="80,450 220,270 580,270 720,450" fill="${waterColor}" fill-opacity="0.72" stroke="${pal.accent}" stroke-width="2.5"/>
      <path d="M235 320 Q320 310 405 320 T565 320 M210 370 Q310 360 410 370 T590 370" stroke="#7dd3fc" stroke-opacity="${isClean ? '0.65' : '0.25'}" stroke-width="3" fill="none"/>
      ${theme === 'polder' ? `
        <rect x="560" y="155" width="145" height="115" rx="8" fill="#1e293b" stroke="${pal.accent}" stroke-width="2.5"/>
        <rect x="580" y="175" width="40" height="35" rx="4" fill="${pal.accent}" fill-opacity="0.35"/>
        <rect x="640" y="175" width="40" height="35" rx="4" fill="${pal.accent}" fill-opacity="0.35"/>
        <rect x="615" y="220" width="35" height="50" fill="#334155"/>
      ` : ''}
      ${theme === 'coastal' && isClean ? `
        <g fill="#10b981" fill-opacity="0.9">
          <circle cx="130" cy="245" r="24"/><circle cx="170" cy="252" r="20"/><circle cx="660" cy="245" r="26"/><circle cx="620" cy="252" r="19"/>
        </g>
        <rect x="260" y="245" width="280" height="16" rx="4" fill="#92400e" stroke="#fbbf24" stroke-width="1.5"/>
      ` : ''}
    `;
  } else {
    // Architectural buildings: health, hospital, market, waste, civic
    scene = `
      <rect x="0" y="290" width="800" height="160" fill="${pal.ground}"/>
      <rect x="190" y="135" width="420" height="165" rx="10" fill="${isBefore ? '#3f3f46' : '#0f172a'}" stroke="${pal.accent}" stroke-width="3"/>
      <polygon points="165,140 400,78 635,140" fill="${isBefore ? '#52525b' : '#1e3a8a'}" stroke="${pal.accent}" stroke-width="2.5"/>
      <g fill="${isClean ? '#38bdf8' : '#71717a'}" fill-opacity="${isClean ? '0.65' : '0.45'}">
        <rect x="225" y="165" width="60" height="44" rx="4"/>
        <rect x="305" y="165" width="60" height="44" rx="4"/>
        <rect x="435" y="165" width="60" height="44" rx="4"/>
        <rect x="515" y="165" width="60" height="44" rx="4"/>
      </g>
      <rect x="360" y="218" width="80" height="82" rx="4" fill="#1e293b" stroke="${pal.accent}" stroke-width="2"/>
      ${(theme === 'health' || theme === 'hospital') ? `
        <rect x="394" y="150" width="12" height="36" rx="2" fill="#ef4444"/>
        <rect x="382" y="162" width="36" height="12" rx="2" fill="#ef4444"/>
      ` : ''}
    `;
  }

  const progressOverlay = isProgress
    ? `
      <g>
        <line x1="650" y1="45" x2="650" y2="290" stroke="#f59e0b" stroke-width="6"/>
        <line x1="510" y1="68" x2="725" y2="68" stroke="#f59e0b" stroke-width="5"/>
        <line x1="650" y1="45" x2="540" y2="68" stroke="#fbbf24" stroke-width="2"/>
        <line x1="555" y1="68" x2="555" y2="145" stroke="#fbbf24" stroke-width="2.5" stroke-dasharray="5 3"/>
        <rect x="110" y="340" width="160" height="18" rx="4" fill="#f59e0b"/>
        <rect x="130" y="340" width="22" height="18" fill="#18181b"/>
        <rect x="180" y="340" width="22" height="18" fill="#18181b"/>
        <rect x="230" y="340" width="22" height="18" fill="#18181b"/>
      </g>
    `
    : '';

  const blueprintGrid = phase === 'concept'
    ? `
      <g stroke="#38bdf8" stroke-opacity="0.14" stroke-width="1">
        <line x1="0" y1="90" x2="800" y2="90"/><line x1="0" y1="180" x2="800" y2="180"/>
        <line x1="200" y1="0" x2="200" y2="450"/><line x1="400" y1="0" x2="400" y2="450"/><line x1="600" y1="0" x2="600" y2="450"/>
      </g>
    `
    : '';

  return `${blueprintGrid}${scene}${progressOverlay}`;
}

export function renderDemoVisualDataUri(visualKey) {
  const cleanKey = String(visualKey || '').replace(/^demo-visual:\/\//, '');
  const parts = cleanKey.split('-');
  const phaseRaw = parts.pop() || 'concept';
  const theme = parts.join('-') || 'pedestrian';

  const phase = PHASE_PALETTE[phaseRaw] ? phaseRaw : 'concept';
  const pal = PHASE_PALETTE[phase];
  const info = THEME_LABELS[theme] || { title: 'Rencana Pembangunan Kota Tegal', sub: 'BAPPERIDA Kota Tegal' };

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" width="800" height="450">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${pal.skyTop}"/>
        <stop offset="100%" stop-color="${pal.skyBot}"/>
      </linearGradient>
    </defs>
    <rect width="800" height="450" fill="url(#sky)"/>
    ${buildSceneArtwork(theme, phase, pal)}
    <rect x="0" y="388" width="800" height="62" fill="rgba(3, 6, 15, 0.82)"/>
    <rect x="24" y="20" width="248" height="32" rx="16" fill="${pal.badgeBg}"/>
    <text x="148" y="40" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12" font-weight="800" fill="${pal.badgeFg}">${escapeXml(pal.badgeText)}</text>
    <text x="24" y="416" font-family="system-ui, sans-serif" font-size="17" font-weight="800" fill="#f8fafc">${escapeXml(info.title)}</text>
    <text x="24" y="437" font-family="system-ui, sans-serif" font-size="12" font-weight="600" fill="#cbd5e1">${escapeXml(info.sub)} · Ilustrasi Contoh Demo SINERGIS Tegal</text>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function attachMeta(plan, sskData) {
  const det = detectKelurahan(plan.geometry_type, plan.geometry, sskData);
  const icon = resolveObjectIcon(
    { name: plan.title, desc_text: plan.deskripsi, attributes: { Jenis: plan.sector } },
    null
  );
  return {
    ...plan,
    icon: plan.icon || icon || 'hard-hat',
    kelurahan_id: det ? det.kelurahan_id : null,
    kelurahan_name: det ? det.kelurahan_name : 'Kota Tegal',
    kecamatan: det ? det.kecamatan : '-',
    village_code: det ? det.village_code : '',
  };
}

export function createDemoDevelopmentPlans(sskData = []) {
  const seeds = [
    {
      id: 'demo-dp-1',
      title: 'Revitalisasi Pedestrian & Penerangan Kawasan Alun-Alun Kota Tegal',
      sector: 'Infrastruktur & Jalan',
      status: 'selesai',
      visibility: 'public',
      moderation_status: 'approved',
      geometry_type: 'point',
      geometry: [-6.8674, 109.138],
      icon: 'footprints',
      tahun_mulai: 2024,
      tahun_selesai: 2024,
      is_multi_year: false,
      progress_fisik: 100,
      pagu: 4800000000,
      serapan: 4650000000,
      sumber_dana: 'APBD Kota Tegal',
      opd: 'DPU-PR Kota Tegal',
      pelaksana: 'CV Tegal Karya Mandiri',
      target_mulai: '2024-03-10',
      target_selesai: '2024-11-20',
      alasan_tunda: '',
      pengusul: 'DPU-PR / BAPPERIDA',
      supports: 68,
      deskripsi:
        'Penataan trotoar ramah disabilitas (guiding block), pemasangan lampu taman PJU dekoratif, bangku publik, dan perbaikan drainase tepi di lingkar Alun-Alun Kota Tegal.',
      manfaat:
        'Meningkatkan kenyamanan pejalan kaki, aksesibilitas difabel, serta estetika ruang publik pusat kota pada malam hari.',
      internal_notes: 'BAST I selesai 18 Nov 2024. Masa pemeliharaan berakhir Mei 2025.',
      yearly_milestones: [{ year: 2024, target: '100% trotoar granit, 44 titik lampu dekoratif, dan drainase tepi.' }],
      photos: {
        before: [
          {
            id: 'ph-1a',
            url: 'demo-visual://pedestrian-before',
            caption: 'Kondisi trotoar lama yang retak & minim penerangan (Februari 2024)',
            date: '2024-02-12',
          },
        ],
        concept: [
          {
            id: 'ph-1b',
            url: 'demo-visual://pedestrian-concept',
            caption: 'Desain DED koridor pedestrian & lampu PJU tematik',
            date: '2024-03-01',
          },
        ],
        progress: [
          {
            id: 'ph-1c',
            url: 'demo-visual://pedestrian-progress',
            caption: 'Pemasangan batu andesit dan ducting kabel bawah tanah (75%)',
            date: '2024-08-22',
          },
        ],
        after: [
          {
            id: 'ph-1d',
            url: 'demo-visual://pedestrian-after',
            caption: 'Hasil akhir telah diresmikan dan dimanfaatkan masyarakat',
            date: '2024-11-25',
          },
        ],
      },
      documents: [
        { title: 'Dokumen DED Pedestrian Alun-Alun 2024 (PDF)', url: 'https://tegalkota.go.id/' },
        { title: 'Ringkasan Kontrak & BAST Selesai (PDF)', url: 'https://bapperida.tegalkota.go.id/' },
      ],
      history: [
        { date: '2024-11-20', status: 'selesai', progress: 100, note: 'Pekerjaan selesai 100% dan diserahterimakan ke Pemkot.', by: 'DPU-PR Kota Tegal' },
        { date: '2024-08-20', status: 'konstruksi', progress: 75, note: 'Pemasangan lantai pedestrian sisi timur selesai.', by: 'DPU-PR Kota Tegal' },
        { date: '2024-03-15', status: 'tender_pbj', progress: 15, note: 'Penetapan pemenang tender konstruksi.', by: 'Bagian PBJ' },
      ],
      feedbacks: [
        {
          id: 'fb-101',
          author: 'Rina Kusuma (Warga Mangkukusuman)',
          category: 'Apresiasi',
          message: 'Sekarang trotoar di sekitar Alun-Alun rapi dan terang saat malam, anak-anak dan lansia aman berjalan.',
          photo_url: '',
          status: 'approved',
          opd_reply: 'Terima kasih atas apresiasinya. Mohon bersama-sama menjaga kebersihan serta tidak memarkir kendaraan di atas trotoar.',
          opd_reply_by: 'DPU-PR Kota Tegal',
          opd_reply_at: '2024-12-02',
          created_at: '2024-12-01',
        },
      ],
    },
    {
      id: 'demo-dp-2',
      title: 'Normalisasi & Peninggian Drainase Primer Kolonel Sugiono–Panggung',
      sector: 'Drainase & Pengendalian Rob',
      status: 'selesai',
      visibility: 'public',
      moderation_status: 'approved',
      geometry_type: 'line',
      geometry: [
        [-6.8578, 109.1415],
        [-6.8602, 109.1436],
        [-6.8622, 109.1455],
      ],
      icon: 'waves',
      tahun_mulai: 2025,
      tahun_selesai: 2025,
      is_multi_year: false,
      progress_fisik: 100,
      pagu: 6200000000,
      serapan: 6050000000,
      sumber_dana: 'Bankeu Provinsi Jateng',
      opd: 'DPU-PR Kota Tegal',
      pelaksana: 'PT Bahari Infrastruktur',
      target_mulai: '2025-02-15',
      target_selesai: '2025-10-30',
      alasan_tunda: '',
      pengusul: 'Musrenbang Kec. Tegal Timur',
      supports: 54,
      deskripsi:
        'Pemasangan U-Ditch beton pracetak kapasitas besar sepanjang 920 meter dari Kelurahan Mintaragen menuju Kelurahan Panggung serta pemasangan grill tangkapan air.',
      manfaat: 'Mengurangi durasi genangan hujan deras di koridor timur hingga lebih dari 65%.',
      internal_notes: 'Kualitas beton K-350 teruji laboratorium. Pemeliharaan rutin dikawal UPTD Drainase.',
      yearly_milestones: [{ year: 2025, target: '920m U-Ditch dan 38 bak kontrol terpasang.' }],
      photos: {
        before: [{ id: 'ph-2a', url: 'demo-visual://drainage-before', caption: 'Saluran lama mengalami sedimentasi berat', date: '2025-01-18' }],
        concept: [{ id: 'ph-2b', url: 'demo-visual://drainage-concept', caption: 'Potongan melintang U-Ditch tertutup trotoar', date: '2025-02-05' }],
        progress: [{ id: 'ph-2c', url: 'demo-visual://drainage-progress', caption: 'Pemasangan U-Ditch segmen Panggung', date: '2025-07-12' }],
        after: [{ id: 'ph-2d', url: 'demo-visual://drainage-after', caption: 'Saluran bersih dan aliran lancar pasca hujan lebat', date: '2025-11-03' }],
      },
      documents: [{ title: 'As-Built Drawing Drainase Kolonel Sugiono (PDF)', url: 'https://tegalkota.go.id/' }],
      history: [
        { date: '2025-10-28', status: 'selesai', progress: 100, note: 'Seluruh segmen tuntas dan diuji aliran.', by: 'DPU-PR Kota Tegal' },
      ],
      feedbacks: [],
    },
    {
      id: 'demo-dp-3',
      title: 'Rehabilitasi IGD & Ruang Rawat Inap Puskesmas Margadana',
      sector: 'Kesehatan',
      status: 'selesai',
      visibility: 'public',
      moderation_status: 'approved',
      geometry_type: 'point',
      geometry: [-6.8654, 109.1112],
      icon: 'stethoscope',
      tahun_mulai: 2025,
      tahun_selesai: 2025,
      is_multi_year: false,
      progress_fisik: 100,
      pagu: 3500000000,
      serapan: 3420000000,
      sumber_dana: 'DAK Fisik',
      opd: 'Dinas Kesehatan',
      pelaksana: 'CV Medika Bangun Sejahtera',
      target_mulai: '2025-04-01',
      target_selesai: '2025-12-05',
      alasan_tunda: '',
      pengusul: 'Dinas Kesehatan Kota Tegal',
      supports: 49,
      deskripsi:
        'Perluasan ruang IGD 24 jam, renovasi 12 tempat tidur rawat inap, jalur ambulans terpisah, dan sistem tata udara sesuai standar Kemenkes.',
      manfaat: 'Mempercepat layanan gawat darurat untuk warga Kecamatan Margadana bagian barat.',
      internal_notes: 'Sumber DAK Fisik Bidang Kesehatan TA 2025 telah terserap 97,7%.',
      yearly_milestones: [{ year: 2025, target: 'Gedung IGD baru & 12 bed rawat inap beroperasi.' }],
      photos: {
        before: [{ id: 'ph-3a', url: 'demo-visual://health-before', caption: 'Gedung IGD lama sebelum perluasan', date: '2025-03-02' }],
        concept: [{ id: 'ph-3b', url: 'demo-visual://health-concept', caption: 'Rancangan fasad & alur triase IGD baru', date: '2025-03-20' }],
        progress: [{ id: 'ph-3c', url: 'demo-visual://health-progress', caption: 'Pekerjaan atap & instalasi gas medis', date: '2025-09-14' }],
        after: [{ id: 'ph-3d', url: 'demo-visual://health-after', caption: 'Ruang IGD baru beroperasi penuh', date: '2025-12-10' }],
      },
      documents: [{ title: 'Rencana Anggaran Biaya (RAB) DAK Kesehatan 2025', url: 'https://dinkes.tegalkota.go.id/' }],
      history: [{ date: '2025-12-04', status: 'selesai', progress: 100, note: 'Operasional layanan IGD dimulai.', by: 'Dinas Kesehatan' }],
      feedbacks: [],
    },
    {
      id: 'demo-dp-4',
      title: 'Pembangunan Polder & Rumah Pompa Pengendali Rob Kawasan Tegalsari',
      sector: 'Drainase & Pengendalian Rob',
      status: 'konstruksi',
      visibility: 'public',
      moderation_status: 'approved',
      geometry_type: 'polygon',
      geometry: [
        [-6.8544, 109.1274],
        [-6.8544, 109.13],
        [-6.8565, 109.13],
        [-6.8565, 109.1274],
      ],
      icon: 'dam',
      tahun_mulai: 2025,
      tahun_selesai: 2026,
      is_multi_year: true,
      progress_fisik: 72,
      pagu: 18500000000,
      serapan: 13200000000,
      sumber_dana: 'APBN',
      opd: 'DPU-PR Kota Tegal',
      pelaksana: 'PT Nusantara Hydro Engineering',
      target_mulai: '2025-05-01',
      target_selesai: '2026-11-30',
      alasan_tunda: '',
      pengusul: 'BAPPERIDA & DPU-PR',
      supports: 112,
      deskripsi:
        'Pembangunan kolam retensi seluas 1,4 Ha lengkap dengan tanggul beton penahan pasang laut (rob), pintu air otomatis, dan 3 unit pompa kapasitas 1.500 liter/detik.',
      manfaat: 'Melindungi 4.200 KK di pesisir Tegalsari dan Kraton dari ancaman banjir rob tahunan.',
      internal_notes: 'Koordinasi penyambungan gardu PLN 250 kVA dijadwalkan minggu ke-3 bulan ini.',
      yearly_milestones: [
        { year: 2025, target: 'Galian kolam retensi & pemancangan sheet pile tanggul rob.' },
        { year: 2026, target: 'Konstruksi rumah pompa, pemasangan 3 pompa banjir & uji operasi.' },
      ],
      photos: {
        before: [{ id: 'ph-4a', url: 'demo-visual://polder-before', caption: 'Lahan cekungan rawan genangan rob saat pasang tinggi', date: '2025-04-10' }],
        concept: [{ id: 'ph-4b', url: 'demo-visual://polder-concept', caption: 'Visualisasi desain polder & rumah pompa Tegalsari', date: '2025-04-25' }],
        progress: [{ id: 'ph-4c', url: 'demo-visual://polder-progress', caption: 'Struktur rumah pompa tahap pemasangan unit pompa (72%)', date: '2026-08-19' }],
        after: [],
      },
      documents: [
        { title: 'Dokumen AMDAL & DED Polder Tegalsari (PDF)', url: 'https://tegalkota.go.id/' },
        { title: 'Laporan Progres Triwulan III 2026 (PDF)', url: 'https://bapperida.tegalkota.go.id/' },
      ],
      history: [
        { date: '2026-08-19', status: 'konstruksi', progress: 72, note: 'Unit pompa #1 dan #2 sudah terpasang di dudukan utama.', by: 'DPU-PR Kota Tegal' },
        { date: '2025-12-15', status: 'konstruksi', progress: 42, note: 'Tahap 1 sheet pile tanggul selesai 100%.', by: 'DPU-PR Kota Tegal' },
        { date: '2025-05-01', status: 'rencana_rkpd', progress: 5, note: 'Penetapan paket Multi-Years 2025-2026.', by: 'BAPPERIDA' },
      ],
      feedbacks: [
        {
          id: 'fb-401',
          author: 'Hendra Wijaya (Ketua RW 05 Tegalsari)',
          category: 'Pertanyaan',
          message: 'Apakah akses jalan warga di sisi selatan kolam retensi akan dicor kembali setelah alat berat keluar?',
          photo_url: '',
          status: 'approved',
          opd_reply: 'Benar Pak, perkerasan akses jalan warga sudah masuk lingkup pengembalian kondisi di kontrak tahap finishing bulan Oktober.',
          opd_reply_by: 'DPU-PR Kota Tegal',
          opd_reply_at: '2026-08-22',
          created_at: '2026-08-20',
        },
        {
          id: 'fb-402',
          author: 'Siti Aminah (Warga Tegalsari)',
          category: 'Laporan Lapangan',
          message: 'Mohon pagar pengaman sementara proyek di dekat gang sekolah diperkuat agar anak-anak tidak masuk ke area galian.',
          photo_url: '',
          status: 'pending',
          opd_reply: '',
          opd_reply_by: '',
          opd_reply_at: '',
          created_at: '2026-09-04',
        },
      ],
    },
    {
      id: 'demo-dp-5',
      title: 'Pelebaran & Betonisasi Koridor Jl. Teuku Umar–Randugunting',
      sector: 'Infrastruktur & Jalan',
      status: 'konstruksi',
      visibility: 'public',
      moderation_status: 'approved',
      geometry_type: 'line',
      geometry: [
        [-6.8762, 109.131],
        [-6.883, 109.1296],
        [-6.8898, 109.1284],
      ],
      icon: 'navigation',
      tahun_mulai: 2026,
      tahun_selesai: 2026,
      is_multi_year: false,
      progress_fisik: 58,
      pagu: 8400000000,
      serapan: 4900000000,
      sumber_dana: 'APBD Kota Tegal',
      opd: 'DPU-PR Kota Tegal',
      pelaksana: 'PT Putra Bahari Konstruksi',
      target_mulai: '2026-04-08',
      target_selesai: '2026-11-25',
      alasan_tunda: '',
      pengusul: 'DPU-PR Kota Tegal',
      supports: 43,
      deskripsi:
        'Peningkatan struktur jalan rigid pavement beton K-350 sepanjang 1,55 km serta pelebaran bahu jalan menjadi 9 meter untuk mengurai kepadatan lalu lintas Tegal Selatan.',
      manfaat: 'Memperlancar akses logistik selatan dan mengurangi risiko jalan berlubang saat musim hujan.',
      internal_notes: 'Pengalihan arus satu arah diberlakukan pada malam hari saat pengecoran.',
      yearly_milestones: [{ year: 2026, target: '1,55 km betonisasi K-350 & marka termoplastik.' }],
      photos: {
        before: [{ id: 'ph-5a', url: 'demo-visual://road-before', caption: 'Aspal eksisting mengalami gelombang dan retak buaya', date: '2026-03-11' }],
        concept: [{ id: 'ph-5b', url: 'demo-visual://road-concept', caption: 'Desain potongan melintang jalan rigid 9 meter', date: '2026-03-25' }],
        progress: [{ id: 'ph-5c', url: 'demo-visual://road-progress', caption: 'Pengecoran lajur sisi barat mencapai 900 meter (58%)', date: '2026-09-01' }],
        after: [],
      },
      documents: [{ title: 'Rencana Rekayasa Lalu Lintas Selama Konstruksi (PDF)', url: 'https://dishub.tegalkota.go.id/' }],
      history: [
        { date: '2026-09-01', status: 'konstruksi', progress: 58, note: 'Pengecoran segmen Randugunting–Debong Tengah.', by: 'DPU-PR Kota Tegal' },
      ],
      feedbacks: [],
    },
    {
      id: 'demo-dp-6',
      is_citizen_origin: true,
      tracking_code: 'USL-2025-011',
      priority_eval: {
        urgensi_level: 4,
        kesiapan_level: 4,
        override_tier: '',
        decision_status: 'diterima_rkpd',
        decision_reason: 'Usulan Paguyuban Pasar Kejambon masuk prioritas P1 APBD 2026 dan kini sedang tahap konstruksi (40%).',
        evaluated_by: 'BAPPERIDA Kota Tegal',
        evaluated_at: '2026-04-05',
      },
      title: 'Revitalisasi Pasar Kejambon & Penataan Parkir Terpadu',
      sector: 'Pasar & Ekonomi',
      status: 'konstruksi',
      visibility: 'public',
      moderation_status: 'approved',
      geometry_type: 'point',
      geometry: [-6.8782, 109.1391],
      icon: 'store',
      tahun_mulai: 2026,
      tahun_selesai: 2026,
      is_multi_year: false,
      progress_fisik: 40,
      pagu: 5900000000,
      serapan: 2400000000,
      sumber_dana: 'APBD Kota Tegal',
      opd: 'Dinkop UKM & Perdagangan',
      pelaksana: 'CV Citra Bangun Persada',
      target_mulai: '2026-05-12',
      target_selesai: '2026-12-15',
      alasan_tunda: '',
      pengusul: 'Dinkop UKM & Paguyuban Pedagang',
      supports: 37,
      deskripsi:
        'Penataan ulang 180 los basah dan kering agar higienis, penggantian atap baja ringan berventilasi, IPAL mini pasar, serta penataan kantong parkir agar tidak meluber ke badan jalan.',
      manfaat: 'Pasar tradisional lebih bersih, nyaman bagi pembeli, dan kemacetan sekitar pasar berkurang.',
      internal_notes: 'Pedagang sementara menempati TPPS halaman timur dengan jadwal rotasi harian.',
      yearly_milestones: [{ year: 2026, target: 'Renovasi hanggar utama, 180 los higienis, dan area parkir.' }],
      photos: {
        before: [{ id: 'ph-6a', url: 'demo-visual://market-before', caption: 'Kondisi los pasar sebelum revitalisasi atap & drainase lantai', date: '2026-04-02' }],
        concept: [{ id: 'ph-6b', url: 'demo-visual://market-concept', caption: 'Konsep pasar sehat dengan sirkulasi udara alami', date: '2026-04-20' }],
        progress: [{ id: 'ph-6c', url: 'demo-visual://market-progress', caption: 'Pemasangan rangka baja atap & pondasi los baru (40%)', date: '2026-08-29' }],
        after: [],
      },
      documents: [{ title: 'Layout Penempatan Pedagang & Denah Kios (PDF)', url: 'https://tegalkota.go.id/' }],
      history: [
        { date: '2026-08-29', status: 'konstruksi', progress: 40, note: 'Pekerjaan rangka atap utama terpasang.', by: 'Dinkop UKM & Perdagangan' },
      ],
      feedbacks: [],
    },
    {
      id: 'demo-dp-7',
      title: 'Penataan Wisata Bahari & Sabuk Mangrove Pantai Muarareja Indah',
      sector: 'Pariwisata & Budaya',
      status: 'tender_pbj',
      visibility: 'public',
      moderation_status: 'approved',
      geometry_type: 'polygon',
      geometry: [
        [-6.8495, 109.1035],
        [-6.8495, 109.1062],
        [-6.8518, 109.1062],
        [-6.8518, 109.1035],
      ],
      icon: 'umbrella',
      tahun_mulai: 2026,
      tahun_selesai: 2026,
      is_multi_year: false,
      progress_fisik: 15,
      pagu: 7200000000,
      serapan: 450000000,
      sumber_dana: 'Bankeu Provinsi Jateng',
      opd: 'Disporapar',
      pelaksana: 'Dalam Proses Tender LPSE',
      target_mulai: '2026-07-01',
      target_selesai: '2026-12-20',
      alasan_tunda: '',
      pengusul: 'Disporapar & Kelompok Sadar Wisata',
      supports: 61,
      deskripsi:
        'Pembangunan jembatan kayu susur mangrove 450m, gerbang kawasan wisata kuliner ikan bakar, amphitheater pesisir, dan penanaman 8.000 bibit mangrove penahan abrasi.',
      manfaat: 'Menguatkan ekowisata pesisir barat sekaligus melindungi garis pantai dari abrasi.',
      internal_notes: 'Evaluasi dokumen penawaran di LPSE selesai minggu depan.',
      yearly_milestones: [{ year: 2026, target: 'Track mangrove, sentra kuliner pesisir & 8.000 bibit mangrove.' }],
      photos: {
        before: [{ id: 'ph-7a', url: 'demo-visual://coastal-before', caption: 'Area pesisir sebelum penataan track mangrove & kios tertata', date: '2026-03-18' }],
        concept: [{ id: 'ph-7b', url: 'demo-visual://coastal-concept', caption: 'Render konsep ekowisata sabuk mangrove Muarareja', date: '2026-05-04' }],
        progress: [],
        after: [],
      },
      documents: [{ title: 'Kerangka Acuan Kerja (KAK) & Gambar Rencana Muarareja', url: 'https://tegalkota.go.id/' }],
      history: [
        { date: '2026-07-18', status: 'tender_pbj', progress: 15, note: 'Tahap pembuktian kualifikasi lelang LPSE.', by: 'Bagian PBJ' },
        { date: '2026-05-04', status: 'perencanaan_ded', progress: 10, note: 'DED & dokumen teknis disahkan.', by: 'Disporapar' },
      ],
      feedbacks: [],
    },
    {
      id: 'demo-dp-8',
      title: 'Pembangunan Gedung Layanan Terpadu & ICU RSUD Kardinah Tahap II',
      sector: 'Kesehatan',
      status: 'perencanaan_ded',
      visibility: 'public',
      moderation_status: 'approved',
      geometry_type: 'point',
      geometry: [-6.8794, 109.1414],
      icon: 'hospital',
      tahun_mulai: 2026,
      tahun_selesai: 2028,
      is_multi_year: true,
      progress_fisik: 10,
      pagu: 32000000000,
      serapan: 1100000000,
      sumber_dana: 'BLUD',
      opd: 'RSUD Kardinah',
      pelaksana: 'Konsultan Perencana PT Graha Medika',
      target_mulai: '2026-02-01',
      target_selesai: '2028-10-30',
      alasan_tunda: '',
      pengusul: 'RSUD Kardinah',
      supports: 88,
      deskripsi:
        'Pembangunan gedung 4 lantai meliputi Instalasi Bedah Sentral modern, penambahan 24 tempat tidur ICU/ICCU, dan ruang diagnostik terpadu rujukan Pantura Barat.',
      manfaat: 'Meningkatkan kapasitas layanan rujukan spesialis bagi warga Kota Tegal dan sekitarnya.',
      internal_notes: 'Review hasil akhir DED bersama tim teknis DPU-PR dijadwalkan bulan depan.',
      yearly_milestones: [
        { year: 2026, target: 'Penyusunan DED, AMDAL lalu lintas rumah sakit & persiapan lahan.' },
        { year: 2027, target: 'Pekerjaan struktur 4 lantai, atap & mekanikal elektrikal utama.' },
        { year: 2028, target: 'Finishing interior medis, instalasi alat ICU & operasional penuh.' },
      ],
      photos: {
        before: [{ id: 'ph-8a', url: 'demo-visual://hospital-before', caption: 'Area parkir lama sisi timur yang disiapkan untuk perluasan', date: '2026-02-14' }],
        concept: [{ id: 'ph-8b', url: 'demo-visual://hospital-concept', caption: 'Desain arsitektur Gedung Layanan Terpadu 4 Lantai', date: '2026-06-20' }],
        progress: [],
        after: [],
      },
      documents: [{ title: 'Masterplan Pengembangan RSUD Kardinah 2026-2028', url: 'https://rsudkardinah.tegalkota.go.id/' }],
      history: [
        { date: '2026-06-20', status: 'perencanaan_ded', progress: 10, note: 'Paparan desain arsitektur 80% selesai.', by: 'RSUD Kardinah' },
      ],
      feedbacks: [],
    },
    {
      id: 'demo-dp-9',
      is_citizen_origin: true,
      tracking_code: 'USL-2026-001',
      priority_eval: {
        urgensi_level: 4,
        kesiapan_level: 4,
        override_tier: '',
        decision_status: 'diterima_rkpd',
        decision_reason: 'Lahan milik Pemkot sudah bersih (clear & clean) serta menjawab kekurangan RTH publik di Kelurahan Tunon.',
        evaluated_by: 'BAPPERIDA Kota Tegal',
        evaluated_at: '2026-07-08',
      },
      title: 'Pembangunan RTH & Taman Bermain Ramah Anak Kelurahan Tunon',
      sector: 'Ruang Terbuka & Lingkungan',
      status: 'rencana_rkpd',
      visibility: 'public',
      moderation_status: 'approved',
      geometry_type: 'point',
      geometry: [-6.8886, 109.1184],
      icon: 'trees',
      tahun_mulai: 2027,
      tahun_selesai: 2027,
      is_multi_year: false,
      progress_fisik: 0,
      pagu: 2400000000,
      serapan: 0,
      sumber_dana: 'APBD Kota Tegal',
      opd: 'Dinas Lingkungan Hidup (DLH)',
      pelaksana: 'Akan Ditenderkan (TA 2027)',
      target_mulai: '2027-03-01',
      target_selesai: '2027-10-15',
      alasan_tunda: '',
      pengusul: 'Musrenbang Kel. Tunon',
      supports: 32,
      deskripsi:
        'Transformasi aset lahan Pemkot seluas 2.800 m² menjadi Ruang Terbuka Hijau lengkap dengan lintasan lari, playground aman anak, gazebo, dan sumur resapan.',
      manfaat: 'Menambah proporsi RTH publik di Kecamatan Tegal Selatan dan sarana interaksi warga.',
      internal_notes: 'Masuk prioritas RKPD TA 2027 hasil sinkronisasi dengan DPKP.',
      yearly_milestones: [{ year: 2027, target: 'Penataan lanskap, pohon peneduh & arena bermain anak.' }],
      photos: {
        before: [{ id: 'ph-9a', url: 'demo-visual://park-before', caption: 'Lahan kosong aset Pemkot yang belum tertata', date: '2026-05-12' }],
        concept: [{ id: 'ph-9b', url: 'demo-visual://park-concept', caption: 'Pra-desain taman warga & jalur jogging Kelurahan Tunon', date: '2026-07-08' }],
        progress: [],
        after: [],
      },
      documents: [{ title: 'Usulan Prioritas RKPD TA 2027 Bidang Lingkungan Hidup', url: 'https://bapperida.tegalkota.go.id/' }],
      history: [{ date: '2026-07-08', status: 'rencana_rkpd', progress: 0, note: 'Disetujui masuk daftar proyek prioritas RKPD 2027.', by: 'BAPPERIDA Kota Tegal' }],
      feedbacks: [],
    },
    {
      id: 'demo-dp-10',
      title: 'Koridor Pedestrian, Drainase Tertutup & PJU Kaligangsa–Margadana',
      sector: 'Infrastruktur & Jalan',
      status: 'rencana_rkpd',
      visibility: 'public',
      moderation_status: 'approved',
      geometry_type: 'line',
      geometry: [
        [-6.875, 109.082],
        [-6.8768, 109.0882],
        [-6.875, 109.0994],
      ],
      icon: 'navigation',
      tahun_mulai: 2027,
      tahun_selesai: 2029,
      is_multi_year: true,
      progress_fisik: 0,
      pagu: 14000000000,
      serapan: 0,
      sumber_dana: 'APBD Kota Tegal',
      opd: 'DPU-PR Kota Tegal',
      pelaksana: 'Rencana Multi-Years (2027–2029)',
      target_mulai: '2027-02-01',
      target_selesai: '2029-11-30',
      alasan_tunda: '',
      pengusul: 'BAPPERIDA & Dishub Kota Tegal',
      supports: 45,
      deskripsi:
        'Penataan koridor pintu masuk barat Kota Tegal (Kaligangsa–Krandon–Margadana) berupa box culvert drainase tertutup, trotoar aman, dan PJU pintar hemat energi.',
      manfaat: 'Memperindah wajah gerbang barat kota sekaligus mencegah luapan saluran di jalur pantura barat.',
      internal_notes: 'Perlu koordinasi izin teknis dengan BBPJN Jawa Tengah-DIY karena berbatasan dengan jalan nasional.',
      yearly_milestones: [
        { year: 2027, target: 'Segmen I Kaligangsa–Krandon (box culvert & drainase).' },
        { year: 2028, target: 'Segmen II Krandon–Margadana & penataan jalur pedestrian.' },
        { year: 2029, target: 'Pemasangan PJU pintar terintegrasi & lanskap gerbang barat.' },
      ],
      photos: {
        before: [{ id: 'ph-10a', url: 'demo-visual://road-before', caption: 'Bahu jalan eksisting gerbang barat belum ber-trotoar', date: '2026-06-11' }],
        concept: [{ id: 'ph-10b', url: 'demo-visual://road-concept', caption: 'Konsep koridor gerbang barat 2027-2029', date: '2026-08-01' }],
        progress: [],
        after: [],
      },
      documents: [],
      history: [{ date: '2026-08-01', status: 'rencana_rkpd', progress: 0, note: 'Masuk rencana jangka menengah Multi-Years 2027-2029.', by: 'BAPPERIDA Kota Tegal' }],
      feedbacks: [],
    },
    {
      id: 'demo-dp-11',
      title: 'Pembangunan TPS 3R Modern & Sentra Daur Ulang Wilayah Selatan',
      sector: 'Ruang Terbuka & Lingkungan',
      status: 'rencana_rkpd',
      visibility: 'public',
      moderation_status: 'approved',
      geometry_type: 'point',
      geometry: [-6.895, 109.1182],
      icon: 'recycle',
      tahun_mulai: 2028,
      tahun_selesai: 2028,
      is_multi_year: false,
      progress_fisik: 0,
      pagu: 3800000000,
      serapan: 0,
      sumber_dana: 'DAK Fisik',
      opd: 'Dinas Lingkungan Hidup (DLH)',
      pelaksana: 'Rencana TA 2028',
      target_mulai: '2028-04-01',
      target_selesai: '2028-11-15',
      alasan_tunda: '',
      pengusul: 'DLH Kota Tegal',
      supports: 28,
      deskripsi:
        'Fasilitas pemilahan sampah anorganik, mesin pencacah organik menjadi kompos, serta hanggar tertutup bebas bau kapasitas 15 ton/hari.',
      manfaat: 'Mengurangi beban pembuangan sampah ke TPA hingga 35% untuk kecamatan selatan.',
      internal_notes: 'Diusulkan untuk pendanaan DAK Bidang Sanitasi/Persampahan TA 2028.',
      yearly_milestones: [{ year: 2028, target: 'Hanggar TPS 3R, mesin pemilah & armada gerobak listrik.' }],
      photos: {
        before: [{ id: 'ph-11a', url: 'demo-visual://waste-before', caption: 'Lokasi TPS konvensional saat ini', date: '2026-07-01' }],
        concept: [{ id: 'ph-11b', url: 'demo-visual://waste-concept', caption: 'Desain TPS 3R modern ramah lingkungan', date: '2026-08-14' }],
        progress: [],
        after: [],
      },
      documents: [],
      history: [{ date: '2026-08-14', status: 'rencana_rkpd', progress: 0, note: 'Terjadwal dalam rencana jangka menengah 2028.', by: 'DLH Kota Tegal' }],
      feedbacks: [],
    },
    {
      id: 'demo-dp-12',
      title: 'Pembangunan JPO & Halte Integrasi Koridor Ahmad Yani',
      sector: 'Transportasi & PJU',
      status: 'tertunda',
      visibility: 'public',
      moderation_status: 'approved',
      geometry_type: 'point',
      geometry: [-6.8632, 109.1271],
      icon: 'footprints',
      tahun_mulai: 2026,
      tahun_selesai: 2026,
      is_multi_year: false,
      progress_fisik: 5,
      pagu: 3100000000,
      serapan: 150000000,
      sumber_dana: 'APBD Kota Tegal',
      opd: 'Dinas Perhubungan',
      pelaksana: 'Ditunda / Re-evaluasi Teknis',
      target_mulai: '2026-06-01',
      target_selesai: '2026-12-01',
      alasan_tunda:
        'Ditangguhkan sementara ke jadwal perubahan anggaran karena masih menunggu relokasi utilitas kabel serat optik bawah tanah serta sinkronisasi rekayasa lalu lintas satu arah.',
      pengusul: 'Dinas Perhubungan',
      supports: 19,
      deskripsi:
        'Jembatan penyeberangan orang (JPO) dengan ramp landai yang terintegrasi halte angkutan umum perkotaan di koridor komersial Kraton–Pekauman.',
      manfaat: 'Memastikan keselamatan penyeberang jalan dan integrasi angkutan umum.',
      internal_notes: 'Rapat koordinasi dengan provider FO dan PLN dijadwalkan bulan Oktober.',
      yearly_milestones: [{ year: 2026, target: 'Konstruksi JPO menunggu izin relokasi utilitas.' }],
      photos: {
        before: [{ id: 'ph-12a', url: 'demo-visual://bridge-before', caption: 'Titik penyeberangan padat di Koridor Ahmad Yani', date: '2026-02-19' }],
        concept: [{ id: 'ph-12b', url: 'demo-visual://bridge-concept', caption: 'Desain JPO & halte integrasi dengan ramp aksesibel', date: '2026-04-02' }],
        progress: [],
        after: [],
      },
      documents: [{ title: 'Nota Dinas Penundaan Sementara & Berita Acara Rapat', url: 'https://dishub.tegalkota.go.id/' }],
      history: [
        { date: '2026-07-10', status: 'tertunda', progress: 5, note: 'Ditangguhkan karena kendala utilitas bawah tanah di titik pondasi.', by: 'Dinas Perhubungan' },
        { date: '2026-04-02', status: 'perencanaan_ded', progress: 5, note: 'DED selesai disusun.', by: 'Dinas Perhubungan' },
      ],
      feedbacks: [],
    },
    {
      id: 'demo-dp-13',
      is_citizen_origin: true,
      tracking_code: 'USL-2026-003',
      priority_eval: {
        urgensi_level: 4,
        kesiapan_level: 3,
        override_tier: '',
        decision_status: 'dalam_kajian',
        decision_reason: 'Lolos verifikasi awal Kecamatan Margadana; tim DPU-PR sedang menyusun survei elevasi saluran & RAB TA 2027.',
        evaluated_by: 'DPU-PR Kota Tegal',
        evaluated_at: '2026-08-20',
      },
      title: 'Usulan Peninggian Jalan & Gorong-Gorong RT 04/RW 02 Cabawan',
      sector: 'Infrastruktur & Jalan',
      status: 'usulan_warga',
      visibility: 'public',
      moderation_status: 'approved',
      geometry_type: 'point',
      geometry: [-6.8774, 109.092],
      icon: 'megaphone',
      tahun_mulai: 2027,
      tahun_selesai: 2027,
      is_multi_year: false,
      progress_fisik: 0,
      pagu: 650000000,
      serapan: 0,
      sumber_dana: 'Belum Ditentukan',
      opd: 'Usulan Masyarakat / Kecamatan',
      pelaksana: 'Menunggu Pembahasan RKPD',
      target_mulai: '2027-01-01',
      target_selesai: '2027-12-31',
      alasan_tunda: '',
      pengusul: 'Forum Warga Kel. Cabawan',
      supports: 24,
      deskripsi:
        'Warga mengusulkan peninggian paving/beton jalan lingkungan sepanjang 280 meter dan perbaikan dua titik gorong-gorong yang kerap tergenang saat hujan lebat.',
      manfaat: 'Akses warga dan anak sekolah ke jalan utama tetap kering saat musim penghujan.',
      internal_notes: 'Sudah diverifikasi kelayakan awal oleh Kecamatan Margadana, siap dibawa ke Musrenbang Kota.',
      yearly_milestones: [],
      photos: {
        before: [{ id: 'ph-13a', url: 'demo-visual://civic-before', caption: 'Foto lapangan dari warga saat genangan hujan 30 cm', date: '2026-08-12' }],
        concept: [],
        progress: [],
        after: [],
      },
      documents: [],
      history: [
        { date: '2026-08-15', status: 'usulan_warga', progress: 0, note: 'Usulan warga lolos verifikasi tampil publik.', by: 'Admin BAPPERIDA' },
      ],
      feedbacks: [],
    },
    {
      id: 'demo-dp-14',
      is_citizen_origin: true,
      proposal_channel: 'reses_pokir',
      dewan_nama: 'Wasmad Edi Susilo, S.H.',
      dewan_jabatan: 'Wakil Ketua I DPRD',
      dewan_komisi: 'Pimpinan DPRD',
      dewan_partai: 'Golkar',
      dewan_order: 2,
      dewan_fraksi: 'Fraksi Partai Golkar (Golkar)',
      dewan_dapil: 'Dapil 2 · Tegal Selatan',
      reses_masa: 'Reses I 2026',
      tracking_code: 'PKR-2026-001',
      priority_eval: {
        urgensi_level: 3,
        kesiapan_level: 2,
        override_tier: '',
        decision_status: 'antrean_berikutnya',
        decision_reason: 'Usulan Pokir masa Reses I masuk prioritas menengah; menunggu penuntasan sertifikasi batas tanah kas kelurahan bersama BPKAD untuk RKPD berikutnya.',
        evaluated_by: 'BAPPERIDA Kota Tegal',
        evaluated_at: '2026-08-26',
      },
      title: 'Usulan Lapangan Olahraga & Posyandu Terpadu Kelurahan Keturen',
      sector: 'Pelayanan Publik & Sosial',
      status: 'usulan_warga',
      visibility: 'public',
      moderation_status: 'approved',
      geometry_type: 'point',
      geometry: [-6.8825, 109.1155],
      icon: 'landmark',
      tahun_mulai: 2027,
      tahun_selesai: 2027,
      is_multi_year: false,
      progress_fisik: 0,
      pagu: 850000000,
      serapan: 0,
      sumber_dana: 'Belum Ditentukan',
      opd: 'Usulan Reses / Pokir DPRD',
      pelaksana: 'Menunggu Verifikasi OPD Teknis',
      target_mulai: '2027-01-01',
      target_selesai: '2027-12-31',
      alasan_tunda: '',
      pengusul: 'Karang Taruna & RW Keturen',
      supports: 17,
      deskripsi:
        'Pengadaan fasilitas lapangan olahraga serbaguna serta ruang Posyandu permanen bagi balita dan lansia melalui aspirasi Reses di atas tanah kas kelurahan Keturen.',
      manfaat: 'Mengintegrasikan aktivitas kepemudaan dengan pelayanan kesehatan ibu, anak, dan lansia.',
      internal_notes: 'Pokir DPRD Dapil Tegal Selatan. Catatan OPD: Perlu pengecekan status sertifikat aset lahan bersama BPKAD.',
      yearly_milestones: [],
      photos: {
        before: [{ id: 'ph-14a', url: 'demo-visual://park-before', caption: 'Foto lahan eksisting usulan warga Keturen', date: '2026-08-22' }],
        concept: [],
        progress: [],
        after: [],
      },
      documents: [],
      history: [{ date: '2026-08-24', status: 'usulan_warga', progress: 0, note: 'Usulan Reses / Pokir lolos verifikasi tampil publik.', by: 'Admin BAPPERIDA' }],
      feedbacks: [],
    },
    {
      id: 'demo-dp-15',
      is_citizen_origin: true,
      tracking_code: 'USL-2026-008',
      priority_eval: {
        urgensi_level: 2,
        kesiapan_level: 2,
        override_tier: '',
        decision_status: 'menunggu_kajian',
        decision_reason: 'Usulan baru masuk dari RW 03 Sumurpanggang dan sedang dalam antrean verifikasi lapangan Dishub.',
        evaluated_by: '',
        evaluated_at: '',
      },
      title: 'Usulan Lampu PJU & Saluran Air Jalan Lingkungan Sumurpanggang',
      sector: 'Transportasi & PJU',
      status: 'usulan_warga',
      visibility: 'public',
      moderation_status: 'pending',
      geometry_type: 'point',
      geometry: [-6.8771, 109.108],
      icon: 'zap',
      tahun_mulai: 2027,
      tahun_selesai: 2027,
      is_multi_year: false,
      progress_fisik: 0,
      pagu: 420000000,
      serapan: 0,
      sumber_dana: 'Belum Ditentukan',
      opd: 'Usulan Masyarakat / Kecamatan',
      pelaksana: 'Antrean Moderasi',
      target_mulai: '2027-01-01',
      target_selesai: '2027-12-31',
      alasan_tunda: '',
      pengusul: 'Warga RW 03 Sumurpanggang',
      supports: 5,
      deskripsi:
        'Permohonan pemasangan 18 tiang lampu PJU LED tenaga surya dan pembersihan saluran lingkungan di gang utama RW 03 Sumurpanggang yang gelap pada malam hari.',
      manfaat: 'Meningkatkan keamanan warga dan pengendara di malam hari.',
      internal_notes: 'Menunggu verifikasi moderasi OPD Dishub / Admin sebelum tayang publik.',
      yearly_milestones: [],
      photos: {
        before: [{ id: 'ph-15a', url: 'demo-visual://civic-before', caption: 'Foto malam hari jalan lingkungan minim penerangan', date: '2026-09-05' }],
        concept: [],
        progress: [],
        after: [],
      },
      documents: [],
      history: [{ date: '2026-09-05', status: 'usulan_warga', progress: 0, note: 'Dikirim oleh warga, menunggu persetujuan moderasi.', by: 'Warga RW 03 Sumurpanggang' }],
      feedbacks: [],
    },
    {
      id: 'demo-dp-16',
      is_citizen_origin: true,
      tracking_code: 'USL-2026-002',
      priority_eval: {
        urgensi_level: 4,
        kesiapan_level: 4,
        override_tier: '',
        decision_status: 'dalam_kajian',
        decision_reason: 'Tervalidasi berada di zona risiko rob & drainase tinggi; kandidat kuat prioritas P1 APBD 2027 setelah Polder Tegalsari.',
        evaluated_by: 'DPU-PR & BAPPERIDA',
        evaluated_at: '2026-09-02',
      },
      title: 'Usulan Pintu Air & Saluran Pengendali Rob Gang Bandeng Tegalsari',
      sector: 'Drainase & Pengendalian Rob',
      status: 'usulan_warga',
      visibility: 'public',
      moderation_status: 'approved',
      geometry_type: 'point',
      geometry: [-6.8555, 109.1287],
      icon: 'dam',
      tahun_mulai: 2027,
      tahun_selesai: 2027,
      is_multi_year: false,
      progress_fisik: 0,
      pagu: 1450000000,
      serapan: 0,
      sumber_dana: 'APBD Kota Tegal',
      opd: 'DPU-PR Kota Tegal',
      pelaksana: 'Kandidat Prioritas Utama RKPD 2027',
      target_mulai: '2027-02-01',
      target_selesai: '2027-09-30',
      alasan_tunda: '',
      pengusul: 'LPMK & Warga RW 07 Tegalsari',
      supports: 48,
      deskripsi:
        'Pemasangan pintu air satu arah (flap gate) serta normalisasi saluran pembuang menuju muara untuk menahan luapan rob ke permukiman padat Gang Bandeng Tegalsari.',
      manfaat: 'Mengurangi genangan rob tahunan pada lebih dari 420 kepala keluarga di Tegalsari.',
      internal_notes: 'Kesiapan lahan drainase sudah eksisting aset Pemkot; siap didorong ke RKPD 2027.',
      yearly_milestones: [],
      photos: {
        before: [{ id: 'ph-16a', url: 'demo-visual://polder-before', caption: 'Genangan air pasang rob masuk ke saluran permukiman warga', date: '2026-08-29' }],
        concept: [{ id: 'ph-16b', url: 'demo-visual://polder-concept', caption: 'Sketsa penempatan flap gate & pompa bantu lingkungan', date: '2026-09-02' }],
        progress: [],
        after: [],
      },
      documents: [],
      history: [{ date: '2026-09-02', status: 'usulan_warga', progress: 0, note: 'Lolos verifikasi teknis tahap 1 sebagai kandidat P1.', by: 'DPU-PR Kota Tegal' }],
      feedbacks: [],
    },
    {
      id: 'demo-dp-17',
      is_citizen_origin: true,
      proposal_channel: 'reses_pokir',
      dewan_nama: 'Sutari, S.H., M.H.',
      dewan_jabatan: 'Ketua Komisi III',
      dewan_komisi: 'Komisi III',
      dewan_partai: 'PDI-P',
      dewan_order: 6,
      dewan_fraksi: 'Fraksi PDI Perjuangan (PDI-P)',
      dewan_dapil: 'Dapil 3 · Margadana',
      reses_masa: 'Reses II 2026',
      tracking_code: 'PKR-2026-002',
      priority_eval: {
        urgensi_level: 3,
        kesiapan_level: 3,
        override_tier: '',
        decision_status: 'dalam_kajian',
        decision_reason: 'Usulan Pokir masa Reses II masuk prioritas menengah P2 untuk peningkatan drainase dan betonisasi akses SDN Kalinyamat Kulon.',
        evaluated_by: 'DPU-PR Kota Tegal',
        evaluated_at: '2026-09-01',
      },
      title: 'Usulan Perbaikan Drainase & Betonisasi Akses SDN Kalinyamat Kulon',
      sector: 'Infrastruktur & Jalan',
      status: 'usulan_warga',
      visibility: 'public',
      moderation_status: 'approved',
      geometry_type: 'point',
      geometry: [-6.8848, 109.1041],
      icon: 'landmark',
      tahun_mulai: 2027,
      tahun_selesai: 2027,
      is_multi_year: false,
      progress_fisik: 0,
      pagu: 720000000,
      serapan: 0,
      sumber_dana: 'Belum Ditentukan',
      opd: 'Usulan Reses / Pokir DPRD',
      pelaksana: 'Kajian Teknis DPU-PR',
      target_mulai: '2027-03-01',
      target_selesai: '2027-08-30',
      alasan_tunda: '',
      pengusul: 'Komite Sekolah & Warga Kalinyamat Kulon',
      supports: 21,
      deskripsi:
        'Perbaikan saluran U-ditch depan SDN Kalinyamat Kulon 1 dan betonisasi jalan akses sepanjang 220 meter hasil penjaringan Reses II agar aman dilalui siswa saat hujan.',
      manfaat: 'Menunjang keselamatan akses pendidikan dasar dan kelancaran pembuangan air hujan.',
      internal_notes: 'Pokir DPRD Dapil Margadana · Pemerataan infrastruktur Margadana selatan.',
      yearly_milestones: [],
      photos: {
        before: [{ id: 'ph-17a', url: 'demo-visual://road-before', caption: 'Jalan akses sekolah terkelupas saat hujan', date: '2026-08-26' }],
        concept: [],
        progress: [],
        after: [],
      },
      documents: [],
      history: [{ date: '2026-09-01', status: 'usulan_warga', progress: 0, note: 'Usulan Reses/Pokir diverifikasi kecamatan dan masuk daftar prioritas P2.', by: 'Kecamatan Margadana' }],
      feedbacks: [],
    },
    {
      id: 'demo-dp-18',
      is_citizen_origin: true,
      tracking_code: 'USL-2026-006',
      priority_eval: {
        urgensi_level: 2,
        kesiapan_level: 1,
        override_tier: '',
        decision_status: 'antrean_berikutnya',
        decision_reason: 'Kebutuhan penunjang literasi masuk kategori P3 Reguler; diusulkan lewat pagu kelurahan / Pokmas tahun anggaran berikutnya.',
        evaluated_by: 'BAPPERIDA Kota Tegal',
        evaluated_at: '2026-08-28',
      },
      title: 'Usulan Gazebo Taman Baca & Wi-Fi Publik RW 02 Debong Kidul',
      sector: 'Pelayanan Publik & Sosial',
      status: 'usulan_warga',
      visibility: 'public',
      moderation_status: 'approved',
      geometry_type: 'point',
      geometry: [-6.8936, 109.1235],
      icon: 'book-open',
      tahun_mulai: 2028,
      tahun_selesai: 2028,
      is_multi_year: false,
      progress_fisik: 0,
      pagu: 195000000,
      serapan: 0,
      sumber_dana: 'Belum Ditentukan',
      opd: 'Usulan Masyarakat / Kecamatan',
      pelaksana: 'Antrean Anggaran Kel. Debong Kidul',
      target_mulai: '2028-02-01',
      target_selesai: '2028-06-30',
      alasan_tunda: '',
      pengusul: 'Karang Taruna Kel. Debong Kidul',
      supports: 8,
      deskripsi:
        'Pembangunan gazebo baca ramah remaja, rak buku komunitas, dan titik Wi-Fi publik Diskominfo di balai RW 02 Debong Kidul.',
      manfaat: 'Menambah ruang belajar sore & literasi digital warga Debong Kidul.',
      internal_notes: 'Dapat didorong lewat dana kelurahan atau CSR Diskominfo.',
      yearly_milestones: [],
      photos: {
        before: [{ id: 'ph-18a', url: 'demo-visual://park-before', caption: 'Halaman balai RW lokasi usulan taman baca', date: '2026-08-19' }],
        concept: [],
        progress: [],
        after: [],
      },
      documents: [],
      history: [{ date: '2026-08-28', status: 'usulan_warga', progress: 0, note: 'Dicatat sebagai usulan reguler P3.', by: 'Admin BAPPERIDA' }],
      feedbacks: [],
    },
    {
      id: 'demo-dp-19',
      is_citizen_origin: true,
      tracking_code: 'USL-2026-007',
      priority_eval: {
        urgensi_level: 3,
        kesiapan_level: 1,
        override_tier: 'belum_prioritas',
        decision_status: 'belum_terakomodir',
        decision_reason: 'Ruas Pantura Kaligangsa merupakan kewenangan Jalan Nasional (BBPJN Jateng-DIY Kementerian PUPR), tidak dapat didanai APBD Kota; usulan telah diteruskan resmi ke BBPJN.',
        evaluated_by: 'DPU-PR & BAPPERIDA',
        evaluated_at: '2026-09-03',
      },
      title: 'Usulan Pelebaran Bahu Jalan Pantura Depan Pasar Kaligangsa',
      sector: 'Infrastruktur & Jalan',
      status: 'usulan_warga',
      visibility: 'public',
      moderation_status: 'approved',
      geometry_type: 'point',
      geometry: [-6.8764, 109.0815],
      icon: 'navigation',
      tahun_mulai: 2027,
      tahun_selesai: 2027,
      is_multi_year: false,
      progress_fisik: 0,
      pagu: 0,
      serapan: 0,
      sumber_dana: 'APBN',
      opd: 'DPU-PR Kota Tegal',
      pelaksana: 'Diteruskan ke BBPJN Jateng-DIY',
      target_mulai: '2027-01-01',
      target_selesai: '2027-12-31',
      alasan_tunda: '',
      pengusul: 'Paguyuban Pasar & Warga Kaligangsa',
      supports: 14,
      deskripsi:
        'Permohonan pelebaran bahu jalan dan penataan akses keluar-masuk kendaraan angkutan di depan kawasan Pasar Kaligangsa jalur Pantura Barat.',
      manfaat: 'Mengurangi antrean kendaraan berat di pintu barat Kota Tegal.',
      internal_notes: 'Kewenangan jalan nasional; BAPPERIDA mengirimkan surat usulan koordinasi ke BBPJN.',
      yearly_milestones: [],
      photos: {
        before: [{ id: 'ph-19a', url: 'demo-visual://road-before', caption: 'Kepadatan bahu jalan jalur Pantura Kaligangsa', date: '2026-08-25' }],
        concept: [],
        progress: [],
        after: [],
      },
      documents: [],
      history: [{ date: '2026-09-03', status: 'usulan_warga', progress: 0, note: 'Ditandai kewenangan Jalan Nasional dan diteruskan ke BBPJN Jateng-DIY.', by: 'BAPPERIDA Kota Tegal' }],
      feedbacks: [],
    },
  ];

  return seeds.map((seed) => attachMeta(seed, sskData));
}
