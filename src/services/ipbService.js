import { downloadFile } from '../utils/helpers.js';

export function computeIpbMetrics(ind) {
  const num = ind.numVal !== null && ind.numVal !== undefined && ind.numVal !== '' ? Number(ind.numVal) : null;
  const den = ind.denVal !== null && ind.denVal !== undefined && ind.denVal !== '' ? Number(ind.denVal) : null;
  const std = Number(ind.standard || 0);

  if (ind.formulaType === 'percent') {
    const filled = num !== null && den !== null && den > 0;
    if (!filled) {
      return {
        filled: false,
        kinerjaPct: 0,
        kinerjaDisplay: '0,00%',
        capaianPct: 0,
        capaianDisplay: '0,00%',
        neededLabel: `${std}%`,
        status: 'unfilled',
      };
    }
    const kinerjaPct = (num / den) * 100;
    const capaianPct = std > 0 ? (kinerjaPct / std) * 100 : 0;
    return {
      filled: true,
      kinerjaPct,
      kinerjaDisplay: `${kinerjaPct.toFixed(2)}%`,
      capaianPct,
      capaianDisplay: `${capaianPct.toFixed(2)}%`,
      neededLabel: `${std}%`,
      status: capaianPct >= 100 ? 'met' : 'below',
    };
  }

  if (ind.formulaType === 'inverse_zero') {
    const filled = num !== null && den !== null;
    if (!filled) {
      return {
        filled: false,
        kinerjaPct: 0,
        kinerjaDisplay: '-',
        capaianPct: 0,
        capaianDisplay: '0,00%',
        neededLabel: `0 / ${std}`,
        status: 'unfilled',
      };
    }
    const ratio = num > 0 && std > 0 ? (den / (num / std)) : 0;
    return {
      filled: true,
      kinerjaPct: ratio,
      kinerjaDisplay: `${den} kasus`,
      capaianPct: den === 0 ? 100 : Math.max(0, 100 - ratio * 100),
      capaianDisplay: den === 0 ? '100,00% (Nihil)' : `${ratio.toFixed(2)} / ${std}`,
      neededLabel: '0 kasus',
      status: den === 0 ? 'met' : 'below',
    };
  }

  // 'per_capita' formula from PDF: neededUnits = num / standard; capaian = (den / neededUnits) * 100
  const filled = num !== null && num > 0 && den !== null && std > 0;
  const targetUnits = num !== null && std > 0 ? num / std : 0;
  if (!filled) {
    return {
      filled: false,
      kinerjaPct: targetUnits,
      kinerjaDisplay: targetUnits > 0 ? `Butuh ${targetUnits.toFixed(1)}` : '-',
      capaianPct: 0,
      capaianDisplay: '0,00%',
      neededLabel: targetUnits > 0 ? `${targetUnits.toFixed(1)}` : '-',
      status: 'unfilled',
    };
  }

  const capaianPct = targetUnits > 0 ? (den / targetUnits) * 100 : 0;
  return {
    filled: true,
    kinerjaPct: targetUnits,
    kinerjaDisplay: `Target ${targetUnits.toFixed(1)}`,
    capaianPct,
    capaianDisplay: `${capaianPct.toFixed(2)}%`,
    neededLabel: `${targetUnits.toFixed(1)}`,
    status: den <= 0 ? 'below' : capaianPct >= 100 ? 'met' : 'below',
  };
}

export function computeIpbMappedProgress(ind, spatialObjects) {
  const objs = Array.isArray(spatialObjects) ? spatialObjects : [];
  const linked = objs.filter((o) => o.ipb_code === ind.code);
  const mappedCount = linked.length;

  let reportedCount = null;
  if (ind.formulaType === 'per_capita' && (ind.spatialType === 'point' || ind.spatialType === 'polygon' || ind.spatialType === 'line')) {
    if (ind.denVal !== null && ind.denVal !== undefined && Number(ind.denVal) > 0) {
      reportedCount = Number(ind.denVal);
    }
  }

  const pct =
    reportedCount && reportedCount > 0
      ? Math.min(100, Math.round((mappedCount / reportedCount) * 100))
      : mappedCount > 0
        ? 100
        : 0;

  return {
    mappedCount,
    reportedCount,
    pct,
    linkedObjects: linked,
  };
}

