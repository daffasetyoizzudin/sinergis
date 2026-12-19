import { renderDemoVisualDataUri } from '../data/devPlanDemoSeed.js';
import {
  extractGoogleDriveFileId,
  isBase64ImageUrl,
  normalizeImageUrl,
} from '../utils/helpers.js';

const DB_NAME = 'sinergi_devplan_media_v1';
const DB_VERSION = 1;
const STORE_NAME = 'images';

const memoryCache = new Map();
let dbPromise = null;

function openMediaDb() {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB tidak tersedia'));
  }
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Gagal membuka IndexedDB'));
    } catch (err) {
      reject(err);
    }
  });
  return dbPromise;
}

/**
 * Store a compressed image DataURL inside IndexedDB and return a lightweight 'idb://<id>' reference.
 * Falls back cleanly to the raw DataURL if IndexedDB is unavailable or blocked.
 */
export async function saveMediaDataUrl(dataUrl) {
  return normalizeImageUrl(dataUrl);
}

/**
 * Resolve any media reference ('demo-visual://...', 'idb://...', or https URL / Google Drive link) synchronously.
 */
export function getMediaDataUrlSync(ref) {
  if (!ref) return '';
  const trimmed = String(ref).trim();
  if (trimmed.startsWith('demo-visual://')) {
    return renderDemoVisualDataUri(trimmed);
  }
  if (trimmed.startsWith('idb://')) {
    const id = trimmed.slice(6);
    return memoryCache.get(id) || '';
  }
  return normalizeImageUrl(trimmed);
}

/**
 * Resolve any media reference asynchronously (including legacy IndexedDB refs).
 */
export async function getMediaDataUrl(ref) {
  if (!ref) return '';
  const trimmed = String(ref).trim();
  if (trimmed.startsWith('demo-visual://')) {
    return renderDemoVisualDataUri(trimmed);
  }
  if (trimmed.startsWith('idb://')) {
    const id = trimmed.slice(6);
    if (memoryCache.has(id)) return memoryCache.get(id);
    try {
      const db = await openMediaDb();
      const val = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(id);
        req.onsuccess = () => resolve(req.result || '');
        req.onerror = () => reject(req.error);
      });
      if (val && typeof val === 'string') {
        memoryCache.set(id, val);
        return val;
      }
      return '';
    } catch (err) {
      console.warn('Gagal membaca media IndexedDB:', err);
      return '';
    }
  }
  return normalizeImageUrl(trimmed);
}

/**
 * Delete a stored image from IndexedDB & memory cache when a photo or plan is removed.
 */
export async function deleteMediaRef(ref) {
  if (!ref || !String(ref).startsWith('idb://')) return;
  const id = String(ref).slice(6);
  memoryCache.delete(id);
  try {
    const db = await openMediaDb();
    await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore cleanup errors
  }
}

/**
 * Hydrate all <img data-media-src="..."> elements inside root.
 */
export function hydrateMediaImages(root = document) {
  if (!root) return;
  const imgs = root.querySelectorAll('img[data-media-src]');
  imgs.forEach((img) => {
    const ref = img.getAttribute('data-media-src') || '';
    if (!ref) return;
    if (!img.dataset.errBound) {
      img.dataset.errBound = '1';
      img.addEventListener('error', () => {
        img.classList.add('hidden');
      });
    }
    const syncSrc = getMediaDataUrlSync(ref);
    if (syncSrc) {
      if (img.src !== syncSrc) img.src = syncSrc;
      return;
    }
    if (ref.startsWith('idb://')) {
      getMediaDataUrl(ref).then((resolved) => {
        if (resolved && img.isConnected) {
          img.src = resolved;
        }
      });
    }
  });
}

/**
 * Bind live Google Drive / https URL preview and status hint for photo URL inputs.
 */
export function syncPhotoInputPreview({ inputEl, previewEl, statusEl }) {
  const raw = String(inputEl?.value || '').trim();
  if (!raw) {
    if (previewEl) {
      previewEl.src = '';
      previewEl.classList.add('hidden');
    }
    if (statusEl) {
      statusEl.textContent = '';
      statusEl.classList.add('hidden');
    }
    return '';
  }

  const setStatus = (msg, color) => {
    if (!statusEl) return;
    statusEl.textContent = msg;
    statusEl.style.color = color;
    statusEl.classList.remove('hidden');
  };

  if (isBase64ImageUrl(raw)) {
    if (previewEl) {
      previewEl.src = '';
      previewEl.classList.add('hidden');
    }
    setStatus('Format base64 ditolak agar database hemat. Gunakan link Google Drive atau URL https://.', '#fb7185');
    return '';
  }

  const normalized = normalizeImageUrl(raw);
  if (!normalized) {
    if (previewEl) {
      previewEl.src = '';
      previewEl.classList.add('hidden');
    }
    setStatus('Masukkan link valid diawali https:// (maks 500 karakter).', '#fbbf24');
    return '';
  }

  if (extractGoogleDriveFileId(raw)) {
    setStatus('Link Google Drive terdeteksi otomatis. Pastikan akses file disetel "Siapa saja yang memiliki link (Viewer)".', '#34d399');
  } else {
    setStatus('Tautan gambar siap disimpan (0 byte media ke database).', '#38bdf8');
  }

  if (previewEl) {
    if (!previewEl.dataset.errBound) {
      previewEl.dataset.errBound = '1';
      previewEl.addEventListener('error', () => {
        previewEl.classList.add('hidden');
        setStatus('Pratinjau gagal dimuat. Untuk Google Drive, pastikan akses disetel "Siapa saja yang memiliki link (Viewer)".', '#fbbf24');
      });
    }
    previewEl.src = normalized;
    previewEl.classList.remove('hidden');
  }
  return normalized;
}
