import { appState, switchRole } from '../services/dataService.js';
import {
  isServerSeeded,
  isSupabaseReady,
  seedServerFromLocal,
  signIn,
  signInWithGoogle,
  signUp,
} from '../services/supabaseAdapter.js';
import { refreshIcons, showAlertModal, showToast } from '../ui/notifications.js';

let mode = 'signin';
let pendingRole = 'user';

function el(id) {
  return document.getElementById(id);
}

function showMessage(error, info) {
  const errEl = el('auth-error');
  const infoEl = el('auth-info');
  if (errEl) {
    errEl.textContent = error;
    errEl.classList.toggle('hidden', !error);
  }
  if (infoEl) {
    infoEl.textContent = info;
    infoEl.classList.toggle('hidden', !info);
  }
}

function setMode(next) {
  mode = next;
  const isSignup = next === 'signup';
  el('auth-tab-signin')?.classList.toggle('active', !isSignup);
  el('auth-tab-signup')?.classList.toggle('active', isSignup);
  el('auth-field-name')?.classList.toggle('hidden', !isSignup);
  const submit = el('btn-auth-submit');
  if (submit) submit.textContent = isSignup ? 'Daftar Akun' : 'Masuk';
  const title = el('auth-modal-title');
  if (title) title.textContent = isSignup ? 'Daftar Akun SINERGIS Tegal' : 'Masuk ke SINERGIS Tegal';
  const pw = el('auth-password');
  if (pw) pw.autocomplete = isSignup ? 'new-password' : 'current-password';
  showMessage('', '');
}

function openAuthModal(role = 'user', info = '') {
  pendingRole = role;
  setMode('signin');
  if (info) showMessage('', info);
  const modal = el('modal-auth');
  if (!modal) return;
  modal.classList.remove('hidden');
  refreshIcons(modal);
  setTimeout(() => el('auth-email')?.focus(), 50);
}

function closeAuthModal({ cancelPending = false } = {}) {
  el('modal-auth')?.classList.add('hidden');
  const pw = el('auth-password');
  if (pw) pw.value = '';
  showMessage('', '');
  if (cancelPending) {
    try {
      sessionStorage.removeItem('sinergi_pending_action');
    } catch {
      // ignore
    }
  }
}

function friendlyError(err) {
  const msg = String(err?.message || err || '');
  if (/invalid login credentials/i.test(msg)) return 'Email atau kata sandi salah.';
  if (/email not confirmed/i.test(msg)) return 'Email belum dikonfirmasi. Periksa kotak masuk Anda.';
  if (/already registered|already been registered/i.test(msg)) return 'Email sudah terdaftar. Silakan masuk.';
  if (/password/i.test(msg) && /(least|short|weak)/i.test(msg)) return 'Kata sandi terlalu lemah (minimal 8 karakter).';
  if (/rate limit/i.test(msg)) return 'Terlalu banyak percobaan. Coba lagi beberapa saat lagi.';
  if (/provider is not enabled|unsupported provider/i.test(msg)) {
    return 'Masuk dengan Google belum diaktifkan di pengaturan autentikasi Supabase.';
  }
  if (/failed to fetch|network/i.test(msg)) return 'Tidak dapat terhubung ke server. Periksa koneksi internet.';
  return msg || 'Terjadi kesalahan. Coba lagi.';
}

async function handleSubmit(e) {
  e.preventDefault();
  const email = el('auth-email')?.value.trim() || '';
  const password = el('auth-password')?.value || '';
  const name = el('auth-name')?.value.trim() || '';
  if (!email || !password) {
    showMessage('Email dan kata sandi wajib diisi.', '');
    return;
  }
  if (mode === 'signup' && password.length < 8) {
    showMessage('Kata sandi minimal 8 karakter.', '');
    return;
  }

  const submit = el('btn-auth-submit');
  if (submit) submit.disabled = true;
  showMessage('', '');
  try {
    if (mode === 'signup') {
      const { needsConfirmation } = await signUp(email, password, name);
      if (needsConfirmation) {
        setMode('signin');
        showMessage('', 'Pendaftaran berhasil. Buka email Anda dan klik tautan konfirmasi, lalu masuk.');
      }
    } else {
      await signIn(email, password);
    }
  } catch (err) {
    showMessage(friendlyError(err), '');
  } finally {
    if (submit) submit.disabled = false;
  }
}

