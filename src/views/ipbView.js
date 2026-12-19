import {
  appState,
  bulkUpdateIpbIndicators,
  getClusters,
  updateIpbIndicator,
  updateIpbParams,
} from '../services/dataService.js';
import {
  computeIpbMappedProgress,
  computeIpbMetrics,
  computeIpbSummaryStats,
  exportIpb2026Xlsx,
  importIpb2026Xlsx,
} from '../services/ipbService.js';
import { escapeHtml, safeUrl } from '../utils/helpers.js';
import { refreshIcons, showAlertModal, showToast } from '../ui/notifications.js';

let navigateCb = null;
let openImportForIpbCb = null;
let jumpToMapForIpbCb = null;

export function bindIpbViewEvents({ onNavigate, onOpenImportForIpb, onJumpToMap }) {
  navigateCb = onNavigate;
  openImportForIpbCb = onOpenImportForIpb;
  jumpToMapForIpbCb = onJumpToMap;

  document.getElementById('ipb-filter-cluster')?.addEventListener('change', renderIpbView);
  document.getElementById('ipb-filter-opd')?.addEventListener('change', renderIpbView);
  document.getElementById('ipb-filter-status')?.addEventListener('change', renderIpbView);
  document.getElementById('ipb-search-input')?.addEventListener('input', renderIpbView);

  document.getElementById('btn-ipb-export-xlsx')?.addEventListener('click', async () => {
    try {
      await exportIpb2026Xlsx(
        appState.db.ipb_indicators || [],
        appState.db.spatial_objects || [],
        appState.db.ipb_params
      );
      showToast('Excel Form IPB Kota Tegal 2026 berhasil diunduh.', 'success');
    } catch (err) {
      showToast(err?.message || 'Gagal mengekspor Excel IPB.', 'error');
    }
  });

  document.getElementById('btn-ipb-import-xlsx')?.addEventListener('click', () => {
    document.getElementById('ipb-import-file')?.click();
  });

  document.getElementById('ipb-import-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { updatedCount, updates } = await importIpb2026Xlsx(
        file,
        appState.db.ipb_indicators || []
      );
      if (!updatedCount) {
        showToast('Tidak ada baris kode IPB (misal 1.1, 12.1) yang cocok di file Excel.', 'error');
      } else {
        bulkUpdateIpbIndicators(updates);
        renderIpbView();
        showAlertModal(
          'Impor Form IPB Berhasil',
          `Berhasil memperbarui <strong>${updatedCount} indikator IPB</strong> langsung ke Scorecard & kalkulasi capaian.`,
          'success'
        );
      }
    } catch (err) {
      showToast(err?.message || 'Gagal membaca file Excel Form IPB.', 'error');
    } finally {
      e.target.value = '';
    }
  });

  document.getElementById('btn-ipb-params')?.addEventListener('click', openIpbParamsModal);
  document.getElementById('form-ipb-params')?.addEventListener('submit', handleSaveIpbParams);
  document.getElementById('form-ipb-edit')?.addEventListener('submit', handleSaveIpbEdit);

  ['ipb-edit-num', 'ipb-edit-den'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', updateIpbEditLivePreview);
  });
}

function getTierBadgeHtml(tier) {
  if (tier === 'tier1_osm') {
    return '<span class="ipb-tier-pill tier-1">Tier 1 · OSM Publik</span>';
  }
  if (tier === 'tier2_geocode') {
    return '<span class="ipb-tier-pill tier-2">Tier 2 · Auto-Lacak</span>';
  }
  return '<span class="ipb-tier-pill tier-3">Tier 3 · Data OPD</span>';
}

function getSpatialTypeLabel(st) {
  const map = { point: 'Titik', line: 'Garis', polygon: 'Area', thematic: 'Tematik', stat: 'Statistik' };
  return map[st] || st;
}

function populateIpbFilters(indicators) {
  const clusterSel = document.getElementById('ipb-filter-cluster');
  const opdSel = document.getElementById('ipb-filter-opd');
  const clusters = getClusters();

  if (clusterSel) {
    const prev = clusterSel.value || 'all';
    clusterSel.innerHTML = `<option value="all">Semua Klaster (${clusters.length} Bidang)</option>`;
    clusters.forEach((cl) => {
      const opt = document.createElement('option');
      opt.value = cl.id;
      opt.textContent = cl.name;
      clusterSel.appendChild(opt);
    });
    if ([...clusterSel.options].some((o) => o.value === prev)) clusterSel.value = prev;
  }

  if (opdSel) {
    const prev = opdSel.value || 'all';
    const opds = [...new Set(indicators.map((i) => i.opd))].sort();
    opdSel.innerHTML = '<option value="all">Semua OPD</option>';
    opds.forEach((opd) => {
      const opt = document.createElement('option');
      opt.value = opd;
      opt.textContent = opd;
      opdSel.appendChild(opt);
    });
    if ([...opdSel.options].some((o) => o.value === prev)) opdSel.value = prev;
  }
}