export function computeIpbSummaryStats(indicators, spatialObjects) {
  const list = Array.isArray(indicators) ? indicators : [];
  const objs = Array.isArray(spatialObjects) ? spatialObjects : [];

  let filledCount = 0;
  let metCount = 0;
  let belowCount = 0;
  let unfilledCount = 0;
  let mappedIndicatorsCount = 0;

  const opdSet = new Set();
  const groupSet = new Set();

  list.forEach((ind) => {
    opdSet.add(ind.opd);
    groupSet.add(ind.groupNo);
    const m = computeIpbMetrics(ind);
    if (!m.filled) unfilledCount++;
    else {
      filledCount++;
      if (m.status === 'met') metCount++;
      else belowCount++;
    }
    if (objs.some((o) => o.ipb_code === ind.code)) mappedIndicatorsCount++;
  });

  const totalLinkedObjects = objs.filter((o) => Boolean(o.ipb_code)).length;

  return {
    totalIndicators: list.length,
    totalGroups: groupSet.size,
    filledCount,
    metCount,
    belowCount,
    unfilledCount,
    mappedIndicatorsCount,
    totalLinkedObjects,
    opdList: [...opdSet].sort(),
  };
}

export async function exportIpb2026Xlsx(indicators, spatialObjects, params) {
  const XLSX = await import('xlsx');

  const mainRows = indicators.map((ind) => {
    const m = computeIpbMetrics(ind);
    const p = computeIpbMappedProgress(ind, spatialObjects);
    return {
      Kelompok_No: ind.groupNo,
      Kelompok_Fasilitas: ind.groupName,
      Kode: ind.code,
      OPD: ind.opd,
      Fasilitas_Indikator: ind.indicator,
      Definisi_Operasional: ind.definition,
      Indikator_Pembilang: ind.numLabel,
      Nilai_Pembilang: ind.numVal ?? '',
      Indikator_Penyebut: ind.denLabel,
      Nilai_Penyebut: ind.denVal ?? '',
      Standar: ind.standard,
      Kinerja: m.kinerjaDisplay,
      Capaian_Persen: Number(m.capaianPct.toFixed(2)),
      Terpetakan_GIS: p.mappedCount,
      Target_GIS_Laporan: p.reportedCount ?? '',
      Klasifikasi_Pelacakan:
        ind.trackingTier === 'tier1_osm'
          ? 'Tier 1 - OpenStreetMap'
          : ind.trackingTier === 'tier2_geocode'
            ? 'Tier 2 - Auto-Geocoding Alamat'
            : 'Tier 3 - Data Teknis OPD',
      Data_Dukung: ind.dataDukung || '',
    };
  });

  const byOpd = new Map();
  indicators.forEach((ind) => {
    const m = computeIpbMetrics(ind);
    const p = computeIpbMappedProgress(ind, spatialObjects);
    if (!byOpd.has(ind.opd)) {
      byOpd.set(ind.opd, { OPD: ind.opd, Total_Indikator: 0, Terisi: 0, Memenuhi_Standar: 0, Belum_Diisi: 0, Titik_GIS_Terpetakan: 0 });
    }
    const rec = byOpd.get(ind.opd);
    rec.Total_Indikator += 1;
    if (!m.filled) rec.Belum_Diisi += 1;
    else {
      rec.Terisi += 1;
      if (m.status === 'met') rec.Memenuhi_Standar += 1;
    }
    rec.Titik_GIS_Terpetakan += p.mappedCount;
  });

  const wb = XLSX.utils.book_new();
  const wsMain = XLSX.utils.json_to_sheet(mainRows);
  const wsOpd = XLSX.utils.json_to_sheet([...byOpd.values()]);
  const wsMeta = XLSX.utils.json_to_sheet([
    { Parameter: 'Judul', Nilai: `Form Indikator IPB Kota Tegal ${params?.year || 2026}` },
    { Parameter: 'Jumlah Penduduk', Nilai: params?.population || 297173 },
    { Parameter: 'Luas Perkotaan (Ha)', Nilai: params?.urbanAreaHa || 3914 },
    { Parameter: 'Penduduk Miskin', Nilai: params?.poorPopulation || 18270 },
    { Parameter: 'Kontak Bagian Pemerintahan', Nilai: params?.contactPerson || '-' },
  ]);

  XLSX.utils.book_append_sheet(wb, wsMain, 'Form IPB 2026');
  XLSX.utils.book_append_sheet(wb, wsOpd, 'Rekap per OPD');
  XLSX.utils.book_append_sheet(wb, wsMeta, 'Parameter Kota');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadFile(blob, `sinergi_ipb_kota_tegal_${params?.year || 2026}.xlsx`, blob.type);
}

