export const IPB_DEFAULT_PARAMS = {
  population: 297173,
  urbanAreaHa: 3914,
  poorPopulation: 18270,
  year: 2026,
  contactPerson: 'Bagian Pemerintahan - RIYANTO (085842703295)',
};

export const IPB_CLUSTERS = [
  {
    id: 'infra',
    name: '1. Infrastruktur Dasar & Utilitas',
    icon: 'wrench',
    color: '#f59e0b',
    description: 'Jalan, Air Minum, Drainase, Limbah, Sampah, Listrik, TIK & Gas/BBM (Kel. 1–5, 23–25)',
  },
  {
    id: 'transport',
    name: '2. Transportasi & Mobilitas',
    icon: 'bus',
    color: '#0ea5e9',
    description: 'Terminal/Stasiun, Pejalan Kaki, Jalur Sepeda/EV & Parkir (Kel. 7–9, 14)',
  },
  {
    id: 'bencana',
    name: '3. Kebencanaan, Proteksi & Hukum',
    icon: 'shield-alert',
    color: '#ef4444',
    description: 'Proteksi Kebakaran, Jalur/TES/TEA Evakuasi, Cuaca, Hukum & Satpol PP (Kel. 6, 10, 30–33, 36, 39)',
  },
  {
    id: 'pendidikan_budaya',
    name: '4. Pendidikan, Budaya & Olahraga',
    icon: 'graduation-cap',
    color: '#3b82f6',
    description: 'Sekolah/PT, Olahraga & Budaya, R&D, Perpustakaan, MICE & Sanggar (Kel. 12, 17, 20–22, 38)',
  },
  {
    id: 'kesehatan_sosial',
    name: '5. Kesehatan, Sosial & Tenaga Kerja',
    icon: 'heart-pulse',
    color: '#f43f5e',
    description: 'RS/Faskes, Perlindungan Sosial, NAPZA, Anak/Migran & LPK/LSP (Kel. 13, 26–29, 34)',
  },
  {
    id: 'ekonomi_pemerintahan',
    name: '6. Ekonomi, Keuangan & Pemerintahan',
    icon: 'landmark',
    color: '#8b5cf6',
    description: 'Sarana Pemerintahan, Pasar Pangan, Bank/BPR & Inkubasi UMKM (Kel. 11, 16, 18, 37)',
  },
  {
    id: 'ruang_hijau_pangan',
    name: '7. Ruang Hijau, Ibadah & Pangan',
    icon: 'trees',
    color: '#10b981',
    description: 'Peribadatan, RTH & Konservasi, Pemakaman, Perumahan & Urban Farming (Kel. 15, 19, 35, 40–41)',
  },
];

export const IPB_DEFAULT_CATEGORIES = [
  // Klaster 1: Infrastruktur Dasar & Utilitas
  {
    id: 'cat-infrastruktur',
    name: 'Infrastruktur & Drainase',
    icon: 'waves',
    color: '#f59e0b',
    cluster_id: 'infra',
    description: 'Jaringan jalan, drainase primer, SPAM, SPAL, dan pengendali banjir',
  },
  {
    id: 'cat-persampahan',
    name: 'Persampahan & Limbah B3',
    icon: 'recycle',
    color: '#84cc16',
    cluster_id: 'infra',
    description: 'TPS 3R, TPST, dan fasilitas pengelolaan limbah B3',
  },
  {
    id: 'cat-energi-bbm',
    name: 'Energi, Listrik, Gas & SPBU',
    icon: 'fuel',
    color: '#eab308',
    cluster_id: 'infra',
    description: 'SPBU, agen LPG, SPBG, SPKLU, jaringan listrik dan gas kota',
  },
  // Klaster 2: Transportasi & Mobilitas
  {
    id: 'cat-transportasi',
    name: 'Transportasi & Lalu Lintas',
    icon: 'train-front',
    color: '#0ea5e9',
    cluster_id: 'transport',
    description: 'Terminal, stasiun, JPO, jalur pejalan kaki, ATCS, dan parkir',
  },
  // Klaster 3: Kebencanaan, Proteksi & Hukum
  {
    id: 'cat-kebencanaan',
    name: 'Kebencanaan & Damkar',
    icon: 'flame',
    color: '#ef4444',
    cluster_id: 'bencana',
    description: 'Jalur evakuasi, TES/TEA, EWS, pantau cuaca, hidran & pos damkar',
  },
  {
    id: 'cat-hukum-keamanan',
    name: 'Hukum & Ketertiban Umum',
    icon: 'shield',
    color: '#6366f1',
    cluster_id: 'bencana',
    description: 'Polres/Polsek, Pengadilan, LBH, Pos Satpol PP & Linmas',
  },
  // Klaster 4: Pendidikan, Budaya & Olahraga
  {
    id: 'cat-pendidikan',
    name: 'Pendidikan',
    icon: 'school',
    color: '#3b82f6',
    cluster_id: 'pendidikan_budaya',
    description: 'SMA/SMK/MA, sekolah Adiwiyata/kesadaran lingkungan, PT, dan SLB',
  },
  {
    id: 'cat-olahraga-budaya',
    name: 'Olahraga, Budaya & Seni',
    icon: 'trophy',
    color: '#ec4899',
    cluster_id: 'pendidikan_budaya',
    description: 'GOR, stadion, fasilitas rekreasi, sanggar seni & MICE',
  },
  {
    id: 'cat-perpustakaan',
    name: 'Perpustakaan & Riset',
    icon: 'book-open',
    color: '#06b6d4',
    cluster_id: 'pendidikan_budaya',
    description: 'Perpustakaan daerah/umum, museum, dan fasilitas R&D',
  },
  // Klaster 5: Kesehatan, Sosial & Tenaga Kerja
  {
    id: 'cat-kesehatan',
    name: 'Fasilitas Kesehatan',
    icon: 'hospital',
    color: '#f43f5e',
    cluster_id: 'kesehatan_sosial',
    description: 'Rumah sakit, karantina, rehabilitasi NAPZA & kesehatan lingkungan',
  },
  {
    id: 'cat-sosial',
    name: 'Sosial & Ketenagakerjaan',
    icon: 'heart-handshake',
    color: '#fb7185',
    cluster_id: 'kesehatan_sosial',
    description: 'Rumah singgah, perlindungan anak, LSP, LPK & kursus kerja',
  },
  // Klaster 6: Ekonomi, Keuangan & Pemerintahan
  {
    id: 'cat-pemerintahan',
    name: 'Sarana Pemerintahan',
    icon: 'landmark',
    color: '#8b5cf6',
    cluster_id: 'ekonomi_pemerintahan',
    description: 'Kantor pemerintahan, dinas, kecamatan, kelurahan & kearsipan',
  },
  {
    id: 'cat-ekonomi',
    name: 'Pasar & Perdagangan',
    icon: 'store',
    color: '#10b981',
    cluster_id: 'ekonomi_pemerintahan',
    description: 'Pasar rakyat, sentra pangan, pusat ekonomi & inkubasi UMKM',
  },
  {
    id: 'cat-keuangan',
    name: 'Bank & Perkreditan',
    icon: 'banknote',
    color: '#14b8a6',
    cluster_id: 'ekonomi_pemerintahan',
    description: 'Bank umum, BPR, koperasi simpan pinjam & layanan keuangan rakyat',
  },
  {
    id: 'cat-fasum',
    name: 'Fasilitas Umum & Perumahan',
    icon: 'building-2',
    color: '#38bdf8',
    cluster_id: 'ekonomi_pemerintahan',
    description: 'Fasilitas umum warga, akses internet publik & kawasan permukiman',
  },
  // Klaster 7: Ruang Hijau, Ibadah & Pangan
  {
    id: 'cat-ibadah',
    name: 'Sarana Peribadatan',
    icon: 'mosque',
    color: '#2dd4bf',
    cluster_id: 'ruang_hijau_pangan',
    description: 'Masjid, mushola, gereja, klenteng, pura, dan vihara',
  },
  {
    id: 'cat-rth',
    name: 'Ruang Terbuka Hijau & Taman',
    icon: 'trees',
    color: '#22c55e',
    cluster_id: 'ruang_hijau_pangan',
    description: 'RTH perkotaan, taman kota, alun-alun, dan lahan konservasi',
  },
  {
    id: 'cat-pemakaman',
    name: 'Fasilitas Pemakaman',
    icon: 'flower-2',
    color: '#94a3b8',
    cluster_id: 'ruang_hijau_pangan',
    description: 'Tempat Pemakaman Umum (TPU) dan pemakaman warga',
  },
  {
    id: 'cat-sawah',
    name: 'Pertanian & Urban Farming',
    icon: 'sprout',
    color: '#10b981',
    cluster_id: 'ruang_hijau_pangan',
    description: 'Lahan pangan berkelanjutan & area urban farming kota',
  },
  {
    id: 'cat-publik',
    name: 'Ruang Publik & Wisata',
    icon: 'compass',
    color: '#06b6d4',
    cluster_id: 'ruang_hijau_pangan',
    description: 'Ruang interaksi publik, wisata bahari & kawasan rekreasi warga',
  },
  {
    id: 'cat-text',
    name: 'Teks Label / Tulisan',
    icon: 'type',
    color: '#a78bfa',
    cluster_id: 'ekonomi_pemerintahan',
    description: 'Teks keterangan anotasi di peta',
  },
];