export function renderIpbView() {
  const panel = document.getElementById('sectoral-panel-ipb');
  if (!panel) return;

  const indicators = appState.db.ipb_indicators || [];
  const objs = appState.db.spatial_objects || [];
  populateIpbFilters(indicators);

  const stats = computeIpbSummaryStats(indicators, objs);
  const kpiEl = document.getElementById('ipb-kpi-grid');
  if (kpiEl) {
    kpiEl.innerHTML = `
      <div class="stat-metric-card">
        <span>Katalog Indikator IPB ${appState.db.ipb_params?.year || 2026}</span>
        <strong style="color:var(--accent-sky);">${stats.totalIndicators}</strong>
        <div style="font-size:10px;color:var(--ink-muted);margin-top:4px;">${stats.totalGroups} Kelompok Fasilitas · ${stats.opdList.length} OPD</div>
      </div>
      <div class="stat-metric-card">
        <span>Keterisian Data OPD</span>
        <strong style="color:#a78bfa;">${stats.filledCount} / ${stats.totalIndicators}</strong>
        <div style="font-size:10px;color:#fbbf24;margin-top:4px;">${stats.unfilledCount} Indikator Belum Diisi</div>
      </div>
      <div class="stat-metric-card">
        <span>Memenuhi Standar (≥100%)</span>
        <strong style="color:var(--accent-emerald);">${stats.metCount}</strong>
        <div style="font-size:10px;color:var(--ink-muted);margin-top:4px;">${stats.belowCount} Indikator Di Bawah Standar</div>
      </div>
      <div class="stat-metric-card">
        <span>Terpetakan di Peta GIS</span>
        <strong style="color:#38bdf8;">${stats.totalLinkedObjects} Objek</strong>
        <div style="font-size:10px;color:var(--ink-muted);margin-top:4px;">Mencakup ${stats.mappedIndicatorsCount} indikator spasial</div>
      </div>
    `;
  }

  const clusterFilter = document.getElementById('ipb-filter-cluster')?.value || 'all';
  const opdFilter = document.getElementById('ipb-filter-opd')?.value || 'all';
  const statusFilter = document.getElementById('ipb-filter-status')?.value || 'all';
  const search = (document.getElementById('ipb-search-input')?.value || '').trim().toLowerCase();

  const filtered = indicators.filter((ind) => {
    if (clusterFilter !== 'all' && ind.clusterId !== clusterFilter) return false;
    if (opdFilter !== 'all' && ind.opd !== opdFilter) return false;

    const metrics = computeIpbMetrics(ind);
    const prog = computeIpbMappedProgress(ind, objs);
    if (statusFilter === 'filled' && !metrics.filled) return false;
    if (statusFilter === 'unfilled' && metrics.filled) return false;
    if (statusFilter === 'met' && metrics.status !== 'met') return false;
    if (statusFilter === 'below' && metrics.status !== 'below') return false;
    if (statusFilter === 'mapped' && prog.mappedCount === 0) return false;
    if (statusFilter === 'unmapped' && prog.mappedCount > 0) return false;

    if (search) {
      const hay = `${ind.code} ${ind.groupName} ${ind.opd} ${ind.indicator} ${ind.definition}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const countEl = document.getElementById('ipb-filtered-count');
  if (countEl) {
    countEl.textContent = `${filtered.length} dari ${indicators.length} indikator`;
  }

  const tbody = document.getElementById('ipb-table-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--ink-muted);padding:24px;">Tidak ada indikator IPB yang sesuai filter.</td></tr>';
    return;
  }

  const clusterById = new Map(getClusters().map((c) => [c.id, c]));
  let lastGroupNo = null;
  filtered.forEach((ind) => {
    if (ind.groupNo !== lastGroupNo) {
      lastGroupNo = ind.groupNo;
      const cl = clusterById.get(ind.clusterId);
      const groupTr = document.createElement('tr');
      groupTr.className = 'ipb-group-row';
      groupTr.innerHTML = `
        <td colspan="8">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <span><strong>Kelompok ${ind.groupNo}:</strong> ${escapeHtml(ind.groupName)}</span>
            ${cl ? `<span class="search-pill" style="background:${cl.color}22;color:${cl.color};border:1px solid ${cl.color}44;">${escapeHtml(cl.name)}</span>` : ''}
          </div>
        </td>
      `;
      tbody.appendChild(groupTr);
    }

    const metrics = computeIpbMetrics(ind);
    const prog = computeIpbMappedProgress(ind, objs);
    const numStr = ind.numVal !== null && ind.numVal !== undefined ? Number(ind.numVal).toLocaleString('id-ID') : '-';
    const denStr = ind.denVal !== null && ind.denVal !== undefined ? Number(ind.denVal).toLocaleString('id-ID') : '-';

    const capPill =
      metrics.status === 'met'
        ? `<span class="search-pill pill-emerald">${metrics.capaianDisplay}</span>`
        : metrics.status === 'below'
          ? `<span class="search-pill pill-amber">${metrics.capaianDisplay}</span>`
          : '<span class="search-pill" style="background:rgba(148,163,184,0.16);color:#94a3b8;">Belum Diisi</span>';

    const gisText = prog.reportedCount
      ? `${prog.mappedCount} / ${prog.reportedCount.toLocaleString('id-ID')}`
      : `${prog.mappedCount} titik`;

    const safeDoc = safeUrl(ind.dataDukung);
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td style="font-weight:800;white-space:nowrap;">
        <div>${escapeHtml(ind.code)}</div>
        <span style="font-size:9px;color:var(--ink-muted);font-weight:600;">${escapeHtml(getSpatialTypeLabel(ind.spatialType))}</span>
      </td>
      <td><span class="search-pill" style="background:rgba(56,189,248,0.12);color:#7dd3fc;">${escapeHtml(ind.opd)}</span></td>
      <td style="min-width:260px;">
        <div style="font-weight:700;color:var(--ink-primary);font-size:12px;">${escapeHtml(ind.indicator)}</div>
        <div style="font-size:10px;color:var(--ink-muted);margin-top:2px;">${escapeHtml(ind.definition)}</div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:5px;">
          ${getTierBadgeHtml(ind.trackingTier)}
          ${safeDoc ? `<a href="${safeDoc}" target="_blank" rel="noopener noreferrer" style="font-size:10px;color:var(--accent-sky);text-decoration:none;font-weight:700;">Data Dukung ↗</a>` : ''}
        </div>
      </td>
      <td style="font-size:11px;white-space:nowrap;">
        <div><span style="color:var(--ink-muted);">P:</span> <strong>${numStr}</strong></div>
        <div><span style="color:var(--ink-muted);">Y:</span> <strong>${denStr}</strong></div>
      </td>
      <td style="font-size:11px;white-space:nowrap;">
        <div>${ind.formulaType === 'percent' ? `${ind.standard}%` : `/${Number(ind.standard).toLocaleString('id-ID')}`}</div>
        <div style="font-size:10px;color:var(--ink-muted);">${escapeHtml(metrics.kinerjaDisplay)}</div>
      </td>
      <td>${capPill}</td>
      <td style="min-width:125px;">
        <div style="display:flex;justify-content:space-between;font-size:10px;margin-bottom:3px;">
          <strong>${gisText}</strong>
          <span style="color:var(--ink-muted);">${prog.pct}%</span>
        </div>
        <div class="ipb-progress-track">
          <div class="ipb-progress-fill" style="width:${prog.pct}%;background:${prog.mappedCount > 0 ? 'var(--accent-emerald)' : '#475569'};"></div>
        </div>
      </td>
      <td style="text-align:right;white-space:nowrap;">
        <div style="display:inline-flex;gap:4px;">
          <button type="button" class="btn btn-ghost ipb-edit-btn" style="padding:4px 8px;font-size:10px;" title="Ubah Nilai & Data Dukung">Edit</button>
          ${ind.spatialType !== 'stat' && ind.spatialType !== 'thematic' ? '<button type="button" class="btn btn-ghost ipb-imp-btn" style="padding:4px 8px;font-size:10px;color:var(--accent-emerald);" title="Impor Excel Lokasi ke Indikator Ini">+ Impor</button>' : ''}
          <button type="button" class="btn btn-ghost ipb-map-btn" style="padding:4px 8px;font-size:10px;color:var(--accent-sky);" title="Lihat Sebaran di Peta">Peta</button>
        </div>
      </td>
    `;

    tr.querySelector('.ipb-edit-btn')?.addEventListener('click', () => openIpbEditModal(ind.code));
    tr.querySelector('.ipb-imp-btn')?.addEventListener('click', () => {
      if (openImportForIpbCb) openImportForIpbCb(ind.code, ind.categoryId);
    });
    tr.querySelector('.ipb-map-btn')?.addEventListener('click', () => {
      if (ind.spatialType === 'thematic' && navigateCb) {
        navigateCb('thematic');
      } else if (jumpToMapForIpbCb) {
        jumpToMapForIpbCb({ categoryId: ind.categoryId, ipbCode: ind.code, title: `${ind.code} ${ind.indicator}` });
      }
    });

    tbody.appendChild(tr);
  });

  refreshIcons(panel);
}

function openIpbEditModal(code) {
  const ind = (appState.db.ipb_indicators || []).find((i) => i.code === code);
  if (!ind) return;

  document.getElementById('ipb-edit-code').value = ind.code;
  document.getElementById('ipb-edit-title').textContent = `${ind.code} — ${ind.indicator}`;
  document.getElementById('ipb-edit-opd').textContent = `OPD Pengampu: ${ind.opd} · Standar: ${ind.formulaType === 'percent' ? `${ind.standard}%` : `per ${Number(ind.standard).toLocaleString('id-ID')}`}`;
  document.getElementById('ipb-edit-num-label').textContent = `${ind.numLabel} (Pembilang)`;
  document.getElementById('ipb-edit-den-label').textContent = `${ind.denLabel} (Penyebut)`;
  document.getElementById('ipb-edit-num').value = ind.numVal ?? '';
  document.getElementById('ipb-edit-den').value = ind.denVal ?? '';
  document.getElementById('ipb-edit-doc').value = ind.dataDukung || '';

  updateIpbEditLivePreview();
  document.getElementById('modal-ipb-edit')?.classList.remove('hidden');
}

function updateIpbEditLivePreview() {
  const code = document.getElementById('ipb-edit-code')?.value;
  const ind = (appState.db.ipb_indicators || []).find((i) => i.code === code);
  const previewEl = document.getElementById('ipb-edit-preview');
  if (!ind || !previewEl) return;

  const numRaw = document.getElementById('ipb-edit-num')?.value;
  const denRaw = document.getElementById('ipb-edit-den')?.value;
  const clone = {
    ...ind,
    numVal: numRaw === '' ? null : Number(numRaw),
    denVal: denRaw === '' ? null : Number(denRaw),
  };
  const m = computeIpbMetrics(clone);
  previewEl.innerHTML = `Kinerja: <strong>${m.kinerjaDisplay}</strong> · Proyeksi Capaian: <strong>${m.capaianDisplay}</strong>`;
}

function handleSaveIpbEdit(e) {
  e.preventDefault();
  const code = document.getElementById('ipb-edit-code')?.value;
  const numRaw = document.getElementById('ipb-edit-num')?.value;
  const denRaw = document.getElementById('ipb-edit-den')?.value;
  const doc = document.getElementById('ipb-edit-doc')?.value?.trim() || '';

  updateIpbIndicator(code, {
    numVal: numRaw === '' ? null : Number(numRaw),
    denVal: denRaw === '' ? null : Number(denRaw),
    dataDukung: doc,
  });

  document.getElementById('modal-ipb-edit')?.classList.add('hidden');
  renderIpbView();
  showToast(`Indikator IPB ${code} diperbarui.`, 'success');
}

function openIpbParamsModal() {
  const p = appState.db.ipb_params || {};
  document.getElementById('ipb-param-pop').value = p.population ?? 297173;
  document.getElementById('ipb-param-area').value = p.urbanAreaHa ?? 3914;
  document.getElementById('ipb-param-poor').value = p.poorPopulation ?? 18270;
  document.getElementById('ipb-param-year').value = p.year ?? 2026;
  document.getElementById('modal-ipb-params')?.classList.remove('hidden');
}

function handleSaveIpbParams(e) {
  e.preventDefault();
  const patch = {
    population: Number(document.getElementById('ipb-param-pop')?.value) || 297173,
    urbanAreaHa: Number(document.getElementById('ipb-param-area')?.value) || 3914,
    poorPopulation: Number(document.getElementById('ipb-param-poor')?.value) || 18270,
    year: Number(document.getElementById('ipb-param-year')?.value) || 2026,
  };
  const syncRows = document.getElementById('ipb-param-sync')?.checked ?? true;
  updateIpbParams(patch, syncRows);
  document.getElementById('modal-ipb-params')?.classList.add('hidden');
  renderIpbView();
  showToast('Parameter baseline Kota Tegal diperbarui.', 'success');
}
