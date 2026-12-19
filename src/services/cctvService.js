import { escapeHtml, safeUrl } from '../utils/helpers.js';
import { refreshIcons, showToast } from '../ui/notifications.js';
import { fetchKotaTegalEnvironment } from './weatherService.js';

const DEMO_HLS_TEST_STREAM = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';

let activeHls = null;
let snapshotTimer = null;
let standbyRaf = null;
let currentCamera = null;
let isSnapshotPaused = false;

export function closeCctvModal() {
  if (activeHls) {
    try {
      activeHls.destroy();
    } catch {
      // ignore
    }
    activeHls = null;
  }

  if (snapshotTimer) {
    clearInterval(snapshotTimer);
    snapshotTimer = null;
  }

  if (standbyRaf) {
    cancelAnimationFrame(standbyRaf);
    standbyRaf = null;
  }

  const videoEl = document.getElementById('cctv-video-player');
  if (videoEl) {
    try {
      videoEl.pause();
      videoEl.removeAttribute('src');
      videoEl.load();
    } catch {
      // ignore
    }
  }

  const iframeEl = document.getElementById('cctv-embed-frame');
  if (iframeEl) {
    iframeEl.src = 'about:blank';
  }

  const imgEl = document.getElementById('cctv-snapshot-img');
  if (imgEl) {
    imgEl.removeAttribute('src');
  }

  currentCamera = null;
  isSnapshotPaused = false;
  document.getElementById('modal-cctv-viewer')?.classList.add('hidden');
}

function startStandbyCanvas(canvas, camera, envData) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let scanY = 0;
  const draw = () => {
    if (!currentCamera) return;
    const w = canvas.width;
    const h = canvas.height;

    ctx.fillStyle = '#040914';
    ctx.fillRect(0, 0, w, h);

    // Subtle tactical coordinate grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.1)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Center crosshair reticle
    const cx = w / 2;
    const cy = h / 2;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 46, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 64, cy);
    ctx.lineTo(cx - 18, cy);
    ctx.moveTo(cx + 18, cy);
    ctx.lineTo(cx + 64, cy);
    ctx.moveTo(cx, cy - 64);
    ctx.lineTo(cx, cy - 18);
    ctx.moveTo(cx, cy + 18);
    ctx.lineTo(cx, cy + 64);
    ctx.stroke();

    // Animated radar sweep line
    scanY = (scanY + 1.4) % h;
    const grad = ctx.createLinearGradient(0, Math.max(0, scanY - 24), 0, scanY);
    grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0.2)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, Math.max(0, scanY - 24), w, 24);

    // Corner HUD frame brackets
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    const m = 18;
    const L = 20;
    [
      [m, m, 1, 1],
      [w - m, m, -1, 1],
      [m, h - m, 1, -1],
      [w - m, h - m, -1, -1],
    ].forEach(([bx, by, dx, dy]) => {
      ctx.beginPath();
      ctx.moveTo(bx, by + dy * L);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx + dx * L, by);
      ctx.stroke();
    });

    // Live WIB timestamp & camera telemetry
    const nowStr = new Date().toLocaleTimeString('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour12: false,
    });
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 12px monospace';
    ctx.fillText(`CAM-ID: ${camera.id.toUpperCase()} · ${camera.agency}`, 30, 42);

    ctx.fillStyle = '#fbbf24';
    ctx.fillText(`STANDBY TELEMETRY · ${nowStr.replace(/\./g, ':')} WIB`, 30, 62);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(camera.name, cx, cy - 10);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '11.5px sans-serif';
    ctx.fillText('Link stream resmi Dishub / Diskominfo belum terbuka ke publik — masukkan URL .m3u8 via Admin > CCTV & Sensor,', cx, cy + 16);
    ctx.fillText('atau klik tombol "Uji Stream HLS Publik" di bawah untuk simulasi video live.', cx, cy + 34);
    ctx.textAlign = 'left';

    const envLine = envData
      ? `CUACA: ${envData.weather.tempC.toFixed(1)}°C (${envData.weather.conditionLabel}) · AQI ${envData.airQuality.usAqi} · PASANG: ${envData.marine.waveHeightM.toFixed(2)}m`
      : 'MEMUAT TELEMETRI CUACA KOTA TEGAL...';

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '11px monospace';
    ctx.fillText(
      `KOORD: ${Number(camera.lat).toFixed(5)}, ${Number(camera.lng).toFixed(5)} · KEL. ${camera.kelurahan_name || '-'}`,
      30,
      h - 42
    );
    ctx.fillStyle = '#34d399';
    ctx.fillText(envLine, 30, h - 24);

    standbyRaf = requestAnimationFrame(draw);
  };
  standbyRaf = requestAnimationFrame(draw);
}