export function updateAuthPill() {
  const loginBtn = el('btn-header-login');
  const accountBar = el('header-account-bar');
  const pill = el('auth-user-pill');
  const user = appState.currentUser;
  const loggedIn = user.role !== 'visitor';
  loginBtn?.classList.toggle('hidden', loggedIn);
  accountBar?.classList.toggle('hidden', !loggedIn);
  if (pill && loggedIn) {
    pill.textContent = user.role === 'admin' ? `${user.name} · Admin` : user.name;
  }
}

function offerSeedIfNeeded(role) {
  if (role !== 'admin' || isServerSeeded()) return;
  showAlertModal(
    'Unggah Data Awal ke Supabase?',
    'Basis data Supabase masih kosong. Unggah seluruh data lokal saat ini (objek spasial, kategori, tematik, CCTV, IPB, batas kelurahan) sebagai data awal? Setelah itu, semua pengunjung akan memakai data dari Supabase.',
    'info',
    async () => {
      try {
        showToast('Mengunggah data awal ke Supabase...', 'info');
        await seedServerFromLocal();
        showToast('Data awal berhasil diunggah ke Supabase.', 'success');
      } catch (err) {
        console.error(err);
        showToast(`Gagal mengunggah data awal: ${err.message || err}`, 'error');
      }
    },
    true
  );
}

export function bindAuthViewEvents() {
  el('btn-header-login')?.addEventListener('click', () => {
    if (!isSupabaseReady()) {
      showToast('Autentikasi server belum dikonfigurasi.', 'info');
      return;
    }
    openAuthModal('user');
  });

  el('btn-header-logout')?.addEventListener('click', () => {
    switchRole('visitor');
    showToast('Anda telah keluar.', 'info');
  });

  if (!isSupabaseReady()) return;

  el('auth-tab-signin')?.addEventListener('click', () => setMode('signin'));
  el('auth-tab-signup')?.addEventListener('click', () => setMode('signup'));
  el('form-auth')?.addEventListener('submit', handleSubmit);
  el('btn-auth-google')?.addEventListener('click', async () => {
    const btn = el('btn-auth-google');
    const labelSpan = btn?.querySelector('span');
    const prevText = labelSpan?.textContent || 'Lanjutkan dengan Google';
    if (btn) btn.disabled = true;
    if (labelSpan) labelSpan.textContent = 'Menghubungkan ke Google...';
    showMessage('', '');
    try {
      await signInWithGoogle();
    } catch (err) {
      showMessage(friendlyError(err), '');
      if (btn) btn.disabled = false;
      if (labelSpan) labelSpan.textContent = prevText;
    }
  });

  // Tangkap error pengalihan OAuth dari query/hash URL bila gagal login Google
  try {
    const rawParams = [
      new URLSearchParams(window.location.search),
      new URLSearchParams((window.location.hash || '').replace(/^#/, '')),
    ];
    for (const p of rawParams) {
      const errDesc = p.get('error_description') || p.get('error');
      if (errDesc) {
        showToast(friendlyError(errDesc), 'error');
        break;
      }
    }
  } catch {
    // ignore URL parse error
  }

  el('modal-auth')
    ?.querySelectorAll('[data-close-modal="modal-auth"]')
    .forEach((btn) =>
      btn.addEventListener('click', () => closeAuthModal({ cancelPending: true }))
    );

  document.addEventListener('sinergi:auth-required', (e) =>
    openAuthModal(e.detail?.role || 'user', e.detail?.info || '')
  );
  document.addEventListener('sinergi:auth-changed', (e) => {
    const wasOpen = !el('modal-auth')?.classList.contains('hidden');
    closeAuthModal();
    const role = e.detail?.role;
    updateAuthPill();
    if (wasOpen) {
      showToast(`Selamat datang, ${appState.currentUser.name || 'Pengguna'}.`, 'success');
    }
    if (role && role !== 'visitor') {
      try {
        const pendingAction = sessionStorage.getItem('sinergi_pending_action');
        if (pendingAction) {
          sessionStorage.removeItem('sinergi_pending_action');
          setTimeout(() => {
            document.dispatchEvent(
              new CustomEvent('sinergi:resume-pending-action', { detail: { action: pendingAction } })
            );
          }, 120);
        }
      } catch {
        // ignore storage errors
      }
    }
    offerSeedIfNeeded(role);
  });
}
