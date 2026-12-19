/**
 * Master Data Resmi 30 Anggota DPRD Kota Tegal Periode 2024–2029
 * Urutan protokol: Pimpinan DPRD -> Ketua Komisi I–III -> Wakil/Sekretaris Komisi -> Anggota Komisi I–III
 * Dapil Resmi KPU Kota Tegal:
 *   Dapil 1 · Tegal Timur (9 kursi)
 *   Dapil 2 · Tegal Selatan (7 kursi)
 *   Dapil 3 · Margadana (7 kursi)
 *   Dapil 4 · Tegal Barat (7 kursi)
 */

export const DPRD_DAPIL_OPTIONS = [
  'Dapil 1 · Tegal Timur',
  'Dapil 2 · Tegal Selatan',
  'Dapil 3 · Margadana',
  'Dapil 4 · Tegal Barat',
];

export const DPRD_FRAKSI_OPTIONS = [
  'Fraksi PDI Perjuangan (PDI-P)',
  'Fraksi Partai Golkar (Golkar)',
  'Fraksi PKS (PKS)',
  'Fraksi PKB (PKB)',
  'Fraksi Partai Gerindra (Gerindra)',
  'Fraksi Amanat Persatuan (PAN)',
  'Fraksi Amanat Persatuan (PPP)',
];

export const RESES_MASA_OPTIONS = [
  'Reses I 2026',
  'Reses II 2026',
  'Reses III 2026',
  'Pokir RKPD 2027',
  'Reses I 2027',
  'Reses II 2027',
  'Reses III 2027',
  'Pokir RKPD 2028',
  'Pokir RKPD 2029',
];

export const DPRD_GROUPS = [
  { key: 'pimpinan_dprd', label: 'Pimpinan DPRD Kota Tegal' },
  { key: 'ketua_komisi', label: 'Ketua Komisi I, II & III' },
  { key: 'pimpinan_komisi', label: 'Wakil Ketua & Sekretaris Komisi' },
  { key: 'anggota_k1', label: 'Anggota Komisi I (Pemerintahan & Hukum)' },
  { key: 'anggota_k2', label: 'Anggota Komisi II (Ekonomi & Keuangan)' },
  { key: 'anggota_k3', label: 'Anggota Komisi III (Pembangunan & Kesejahteraan)' },
];