const r = (
  code,
  groupNo,
  groupName,
  clusterId,
  opd,
  indicator,
  definition,
  numLabel,
  denLabel,
  numVal,
  denVal,
  standard,
  formulaType,
  spatialType,
  categoryId,
  trackingTier,
  dataDukung = ''
) => ({
  code,
  groupNo,
  groupName,
  clusterId,
  opd,
  indicator,
  definition,
  numLabel,
  denLabel,
  numVal,
  denVal,
  standard,
  formulaType,
  spatialType,
  categoryId,
  trackingTier,
  dataDukung,
});

export const IPB_INDICATORS_2026 = [
  // Kelompok 1: Jaringan Jalan dan Perlengkapan Keselamatan Lalu Lintas
  r('1.1', 1, 'Jaringan Jalan dan Perlengkapan Keselamatan Lalu Lintas', 'infra', 'DPUPR', 'Persentase layanan keterjangkauan akses jalan', 'Jalan dalam kondisi mantap 85%', 'Penduduk Terlayani Jalan Mantap', 'Total Penduduk', null, 297173, 85, 'percent', 'line', 'cat-infrastruktur', 'tier2_geocode'),
  r('1.2', 1, 'Jaringan Jalan dan Perlengkapan Keselamatan Lalu Lintas', 'infra', 'DPUPR', 'Persentase panjang jaringan jalan eco road', 'Jalan lokal, kolektor dan arteri berkonsep eco road', 'Panjang Jalan Eco Road', 'Total Panjang Jalan', null, 257571, 30, 'percent', 'line', 'cat-infrastruktur', 'tier3_opd'),
  r('1.3', 1, 'Jaringan Jalan dan Perlengkapan Keselamatan Lalu Lintas', 'infra', 'DISHUB', 'Jumlah kamera pengawas per Km jalan rawan', 'Kamera pengawas (CCTV) yang berfungsi', 'Panjang Jalan Rawan Kejahatan (m)', 'Jumlah Kamera Pengawas Eksisting', null, 69, 30, 'per_capita', 'point', 'cat-infrastruktur', 'tier3_opd'),
  r('1.4', 1, 'Jaringan Jalan dan Perlengkapan Keselamatan Lalu Lintas', 'infra', 'DISHUB', 'Persentase lampu lalu lintas yang cerdas dan terintegrasi ATCS', 'Lampu lalu lintas yang dilengkapi sistem cerdas', 'Jumlah Lampu Lalu Lintas Cerdas', 'Total Lampu Lalu Lintas', 8, 28, 30, 'percent', 'point', 'cat-transportasi', 'tier3_opd'),
  r('1.5', 1, 'Jaringan Jalan dan Perlengkapan Keselamatan Lalu Lintas', 'infra', 'DISHUB', 'Angka kecelakaan lalu lintas per 1.000 penduduk', 'Kecelakaan tunggal, tabrakan dan lainnya akibat kurang/tidak adanya lampu lalu lintas', 'Jumlah Penduduk', 'Jumlah Kecelakaan', 297173, 0, 1000, 'inverse_zero', 'stat', 'cat-transportasi', 'tier3_opd'),

  // Kelompok 2: Sistem Penyediaan Air Minum
  r('2.1', 2, 'Sistem Penyediaan Air Minum', 'infra', 'DPUPR', 'Persentase pelayanan air minum perkotaan', 'SPAM Perpipaan (Perumda Air Minum)', 'Jumlah Penduduk Terlayani', 'Total Penduduk', 266440, 297173, 85, 'percent', 'thematic', 'cat-infrastruktur', 'tier3_opd'),
  r('2.2', 2, 'Sistem Penyediaan Air Minum', 'infra', 'DPUPR', 'Jumlah fasilitas pemantauan kondisi air per 100.000 penduduk', 'Stasiun pemantauan baku mutu air', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, null, 100000, 'per_capita', 'point', 'cat-infrastruktur', 'tier3_opd'),
  r('2.3', 2, 'Sistem Penyediaan Air Minum', 'infra', 'DPUPR', 'Persentase pemenuhan pelayanan air minum penduduk miskin', 'SPAM Perpipaan maupun non perpipaan untuk warga miskin', 'Jumlah Penduduk Miskin Terlayani', 'Total Penduduk Miskin', null, 18270, 85, 'percent', 'thematic', 'cat-infrastruktur', 'tier3_opd'),

  // Kelompok 3: Jaringan Drainase
  r('3.1', 3, 'Jaringan Drainase', 'infra', 'DPUPR', 'Persentase Jaringan Drainase Primer dalam kondisi baik', 'Jaringan drainase utama dengan kondisi baik', 'Panjang Drainase Primer Kondisi Baik', 'Total Panjang Drainase Primer', 185632.01, 246605.59, 85, 'percent', 'line', 'cat-infrastruktur', 'tier2_geocode'),
  r('3.2', 3, 'Jaringan Drainase', 'infra', 'DPUPR', 'Jumlah infrastruktur pengendali banjir per 100 Ha KRB Banjir Tinggi', 'Bangunan pengendali banjir (pompa, pintu air, kolam retensi)', 'Luas KRB Banjir Tinggi (Ha)', 'Jumlah Fasilitas Eksisting', 10, 3968, 100, 'per_capita', 'polygon', 'cat-infrastruktur', 'tier3_opd'),

  // Kelompok 4: Sistem Pengelolaan Air Limbah
  r('4.1', 4, 'Sistem Pengelolaan Air Limbah', 'infra', 'DPUPR', 'Persentase pelayanan SPAL Domestik Terpusat', 'Fasilitas pengolahan air limbah domestik terpusat', 'Jumlah Penduduk Terlayani', 'Total Penduduk', null, 297173, 85, 'percent', 'thematic', 'cat-infrastruktur', 'tier3_opd'),
  r('4.2', 4, 'Sistem Pengelolaan Air Limbah', 'infra', 'DPUPR', 'Persentase air limbah yang diolah kembali', 'Air limbah yang diolah tersier / daur ulang', 'Volume Air Limbah Diolah Kembali', 'Total Volume Air Limbah per Tahun', null, null, 30, 'percent', 'stat', 'cat-infrastruktur', 'tier3_opd'),
  r('4.3', 4, 'Sistem Pengelolaan Air Limbah', 'infra', 'DPUPR', 'Persentase penduduk dengan akses sanitasi aman', 'Penduduk memiliki akses fasilitas sanitasi layak & aman', 'Jumlah Penduduk Terlayani', 'Total Penduduk', null, 297173, 85, 'percent', 'thematic', 'cat-infrastruktur', 'tier3_opd'),

  // Kelompok 5: Sistem Pengelolaan Persampahan
  r('5.1', 5, 'Sistem Pengelolaan Persampahan', 'infra', 'DLH', 'Persentase pelayanan persampahan perkotaan', 'Pelayanan sistem pewadahan, pengangkutan & pengolahan sampah', 'Jumlah Penduduk Terlayani', 'Total Penduduk', 192538, 297173, 85, 'percent', 'thematic', 'cat-persampahan', 'tier3_opd'),
  r('5.2', 5, 'Sistem Pengelolaan Persampahan', 'infra', 'DLH', 'Jumlah TPS 3R per 10.000 penduduk', 'TPS 3R dengan kondisi aktif dan layak', 'Jumlah Penduduk', 'Jumlah TPS Eksisting dalam Kondisi Baik', 297173, 21, 10000, 'per_capita', 'point', 'cat-persampahan', 'tier2_geocode'),
  r('5.3', 5, 'Sistem Pengelolaan Persampahan', 'infra', 'DLH', 'Jumlah TPST per 120.000 penduduk', 'TPST dengan kondisi aktif dan beroperasi', 'Jumlah Penduduk', 'Jumlah TPST Eksisting dalam Kondisi Baik', 297173, 1, 120000, 'per_capita', 'point', 'cat-persampahan', 'tier2_geocode'),
  r('5.4', 5, 'Sistem Pengelolaan Persampahan', 'infra', 'DLH', 'Fasilitas Pengelolaan Limbah B3 per 100.000 penduduk', 'Fasilitas penyimpanan / pengolahan limbah B3 berizin', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 57, 100000, 'per_capita', 'point', 'cat-persampahan', 'tier3_opd'),

  // Kelompok 6: Sistem Proteksi Kebakaran
  r('6.1', 6, 'Sistem Proteksi Kebakaran', 'bencana', 'SATPOLPP', 'Jumlah fasilitas hidran kebakaran per 0,1 Ha permukiman kepadatan tinggi', 'Hidran kebakaran pada jalan permukiman atau jalan utama', 'Luas Perumahan Kepadatan Tinggi & Sangat Tinggi (Ha)', 'Jumlah Fasilitas Eksisting', 7.27, 96, 0.1, 'per_capita', 'point', 'cat-kebencanaan', 'tier3_opd'),
  r('6.2', 6, 'Sistem Proteksi Kebakaran', 'bencana', 'SATPOLPP', 'Fasilitas proteksi kebakaran pada kawasan (APAR & alat proteksi gedung)', 'APAR dan alat proteksi kebakaran aktif di gedung', 'Jumlah Lantai x Jumlah Gedung', 'Jumlah Fasilitas Eksisting', 14396, 21, 1, 'per_capita', 'stat', 'cat-kebencanaan', 'tier3_opd'),

  // Kelompok 7: Terminal Atau Stasiun
  r('7.1', 7, 'Terminal Atau Stasiun', 'transport', 'DISHUB', 'Fasilitas terminal untuk konektivitas antar kota', 'Minimal terminal penumpang Tipe A/B', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 1, 100000, 'per_capita', 'point', 'cat-transportasi', 'tier1_osm'),
  r('7.2', 7, 'Terminal Atau Stasiun', 'transport', 'DISHUB', 'Fasilitas stasiun untuk konektivitas antar kota', 'Minimal stasiun kereta api antar kota', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 1, 100000, 'per_capita', 'point', 'cat-transportasi', 'tier1_osm'),

  // Kelompok 8: Jalur Pejalan Kaki Dan Penyeberangan
  r('8.1', 8, 'Jalur Pejalan Kaki Dan Penyeberangan', 'transport', 'DISHUB', 'Keberadaan JPO pada kawasan permukiman padat', 'Jembatan Penyeberangan Orang (JPO) pada kawasan permukiman', 'Jumlah Penduduk Permukiman Padat', 'Jumlah Fasilitas Eksisting', null, 0, 10000, 'per_capita', 'point', 'cat-transportasi', 'tier2_geocode'),
  r('8.2', 8, 'Jalur Pejalan Kaki Dan Penyeberangan', 'transport', 'DPUPR', 'Panjang jalur pejalan kaki pada kawasan perkotaan (Km)', 'Trotoar / jalur pejalan kaki perkotaan', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting (Km)', 297173, null, 100000, 'per_capita', 'line', 'cat-transportasi', 'tier3_opd'),
  r('8.3', 8, 'Jalur Pejalan Kaki Dan Penyeberangan', 'transport', 'DPUPR', 'Panjang jalur pejalan kaki ramah disabilitas per 100.000 penduduk', 'Trotoar dengan guiding block & ramp ramah disabilitas (Km)', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting (Km)', 297173, null, 100000, 'per_capita', 'line', 'cat-transportasi', 'tier3_opd'),

  // Kelompok 9: Jalur Sepeda Dan Kendaraan Listrik
  r('9.1', 9, 'Jalur Sepeda Dan Kendaraan Listrik', 'transport', 'DISHUB', 'Panjang kilometer jalan dan lajur sepeda per 100.000 penduduk', 'Jalan dan lajur khusus sepeda perkotaan (Km)', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting (Km)', 297173, 0, 100000, 'per_capita', 'line', 'cat-transportasi', 'tier3_opd'),
  r('9.2', 9, 'Jalur Sepeda Dan Kendaraan Listrik', 'transport', 'DISHUB', 'Panjang jalur kendaraan otonom per 100.000 penduduk', 'Jalur khusus kendaraan otonom / EV (Km)', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting (Km)', 297173, 0, 100000, 'per_capita', 'line', 'cat-transportasi', 'tier3_opd'),

  // Kelompok 10: Jalur Evakuasi Bencana
  r('10.1', 10, 'Jalur Evakuasi Bencana', 'bencana', 'BPBD', 'Panjang kilometer jalur evakuasi bencana per 100.000 penduduk', 'Jalur evakuasi bencana sesuai rambu dan standar BPBD', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting (Km)', 297173, 3.1, 100000, 'per_capita', 'line', 'cat-kebencanaan', 'tier2_geocode'),
  r('10.2', 10, 'Jalur Evakuasi Bencana', 'bencana', 'BPBD', 'Fasilitas tempat evakuasi sementara (TES) per 10.000 penduduk', 'Tempat evakuasi sementara saat tanggap darurat bencana', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 17, 10000, 'per_capita', 'point', 'cat-kebencanaan', 'tier2_geocode'),
  r('10.3', 10, 'Jalur Evakuasi Bencana', 'bencana', 'BPBD', 'Fasilitas tempat evakuasi akhir (TEA) bencana per 100.000 penduduk', 'Tempat evakuasi akhir skala kota / kecamatan', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 4, 100000, 'per_capita', 'point', 'cat-kebencanaan', 'tier2_geocode'),

  // Kelompok 11: Sarana Pemerintahan
  r('11.1', 11, 'Sarana Pemerintahan', 'ekonomi_pemerintahan', 'DISPERKIM', 'Persentase Fasilitas umum dan sosial berkonsep Green Building', 'Bangunan / infrastruktur pelayanan dengan sertifikasi/konsep bangunan hijau', 'Jumlah Fasilitas Umum dengan Green Building', 'Total Fasilitas Umum', null, null, 85, 'percent', 'stat', 'cat-pemerintahan', 'tier3_opd'),
  r('11.2', 11, 'Sarana Pemerintahan', 'ekonomi_pemerintahan', 'DISPERKIM', 'Persentase Fasilitas umum dan sosial ramah disabilitas', 'Bangunan / infrastruktur pelayanan umum aksesibel difabel', 'Jumlah Fasilitas Umum Ramah Difabel', 'Total Fasilitas Umum', null, null, 85, 'percent', 'stat', 'cat-pemerintahan', 'tier3_opd'),
  r('11.3', 11, 'Sarana Pemerintahan', 'ekonomi_pemerintahan', 'DINARPUSDA', 'Jumlah fasilitas pendokumentasian arsip & kearsipan daerah per 100.000', 'Gedung Kearsipan Daerah dan depot arsip publik', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 2, 100000, 'per_capita', 'point', 'cat-pemerintahan', 'tier1_osm'),

  // Kelompok 12: Sarana Pendidikan
  r('12.1', 12, 'Sarana Pendidikan', 'pendidikan_budaya', 'DISDIKBUD', 'Jumlah SMA/SMK dan MA per 10.000 penduduk', 'SMA/SMK dan MA Negeri maupun Swasta', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 32, 10000, 'per_capita', 'point', 'cat-pendidikan', 'tier1_osm'),
  r('12.2', 12, 'Sarana Pendidikan', 'pendidikan_budaya', 'DISDIKBUD', 'Jumlah sekolah mengajarkan kesadaran lingkungan per 10.000 penduduk', 'Sekolah Negeri dan Swasta dengan kurikulum/program kesadaran lingkungan hidup', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 230, 10000, 'per_capita', 'point', 'cat-pendidikan', 'tier1_osm'),
  r('12.3', 12, 'Sarana Pendidikan', 'pendidikan_budaya', 'DISDIKBUD', 'Jumlah perguruan tinggi per 100.000 penduduk', 'Semua bentuk perguruan tinggi (Universitas, Politeknik, Akademi, STIKES)', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 10, 100000, 'per_capita', 'point', 'cat-pendidikan', 'tier1_osm'),
  r('12.4', 12, 'Sarana Pendidikan', 'pendidikan_budaya', 'DISDIKBUD', 'Jumlah SLB per 1.000 penduduk', 'Sekolah Luar Biasa (SLB) dari jenjang TK hingga SMA', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 2, 1000, 'per_capita', 'point', 'cat-pendidikan', 'tier1_osm'),

  // Kelompok 13: Sarana Kesehatan
  r('13.1', 13, 'Sarana Kesehatan', 'kesehatan_sosial', 'DINKES', 'Jumlah rumah sakit per 100.000 penduduk', 'Minimal rumah sakit tipe C negeri maupun swasta', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 5, 100000, 'per_capita', 'point', 'cat-kesehatan', 'tier1_osm'),
  r('13.2', 13, 'Sarana Kesehatan', 'kesehatan_sosial', 'DINKES', 'Fasilitas karantina pasien per 100.000 penduduk', 'Fasilitas karantina kesehatan untuk penyakit menular', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, null, 100000, 'per_capita', 'point', 'cat-kesehatan', 'tier3_opd'),
  r('13.3', 13, 'Sarana Kesehatan', 'kesehatan_sosial', 'DLH/BAPPERIDA', 'Fasilitas pemantauan kesehatan lingkungan per 100.000 Ha', 'Fasilitas pemantauan kualitas udara, air, dan lingkungan', 'Luas Perkotaan (Ha)', 'Jumlah Fasilitas Eksisting', 3914, 0, 100000, 'per_capita', 'point', 'cat-kesehatan', 'tier3_opd'),

  // Kelompok 14: Sarana Transportasi
  r('14.1', 14, 'Sarana Transportasi', 'transport', 'DISHUB', 'Jumlah transportasi umum yang ekonomis per 10.000 penduduk', 'Bus atau moda transportasi umum bersubsidi / ekonomis', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 68, 10000, 'per_capita', 'stat', 'cat-transportasi', 'tier3_opd'),
  r('14.2', 14, 'Sarana Transportasi', 'transport', 'DISHUB', 'Jumlah transportasi umum otonom perkotaan per 10.000 penduduk', 'Bus atau moda transportasi umum berbasis sistem otonom', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 0, 10000, 'per_capita', 'stat', 'cat-transportasi', 'tier3_opd'),
  r('14.3', 14, 'Sarana Transportasi', 'transport', 'DISHUB', 'Jumlah transportasi umum yang rendah emisi per 10.000 penduduk', 'Bus atau angkutan umum listrik / rendah emisi', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 0, 10000, 'per_capita', 'stat', 'cat-transportasi', 'tier3_opd'),
  r('14.4', 14, 'Sarana Transportasi', 'transport', 'DISHUB', 'Luas ruang parkir per 100.000 penduduk', 'Parkir komunal pada kawasan permukiman dan pusat kota', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 8511, 100000, 'per_capita', 'polygon', 'cat-transportasi', 'tier2_geocode'),
  r('14.5', 14, 'Sarana Transportasi', 'transport', 'DISHUB', 'Jumlah transportasi umum yang ramah disabilitas per 10.000 penduduk', 'Bus atau angkutan dengan akses kursi roda & difabel', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 0, 10000, 'per_capita', 'stat', 'cat-transportasi', 'tier3_opd'),
  r('14.6', 14, 'Sarana Transportasi', 'transport', 'DISHUB', 'Jumlah simpul transportasi terintegrasi (TOD) per 10.000 penduduk', 'Terminal, stasiun, pelabuhan yang terintegrasi antar moda (TOD)', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 0, 10000, 'per_capita', 'point', 'cat-transportasi', 'tier3_opd'),

  // Kelompok 15: Sarana Peribadatan
  r('15.1', 15, 'Sarana Peribadatan', 'ruang_hijau_pangan', 'BAG. KESRA', 'Jumlah tempat ibadah umum per 1.000 penduduk', 'Tempat ibadah umum sesuai standar kapasitas warga', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 601, 1000, 'per_capita', 'point', 'cat-ibadah', 'tier1_osm'),
  r('15.2', 15, 'Sarana Peribadatan', 'ruang_hijau_pangan', 'BAG. KESRA', 'Jumlah tempat ibadah umum ramah disabilitas per 1.000 penduduk', 'Tempat ibadah umum dengan fasilitas akses difabel', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 5, 1000, 'per_capita', 'point', 'cat-ibadah', 'tier3_opd'),

  // Kelompok 16: Sarana Perdagangan
  r('16.1', 16, 'Sarana Perdagangan', 'ekonomi_pemerintahan', 'DINKOPUKMPERDAG', 'Fasilitas penjualan bahan pangan per 10.000 penduduk', 'Pasar modern atau pasar tradisional penyedia bahan pokok', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, null, 10000, 'per_capita', 'point', 'cat-ekonomi', 'tier1_osm'),
  r('16.2', 16, 'Sarana Perdagangan', 'ekonomi_pemerintahan', 'DINKOPUKMPERDAG', 'Fasilitas penyediaan pangan penduduk miskin per 10.000 penduduk', 'Pasar atau fasilitas distribusi pangan bersubsidi / murah', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, null, 10000, 'per_capita', 'point', 'cat-ekonomi', 'tier2_geocode'),

  // Kelompok 17: Sarana Kebudayaan, Rekreasi, Gelanggang Olahraga & Apresiasi Seni
  r('17.1', 17, 'Sarana Kebudayaan, Rekreasi, Olahraga & Seni', 'pendidikan_budaya', 'DINPORAPAR', 'Jumlah fasilitas olahraga dan rekreasi (indoor/outdoor) per 100.000', 'Fasilitas olahraga, stadion, lapangan, dan taman rekreasi', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 160, 100000, 'per_capita', 'point', 'cat-olahraga-budaya', 'tier1_osm'),
  r('17.2', 17, 'Sarana Kebudayaan, Rekreasi, Olahraga & Seni', 'pendidikan_budaya', 'DISDIKBUD', 'Jumlah fasilitas budaya per 100.000 penduduk', 'Fasilitas pendidikan, pergelaran dan pelestarian budaya', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 18, 100000, 'per_capita', 'point', 'cat-olahraga-budaya', 'tier2_geocode'),
  r('17.3', 17, 'Sarana Kebudayaan, Rekreasi, Olahraga & Seni', 'pendidikan_budaya', 'DINPORAPAR', 'Jumlah fasilitas olahraga & rekreasi ramah disabilitas per 100.000', 'Fasilitas olahraga & rekreasi luar/dalam ruangan yang aksesibel difabel', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 130, 100000, 'per_capita', 'point', 'cat-olahraga-budaya', 'tier3_opd'),
  r('17.4', 17, 'Sarana Kebudayaan, Rekreasi, Olahraga & Seni', 'pendidikan_budaya', 'DISDIKBUD', 'Jumlah fasilitas budaya ramah disabilitas per 100.000 penduduk', 'Fasilitas budaya & gedung pertunjukan yang dapat diakses difabel', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 18, 100000, 'per_capita', 'point', 'cat-olahraga-budaya', 'tier3_opd'),

  // Kelompok 18: Sarana Keuangan Dan Perekonomian
  r('18.1', 18, 'Sarana Keuangan Dan Perekonomian', 'ekonomi_pemerintahan', 'DINKOPUKMPERDAG', 'Fasilitas perdagangan hasil kreasi dan inovasi per 100.000', 'Fasilitas pasar / galeri dagang produk kreatif dan inovasi', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, null, 100000, 'per_capita', 'point', 'cat-ekonomi', 'tier2_geocode'),
  r('18.2', 18, 'Sarana Keuangan Dan Perekonomian', 'ekonomi_pemerintahan', 'BAG. PEREKONOMIAN', 'Fasilitas bank dan perkreditan untuk rakyat per 10.000 penduduk', 'Bank umum, bank perkreditan rakyat (BPR), dan lembaga pembiayaan', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 63, 10000, 'per_capita', 'point', 'cat-keuangan', 'tier1_osm', 'https://drive.google.com/'),

  // Kelompok 19: Sarana Ruang Terbuka Hijau
  r('19.1', 19, 'Sarana Ruang Terbuka Hijau', 'ruang_hijau_pangan', 'DLH', 'Luas ruang terbuka hijau perkotaan per 100.000 penduduk (Ha)', 'Ruang terbuka hijau publik sesuai peraturan tata ruang', 'Jumlah Penduduk', 'Luas RTH Eksisting (Ha)', 297173, 13.9, 100000, 'per_capita', 'polygon', 'cat-rth', 'tier1_osm', 'https://drive.google.com/'),
  r('19.2', 19, 'Sarana Ruang Terbuka Hijau', 'ruang_hijau_pangan', 'DLH', 'Persentase RTH yang ramah Disabilitas', 'Ruang terbuka hijau dengan jalur & fasilitas ramah difabel', 'Jumlah RTH Ramah Difabel', 'Jumlah RTH', 8, 43, 85, 'percent', 'point', 'cat-rth', 'tier3_opd', 'https://drive.google.com/'),
  r('19.3', 19, 'Sarana Ruang Terbuka Hijau', 'ruang_hijau_pangan', 'DLH', 'Persentase luas lahan konservasi di perkotaan', 'Kawasan lindung konservasi pada wilayah perkotaan (Ha)', 'Luas Kawasan Konservasi', 'Luas Perkotaan', 13.9, 3914, 20, 'percent', 'polygon', 'cat-rth', 'tier3_opd', 'https://drive.google.com/'),

  // Kelompok 20: Sarana Penelitian Dan Pengembangan TIK
  r('20.1', 20, 'Sarana Penelitian Dan Pengembangan TIK', 'pendidikan_budaya', 'BAPPERIDA', 'Fasilitas penelitian dan pengembangan (RND) per 100.000 penduduk', 'Fasilitas penelitian, laboratorium dan pengembangan inovasi daerah', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 20, 100000, 'per_capita', 'point', 'cat-perpustakaan', 'tier2_geocode', 'https://drive.google.com/drive/folders/1m4A55CEsFsKjyuxUxyUsy'),

  // Kelompok 21: Museum Dan Perpustakaan
  r('21.1', 21, 'Museum Dan Perpustakaan', 'pendidikan_budaya', 'DINARPUSDA', 'Jumlah perpustakaan per 100.000 penduduk', 'Perpustakaan daerah, taman bacaan masyarakat, dan perpustakaan sekolah/umum', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 288, 100000, 'per_capita', 'point', 'cat-perpustakaan', 'tier1_osm'),
  r('21.2', 21, 'Museum Dan Perpustakaan', 'pendidikan_budaya', 'DINARPUSDA', 'Fasilitas Perpustakaan ramah Disabilitas per 100.000 penduduk', 'Perpustakaan daerah dengan akses dan koleksi ramah difabel', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 1, 100000, 'per_capita', 'point', 'cat-perpustakaan', 'tier3_opd'),

  // Kelompok 22: Tempat Pertemuan, Insentif, Konvensi, Dan Pameran
  r('22.1', 22, 'Tempat Pertemuan, Insentif, Konvensi & Pameran', 'pendidikan_budaya', 'DISDIKBUD/DINPORAPAR', 'Jumlah fasilitas pertemuan publik per 100.000 penduduk', 'Gedung pertemuan / balai pertemuan untuk masyarakat umum', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, null, 100000, 'per_capita', 'point', 'cat-olahraga-budaya', 'tier2_geocode'),
  r('22.2', 22, 'Tempat Pertemuan, Insentif, Konvensi & Pameran', 'pendidikan_budaya', 'DISNAKERIN', 'Fasilitas pameran untuk produk kreatif dan unggulan per 100.000', 'Gedung atau ruang pameran untuk UMKM/industri kreatif', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, null, 100000, 'per_capita', 'point', 'cat-ekonomi', 'tier2_geocode'),
  r('22.3', 22, 'Tempat Pertemuan, Insentif, Konvensi & Pameran', 'pendidikan_budaya', 'DISNAKERIN', 'Gedung pertemuan / pameran konvensi umum per 100.000', 'Gedung konvensi / pameran representatif tingkat kota', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, null, 100000, 'per_capita', 'point', 'cat-ekonomi', 'tier2_geocode'),

  // Kelompok 23: Jaringan Listrik
  r('23.1', 23, 'Jaringan Listrik', 'infra', 'PLN', 'Persentase layanan energi listrik permukiman', 'Layanan sambungan energi listrik PLN ke rumah tangga', 'Jumlah Penduduk Terlayani PLN', 'Jumlah Penduduk Perkotaan', null, 297173, 85, 'percent', 'thematic', 'cat-energi-bbm', 'tier3_opd'),
  r('23.2', 23, 'Jaringan Listrik', 'infra', 'ESDM', 'Bauran Energi Baru Terbarukan (EBT) perkotaan', 'Pemanfaatan bauran energi surya / EBT pada skala kota', 'Pemakaian EBT Perkotaan', 'Konsumsi Energi Perkotaan', null, null, 10, 'percent', 'stat', 'cat-energi-bbm', 'tier3_opd'),

  // Kelompok 24: Jaringan Teknologi Informasi Dan Komunikasi
  r('24.1', 24, 'Jaringan Teknologi Informasi Dan Komunikasi', 'infra', 'DISKOMINFO', 'Persentase penduduk dengan akses internet publik', 'Akses internet publik / Wi-Fi pada ruang publik & permukiman', 'Jumlah Penduduk Terlayani Internet', 'Total Penduduk Perkotaan', null, 297173, 85, 'percent', 'thematic', 'cat-fasum', 'tier3_opd'),
  r('24.2', 24, 'Jaringan Teknologi Informasi Dan Komunikasi', 'infra', 'DISKOMINFO', 'Persentase layanan pemerintahan berbasis elektronik', 'Layanan publik pemerintah daerah berbasis digital / SPBE', 'Jumlah Layanan Pemerintahan Elektronik', 'Total Layanan Pemerintahan', null, null, 85, 'percent', 'stat', 'cat-pemerintahan', 'tier3_opd'),

  // Kelompok 25: Jaringan Gas dan Pengisian Bahan Bakar
  r('25.1', 25, 'Jaringan Gas dan Pengisian Bahan Bakar', 'infra', 'ESDM', 'Persentase layanan gas perkotaan', 'Layanan energi jaringan gas bumi perpipaan (jargas)', 'Jumlah Penduduk Terlayani Gas', 'Total Penduduk Perkotaan', null, 297173, 85, 'percent', 'thematic', 'cat-energi-bbm', 'tier3_opd'),
  r('25.2', 25, 'Jaringan Gas dan Pengisian Bahan Bakar', 'infra', 'DINKOPUKMPERDAG', 'Jumlah agen penjualan gas rumah tangga per 10.000 penduduk', 'Agen resmi penjualan LPG bersubsidi 3 Kg', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, null, 10000, 'per_capita', 'point', 'cat-energi-bbm', 'tier2_geocode'),
  r('25.3', 25, 'Jaringan Gas dan Pengisian Bahan Bakar', 'infra', 'DINKOPUKMPERDAG', 'Fasilitas pengisian bahan bakar minyak (SPBU) per 10.000 penduduk', 'Stasiun Pengisian Bahan Bakar Umum (SPBU)', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, null, 10000, 'per_capita', 'point', 'cat-energi-bbm', 'tier1_osm'),
  r('25.4', 25, 'Jaringan Gas dan Pengisian Bahan Bakar', 'infra', 'DINKOPUKMPERDAG', 'Stasiun pengisian bahan bakar gas (SPBG) per 10.000 penduduk', 'Stasiun Pengisian Bahan Bakar Gas', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, null, 10000, 'per_capita', 'point', 'cat-energi-bbm', 'tier3_opd'),
  r('25.5', 25, 'Jaringan Gas dan Pengisian Bahan Bakar', 'infra', 'DINKOPUKMPERDAG', 'Fasilitas stasiun pengisian kendaraan listrik (SPKLU) per 10.000', 'SPKLU untuk kendaraan bermotor listrik umum', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, null, 10000, 'per_capita', 'point', 'cat-energi-bbm', 'tier2_geocode'),

  // Kelompok 26: Komunitas Adat & PSKS
  r('26.1', 26, 'Fasilitas Komunitas Adat, PSKS & Konsultasi Keluarga', 'kesehatan_sosial', 'DPPKBP2PA', 'Jumlah fasilitas pertemuan masyarakat adat / konsultasi keluarga per 100.000', 'Fasilitas pertemuan komunitas, PSKS dan konsultasi keluarga', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, null, 100000, 'per_capita', 'point', 'cat-sosial', 'tier3_opd'),

  // Kelompok 27: Warga Negara Migran & KDRT
  r('27.1', 27, 'Penanganan WNA Migran Korban Kekerasan & KDRT', 'kesehatan_sosial', 'DISDUKCAPIL', 'Jumlah fasilitas perlindungan WNA per 10.000 WNA non penduduk', 'Fasilitas pelayanan dan perlindungan hukum/sosial WNA', 'Jumlah WNA Non Penduduk', 'Jumlah Fasilitas Eksisting', 109, null, 10000, 'per_capita', 'stat', 'cat-sosial', 'tier3_opd'),

  // Kelompok 28: Rehabilitasi NAPZA
  r('28.1', 28, 'Fasilitas Rehabilitasi Korban NAPZA', 'kesehatan_sosial', 'DINKES', 'Jumlah fasilitas rehabilitasi pengguna NAPZA per 100.000 penduduk', 'Fasilitas rehabilitasi medis & sosial korban penyalahgunaan NAPZA', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, null, 100000, 'per_capita', 'point', 'cat-kesehatan', 'tier2_geocode'),

  // Kelompok 29: Perlindungan Jaminan Sosial
  r('29.1', 29, 'Fasilitas Perlindungan Jaminan Sosial', 'kesehatan_sosial', 'DPPKBP2PA', 'Jumlah fasilitas perlindungan anak dan perempuan per 100.000', 'Pusat pelayanan terpadu perlindungan perempuan dan anak (P2TP2A/UPTD PPA)', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, null, 100000, 'per_capita', 'point', 'cat-sosial', 'tier2_geocode'),
  r('29.2', 29, 'Fasilitas Perlindungan Jaminan Sosial', 'kesehatan_sosial', 'DINSOS', 'Fasilitas rumah singgah per 100.000 penduduk', 'Rumah singgah untuk PMKS / tunawisma / telantar', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 1, 100000, 'per_capita', 'point', 'cat-sosial', 'tier2_geocode'),

  // Kelompok 30: Siap Tanggap Darurat Bencana
  r('30.1', 30, 'Fasilitas Siap Tanggap Darurat Bencana & Deteksi Dini', 'bencana', 'BPBD', 'Jumlah fasilitas pelatihan penanggulangan bencana per 100.000', 'Fasilitas dan pusat kegiatan pelatihan kebencanaan', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 8, 100000, 'per_capita', 'point', 'cat-kebencanaan', 'tier2_geocode'),
  r('30.2', 30, 'Fasilitas Siap Tanggap Darurat Bencana & Deteksi Dini', 'bencana', 'BPBD', 'Jumlah EWS per bencana per 100.000 penduduk kawasan rawan sangat tinggi', 'Unit sistem peringatan dini bencana (Early Warning System)', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 2, 100000, 'per_capita', 'point', 'cat-kebencanaan', 'tier3_opd'),

  // Kelompok 31: Pencatatan Informasi Cuaca & Mitigasi
  r('31.1', 31, 'Fasilitas Pencatatan Informasi Cuaca & Mitigasi Bencana', 'bencana', 'BPBD', 'Fasilitas pemantauan kondisi cuaca per 100 Ha', 'Alat pemantauan cuaca & kondisi lingkungan tingkat kota', 'Luas Wilayah Kota Tegal (Ha)', 'Jumlah Fasilitas Eksisting', 3914, 18, 100, 'per_capita', 'point', 'cat-kebencanaan', 'tier3_opd'),
  r('31.2', 31, 'Fasilitas Pencatatan Informasi Cuaca & Mitigasi Bencana', 'bencana', 'BPBD', 'Jumlah fasilitas pemantauan kejadian bencana per 100.000', 'Titik pemantauan kejadian & dampak bencana daerah', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 18, 100000, 'per_capita', 'point', 'cat-kebencanaan', 'tier3_opd'),

  // Kelompok 32: Layanan Informasi dan Data Kebencanaan
  r('32.1', 32, 'Fasilitas Layanan Informasi dan Data Kebencanaan', 'bencana', 'BPBD', 'Fasilitas pemantauan & pencatatan kejadian bencana (bank data)', 'Fasilitas penyimpanan data (Pusdalops / bank data bencana)', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 18, 100000, 'per_capita', 'point', 'cat-kebencanaan', 'tier3_opd'),

  // Kelompok 33: Fasilitas Pemadam Kebakaran
  r('33.1', 33, 'Fasilitas Pemadam Kebakaran', 'bencana', 'SATPOLPP', 'Fasilitas APAR pada Fasum dan Fasos (per gedung x lantai)', 'Alat Pemadam Api Ringan (APAR) terpasang di gedung fasilitas umum/sosial', 'Jumlah Gedung x Jumlah Lantai', 'Jumlah Fasilitas Eksisting', 1443, 2160, 1, 'per_capita', 'stat', 'cat-kebencanaan', 'tier3_opd'),
  r('33.2', 33, 'Fasilitas Pemadam Kebakaran', 'bencana', 'SATPOLPP', 'Jumlah fasilitas mobil / pos pemadam kebakaran per 100.000 penduduk', 'Armada mobil damkar dan pos pemadam kebakaran', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 4, 100000, 'per_capita', 'point', 'cat-kebencanaan', 'tier1_osm'),

  // Kelompok 34: Fasilitas Layanan Untuk Tenaga Kerja
  r('34.1', 34, 'Fasilitas Layanan Untuk Tenaga Kerja', 'kesehatan_sosial', 'DISNAKERIN', 'Jumlah Lembaga Sertifikasi Profesi (LSP) per 100.000 penduduk', 'LSP untuk sertifikasi kompetensi tenaga kerja terampil', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 8, 100000, 'per_capita', 'point', 'cat-sosial', 'tier2_geocode'),
  r('34.2', 34, 'Fasilitas Layanan Untuk Tenaga Kerja', 'kesehatan_sosial', 'DISNAKERIN', 'Lembaga pelatihan kerja (LPK) per 100.000 penduduk', 'LPK umum baik milik pemerintah maupun swasta', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 34, 100000, 'per_capita', 'point', 'cat-sosial', 'tier2_geocode'),
  r('34.3', 34, 'Fasilitas Layanan Untuk Tenaga Kerja', 'kesehatan_sosial', 'DISNAKERIN', 'Jumlah fasilitas kursus bahasa asing per 100.000 penduduk', 'Lembaga kursus bahasa asing persiapan tenaga kerja', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 9, 100000, 'per_capita', 'point', 'cat-sosial', 'tier2_geocode'),

  // Kelompok 35: Fasilitas Pemakaman
  r('35.1', 35, 'Fasilitas Pemakaman', 'ruang_hijau_pangan', 'DISPERKIM', 'Luas area pemakaman umum per 10.000 penduduk (m²)', 'Tempat pemakaman umum warga perkampungan / kota', 'Jumlah Penduduk', 'Luas Fasilitas Eksisting (m²)', 297173, 328233.69, 10000, 'per_capita', 'polygon', 'cat-pemakaman', 'tier1_osm'),

  // Kelompok 36: Fasilitas Perlindungan Hukum
  r('36.1', 36, 'Fasilitas Perlindungan Hukum', 'bencana', 'BAG. HUKUM', 'Jumlah kantor polisi per 100.000 penduduk', 'Kantor polisi sektor (Polsek), resor (Polres), maupun subsektor', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 6, 100000, 'per_capita', 'point', 'cat-hukum-keamanan', 'tier1_osm'),
  r('36.2', 36, 'Fasilitas Perlindungan Hukum', 'bencana', 'BAG. HUKUM', 'Jumlah kantor pengadilan per 100.000 penduduk', 'Kantor Pengadilan Negeri / Agama yang menangani perkara hukum warga', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 2, 100000, 'per_capita', 'point', 'cat-hukum-keamanan', 'tier1_osm'),
  r('36.3', 36, 'Fasilitas Perlindungan Hukum', 'bencana', 'BAG. HUKUM', 'Jumlah Lembaga Bantuan Hukum (LBH) per 100.000 penduduk', 'Kantor / pos bantuan hukum publik terakreditasi', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 1, 100000, 'per_capita', 'point', 'cat-hukum-keamanan', 'tier2_geocode'),

  // Kelompok 37: Pembinaan UKM & Pengembangan Potensi Lokal
  r('37.1', 37, 'Fasilitas Pembinaan UKM & Potensi Lokal', 'ekonomi_pemerintahan', 'DINKOPUKMPERDAG', 'Fasilitas inkubasi bisnis dan pendampingan UMKM per 100.000', 'Pusat layanan terpadu / inkubator pembinaan usaha mikro kecil', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, null, 100000, 'per_capita', 'point', 'cat-ekonomi', 'tier2_geocode'),

  // Kelompok 38: Fasilitas Sanggar Seni
  r('38.1', 38, 'Fasilitas Sanggar Seni', 'pendidikan_budaya', 'DISDIKBUD', 'Jumlah sanggar seni per 100.000 penduduk', 'Fasilitas sanggar seni tari, musik, seni rupa, pertunjukan & modern', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 99, 100000, 'per_capita', 'point', 'cat-olahraga-budaya', 'tier2_geocode'),

  // Kelompok 39: Ketenteraman, Ketertiban Umum & Perlindungan Masyarakat
  r('39.1', 39, 'Fasilitas Ketenteraman, Ketertiban & Linmas', 'bencana', 'SATPOLPP', 'Jumlah pos Satpol PP / pos linmas per 100.000 penduduk', 'Kantor Satpol PP dan pos perlindungan masyarakat (Linmas)', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 1, 100000, 'per_capita', 'point', 'cat-hukum-keamanan', 'tier2_geocode'),

  // Kelompok 40: Perumahan dan Permukiman
  r('40.1', 40, 'Perumahan dan Permukiman', 'ruang_hijau_pangan', 'DISPERKIM', 'Jumlah rumah / unit perumahan non-subsidi per 5.000 penduduk', 'Perumahan umum non-subsidi eksisting di Kota Tegal', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting (Unit)', 297173, 68448, 5000, 'per_capita', 'polygon', 'cat-fasum', 'tier3_opd'),
  r('40.2', 40, 'Perumahan dan Permukiman', 'ruang_hijau_pangan', 'DISPERKIM', 'Jumlah rumah / unit perumahan subsidi per 5.000 penduduk', 'Perumahan bersubsidi tapak dan/atau susun', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting (Unit)', 297173, 7010, 5000, 'per_capita', 'polygon', 'cat-fasum', 'tier3_opd'),

  // Kelompok 41: Pertanian
  r('41.1', 41, 'Pertanian', 'ruang_hijau_pangan', 'DKPPP', 'Fasilitas urban farming pada perumahan (Green Housing) per 100.000', 'Fasilitas hidroponik / pekarangan pangan di kawasan perumahan', 'Jumlah Penduduk', 'Jumlah Fasilitas Eksisting', 297173, 0, 100000, 'per_capita', 'point', 'cat-sawah', 'tier3_opd'),
  r('41.2', 41, 'Pertanian', 'ruang_hijau_pangan', 'DKPPP', 'Luas area urban farming untuk pemberdayaan masyarakat per 100.000', 'Luas area urban farming / kelompok wanita tani produktif (m²)', 'Jumlah Penduduk', 'Luas Urban Farming (m²)', 297173, 8948, 100000, 'per_capita', 'polygon', 'cat-sawah', 'tier2_geocode'),
];