async function attachHlsPlayer(videoEl, streamUrl, onError) {
  if (!videoEl || !streamUrl) return;
  try {
    const { default: Hls } = await import('hls.js');
    if (Hls.isSupported()) {
      activeHls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        maxBufferLength: 16,
        maxMaxBufferLength: 30,
      });
      activeHls.loadSource(streamUrl);
      activeHls.attachMedia(videoEl);
      activeHls.on(Hls.Events.MANIFEST_PARSED, () => {
        videoEl.play().catch(() => {});
      });
      activeHls.on(Hls.Events.ERROR, (_ev, data) => {
        if (data?.fatal) {
          onError(data.details || 'Stream HLS gagal dimuat / terhalang CORS');
        }
      });
      return;
    }

    if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
      videoEl.src = streamUrl;
      videoEl.play().catch(() => {});
      return;
    }
    onError('Browser tidak mendukung pemutar HLS.');
  } catch (err) {
    onError(err?.message || 'Gagal memuat modul pemutar HLS.');
  }
}

export async function openCctvModal(camera, { isAdmin = false, onEditCamera = null, overrideMode = null } = {}) {
  if (!camera) return;
  closeCctvModal();
  currentCamera = camera;

  const modal = document.getElementById('modal-cctv-viewer');
  const titleEl = document.getElementById('cctv-viewer-title');
  const metaEl = document.getElementById('cctv-viewer-meta');
  const stageEl = document.getElementById('cctv-viewer-stage');
  const actionsEl = document.getElementById('cctv-viewer-actions');
  if (!modal || !stageEl) return;

  const effectiveFeedType = overrideMode?.feedType || camera.feed_type || 'simulation';
  const effectiveUrl = overrideMode?.streamUrl !== undefined ? overrideMode.streamUrl : (camera.stream_url || '');
  const isDemoHls = Boolean(overrideMode?.isDemoHls);

  if (titleEl) {
    titleEl.textContent = camera.name;
  }

  const statusBadge = isDemoHls
    ? '<span class="search-pill pill-amber">MODE UJI HLS PUBLIK</span>'
    : effectiveFeedType === 'hls' && effectiveUrl
      ? '<span class="search-pill pill-emerald">LIVE HLS (.m3u8)</span>'
      : effectiveFeedType === 'snapshot' && effectiveUrl
        ? '<span class="search-pill pill-sky">SNAPSHOT 10s</span>'
        : effectiveFeedType === 'embed' && effectiveUrl
          ? '<span class="search-pill pill-sky">EMBED STREAM</span>'
          : '<span class="search-pill pill-amber">STANDBY TELEMETRY</span>';

  if (metaEl) {
    metaEl.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">
        <div style="font-size:12px;color:var(--ink-secondary);">
          <strong style="color:var(--ink-primary);">${escapeHtml(camera.agency)}</strong> · Kel. ${escapeHtml(camera.kelurahan_name || '-')} (${escapeHtml(camera.kecamatan || '-')})
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          ${statusBadge}
          <span class="tabular" style="font-size:11px;color:var(--ink-muted);">${Number(camera.lat).toFixed(5)}, ${Number(camera.lng).toFixed(5)}</span>
        </div>
      </div>
    `;
  }

  const safeStream = safeUrl(effectiveUrl);
  const gsvUrl = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${Number(camera.lat)},${Number(camera.lng)}`;

  stageEl.innerHTML = '';

  let envData = null;
  fetchKotaTegalEnvironment()
    .then((d) => {
      envData = d;
    })
    .catch(() => {});

  if (effectiveFeedType === 'hls' && safeStream) {
    stageEl.innerHTML = `
      <video id="cctv-video-player" controls autoplay muted playsinline style="width:100%;height:100%;max-height:380px;background:#000;border-radius:12px;object-fit:contain;"></video>
      <div id="cctv-stream-error" class="hidden" style="margin-top:8px;padding:10px 12px;border-radius:10px;background:rgba(244,63,94,0.14);border:1px solid rgba(244,63,94,0.35);font-size:12px;color:#fda4af;"></div>
    `;
    const videoEl = stageEl.querySelector('#cctv-video-player');
    const errEl = stageEl.querySelector('#cctv-stream-error');
    attachHlsPlayer(videoEl, effectiveUrl, (msg) => {
      if (errEl) {
        errEl.textContent = `Stream tidak dapat diputar (${msg}). Menampilkan mode diagnosa.`;
        errEl.classList.remove('hidden');
      }
    });
  } else if (effectiveFeedType === 'snapshot' && safeStream) {
    stageEl.innerHTML = `
      <div style="position:relative;width:100%;height:340px;background:#040914;border-radius:12px;overflow:hidden;display:flex;align-items:center;justify-content:center;">
        <img id="cctv-snapshot-img" alt="${escapeHtml(camera.name)}" style="max-width:100%;max-height:100%;object-fit:contain;" />
        <span style="position:absolute;top:10px;left:10px;background:rgba(3,6,15,0.8);padding:4px 9px;border-radius:8px;font-size:10px;font-weight:700;color:#38bdf8;">Refresh otomatis / 10 dtk</span>
      </div>
    `;
    const imgEl = stageEl.querySelector('#cctv-snapshot-img');
    const refreshSnap = () => {
      if (!imgEl || isSnapshotPaused) return;
      const sep = effectiveUrl.includes('?') ? '&' : '?';
      imgEl.src = `${effectiveUrl}${sep}_t=${Date.now()}`;
    };
    refreshSnap();
    snapshotTimer = setInterval(refreshSnap, 10000);
  } else if (effectiveFeedType === 'embed' && safeStream) {
    stageEl.innerHTML = `
      <iframe id="cctv-embed-frame" src="${safeStream}" sandbox="allow-scripts allow-same-origin" style="width:100%;height:360px;border:0;border-radius:12px;background:#040914;"></iframe>
    `;
  } else {
    stageEl.innerHTML = `
      <canvas id="cctv-standby-canvas" width="640" height="340" style="width:100%;height:auto;max-height:360px;display:block;border-radius:12px;border:1px solid var(--line-subtle);"></canvas>
    `;
    const canvas = stageEl.querySelector('#cctv-standby-canvas');
    envData = await fetchKotaTegalEnvironment().catch(() => null);
    if (currentCamera) {
      startStandbyCanvas(canvas, camera, envData);
    }
  }

  if (actionsEl) {
    actionsEl.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;width:100%;">
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          ${isDemoHls
            ? `<button type="button" id="btn-cctv-back-standby" class="btn btn-ghost"><i data-lucide="square" class="icon-xs"></i> Kembali ke Standby</button>`
            : `<button type="button" id="btn-cctv-test-hls" class="btn btn-primary"><i data-lucide="play" class="icon-xs"></i> Uji Stream HLS Publik</button>`}
          ${effectiveFeedType === 'snapshot' && safeStream
            ? `<button type="button" id="btn-cctv-pause-snap" class="btn btn-ghost"><i data-lucide="pause" class="icon-xs"></i> Jeda Refresh</button>`
            : ''}
          <a href="${gsvUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost" style="text-decoration:none;">
            <i data-lucide="external-link" class="icon-xs"></i> Buka Street View
          </a>
        </div>
        ${isAdmin && onEditCamera
          ? `<button type="button" id="btn-cctv-config" class="btn btn-emerald"><i data-lucide="settings-2" class="icon-xs"></i> Konfigurasi URL Stream</button>`
          : ''}
      </div>
    `;

    actionsEl.querySelector('#btn-cctv-test-hls')?.addEventListener('click', () => {
      showToast('Menguji dekoder HLS langsung (hls.js lazy chunk)...', 'info');
      openCctvModal(camera, {
        isAdmin,
        onEditCamera,
        overrideMode: {
          feedType: 'hls',
          streamUrl: DEMO_HLS_TEST_STREAM,
          isDemoHls: true,
        },
      });
    });

    actionsEl.querySelector('#btn-cctv-back-standby')?.addEventListener('click', () => {
      openCctvModal(camera, { isAdmin, onEditCamera });
    });

    actionsEl.querySelector('#btn-cctv-pause-snap')?.addEventListener('click', (e) => {
      isSnapshotPaused = !isSnapshotPaused;
      e.currentTarget.innerHTML = isSnapshotPaused
        ? '<i data-lucide="play" class="icon-xs"></i> Lanjut Refresh'
        : '<i data-lucide="pause" class="icon-xs"></i> Jeda Refresh';
      refreshIcons(e.currentTarget);
    });

    actionsEl.querySelector('#btn-cctv-config')?.addEventListener('click', () => {
      const targetCam = camera;
      closeCctvModal();
      onEditCamera?.(targetCam);
    });
  }

  modal.classList.remove('hidden');
  refreshIcons(modal);
}