export const DPRD_MEMBERS_2024_2029 = [
  // 1. Pimpinan DPRD
  {
    order: 1,
    group: 'pimpinan_dprd',
    name: 'Kusnendro, S.T.',
    jabatan: 'Ketua DPRD',
    komisi: 'Pimpinan DPRD',
    partai: 'PDI-P',
    fraksi: 'Fraksi PDI Perjuangan (PDI-P)',
    dapil: 'Dapil 4 · Tegal Barat',
  },
  {
    order: 2,
    group: 'pimpinan_dprd',
    name: 'Wasmad Edi Susilo, S.H.',
    jabatan: 'Wakil Ketua I DPRD',
    komisi: 'Pimpinan DPRD',
    partai: 'Golkar',
    fraksi: 'Fraksi Partai Golkar (Golkar)',
    dapil: 'Dapil 2 · Tegal Selatan',
  },
  {
    order: 3,
    group: 'pimpinan_dprd',
    name: 'H. Amiruddin, Lc.',
    jabatan: 'Wakil Ketua II DPRD',
    komisi: 'Pimpinan DPRD',
    partai: 'PKS',
    fraksi: 'Fraksi PKS (PKS)',
    dapil: 'Dapil 1 · Tegal Timur',
  },

  // 2. Ketua Komisi I, II & III
  {
    order: 4,
    group: 'ketua_komisi',
    name: 'Moh. Muslim',
    jabatan: 'Ketua Komisi I',
    komisi: 'Komisi I',
    partai: 'Golkar',
    fraksi: 'Fraksi Partai Golkar (Golkar)',
    dapil: 'Dapil 3 · Margadana',
  },
  {
    order: 5,
    group: 'ketua_komisi',
    name: 'Zaenal Nurrochman, A.Md.',
    jabatan: 'Ketua Komisi II',
    komisi: 'Komisi II',
    partai: 'PKS',
    fraksi: 'Fraksi PKS (PKS)',
    dapil: 'Dapil 3 · Margadana',
  },
  {
    order: 6,
    group: 'ketua_komisi',
    name: 'Sutari, S.H., M.H.',
    jabatan: 'Ketua Komisi III',
    komisi: 'Komisi III',
    partai: 'PDI-P',
    fraksi: 'Fraksi PDI Perjuangan (PDI-P)',
    dapil: 'Dapil 3 · Margadana',
  },

  // 3. Wakil Ketua & Sekretaris Komisi
  {
    order: 7,
    group: 'pimpinan_komisi',
    name: 'Hj. Erni Ratnani, S.E., M.M.',
    jabatan: 'Wakil Ketua Komisi I',
    komisi: 'Komisi I',
    partai: 'PKS',
    fraksi: 'Fraksi PKS (PKS)',
    dapil: 'Dapil 4 · Tegal Barat',
  },
  {
    order: 8,
    group: 'pimpinan_komisi',
    name: 'H. Eko Susanto',
    jabatan: 'Sekretaris Komisi I',
    komisi: 'Komisi I',
    partai: 'PKB',
    fraksi: 'Fraksi PKB (PKB)',
    dapil: 'Dapil 4 · Tegal Barat',
  },
  {
    order: 9,
    group: 'pimpinan_komisi',
    name: 'Ratna',
    jabatan: 'Wakil Ketua Komisi II',
    komisi: 'Komisi II',
    partai: 'PDI-P',
    fraksi: 'Fraksi PDI Perjuangan (PDI-P)',
    dapil: 'Dapil 1 · Tegal Timur',
  },
  {
    order: 10,
    group: 'pimpinan_komisi',
    name: 'Susanto Agus Priyono, S.H., M.H.',
    jabatan: 'Sekretaris Komisi II',
    komisi: 'Komisi II',
    partai: 'Gerindra',
    fraksi: 'Fraksi Partai Gerindra (Gerindra)',
    dapil: 'Dapil 4 · Tegal Barat',
  },
  {
    order: 11,
    group: 'pimpinan_komisi',
    name: 'Bagas Satya Indrana, S.H.',
    jabatan: 'Wakil Ketua Komisi III',
    komisi: 'Komisi III',
    partai: 'Golkar',
    fraksi: 'Fraksi Partai Golkar (Golkar)',
    dapil: 'Dapil 2 · Tegal Selatan',
  },
  {
    order: 12,
    group: 'pimpinan_komisi',
    name: 'Hj. Nur Fitriani, S.E.Ak., M.M.',
    jabatan: 'Sekretaris Komisi III',
    komisi: 'Komisi III',
    partai: 'PAN',
    fraksi: 'Fraksi Amanat Persatuan (PAN)',
    dapil: 'Dapil 4 · Tegal Barat',
  },

  // 4. Anggota Komisi I
  {
    order: 13,
    group: 'anggota_k1',
    name: 'Ardy Arafiq',
    jabatan: 'Anggota Komisi I',
    komisi: 'Komisi I',
    partai: 'PDI-P',
    fraksi: 'Fraksi PDI Perjuangan (PDI-P)',
    dapil: 'Dapil 3 · Margadana',
  },
  {
    order: 14,
    group: 'anggota_k1',
    name: 'Arie Prima Setyoko, S.E., S.Psi.',
    jabatan: 'Anggota Komisi I',
    komisi: 'Komisi I',
    partai: 'Golkar',
    fraksi: 'Fraksi Partai Golkar (Golkar)',
    dapil: 'Dapil 1 · Tegal Timur',
  },
  {
    order: 15,
    group: 'anggota_k1',
    name: 'Eko Mulyono',
    jabatan: 'Anggota Komisi I',
    komisi: 'Komisi I',
    partai: 'PDI-P',
    fraksi: 'Fraksi PDI Perjuangan (PDI-P)',
    dapil: 'Dapil 4 · Tegal Barat',
  },
  {
    order: 16,
    group: 'anggota_k1',
    name: 'Moh. Sefrudin',
    jabatan: 'Anggota Komisi I',
    komisi: 'Komisi I',
    partai: 'Gerindra',
    fraksi: 'Fraksi Partai Gerindra (Gerindra)',
    dapil: 'Dapil 2 · Tegal Selatan',
  },
  {
    order: 17,
    group: 'anggota_k1',
    name: 'Moh. Tarso Supriyadin, A.Md.Ak.',
    jabatan: 'Anggota Komisi I',
    komisi: 'Komisi I',
    partai: 'Gerindra',
    fraksi: 'Fraksi Partai Gerindra (Gerindra)',
    dapil: 'Dapil 3 · Margadana',
  },
  {
    order: 18,
    group: 'anggota_k1',
    name: 'Tengku Rayhan Makarim, B.A., M.I.Kom.',
    jabatan: 'Anggota Komisi I',
    komisi: 'Komisi I',
    partai: 'PAN',
    fraksi: 'Fraksi Amanat Persatuan (PAN)',
    dapil: 'Dapil 2 · Tegal Selatan',
  },

  // 5. Anggota Komisi II
  {
    order: 19,
    group: 'anggota_k2',
    name: 'Drs. H. Anshori Faqih',
    jabatan: 'Anggota Komisi II',
    komisi: 'Komisi II',
    partai: 'PKB',
    fraksi: 'Fraksi PKB (PKB)',
    dapil: 'Dapil 1 · Tegal Timur',
  },
  {
    order: 20,
    group: 'anggota_k2',
    name: 'Enny Yuningsih, S.H., M.M.',
    jabatan: 'Anggota Komisi II',
    komisi: 'Komisi II',
    partai: 'Golkar',
    fraksi: 'Fraksi Partai Golkar (Golkar)',
    dapil: 'Dapil 3 · Margadana',
  },
  {
    order: 21,
    group: 'anggota_k2',
    name: 'Fathul Imam, S.Pd.I.',
    jabatan: 'Anggota Komisi II',
    komisi: 'Komisi II',
    partai: 'PKB',
    fraksi: 'Fraksi PKB (PKB)',
    dapil: 'Dapil 3 · Margadana',
  },
  {
    order: 22,
    group: 'anggota_k2',
    name: 'Moh. Ilyas',
    jabatan: 'Anggota Komisi II',
    komisi: 'Komisi II',
    partai: 'PPP',
    fraksi: 'Fraksi Amanat Persatuan (PPP)',
    dapil: 'Dapil 1 · Tegal Timur',
  },
  {
    order: 23,
    group: 'anggota_k2',
    name: 'Purnomo, S.H.',
    jabatan: 'Anggota Komisi II',
    komisi: 'Komisi II',
    partai: 'PDI-P',
    fraksi: 'Fraksi PDI Perjuangan (PDI-P)',
    dapil: 'Dapil 1 · Tegal Timur',
  },
  {
    order: 24,
    group: 'anggota_k2',
    name: 'Sugiyono, S.E.',
    jabatan: 'Anggota Komisi II',
    komisi: 'Komisi II',
    partai: 'Golkar',
    fraksi: 'Fraksi Partai Golkar (Golkar)',
    dapil: 'Dapil 4 · Tegal Barat',
  },

  // 6. Anggota Komisi III
  {
    order: 25,
    group: 'anggota_k3',
    name: 'Benih Ageng Penggalih',
    jabatan: 'Anggota Komisi III',
    komisi: 'Komisi III',
    partai: 'Golkar',
    fraksi: 'Fraksi Partai Golkar (Golkar)',
    dapil: 'Dapil 1 · Tegal Timur',
  },
  {
    order: 26,
    group: 'anggota_k3',
    name: 'H. Abdul Ghoni, S.E.',
    jabatan: 'Anggota Komisi III',
    komisi: 'Komisi III',
    partai: 'PKS',
    fraksi: 'Fraksi PKS (PKS)',
    dapil: 'Dapil 2 · Tegal Selatan',
  },
  {
    order: 27,
    group: 'anggota_k3',
    name: 'H. Sisdiono, S.Pd.',
    jabatan: 'Anggota Komisi III',
    komisi: 'Komisi III',
    partai: 'Gerindra',
    fraksi: 'Fraksi Partai Gerindra (Gerindra)',
    dapil: 'Dapil 1 · Tegal Timur',
  },
  {
    order: 28,
    group: 'anggota_k3',
    name: 'Mochamad Ali Mashuri',
    jabatan: 'Anggota Komisi III',
    komisi: 'Komisi III',
    partai: 'PKS',
    fraksi: 'Fraksi PKS (PKS)',
    dapil: 'Dapil 1 · Tegal Timur',
  },
  {
    order: 29,
    group: 'anggota_k3',
    name: 'Muhammad Masruri',
    jabatan: 'Anggota Komisi III',
    komisi: 'Komisi III',
    partai: 'PKB',
    fraksi: 'Fraksi PKB (PKB)',
    dapil: 'Dapil 2 · Tegal Selatan',
  },
  {
    order: 30,
    group: 'anggota_k3',
    name: 'Triyono',
    jabatan: 'Anggota Komisi III',
    komisi: 'Komisi III',
    partai: 'PDI-P',
    fraksi: 'Fraksi PDI Perjuangan (PDI-P)',
    dapil: 'Dapil 2 · Tegal Selatan',
  },
];

const MEMBER_BY_NAME = new Map(
  DPRD_MEMBERS_2024_2029.map((m) => [m.name.toLowerCase(), m])
);

export function findDprdMemberByName(name) {
  const key = String(name || '').trim().toLowerCase();
  if (!key) return null;
  return MEMBER_BY_NAME.get(key) || null;
}

export function getDprdOrderRank(name) {
  const member = findDprdMemberByName(name);
  return member ? member.order : 999;
}

export function formatDprdOptionLabel(member) {
  if (!member) return '';
  return `${member.name} — ${member.jabatan} (${member.partai})`;
}
