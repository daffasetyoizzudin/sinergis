import L from 'leaflet';
import { appState, getActiveTopic } from './dataService.js';
import { TEGAL_CENTER, escapeHtml, getColorByScore, getObjectCentroid, getRiskLabel } from '../utils/helpers.js';
import { fetchKotaTegalEnvironment } from './weatherService.js';
import { refreshIcons } from '../ui/notifications.js';

function computeWeightedScore(topic, kelId) {
  const scores = topic?.scores?.[kelId] || {};
  const indicators = topic?.indicators || [];
  if (!indicators.length) return 1.0;
  let weightedSum = 0;
  let totalWeight = 0;
  indicators.forEach((ind) => {
    const val = scores[ind.key] !== undefined ? Number(scores[ind.key]) : 1;
    const w = Number(ind.weight) > 0 ? Number(ind.weight) : 1;
    weightedSum += (Number.isFinite(val) ? val : 1) * w;
    totalWeight += w;
  });
  return totalWeight > 0 ? weightedSum / totalWeight : 1.0;
}

/**
 * Executive Briefing Tour Controller (formal BAPPERIDA Kota Tegal presentation mode).
 */
export function createBriefingController({ map, highlightLayerGroup, openCctvById }) {
  let active = false;
  let stops = [];
  let idx = 0;
  let autoTimer = null;

  const cardEl = document.getElementById('briefing-hud-card');

  function clearHighlight() {
    highlightLayerGroup?.clearLayers();
  }

  function stopAutoPlay() {
    if (autoTimer) {
      clearInterval(autoTimer);
      autoTimer = null;
    }
  }

  function buildDynamicStops(envData) {
    const topic = getActiveTopic();
    const totalObj = appState.db.spatial_objects.length;
    const verifiedObj = appState.db.spatial_objects.filter((o) => (o.verification_status || 'verified') === 'verified').length;

    const rankedKels = [...appState.db.ssk_data]
      .map((k) => ({ ...k, score: computeWeightedScore(topic, k.id) }))
      .sort((a, b) => b.score - a.score);

    const highRiskCount = rankedKels.filter((k) => k.score >= 2.5).length;
    const top1 = rankedKels[0];
    const top2 = rankedKels[1];
    const top1Center = top1 ? getObjectCentroid('polygon', top1.geometry) : TEGAL_CENTER;
    const top2Center = top2 ? getObjectCentroid('polygon', top2.geometry) : TEGAL_CENTER;

    const weatherText = envData
      ? `Cuaca ${envData.weather.tempC.toFixed(1)}°C (${envData.weather.conditionLabel}) · AQI ${envData.airQuality.usAqi} (${envData.airQuality.label})`
      : 'Data cuaca & AQI Kota Tegal aktif';
    const coastalText = envData
      ? `Gelombang Laut Jawa ${envData.marine.waveHeightM.toFixed(2)} m (${envData.marine.robLabel})`
      : 'Pemantau pesisir & rob siap koneksi sensor';

    const result = [
      {
        badge: 'SLIDE 1 · GAMBARAN UMUM',
        title: 'Profil Spasial Kota Tegal (27 Kelurahan)',
        summary: `${totalObj} objek spasial (${verifiedObj} terverifikasi) di 4 Kecamatan. ${highRiskCount} kelurahan berisiko Tinggi/Sangat Tinggi pada matriks "${topic.title}". ${weatherText}.`,
        center: TEGAL_CENTER,
        zoom: 13,
      },
      {
        badge: 'SLIDE 2 · PUSAT KOTA',
        title: 'Koridor Pemerintahan & Alun-Alun Kota Tegal',
        summary: 'Titik nol kilometer, kawasan layanan publik utama, serta integrasi pantauan CCTV Diskominfo & Dishub.',
        center: [-6.8675, 109.1376],
        zoom: 16,
        cctvId: 'cctv-1',
      },
    ];

    if (top1 && top1Center) {
      result.push({
        badge: 'SLIDE 3 · PRIORITAS RISIKO #1',
        title: `Kel. ${top1.name} (${top1.kec})`,
        summary: `Skor tertimbang tertinggi ${top1.score.toFixed(2)} (${getRiskLabel(top1.score)}) pada matriks "${topic.title}" tahun ${topic.activeYear || '2026'}. Menjadi prioritas utama intervensi program BAPPERIDA.`,
        center: top1Center,
        zoom: 15,
        polygon: top1.geometry,
        polygonColor: getColorByScore(top1.score),
      });
    }

    if (top2 && top2Center) {
      result.push({
        badge: 'SLIDE 4 · PRIORITAS RISIKO #2',
        title: `Kel. ${top2.name} (${top2.kec})`,
        summary: `Skor tertimbang ${top2.score.toFixed(2)} (${getRiskLabel(top2.score)}). Memerlukan sinkronisasi infrastruktur drainase & sanitasi lintas OPD.`,
        center: top2Center,
        zoom: 15,
        polygon: top2.geometry,
        polygonColor: getColorByScore(top2.score),
      });
    }

    result.push({
      badge: 'SLIDE 5 · PESISIR & ROB',
      title: 'Pelabuhan & Kawasan Pesisir Tegalsari',
      summary: `${coastalText}. Titik pemantauan pasang surut air laut, rumah pompa banjir, dan akses kawasan perikanan pantura.`,
      center: [-6.8518, 109.1342],
      zoom: 15,
      cctvId: 'cctv-4',
    });

    result.push({
      badge: 'SLIDE 6 · LAYANAN KESEHATAN & ARTERI',
      title: 'Koridor Pantura & Cakupan Layanan RSUD Kardinah',
      summary: 'Aksesibilitas fasilitas kesehatan rujukan regional dan kelancaran jalur logistik nasional lintas utara Jawa.',
      center: [-6.8794, 109.1359],
      zoom: 15,
      radiusRing: { lat: -6.8794, lng: 109.1359, radius: 650 },
    });

    return result;
  }

  function renderSlide() {
    if (!cardEl || !stops.length) return;
    const slide = stops[idx];
    clearHighlight();

    if (slide.center && map) {
      map.flyTo(slide.center, slide.zoom || 15, { duration: 1.1 });
    }

    if (highlightLayerGroup) {
      if (Array.isArray(slide.polygon) && slide.polygon.length >= 3) {
        L.polygon(slide.polygon, {
          color: '#ffffff',
          weight: 3,
          fillColor: slide.polygonColor || '#ef4444',
          fillOpacity: 0.28,
        }).addTo(highlightLayerGroup);
      } else if (slide.radiusRing) {
        L.circle([slide.radiusRing.lat, slide.radiusRing.lng], {
          radius: slide.radiusRing.radius,
          color: '#38bdf8',
          weight: 2.5,
          fillColor: '#38bdf8',
          fillOpacity: 0.14,
          dashArray: '6 4',
        }).addTo(highlightLayerGroup);
      } else if (slide.center) {
        L.circleMarker(slide.center, {
          radius: 18,
          color: '#38bdf8',
          weight: 2.5,
          fillColor: '#38bdf8',
          fillOpacity: 0.16,
        }).addTo(highlightLayerGroup);
      }
    }

    cardEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:6px;">
        <span style="font-size:10px;font-weight:800;letter-spacing:0.06em;color:var(--accent-sky);">${escapeHtml(slide.badge)}</span>
        <span class="tabular" style="font-size:11px;font-weight:700;color:var(--ink-muted);">${idx + 1} / ${stops.length}</span>
      </div>
      <h4 style="margin:0 0 6px;font-family:var(--font-display);font-size:16px;color:var(--ink-primary);">${escapeHtml(slide.title)}</h4>
      <p style="margin:0 0 12px;font-size:12px;line-height:1.5;color:var(--ink-secondary);">${escapeHtml(slide.summary)}</p>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:6px;">
          <button type="button" class="btn btn-ghost" id="btn-brief-prev" style="padding:6px 10px;"><i data-lucide="skip-back" class="icon-xs"></i></button>
          <button type="button" class="btn btn-primary" id="btn-brief-auto" style="padding:6px 12px;">
            <i data-lucide="${autoTimer ? 'pause' : 'play'}" class="icon-xs"></i> ${autoTimer ? 'Jeda' : 'Putar Otomatis'}
          </button>
          <button type="button" class="btn btn-ghost" id="btn-brief-next" style="padding:6px 10px;"><i data-lucide="skip-forward" class="icon-xs"></i></button>
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          ${slide.cctvId ? `<button type="button" class="btn btn-emerald" id="btn-brief-cctv" style="padding:6px 11px;font-size:11px;"><i data-lucide="video" class="icon-xs"></i> Pantau CCTV</button>` : ''}
          <button type="button" class="btn btn-danger" id="btn-brief-exit" style="padding:6px 12px;font-size:11px;">Keluar Paparan</button>
        </div>
      </div>
    `;

    cardEl.querySelector('#btn-brief-prev')?.addEventListener('click', () => {
      stopAutoPlay();
      idx = (idx - 1 + stops.length) % stops.length;
      renderSlide();
    });

    cardEl.querySelector('#btn-brief-next')?.addEventListener('click', () => {
      stopAutoPlay();
      idx = (idx + 1) % stops.length;
      renderSlide();
    });

    cardEl.querySelector('#btn-brief-auto')?.addEventListener('click', () => {
      if (autoTimer) {
        stopAutoPlay();
        renderSlide();
      } else {
        autoTimer = setInterval(() => {
          idx = (idx + 1) % stops.length;
          renderSlide();
        }, 7000);
        renderSlide();
      }
    });

    cardEl.querySelector('#btn-brief-cctv')?.addEventListener('click', () => {
      stopAutoPlay();
      openCctvById?.(slide.cctvId);
    });

    cardEl.querySelector('#btn-brief-exit')?.addEventListener('click', () => stop());

    cardEl.classList.remove('hidden');
    refreshIcons(cardEl);
  }

  async function start() {
    if (active) {
      stop();
      return;
    }
    active = true;
    document.body.classList.add('briefing-active');
    const envData = await fetchKotaTegalEnvironment().catch(() => null);
    if (!active) return;
    stops = buildDynamicStops(envData);
    idx = 0;
    renderSlide();
  }

  function stop() {
    if (!active) return;
    active = false;
    stopAutoPlay();
    clearHighlight();
    document.body.classList.remove('briefing-active');
    cardEl?.classList.add('hidden');
  }

  return {
    start,
    stop,
    isActive: () => active,
  };
}