function parseExcelNum(val) {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const cleaned = String(val).replace(/%/g, '').replace(/\s+/g, '').replace(/,/g, '');
  if (!cleaned || /^nihil$/i.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export async function importIpb2026Xlsx(file, existingIndicators) {
  if (!file) throw new Error('File tidak ditemukan.');
  const XLSX = await import('xlsx');
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const codeSet = new Set((existingIndicators || []).map((i) => i.code));
  const updates = [];

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    const aoa = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    if (!aoa.length) continue;

    // Detect either our structured export columns or raw IPB official sheet rows
    const headerRowIdx = aoa.findIndex((row) =>
      row.some((cell) => /KODE|INDIKATOR|FASILITAS/i.test(String(cell || '')))
    );

    if (headerRowIdx >= 0) {
      const headers = aoa[headerRowIdx].map((c) => String(c || '').trim());
      const codeCol = headers.findIndex((h) => /^kode$/i.test(h));
      const numCol = headers.findIndex((h) => /nilai_pembilang/i.test(h));
      const denCol = headers.findIndex((h) => /nilai_penyebut/i.test(h));
      const docCol = headers.findIndex((h) => /data_dukung|data dukung/i.test(h));

      if (codeCol >= 0 && (numCol >= 0 || denCol >= 0)) {
        for (let i = headerRowIdx + 1; i < aoa.length; i++) {
          const row = aoa[i];
          const code = String(row[codeCol] || '').trim();
          if (!codeSet.has(code)) continue;
          const patch = {};
          if (numCol >= 0) patch.numVal = parseExcelNum(row[numCol]);
          if (denCol >= 0) patch.denVal = parseExcelNum(row[denCol]);
          if (docCol >= 0 && row[docCol]) patch.dataDukung = String(row[docCol]).trim();
          updates.push({ code, patch });
        }
        continue;
      }
    }

    // Fallback scan for official BAPPERIDA/Bagian Pemerintahan merged sheet (code like "12.1" anywhere in first 5 cells)
    for (const row of aoa) {
      const codeCellIdx = row.slice(0, 5).findIndex((c) => /^\d{1,2}\.\d{1,2}$/.test(String(c || '').trim()));
      if (codeCellIdx === -1) continue;
      const code = String(row[codeCellIdx]).trim();
      if (!codeSet.has(code)) continue;

      const numericCells = [];
      let driveUrl = '';
      for (let c = codeCellIdx + 1; c < row.length; c++) {
        const s = String(row[c] ?? '').trim();
        if (/^https?:\/\//i.test(s)) driveUrl = s;
        else if (numericCells.length < 2 && c >= codeCellIdx + 5) {
          const parsed = parseExcelNum(row[c]);
          if (parsed !== null || s === '' || /^nihil$/i.test(s)) {
            numericCells.push(parsed);
          }
        }
      }

      const patch = {};
      if (numericCells.length >= 1) patch.numVal = numericCells[0];
      if (numericCells.length >= 2) patch.denVal = numericCells[1];
      if (driveUrl) patch.dataDukung = driveUrl;
      updates.push({ code, patch });
    }
  }

  return {
    updatedCount: updates.length,
    updates,
  };
}
