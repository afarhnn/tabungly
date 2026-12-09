'use strict';

/* ================= Helper ================= */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const rp = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const fmtRp = (n) => rp.format(Number(n) || 0).replace(/\u00a0/g, '');
/* Format ringkas persis teks desain Stitch: Rp3,0jt · Rp685rb · Rp500.
   dec = jumlah desimal untuk nilai juta (pusat donat memakai 2: Rp1,75jt). */
function fmtRingkas(n, dec = 1) {
  const v = Math.abs(Number(n) || 0);
  const fmt = (x, d) => x.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
  if (v >= 1000000) return 'Rp' + fmt(v / 1000000, dec) + 'jt';
  if (v >= 1000) return 'Rp' + fmt(Math.round(v / 1000), 0) + 'rb';
  return fmtRp(v);
}
/* Ikon Material Symbols per kategori (persis ikon di layar Stitch). */
const CAT_ICONS = {
  'Makan & Minum': 'restaurant', 'Transportasi': 'two_wheeler', 'Pulsa & Data': 'smartphone',
  'Kos & Kontrakan': 'home', 'Belanja': 'shopping_bag', 'Hiburan': 'movie',
  'Kesehatan': 'health_and_safety', 'Pendidikan': 'school', 'Gaji': 'payments',
  'Uang Saku': 'savings', 'Penjualan': 'storefront', 'Lainnya': 'receipt_long',
};
const catIcon = (name) => CAT_ICONS[name] || 'label';
const WALLET_ICONS = { tunai: 'payments', ewallet: 'account_balance_wallet', bank: 'account_balance', lainnya: 'wallet' };
/* Label bulan kalender berjalan (dipakai AI yang berbasis bulan kalender). */
const calMonthNow = () => new Date().toISOString().slice(0, 7);
/* Label bulan SIKLUS berjalan: bulan yang memuat tanggal mulai siklus yang
   sedang berjalan (tanggal siklus 1 = sama dengan bulan kalender). */
const monthNow = () => {
  const d = Math.min(28, Math.max(1, Number((typeof state !== 'undefined' && state.prefs && state.prefs.cycle_day) || 1)));
  const now = new Date();
  if (now.getDate() >= d) return now.toISOString().slice(0, 7);
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return prev.toISOString().slice(0, 7);
};
const fmtDate = (iso) => new Date(iso).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });


const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initialsOf = (name) => {
  const words = String(name || '?').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
};

const walletTypeLabel = (t) => ({ cash: 'Uang Tunai', tunai: 'Uang Tunai', ewallet: 'E-Wallet', bank: 'Rekening Bank', lainnya: 'Lainnya' }[t] || t);
function bindTxClicks(container) {
  container.querySelectorAll('.tx-item').forEach(el =>
    el.addEventListener('click', () => openTxForEdit(Number(el.dataset.tx))));
}

const state = {
  token: localStorage.getItem('moneylog_token') || null,
  user: null,
  wallets: [],
  archivedWallets: [],
  categories: [],
  txType: 'expense',
  editingTx: null,
  editingWallet: null,
  txCategory: null,
  prefs: null,
  upcoming: [],
  walletDetailId: null,
  goalDetailId: null,
  tfChallenge: null,
  justRegistered: false,
  pinCtx: null,
  tfCodes: [],
  view: null,
  deskUnder: null,
  txPage: 1,
  txPerPage: 25,
  txSelected: new Set(),
  txItems: [],
  flowMode: 'week',
  flowWeeks: null,
  flowCache: {},
  cmdkDraft: null,
  catDelId: null,
  recurrings: [],
  railIdx: 0,
  recCalCursor: null,
  lastPerDay: null,
  frequentTexts: [],
  periode: null,
};

async function api(path, options = {}) {
  const headers = { 'Accept': 'application/json', ...(options.headers || {}) };
  if (state.token) headers['Authorization'] = 'Bearer ' + state.token;
  let body = options.body;
  if (body instanceof FormData) {
    // Unggahan berkas: biarkan browser mengatur Content-Type-nya sendiri.
  } else if (body && typeof body === 'object') {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }
  const res = await fetch('/api' + path, { ...options, headers, body });
  if (res.status === 401 && state.token && !path.startsWith('/login')) {
    logout(false);
    throw new Error('Sesi berakhir. Silakan masuk kembali.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const firstError = data.errors ? Object.values(data.errors)[0]?.[0] : null;
    const err = new Error(firstError || data.message || 'Terjadi kesalahan (' + res.status + ').');
    err.data = data;
    err.status = res.status;
    throw err;
  }
  return data;
}

/* Kunci idempotensi pencatatan: satu niat mencatat membawa satu
   client_ref. Pengiriman ulang (sinyal putus, tombol tertekan dua
   kali) dikenali server sebagai niat yang sama, bukan catatan baru. */
const newClientRef = () => (window.crypto && crypto.randomUUID)
  ? crypto.randomUUID()
  : 'ref-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
const isNetworkError = (err) => !navigator.onLine || err instanceof TypeError;

/* Antrean offline: tanpa sinyal, teks tetap tertangkap di perangkat
   dan dikirim saat koneksi kembali. Yang keyakinan parsernya rendah
   tidak disimpan diam-diam — sejak Fase 2 ia NAIK ke server sebagai
   item inbox offline_draft dan muncul di Perlu dicek (FR-NAV-02). */
const OFFLINE_QUEUE_KEY = 'tabungly_offline_queue';
const offlineQueue = () => {
  try { const q = JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]'); return Array.isArray(q) ? q : []; }
  catch { return []; }
};
const saveOfflineQueue = (q) => { try { localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(q)); } catch { /* abaikan */ } };
function queueOfflineText(text) {
  const q = offlineQueue();
  // uid (S6, v108): antrean terikat pemiliknya. Item hanya boleh
  // terkirim saat akun yang sama masuk di perangkat ini.
  q.push({ text, ref: newClientRef(), at: Date.now(), uid: state.user ? state.user.id : null });
  saveOfflineQueue(q);
}
let flushingOffline = false;
async function flushOfflineQueue() {
  if (flushingOffline || !navigator.onLine || !state.user) return;
  const q = offlineQueue();
  if (!q.length) return;
  flushingOffline = true;
  try {
    let saved = 0;
    let toInbox = 0;
    const rest = [];
    for (const item of q) {
      // Item milik akun lain DIBIARKAN di antrean: tidak dikirim ke
      // akun yang sedang masuk, tidak pula dihapus (S6, v108).
      if (item.uid != null && item.uid !== state.user.id) { rest.push(item); continue; }
      try {
        // Tanggal transaksi = tanggal ketik (dari `at`), bukan hari terkirim.
        const typedDate = item.at ? new Date(item.at) : null;
        const dateStr = typedDate && !isNaN(typedDate)
          ? `${typedDate.getFullYear()}-${String(typedDate.getMonth() + 1).padStart(2, '0')}-${String(typedDate.getDate()).padStart(2, '0')}`
          : undefined;
        const res = await api('/transactions/quick', { method: 'POST', body: { text: item.text, client_ref: item.ref, date: dateStr } });
        if (res.saved) { saved++; continue; }
        if (res.draft) {
          // Ragu → naik ke server sebagai draf Perlu dicek.
          await api('/inbox/offline-drafts', { method: 'POST', body: { text: item.text, client_ref: item.ref, date: dateStr } });
          toInbox++;
          continue;
        }
        rest.push(item);
      } catch { rest.push(item); }
    }
    saveOfflineQueue(rest);
    if (toInbox) loadInbox();
    if (saved) {
      toast(saved + ' catatan offline tersimpan.');
      await loadWallets();
      if (state.view === 'home') loadHome();
      if (state.view === 'tx') loadTx();
    }
  } finally { flushingOffline = false; }
}
window.addEventListener('online', () => { flushOfflineQueue(); });

function formError(form, msg) {
  const el = $('.error', form);
  if (!el) return;
  el.textContent = msg || '';
  el.classList.toggle('hidden', !msg);
  if (msg) window.dispatchEvent(new Event('tabungly:feedback'));
}
let toastTimer;
const asArr = (x) => Array.isArray(x) ? x : (x && Array.isArray(x.data) ? x.data : []);
function showToast() {
  window.dispatchEvent(new Event('tabungly:feedback'));
  const el = $('#toast');
  el.classList.remove('hidden');
  requestAnimationFrame(() => el.classList.add('show'));
}
function hideToast() {
  const el = $('#toast');
  el.classList.remove('show');
  setTimeout(() => el.classList.add('hidden'), 250);
}
function toastError(msg) {
  $('#toast').classList.add('err');
  toast(msg);
  $('#toast').dataset.err = '1';
}
function toast(msg) {
  const t = $('#toast');
  if (!t.dataset.err) t.classList.remove('err');
  delete t.dataset.err;
  $('#toast-msg').textContent = msg;
  const act = $('#toast-action');
  act.classList.add('hidden');
  act.onclick = null;
  showToast();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 3400);
}
// Snackbar dengan satu tombol aksi, mis. "Urungkan" setelah menghapus.
function toastAction(msg, label, fn) {
  $('#toast-msg').textContent = msg;
  const act = $('#toast-action');
  act.textContent = label;
  act.classList.remove('hidden');
  act.onclick = () => { clearTimeout(toastTimer); hideToast(); fn(); };
  const act2 = $('#toast-action2');
  if (act2) { act2.classList.add('hidden'); act2.onclick = null; }
  showToast();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 6000);
}

/* Toast dengan DUA tombol aksi (mis. [Ubah] [Urungkan] sesudah
   Catat Cepat tersimpan langsung, S1 revisi 9 Des 2026). */
function toastActions(msg, actions) {
  $('#toast-msg').textContent = msg;
  const [a1, a2] = [$('#toast-action'), $('#toast-action2')];
  [a1, a2].forEach((el, i) => {
    if (!el) return;
    const a = actions[i];
    if (a) {
      el.textContent = a.label;
      el.classList.remove('hidden');
      el.onclick = () => { clearTimeout(toastTimer); hideToast(); a.fn(); };
    } else { el.classList.add('hidden'); el.onclick = null; }
  });
  showToast();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 6000);
}

function confirmDialog(title, text, okLabel = 'Hapus', danger = true) {
  return new Promise((resolve) => {
    const overlay = $('#modal');
    $('#modal-title').textContent = title;
    $('#modal-text').textContent = text;
    const okBtn = $('#modal-ok');
    okBtn.textContent = okLabel;
    okBtn.className = danger ? 'btn danger-solid' : 'btn primary';
    overlay.classList.remove('hidden');
    const done = (v) => {
      overlay.classList.add('hidden');
      okBtn.onclick = cancelBtn.onclick = overlay.onclick = null;
      resolve(v);
    };
    const cancelBtn = $('#modal-cancel');
    okBtn.onclick = () => done(true);
    cancelBtn.onclick = () => done(false);
    overlay.onclick = (e) => { if (e.target === overlay) done(false); };
  });
}

function setBusy(form, on, busyLabel) {
  const btn = form.querySelector('button[type="submit"]');
  if (!btn) return;
  if (on) {
    if (btn.dataset.busy) return;
    btn.dataset.busy = '1';
    btn.dataset.label = btn.textContent;
    btn.disabled = true;
    btn.textContent = busyLabel || 'Memproses…';
  } else {
    if (!btn.dataset.busy) return;
    delete btn.dataset.busy;
    btn.disabled = false;
    if (btn.dataset.label) btn.textContent = btn.dataset.label;
  }
}

// UX (audit B3): cegah kirim ganda di semua form. Tombol kirim
// dinonaktifkan selama proses; aktif lagi saat umpan balik (toast/pesan
// error) muncul atau maksimal 3 detik. setBusy kini idempoten sehingga
// aman berdampingan dengan pemanggilan setBusy eksplisit di form auth.
document.addEventListener('submit', (e) => {
  const form = e.target;
  if (!(form instanceof HTMLFormElement)) return;
  setBusy(form, true);
  const off = () => setBusy(form, false);
  window.addEventListener('tabungly:feedback', function h() {
    window.removeEventListener('tabungly:feedback', h);
    off();
  });
  setTimeout(off, 3000);
}, true);


const parseMoney = (v) => Number(String(v ?? '').replace(/\D/g, '')) || 0;
function moneyify(input, auto = true) {
  if (!input || input.dataset.money) return;
  input.dataset.money = '1';
  input.addEventListener('input', () => {
    const d = input.value.replace(/\D/g, '');
    input.value = d ? Number(d).toLocaleString('id-ID') : '';
    if (auto) {
      input.size = Math.max(1, input.value.length || 1);
      input.style.width = 'calc(' + Math.max(1, input.value.length || 1) + 'ch + 4px)';
    }
  });
}
const fmtMoneyInput = (n) => (Number(n) ? Number(n).toLocaleString('id-ID') : '');

function formSuccess(form, msg) {
  const el = $('.success', form);
  if (!el) return;
  el.textContent = msg || '';
  el.classList.toggle('hidden', !msg);
}

/* ================= Navigasi ================= */
const authViews = ['login', 'register', 'forgot', 'reset', 'verify'];
const appViews = ['home', 'tx', 'tx-form', 'tx-trash', 'wallets', 'wallet-detail', 'profile', 'categories', 'report', 'ai', 'goals', 'goal-detail', 'recurring', 'debts', 'debt-detail', 'rekap', 'feedback', 'settings-preferences', 'settings-notifications', 'settings-ai', 'settings-security'];

const VIEW_TITLES = { home: 'Beranda', tx: 'Transaksi', 'tx-trash': 'Baru dihapus', 'tx-form': 'Catat Transaksi', wallets: 'Dompet', 'wallet-detail': 'Detail Dompet', profile: 'Profil', categories: 'Kategori', report: 'Laporan', ai: 'Analisis AI', goals: 'Target', 'goal-detail': 'Detail Target', recurring: 'Transaksi Berulang', debts: 'Utang & Piutang', 'debt-detail': 'Detail Utang', rekap: 'Rekap Minggu Ini', 'settings-preferences': 'Preferensi', 'settings-notifications': 'Notifikasi', 'settings-ai': 'Pengaturan AI', 'settings-security': 'Keamanan', feedback: 'Kirim Masukan' };
function animateIn(el) {
  if (!el) return;
  el.classList.remove('enter');
  void el.offsetWidth;
  el.classList.add('enter');
}

/* Angka berjalan naik ke nilai akhir (Rp) */
function countUp(el, target, dur = 650) {
  if (!el) return;
  const end = Number(target) || 0;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.textContent = fmtRp(end);
    return;
  }
  const t0 = performance.now();
  function tick(t) {
    const p = Math.min(1, (t - t0) / dur);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = fmtRp(Math.round(end * eased));
    if (p < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

function showAuth(view) {
  $('#app').classList.add('hidden');
  $('#auth').classList.remove('hidden');
  authViews.forEach(v => $('#view-' + v).classList.toggle('hidden', v !== view));
  animateIn($('#view-' + view));
  closeSheet();
  if (view === 'forgot') {
    $('#form-forgot')?.classList.remove('hidden');
    $('#forgot-done')?.classList.add('hidden');
  }
  syncThemeColor();
}
const PANEL_VIEWS = ['tx-form', 'wallet-detail', 'goal-detail'];
const isDesktop = () => window.matchMedia('(min-width: 1024px)').matches;

/* ================= Fase 3: penanda fitur menu baru (K2) =================
   Struktur baru (nav 4 tab, Beranda ramping, Rencana/Wawasan bersegmen,
   Profil ramping, onboarding 2 langkah) hanya hidup bila preferensi
   server `menu_baru` aktif untuk akun ini. Struktur lama tidak diubah. */
const menuBaru = () => !!(state.prefs && state.prefs.menu_baru);
const RENCANA_VIEWS = ['goals', 'recurring', 'debts'];
const WAWASAN_VIEWS = ['report', 'ai', 'rekap'];

/* ================= Riwayat tombol kembali (v85) =================
   Setiap perpindahan tampilan dicatat ke history peramban, sehingga
   tombol kembali di HP bergerak mundur antar tampilan seperti
   aplikasi native — bukan langsung menutup aplikasi. Lembar, panel,
   dan dialog yang sedang terbuka ditutup lebih dulu oleh tombol
   kembali, sebelum tampilan di belakangnya berganti. */
let histView = null;
let histDepth = 0;
let navFromPop = false;
window.addEventListener('popstate', (e) => {
  histDepth = Math.max(0, histDepth - 1);
  const rePush = () => { history.pushState({ v: histView }, ''); histDepth++; };
  const modal = $('#modal');
  if (modal && !modal.classList.contains('hidden')) { $('#modal-cancel')?.click(); rePush(); return; }
  if (!$('#cmdk')?.classList.contains('hidden')) { closeCmdk(); rePush(); return; }
  const sheets = $$('.sheet-overlay:not(.hidden)');
  if (sheets.length) {
    const sheet = sheets[sheets.length - 1];
    const x = sheet.querySelector('[data-close-sheet], .sheet-x');
    if (x) x.click(); else sheet.classList.add('hidden');
    rePush(); return;
  }
  const bell = $('#bell-panel');
  if (bell && !bell.classList.contains('hidden')) { closeBell(); rePush(); return; }
  navFromPop = true;
  showApp((e.state && e.state.v) || 'home');
  navFromPop = false;
});

function showApp(view) {
  hideToast();
  // Fase 3 (flag): tab Rencana/Wawasan adalah wadah segmen — arahkan ke
  // segmen terakhir yang dibuka (bawaan Target / Laporan). Halaman
  // Notifikasi lama dilebur ke Preferensi.
  if (menuBaru()) {
    if (view === 'settings-notifications') view = 'settings-preferences';
    if (view === 'rencana') view = state.rencanaSeg || 'goals';
    if (view === 'wawasan') view = state.wawasanSeg || 'report';
    if (RENCANA_VIEWS.includes(view)) state.rencanaSeg = view;
    if (WAWASAN_VIEWS.includes(view)) state.wawasanSeg = view;
  }
  const prevUnder = state.deskUnder;
  $('#auth').classList.add('hidden');
  $('#app').classList.remove('hidden');
  // Stage 15: di desktop, formulir/detail tampil sebagai panel melayang
  // di atas tampilan asalnya (underlay tetap terlihat).
  const desk = isDesktop();
  if (desk) {
    const pm = { 'settings-preferences': 'preferensi', 'settings-notifications': 'notifikasi', 'settings-ai': 'ai', feedback: 'bantuan' };
    if (pm[view]) { state.pendingProfPanel = pm[view]; view = 'profile'; }
  }
  const panelOn = desk || view === 'tx-form';
  if (panelOn && PANEL_VIEWS.includes(view) && state.view && !PANEL_VIEWS.includes(state.view)) {
    state.deskUnder = state.view;
  }
  if (!PANEL_VIEWS.includes(view)) state.deskUnder = null;
  appViews.forEach(v => {
    const el = $('#view-' + v);
    const show = v === view || (panelOn && state.deskUnder === v && PANEL_VIEWS.includes(view));
    el.classList.toggle('hidden', !show);
    if (PANEL_VIEWS.includes(v)) el.classList.toggle('panel-view', v === view && (desk || v === 'tx-form'));
  });
  $('#panel-backdrop')?.classList.toggle('hidden', !(panelOn && PANEL_VIEWS.includes(view)));
  state.view = view;
  syncThemeColor();
  if (navFromPop) { histView = view; }
  else if (histView === null) { history.replaceState({ v: view }, ''); histView = view; histDepth = 1; }
  else if (view === prevUnder && PANEL_VIEWS.includes(histView) && histDepth >= 2) { histView = view; history.back(); }
  else if (histView !== view) { history.pushState({ v: view }, ''); histView = view; histDepth++; }
  const bnavViews = menuBaru()
    ? ['home', 'tx', 'tx-trash', 'wallets', 'profile', 'goals', 'recurring', 'debts', 'report', 'ai', 'rekap', 'categories', 'settings-preferences', 'settings-security', 'settings-ai', 'feedback']
    : ['home', 'wallets', 'tx', 'profile'];
  document.body.classList.toggle('no-bnav', !bnavViews.includes(view));
  document.body.classList.toggle('on-home', view === 'home');
  // Fase 3: kelas grup segmen (bilah Rencana/Wawasan hanya di HP).
  document.body.classList.toggle('grp-rencana', menuBaru() && !desk && RENCANA_VIEWS.includes(view));
  document.body.classList.toggle('grp-wawasan', menuBaru() && !desk && WAWASAN_VIEWS.includes(view));
  $$('.settings-nav button').forEach(b => b.classList.toggle('active', b.dataset.nav === view));
  $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.nav === view || (view === 'tx-form' && b.dataset.nav === 'tx-form')));
  $$('#bnav2 .nav-btn').forEach(b => {
    const k = b.dataset.nav;
    const on = k === view
      || (k === 'rencana' && [...RENCANA_VIEWS, 'goal-detail', 'debt-detail'].includes(view))
      || (k === 'wawasan' && WAWASAN_VIEWS.includes(view))
      || (k === 'tx' && ['tx-form', 'tx-trash'].includes(view));
    b.classList.toggle('active', on);
  });
  $$('#rencana-bar [data-seg], #wawasan-bar [data-seg]').forEach(b => b.classList.toggle('active', b.dataset.seg === view));
  if (menuBaru() && !desk && RENCANA_VIEWS.includes(view)) paintRencanaStrip();
  const webMap = menuBaru()
    ? { 'wallet-detail': 'wallets', 'goal-detail': 'goals', 'debt-detail': 'debts', 'tx-form': 'tx' }
    : { 'wallet-detail': 'wallets', 'goal-detail': 'goals', 'tx-form': 'tx', rekap: 'home', feedback: 'settings-preferences' };
  const webView = webMap[view] || (view.startsWith('settings-') ? (menuBaru() ? 'profile' : 'settings-preferences') : view);
  $$('.web-nav-item').forEach(a => {
    const on = a.dataset.nav === webView;
    a.className = 'web-nav-item ' + (on ? 'relative flex items-center gap-3 px-3 py-2.5 rounded-xl bg-primary-soft text-on-primary-soft font-label text-label-lg border border-primary/25 shadow-sm' : 'flex items-center gap-3 px-3 py-2.5 rounded-xl text-on-surface-muted hover:bg-surface-soft hover:text-on-surface font-label text-label-lg transition-colors duration-state-change');
    const ic = a.querySelector('.material-symbols-outlined');
    if (ic) ic.classList.toggle('text-primary', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  placeNavBubble();
  placeSegBubbles();
  $$('.side-btn').forEach(b => b.classList.toggle('active', b.dataset.nav === view));
  const crumb = $('#crumb-view');
  if (crumb) crumb.textContent = view === 'home' ? 'Beranda' : 'Tabungly';
  if (view !== 'home') { const cg2 = $('#crumb-greet'); if (cg2) cg2.textContent = VIEW_TITLES[view] || ''; }
  animateIn($('#view-' + view));
  closeSheet();
  if (view === 'home') { loadHome(); loadHomeExtras(); }
  if (view === 'tx') loadTx();
  if (view === 'tx-trash') loadTxTrash();
  if (view === 'goals') loadGoals();
  if (view === 'recurring') loadRecurring();
  if (view === 'debts') loadDebts();
  if (view === 'wallets') renderWallets();
  if (view === 'categories') renderCategories();
  if (view === 'report') loadReport();
  if (view === 'ai') initAi();
  if (view === 'profile') { initProfile(); paintVerifyCard(); fillProfileSummary(); }
  if (view === 'tx-form' && !state.editingTx) resetTxForm();
  if (view === 'tx-form' && isDesktop()) { bindTxFormWeb(); setTimeout(paintTxFormWeb, 30); }
  if (view === 'rekap') loadRekap();
  if (view === 'settings-preferences' || view === 'settings-notifications') loadPrefsView();
  if (view === 'settings-ai') loadAiSettings();
  if (view === 'settings-security') loadSecurity();
  if (view === 'profile' && isDesktop()) paintProfileWeb();
  closeBell();
}

document.addEventListener('click', (e) => {
  const nav = e.target.closest('[data-nav]');
  if (!nav) return;
  e.preventDefault();
  const target = nav.dataset.nav;
  if (authViews.includes(target)) showAuth(target);
  else {
    if (target === 'tx-form') state.editingTx = null;
    showApp(target);
  }
});

/* ================= Auth ================= */
/* Nama perangkat ramah untuk daftar sesi, mis. "Chrome · Android". */
function deviceName() {
  const ua = navigator.userAgent || '';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${browser} · ${os}` : browser;
}

function enterApp(user) {
  state.user = user;
  paintUser();
  const cd = $('#crumb-date');
  if (cd) cd.textContent = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  Promise.all([loadWallets(), loadCategories(), loadPrefs()]).then(() => {
    showApp('home');
    if (checkPinLock()) return;
    // Onboarding muncul untuk pendaftar baru ATAU akun yang baru dibuat
    // (<10 menit) dan belum menuntaskannya di server (onboarded_at).
    const fresh = user.created_at && (Date.now() - new Date(user.created_at).getTime()) < 10 * 60 * 1000;
    if (state.justRegistered || (fresh && !(state.prefs && state.prefs.onboarded_at))) {
      state.justRegistered = false;
      // Fase 3 (FR-PROF-08): pendaftar baru pada struktur baru melewati
      // onboarding 2 langkah; struktur lama tetap 4 langkah.
      if (menuBaru()) maybeOnboarding2();
      else maybeOnboarding();
    }
  });
}

async function loadPrefs() {
  try { state.prefs = await api('/preferences'); }
  catch { state.prefs = null; }
  document.body.classList.toggle('menu-baru', menuBaru());
  applyTheme();
  if (menuBaru()) initMenuBaru();
}

/* ================= Fase 3: inisialisasi struktur baru =================
   Berjalan sekali saat penanda terbaca aktif: relokasi node Beranda
   (pelukis lama menulis berdasarkan id, jadi relokasi aman) dan
   pengikatan tombol-tombol struktur baru. */
function initMenuBaru() {
  if (state.mbInit) return;
  state.mbInit = true;
  const slot = $('#hb-wallet-slot');
  const hw = $('#home-wallet');
  if (slot && hw) slot.appendChild(hw);
  const hb = $('#home-baru');
  const recent = $('#home-recent-card');
  if (hb && recent) hb.appendChild(recent);
  $('#hb-catat')?.addEventListener('click', () => openCatatPanel(''));
  $('#hb-first')?.addEventListener('click', () => openCatatPanel('kopi 18rb'));
  $('#hb-cek-all')?.addEventListener('click', (e) => { e.stopPropagation(); $('#btn-bell')?.click(); });
  $('#hb-cek-rows')?.addEventListener('click', onInboxClick);
  $('#hb-sisa-main')?.addEventListener('click', openSisaSheet);
  $('#hb-bills-line')?.addEventListener('click', () => showApp('recurring'));
  $('#hb-dana')?.addEventListener('click', () => showApp('goals'));
  $('#hb-all-wallets')?.addEventListener('click', () => showApp('wallets'));
  $('#sisa-close')?.addEventListener('click', closeSisaSheet);
  $('#sisa-overlay')?.addEventListener('click', (e) => { if (e.target.id === 'sisa-overlay') closeSisaSheet(); });
  $$('#rencana-bar [data-seg]').forEach(b => b.addEventListener('click', () => showApp(b.dataset.seg)));
  $$('#wawasan-bar [data-seg]').forEach(b => b.addEventListener('click', () => showApp(b.dataset.seg)));
  $('#tx-menu-btn')?.addEventListener('click', (e) => { e.stopPropagation(); $('#tx-menu')?.classList.toggle('hidden'); });
  document.addEventListener('click', (e) => { if (!e.target.closest('#tx-menu-wrap')) $('#tx-menu')?.classList.add('hidden'); });
  $('#tx-menu-csv')?.addEventListener('click', () => { $('#tx-menu')?.classList.add('hidden'); downloadTxExport('csv'); });
  $('#tx-menu-pdf')?.addEventListener('click', () => { $('#tx-menu')?.classList.add('hidden'); downloadTxExport('pdf'); });
  $('#tx-menu-trash')?.addEventListener('click', () => { $('#tx-menu')?.classList.add('hidden'); showApp('tx-trash'); });
  $('#wallets-available')?.addEventListener('click', () => { if (menuBaru()) showApp('goals'); });
  // Menu Profil ramping (struktur baru)
  $('#pm2-export')?.addEventListener('click', () => $('#del-account-export')?.click());
  $('#pm2-delete')?.addEventListener('click', () => $('#btn-delete-account')?.click());
  $('#pm2-feedback')?.addEventListener('click', () => $('#profile-feedback')?.click());
  $('#pm2-install')?.addEventListener('click', () => $('#profile-install')?.click());
  const pi = $('#profile-install');
  if (pi) {
    const syncInstall = () => $('#pm2-install')?.classList.toggle('hidden', pi.classList.contains('hidden'));
    syncInstall();
    new MutationObserver(syncInstall).observe(pi, { attributes: true, attributeFilter: ['class'] });
  }
  $$('#theme-seg2 [data-theme2]').forEach(b => b.addEventListener('click', () => {
    const mode = b.dataset.theme2;
    try { localStorage.setItem('tabungly_theme', mode); } catch { /* abaikan */ }
    if (state.prefs) state.prefs.theme = mode;
    const pd = $('#pref-dark'); if (pd) pd.checked = resolvedDark();
    applyTheme();
    savePref({ theme: mode }, $('#pref-saved-theme'));
    paintThemeSeg2();
  }));
  bindLockModeSeg();
  bindOnboarding2();
}

/* ================= Fase 3: Beranda baru ================= */
const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function advanceDate(iso, freq) {
  const d = new Date(iso + 'T00:00:00');
  if (freq === 'daily') d.setDate(d.getDate() + 1);
  else if (freq === 'weekly') d.setDate(d.getDate() + 7);
  else if (freq === 'yearly') d.setFullYear(d.getFullYear() + 1);
  else d.setMonth(d.getMonth() + 1);
  return d;
}

/* Tagihan Berulang (pengeluaran aktif) yang jatuh tempo 7 hari ke
   depan — dihitung di klien dari next_run + frekuensi polanya. */
async function billsNext7() {
  if (!state.recCache) {
    try { state.recCache = asArr(await api('/recurrings')); } catch { state.recCache = []; }
  }
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const until = new Date(today); until.setDate(until.getDate() + 7);
  let n = 0, sum = 0;
  (state.recCache || []).forEach(r => {
    if (!r.is_active || r.type !== 'expense' || !r.next_run) return;
    let d = new Date(String(r.next_run).slice(0, 10) + 'T00:00:00');
    let guard = 0;
    while (d < today && guard++ < 500) d = advanceDate(isoOf(d), r.frequency);
    while (d <= until && guard++ < 500) { n++; sum += Number(r.amount) || 0; d = advanceDate(isoOf(d), r.frequency); }
  });
  return { n, sum };
}

function sisaNumbers(sum) {
  const keluar = Number(sum.total_keluar) || 0;
  const upcoming = Number(sum.berulang_mendatang) || 0;
  const income = Number(state.prefs?.monthly_income) || 0;
  let daysLeft = 1;
  if (sum.periode && sum.periode.sampai) {
    const end = new Date(sum.periode.sampai + 'T00:00:00');
    const today = new Date(); today.setHours(0, 0, 0, 0);
    daysLeft = Math.max(1, Math.round((end - today) / 86400000) + 1);
  }
  const sisaPeriode = income > 0 ? income - keluar - upcoming : (Number(sum.sisa) || 0) - upcoming;
  return { keluar, upcoming, income, daysLeft, sisaPeriode };
}

function paintHomeBaru(sum) {
  if (!menuBaru() || !sum) return;
  state.lastSummary = sum;
  state.recCache = null; // pola Berulang disegarkan untuk garis tagihan
  const { daysLeft, sisaPeriode } = sisaNumbers(sum);
  const perDay = state.lastPerDay != null ? state.lastPerDay : Math.floor(sisaPeriode / daysLeft);
  const pdEl = $('#hb-perday'); if (pdEl) pdEl.textContent = fmtRp(Math.max(0, perDay));
  const lineEl = $('#hb-sisa-line');
  if (lineEl) lineEl.textContent = `Sisa periode ${fmtRp(sisaPeriode)} · ${daysLeft} hari lagi`;
  const total = state.wallets.reduce((a, w) => a + Number(w.balance || 0), 0);
  const dana = Number(sum.dana_target != null ? sum.dana_target : state.danaTarget) || 0;
  const tEl = $('#hb-total'); if (tEl) tEl.textContent = fmtRp(total);
  const aEl = $('#hb-avail'); if (aEl) aEl.textContent = fmtRp(total - dana);
  const danaEl = $('#hb-dana');
  if (danaEl) {
    danaEl.classList.toggle('hidden', dana <= 0);
    if (dana > 0) danaEl.textContent = `dikurangi dana target ${fmtRp(dana)} untuk target aktif ›`;
  }
  billsNext7().then(({ n, sum: s }) => {
    const el = $('#hb-bills-line');
    if (el) el.textContent = n ? `Tagihan 7 hari ke depan: ${n} · ${fmtRp(s)} ›` : 'Tidak ada tagihan 7 hari ke depan ›';
  }).catch(() => {});
}

/* Kartu catatan pertama: tampil hanya untuk akun tanpa transaksi. */
function paintHbFirst(total) {
  const el = $('#hb-first');
  if (el) el.classList.toggle('hidden', !(menuBaru() && !isDesktop() && Number(total) === 0));
}

/* Kartu Perlu dicek Beranda baru: maks 3 baris + Lihat semua. */
function paintHomeBaruCek(items) {
  const card = $('#hb-cek');
  if (!card) return;
  const actionable = items.filter(i => i.type !== 'auto_logged' && i.type !== 'budget_warning');
  card.classList.toggle('hidden', !actionable.length);
  const rows = $('#hb-cek-rows');
  if (rows) rows.innerHTML = actionable.slice(0, 3).map(i => inboxRowHtml(i, false)).join('');
  const cnt = $('#hb-cek-count'); if (cnt) cnt.textContent = String(actionable.length);
  const all = $('#hb-cek-all'); if (all) all.classList.toggle('hidden', actionable.length <= 3);
}

/* Carousel kecil Target aktif di Beranda baru. */
function paintHbGoals(goals) {
  const card = $('#hb-goals');
  const wrap = $('#hb-goals-row');
  if (!card || !wrap) return;
  const aktif = (goals || []).filter(g => (g.status || 'aktif') === 'aktif');
  card.classList.toggle('hidden', !aktif.length);
  wrap.innerHTML = aktif.map(g => `<button type="button" class="hb-goal" data-hb-goal="${g.id}">
      <span class="hb-goal-name">${esc(g.name)}</span>
      <span class="hb-goal-bar"><span style="width:${Math.min(100, Number(g.percent) || 0)}%"></span></span>
      <span class="hb-goal-amt">${fmtRp(g.saved)} dari ${fmtRp(g.target_amount)}</span>
    </button>`).join('');
  wrap.querySelectorAll('[data-hb-goal]').forEach(b =>
    b.addEventListener('click', () => openGoalDetail(Number(b.dataset.hbGoal))));
}

/* Lembar penjelasan rumus Sisa aman per hari. */
function openSisaSheet() {
  const sum = state.lastSummary;
  const box = $('#sisa-rows');
  if (!sum || !box) return;
  const { keluar, upcoming, income, daysLeft, sisaPeriode } = sisaNumbers(sum);
  const perDay = state.lastPerDay != null ? state.lastPerDay : Math.floor(sisaPeriode / daysLeft);
  const row = (k, v) => `<div class="sisa-row"><span>${k}</span><strong>${v}</strong></div>`;
  box.innerHTML =
    row(income > 0 ? 'Pemasukan bulanan' : 'Pemasukan periode ini', fmtRp(income > 0 ? income : (Number(sum.total_masuk) || 0)))
    + row('Pengeluaran periode ini', '−' + fmtRp(keluar))
    + row('Berulang mendatang (sudah dikurangkan)', '−' + fmtRp(upcoming))
    + row('Sisa periode', fmtRp(sisaPeriode))
    + row('Hari tersisa di periode', daysLeft + ' hari')
    + row('Sisa aman per hari', fmtRp(Math.max(0, perDay)))
    + '<p class="muted small" style="margin-top:.6rem">Sisa aman per hari = sisa periode ÷ hari tersisa. Tagihan Berulang yang pasti datang dikurangkan lebih dulu, supaya tidak terasa seperti uang bebas. Pinjaman keluar bersih periode ini sudah terhitung di angka server.</p>';
  $('#sisa-overlay')?.classList.remove('hidden');
}
function closeSisaSheet() { $('#sisa-overlay')?.classList.add('hidden'); }

/* ================= Fase 3: strip ringkas Rencana ================= */
async function paintRencanaStrip() {
  $$('#rencana-bar [data-seg]').forEach(b => b.classList.toggle('active', b.dataset.seg === state.view));
  const strip = $('#rencana-strip');
  if (!strip) return;
  const dana = Number(state.danaTarget) || 0;
  let bills = { n: 0, sum: 0 };
  try { bills = await billsNext7(); } catch { /* abaikan */ }
  let piutang = 0, utang = 0;
  try {
    asArr(await api('/debts')).forEach(d => {
      const rem = Number(d.remaining) || 0;
      if (rem <= 0 || d.status === 'lunas') return;
      if (d.direction === 'piutang') piutang += rem; else utang += rem;
    });
  } catch { /* abaikan */ }
  strip.innerHTML = `
    <div class="rs-item"><span>Dana tersisih</span><strong>${fmtRp(dana)}</strong></div>
    <div class="rs-item"><span>Tagihan 7 hari</span><strong>${bills.n ? bills.n + ' · ' + fmtRp(bills.sum) : '—'}</strong></div>
    <div class="rs-item"><span>Piutang</span><strong>${fmtRp(piutang)}</strong></div>
    <div class="rs-item"><span>Utang saya</span><strong>${fmtRp(utang)}</strong></div>`;
}

/* ================= Fase 3: Transaksi (FR-TX-12/13) ================= */
function txFilterParams() {
  const p = {};
  const q = $('#tx-search')?.value.trim(); if (q) p.search = q;
  const type = $('#tx-filter-type')?.value; if (type) p.type = type;
  const wallet = $('#tx-filter-wallet')?.value; if (wallet) p.wallet_id = wallet;
  if (state.txCategory) p.category_id = state.txCategory.id;
  const from = $('#tx-from')?.value || '';
  const to = $('#tx-to')?.value || '';
  if (from) p.from = from;
  if (to) p.to = to;
  if (!from && !to) {
    const m = $('#tx-filter-month')?.value;
    if (m) { p.from = m + '-01'; p.to = m + '-31'; }
  }
  return p;
}

/* Chip filter aktif yang bisa dilepas satu-satu (struktur baru). */
function paintTxChips2() {
  const wrap = $('#tx-chips2');
  if (!wrap) return;
  const chips = [];
  const wallet = $('#tx-filter-wallet')?.value;
  const wObj = state.wallets.find(w => String(w.id) === String(wallet));
  if (wObj) chips.push({ k: 'wallet', label: 'Dompet: ' + wObj.name });
  if (state.txCategory) chips.push({ k: 'cat', label: 'Kategori: ' + state.txCategory.name });
  const type = $('#tx-filter-type')?.value;
  if (type) chips.push({ k: 'type', label: 'Jenis: ' + (type === 'income' ? 'Pemasukan' : 'Pengeluaran') });
  const from = $('#tx-from')?.value || '';
  const to = $('#tx-to')?.value || '';
  const month = $('#tx-filter-month')?.value || '';
  if (from || to) chips.push({ k: 'date', label: `Tanggal: ${from || '…'} – ${to || '…'}` });
  else if (month) chips.push({ k: 'date', label: 'Bulan: ' + month });
  const q = $('#tx-search')?.value.trim();
  if (q) chips.push({ k: 'search', label: 'Cari: ' + q });
  wrap.innerHTML = chips.map(c => `<span class="filter-chip">${esc(c.label)}<button type="button" data-chip2="${c.k}" aria-label="Lepas filter ${esc(c.k)}">✕</button></span>`).join('')
    + (chips.length ? '<button type="button" class="link-btn" data-chip2="all">Hapus semua</button>' : '');
  wrap.classList.toggle('hidden', !chips.length);
  wrap.querySelectorAll('[data-chip2]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.chip2;
    if (k === 'all') { $('#tx-clear-filters')?.click(); return; }
    if (k === 'wallet') $('#tx-filter-wallet').value = '';
    if (k === 'cat') { state.txCategory = null; const cs = $('#tx-filter-category'); if (cs) cs.value = ''; }
    if (k === 'type') $('#tx-filter-type').value = '';
    if (k === 'date') { $('#tx-from').value = ''; $('#tx-to').value = ''; $('#tx-filter-month').value = ''; }
    if (k === 'search') $('#tx-search').value = '';
    loadTx();
  }));
}

function sortTxItems(items, sort) {
  if (sort === 'oldest') return [...items].reverse();
  if (sort === 'biggest') return [...items].sort((a, b) => Number(b.amount) - Number(a.amount));
  if (sort === 'smallest') return [...items].sort((a, b) => Number(a.amount) - Number(b.amount));
  return items;
}

async function fetchAllTxPages(params) {
  const all = [];
  let page = 1, last = 1;
  do {
    const p = new URLSearchParams(params);
    p.set('page', String(page));
    const res = await api('/transactions?' + p.toString());
    all.push(...(res.data || []));
    last = res.last_page || 1;
    page++;
  } while (page <= last && page <= 100);
  return all;
}

function renderTxEmpty(container) {
  const q = $('#tx-search')?.value.trim();
  const anyFilter = !!(q || $('#tx-filter-type')?.value || $('#tx-filter-wallet')?.value
    || $('#tx-filter-month')?.value || state.txCategory || $('#tx-from')?.value || $('#tx-to')?.value);
  $('#tx-pager')?.classList.add('hidden');
  if (q) {
    container.innerHTML = `<div class="card empty"><div class="empty-ic"><span class="material-symbols-outlined">search_off</span></div><p><strong>Tidak ada yang cocok dengan '${esc(q)}'</strong></p><button class="link-btn" type="button" id="tx-empty-clear">Hapus pencarian</button></div>`;
    $('#tx-empty-clear')?.addEventListener('click', () => { $('#tx-search').value = ''; loadTx(); });
  } else if (anyFilter) {
    container.innerHTML = `<div class="card empty"><div class="empty-ic"><span class="material-symbols-outlined">filter_alt_off</span></div><p><strong>Belum ada transaksi</strong></p><p class="muted">Tidak ada transaksi yang cocok dengan filter saat ini.</p><div class="row-btns" style="justify-content:center"><button class="btn ghost" type="button" id="tx-empty-reset">Reset Filter</button><button class="btn primary" type="button" data-nav="tx-form">＋ Catat Sekarang</button></div></div>`;
    $('#tx-empty-reset')?.addEventListener('click', () => $('#tx-clear-filters')?.click());
  } else {
    container.innerHTML = '<div class="card empty"><div class="empty-ic"><span class="material-symbols-outlined">receipt_long</span></div><p><strong>Belum ada transaksi</strong></p><p class="muted">Coba ketik transaksi pertamamu di kolom Catat pada Beranda.</p><button class="btn primary" data-nav="tx-form" style="max-width:260px;margin:0 auto">Catat sekarang</button></div>';
  }
}

async function loadTxBaru() {
  const catSel = $('#tx-filter-category');
  if (catSel) catSel.value = state.txCategory ? String(state.txCategory.id) : '';
  paintTxChips2();
  const params = new URLSearchParams(txFilterParams());
  const sort = $('#tx-sort')?.value || 'newest';
  const container = $('#tx-list');
  state.txSelected = new Set();
  exitTxSelMode();
  updateTxBulk();
  if (state.txSentinel) { state.txSentinel.remove(); state.txSentinel = null; }
  if (state.txObserver) { state.txObserver.disconnect(); state.txObserver = null; }
  state.txFeed = null;
  container.innerHTML = '<div class="card" aria-busy="true"><div class="skl-row"><span class="skl skl-ava"></span><span class="skl skl-line"></span><span class="skl skl-amt"></span></div><div class="skl-row"><span class="skl skl-ava"></span><span class="skl skl-line"></span><span class="skl skl-amt"></span></div><p class="muted small" style="margin:.4rem 0 0">Memuat transaksi…</p></div>';
  // Strip hasil filter aktif (FR-TX-13).
  api('/transactions/totals?' + params.toString()).then(t => {
    const strip = $('#tx-strip2');
    if (strip) {
      strip.classList.remove('hidden');
      strip.innerHTML = `<span><strong>${t.count}</strong> transaksi</span><span>Masuk <strong class="in">${fmtRp(t.total_in)}</strong></span><span>Keluar <strong class="out">${fmtRp(t.total_out)}</strong></span>`;
    }
    $('#tx-count').textContent = t.count ? `· ${t.count} transaksi` : '';
  }).catch(() => {});
  try {
    if (isDesktop()) {
      if (typeof txWebLoading === 'function') txWebLoading(true);
      const items = await fetchAllTxPages(params);
      const sorted = sortTxItems(items, sort);
      state.txItems = sorted;
      fillTxSummaryPanel(sorted);
      if (!sorted.length) { renderTxEmpty(container); if (typeof renderTxWeb === 'function') renderTxWeb([]); return; }
      renderTxTable(sorted, sort);
      if (typeof renderTxWeb === 'function') renderTxWeb(sorted);
      return;
    }
    await runTxFeed(params, sort);
  } catch (err) {
    container.innerHTML = `<div class="card"><p class="error">${esc(err.message)}</p></div>`;
  }
}

/* Umpan HP: halaman dimuat progresif di latar, baris digambar
   bertahap saat pengguna menggulir (gulir tanpa batas). */
async function runTxFeed(params, sort) {
  const container = $('#tx-list');
  const feed = state.txFeed = {
    items: [], rendered: 0, done: false, sort,
    flat: sort === 'biggest' || sort === 'smallest',
    groups: new Set(), lastDay: null, lastGroupEl: null, lastTotalEl: null, lastTotal: 0,
  };
  container.innerHTML = '';
  const sentinel = document.createElement('div');
  sentinel.className = 'tx-sentinel muted small';
  sentinel.textContent = 'Memuat…';
  container.after(sentinel);
  state.txSentinel = sentinel;
  state.txObserver = new IntersectionObserver((es) => {
    if (es.some(e => e.isIntersecting)) renderTxChunk();
  }, { rootMargin: '500px' });
  state.txObserver.observe(sentinel);
  if (sort !== 'newest') {
    // Urutan lain butuh seluruh himpunan dulu (dibalik/disortir utuh).
    feed.items = await fetchAllTxPages(params);
    feed.done = true;
    if (!feed.items.length) { sentinel.remove(); state.txSentinel = null; renderTxEmpty(container); return; }
    renderTxChunk();
    return;
  }
  let page = 1, last = 1;
  do {
    const p = new URLSearchParams(params);
    p.set('page', String(page));
    const res = await api('/transactions?' + p.toString());
    feed.items.push(...(res.data || []));
    last = res.last_page || 1;
    page++;
    renderTxChunk();
  } while (page <= last && page <= 100);
  feed.done = true;
  renderTxChunk();
  if (!feed.items.length) {
    sentinel.remove(); state.txSentinel = null;
    state.txObserver?.disconnect();
    renderTxEmpty(container);
  }
}

function feedDisplayItems(feed) {
  if (feed.sort === 'newest') return feed.items;
  if (!feed.done) return [];
  return sortTxItems(feed.items, feed.sort);
}

function renderTxChunk() {
  const feed = state.txFeed;
  if (!feed) return;
  const disp = feedDisplayItems(feed);
  const CHUNK = 30;
  let count = 0;
  while (feed.rendered < disp.length && count < CHUNK) {
    const t = disp[feed.rendered];
    if (t.transfer_group) {
      if (feed.groups.has(t.transfer_group)) { feed.rendered++; continue; }
      const pair = disp.find(x => x.transfer_group === t.transfer_group && x.id !== t.id);
      if (!pair && !feed.done) break; // pasangannya belum tiba: tunggu halaman berikut
      feed.groups.add(t.transfer_group);
      appendFeedRow(feed, txTransferRowHtml(t, pair), t, 0);
      feed.rendered++;
      count++;
      continue;
    }
    appendFeedRow(feed, txRowBaruHtml(t), t, t.type === 'income' ? Number(t.amount) : -Number(t.amount));
    feed.rendered++;
    count++;
  }
  if (feed.done && feed.rendered >= disp.length && state.txSentinel) {
    state.txSentinel.remove();
    state.txSentinel = null;
    state.txObserver?.disconnect();
  }
}

function appendFeedRow(feed, html, t, dayDelta) {
  const container = $('#tx-list');
  if (!container) return;
  if (feed.flat) {
    if (!feed.lastGroupEl) {
      feed.lastGroupEl = document.createElement('div');
      feed.lastGroupEl.className = 'day-group';
      container.appendChild(feed.lastGroupEl);
    }
    feed.lastGroupEl.insertAdjacentHTML('beforeend', html);
    bindFeedRow(feed.lastGroupEl.lastElementChild);
    return;
  }
  const day = String(t.date).slice(0, 10);
  if (day !== feed.lastDay) {
    feed.lastDay = day;
    const head = document.createElement('div');
    head.className = 'day-group-head';
    head.innerHTML = `<strong>${fmtDayLabel(day)}</strong><span class="neg"></span>`;
    container.appendChild(head);
    feed.lastGroupEl = document.createElement('div');
    feed.lastGroupEl.className = 'day-group';
    container.appendChild(feed.lastGroupEl);
    feed.lastTotalEl = head.querySelector('span');
    feed.lastTotal = 0;
  }
  feed.lastGroupEl.insertAdjacentHTML('beforeend', html);
  bindFeedRow(feed.lastGroupEl.lastElementChild);
  feed.lastTotal += dayDelta;
  const tot = feed.lastTotal;
  if (feed.lastTotalEl) {
    feed.lastTotalEl.textContent = (tot >= 0 ? '+' : '−') + fmtRp(Math.abs(tot));
    feed.lastTotalEl.className = tot >= 0 ? 'pos' : 'neg';
  }
}

function txRowBaruHtml(t) {
  const sign = t.type === 'income' ? '+' : '−';
  const note = t.note || (t.category ? t.category.name : 'Transaksi');
  const jam = t.created_at ? new Date(t.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false }).replace('.', ':') : '';
  const badges = `${t.debt_id ? '<span class="tx-badge">Utang</span>' : ''}${t.kind === 'adjustment' ? '<span class="tx-badge">Penyesuaian</span>' : ''}`;
  const meta = `${t.category ? t.category.name : ''} · ${t.wallet ? t.wallet.name : ''}${jam ? ' · ' + jam : ''}`;
  return `<div class="tx-item" data-tx="${t.id}"${t.debt_id ? ` data-debt="${t.debt_id}"` : ''}>
    <span class="tx-check" aria-hidden="true">✓</span>
    <div class="tx-ava ${t.type === 'income' ? 't-in' : 't-out'}"><span class="material-symbols-outlined">${catIcon(t.category ? t.category.name : '')}</span></div>
    <div class="tx-main"><div class="note">${esc(note)} ${badges}</div><div class="meta">${esc(meta)}</div></div>
    <div class="tx-amount ${t.type}">${sign}${fmtRp(t.amount)}</div>
  </div>`;
}

function txTransferRowHtml(t, pair) {
  const out = t.type === 'expense' ? t : pair;
  const into = t.type === 'income' ? t : pair;
  const fromName = (out && out.wallet && out.wallet.name) || '?';
  const toName = (into && into.wallet && into.wallet.name) || '?';
  return `<div class="tx-item" data-tx="${(out || t).id}" data-transfer="1">
    <span class="tx-check" aria-hidden="true">✓</span>
    <div class="tx-ava"><span class="material-symbols-outlined">swap_horiz</span></div>
    <div class="tx-main"><div class="note">${esc(fromName)} → ${esc(toName)}</div><div class="meta">Pindah saldo</div></div>
    <div class="tx-amount">${fmtRp(t.amount)}</div>
  </div>`;
}

function bindFeedRow(el) {
  if (!el) return;
  el.addEventListener('click', () => {
    if (state.txSelMode) {
      if (Date.now() - (state.txLongAt || 0) > 400) toggleTxSelection(el);
      return;
    }
    if (el.dataset.debt) { openDebtDetail(Number(el.dataset.debt)); return; }
    openTxForEdit(Number(el.dataset.tx));
  });
  let timer = null;
  el.addEventListener('pointerdown', () => {
    if (state.txSelMode) return;
    timer = setTimeout(() => enterTxSelMode(el), 550);
  });
  ['pointerup', 'pointerleave', 'pointercancel', 'pointermove'].forEach(ev =>
    el.addEventListener(ev, () => { if (timer) clearTimeout(timer); }));
}

/* Mode pilih massal HP via tekan lama (FR-TX-12) — memakai keranjang
   pilihan & bilah massal yang sama dengan web. */
function enterTxSelMode(el) {
  state.txSelMode = true;
  state.txLongAt = Date.now();
  $('#tx-list')?.classList.add('sel-on');
  toggleTxSelection(el, true);
  if (navigator.vibrate) navigator.vibrate(30);
}
function exitTxSelMode() {
  state.txSelMode = false;
  $('#tx-list')?.classList.remove('sel-on');
  $$('#tx-list .tx-item.selected').forEach(el => el.classList.remove('selected'));
}
function toggleTxSelection(el, force) {
  const id = Number(el.dataset.tx);
  const on = force === true ? true : !state.txSelected.has(id);
  if (on) state.txSelected.add(id); else state.txSelected.delete(id);
  el.classList.toggle('selected', on);
  updateTxBulk();
  if (!state.txSelected.size) exitTxSelMode();
}

/* Ekspor untuk hasil filter yang sedang aktif (menu ⋯ Transaksi). */
async function downloadTxExport(kind) {
  const qs = new URLSearchParams(txFilterParams()).toString();
  const path = kind === 'pdf' ? '/transactions/export-pdf' : '/transactions/export';
  try {
    const res = await fetch('/api' + path + (qs ? '?' + qs : ''), {
      headers: state.token ? { Authorization: 'Bearer ' + state.token } : {},
    });
    if (!res.ok) throw new Error('Ekspor gagal dibuat.');
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = kind === 'pdf' ? 'tabungly-transaksi-terfilter.pdf' : 'tabungly-transaksi-terfilter.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  } catch (err) { toast(err.message); }
}

/* ================= Fase 3: Preferensi tambahan ================= */
function paintPeriodPreview() {
  const el = $('#pref-period-preview');
  if (!el) return;
  const cd = Math.min(28, Math.max(1, Number($('#pref-cycle')?.value || state.prefs?.cycle_day || 1)));
  const now = new Date();
  let start = new Date(now.getFullYear(), now.getMonth(), cd);
  if (now.getDate() < cd) start = new Date(now.getFullYear(), now.getMonth() - 1, cd);
  const end = new Date(start.getFullYear(), start.getMonth() + 1, cd - 1);
  const f = (d) => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  el.textContent = `Periode berjalan: ${f(start)} – ${f(end)}`;
}

function paintThemeSeg2() {
  const seg = $('#theme-seg2');
  if (!seg) return;
  const cur = (state.prefs && state.prefs.theme) || localStorage.getItem('tabungly_theme') || 'terang';
  seg.querySelectorAll('[data-theme2]').forEach(b => b.classList.toggle('active', b.dataset.theme2 === cur));
}

/* Halaman Notifikasi lama dilebur ke Preferensi: kartu saklarnya
   dipindah ke tampilan Preferensi (HP). Di web, panel Profil menata
   ulang lewat initProfWeb. */
function maybeMoveNotifCard() {
  if (!menuBaru() || isDesktop() || state.notifMoved) return;
  const card = document.querySelector('#view-settings-notifications .card');
  const target = $('#view-settings-preferences');
  if (card && target) { target.appendChild(card); state.notifMoved = true; }
}

/* ================= Fase 3: Kunci aplikasi gabungan ================= */
const lockModeKey = () => 'tabungly_lockmode_' + (state.user ? state.user.id : 'anon');
function lockMode() {
  try { return localStorage.getItem(lockModeKey()) || 'keduanya'; } catch { return 'keduanya'; }
}
function paintLockModeSeg() {
  const seg = $('#lock-mode-seg');
  if (!seg) return;
  seg.querySelectorAll('[data-lockmode]').forEach(b => b.classList.toggle('active', b.dataset.lockmode === lockMode()));
}
function bindLockModeSeg() {
  $$('#lock-mode-seg [data-lockmode]').forEach(b => b.addEventListener('click', () => {
    const mode = b.dataset.lockmode;
    if (mode === 'fp' && !fpEnabled()) { toast('Aktifkan sidik jari dulu pada kartu di bawah.'); return; }
    if (mode === 'pin' && !pinEnabled()) { toast('Buat PIN dulu pada kartu di bawah.'); return; }
    if (mode === 'keduanya' && !pinEnabled() && !fpEnabled()) { toast('Aktifkan PIN atau sidik jari dulu.'); return; }
    try { localStorage.setItem(lockModeKey(), mode); } catch { /* abaikan */ }
    paintLockModeSeg();
    toast('Mode kunci aplikasi: ' + b.textContent.trim() + '.');
  }));
}

/* ================= Fase 3: Onboarding 2 langkah (FR-PROF-08) ================= */
function maybeOnboarding2() {
  if (!state.user) return;
  if (state.prefs && state.prefs.onboarded_at) return;
  if (Number(state.prefs?.onboarding_step || 0) >= 2) return;
  try { if (localStorage.getItem('ml_onboarded_' + state.user.id)) return; } catch { /* abaikan */ }
  state.ob2Cycle = Number(state.prefs?.cycle_day || 1);
  renderOb2Wallets();
  syncOb2Days();
  const inc = $('#ob2-income');
  if (inc) { inc.value = ''; moneyify(inc); }
  state.ob2Step = Number(state.prefs?.onboarding_step || 0) >= 1 ? 2 : 1;
  paintOb2();
  $('#onboarding2')?.classList.remove('hidden');
}
function paintOb2() {
  $$('#onboarding2 .ob2-step').forEach(s => s.classList.toggle('hidden', Number(s.dataset.step) !== state.ob2Step));
  $$('#ob2-dots span').forEach((d, i) => d.classList.toggle('active', i === state.ob2Step - 1));
}
function renderOb2Wallets() {
  const wrap = $('#ob2-wallets');
  if (!wrap) return;
  wrap.innerHTML = state.wallets.map(w => `
    <div class="ob-wallet-row">
      <div class="obw-top">
        <span class="obw-ic"><span class="material-symbols-outlined">${walletIcon(w.type)}</span></span>
        <div class="obw-name"><strong>${esc(w.name)}</strong><p>${esc(OB_WALLET_SUBS[w.type] || walletTypeLabel(w.type))}</p></div>
      </div>
      <div class="obw-bal"><label>Saldo awal</label><span class="obw-rp">Rp<input type="text" inputmode="numeric" placeholder="0" value="${w.initial_balance ? fmtMoneyInput(w.initial_balance) : ''}" data-ob2-bal="${w.id}"></span></div>
    </div>`).join('');
  wrap.querySelectorAll('[data-ob2-bal]').forEach(inp => moneyify(inp));
}
function syncOb2Days() {
  const grid = $('#ob2-days');
  if (!grid) return;
  const cur = state.ob2Cycle || 1;
  grid.innerHTML = Array.from({ length: 28 }, (_, i) => `<button type="button" class="${i + 1 === cur ? 'active' : ''}" data-ob2day="${i + 1}">${i + 1}</button>`).join('');
  grid.querySelectorAll('[data-ob2day]').forEach(b => b.addEventListener('click', () => {
    state.ob2Cycle = Number(b.dataset.ob2day);
    syncOb2Days();
  }));
}
async function ob2SaveStep1(skip) {
  if (!skip) {
    for (const inp of $$('#ob2-wallets [data-ob2-bal]')) {
      const w = state.wallets.find(x => x.id === Number(inp.dataset.ob2Bal));
      const val = parseMoney(inp.value);
      if (w && val !== Number(w.initial_balance || 0)) {
        try { await api('/wallets/' + w.id, { method: 'PUT', body: { name: w.name, type: w.type, initial_balance: val } }); } catch { /* abaikan */ }
      }
    }
    await loadWallets();
  }
  await savePref({ onboarding_step: 1 });
  if (state.prefs) state.prefs.onboarding_step = 1;
  state.ob2Step = 2;
  paintOb2();
}
async function ob2Finish(skip) {
  const patch = { onboarding_step: 2, onboarded: true };
  if (!skip) {
    const inc = parseMoney($('#ob2-income')?.value || '');
    if (inc > 0) patch.monthly_income = inc;
    if (state.ob2Cycle) patch.cycle_day = state.ob2Cycle;
  }
  await savePref(patch);
  if (state.prefs) { state.prefs.onboarding_step = 2; state.prefs.onboarded_at = new Date().toISOString(); }
  try { localStorage.setItem('ml_onboarded_' + state.user.id, '1'); } catch { /* abaikan */ }
  $('#onboarding2')?.classList.add('hidden');
  showApp('home');
}
function bindOnboarding2() {
  $('#ob2-next1')?.addEventListener('click', () => ob2SaveStep1(false));
  $('#ob2-skip1')?.addEventListener('click', () => ob2SaveStep1(true));
  $('#ob2-done2')?.addEventListener('click', () => ob2Finish(false));
  $('#ob2-skip2')?.addEventListener('click', () => ob2Finish(true));
  $('#ob2-close')?.addEventListener('click', () => $('#onboarding2')?.classList.add('hidden'));
}

/* ================= Tema (terang / gelap / sistem) =================
   Pilihan tersimpan di preferensi server (kolom theme) dan dicerminkan
   ke localStorage 'tabungly_theme' agar skrip boot di <head> bisa
   menerapkan tema sebelum halaman digambar (tanpa kedip). */
function resolvedDark() {
  const t = (state.prefs && state.prefs.theme) || localStorage.getItem('tabungly_theme') || 'terang';
  if (t === 'gelap') return true;
  if (t === 'sistem') return window.matchMedia('(prefers-color-scheme: dark)').matches;
  return false;
}
function syncThemeColor() {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) return;
  if (resolvedDark()) { meta.content = '#0A1F19'; return; }
  const authEl = document.getElementById('auth');
  const authShown = authEl && !authEl.classList.contains('hidden');
  meta.content = (!authShown && state.view === 'home') ? '#0F5D4E' : '#FAFAF8';
}
function applyTheme() {
  if (state.prefs && state.prefs.theme) {
    try { localStorage.setItem('tabungly_theme', state.prefs.theme); } catch { /* abaikan */ }
  }
  const dark = resolvedDark();
  if (dark) document.documentElement.dataset.theme = 'dark';
  else delete document.documentElement.dataset.theme;
  syncThemeColor();
  const sw = document.getElementById('pref-dark');
  if (sw) sw.checked = dark;
}
applyTheme();

function logout(reload = true) {
  if (state.token) api('/logout', { method: 'POST' }).catch(() => {});
  state.token = null;
  state.user = null;
  localStorage.removeItem('moneylog_token');
  if (reload) showAuth('login');
}

$('#form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  formError(form, '');
  setBusy(form, true, 'Memeriksa…');
  try {
    const body = { ...Object.fromEntries(new FormData(form)), device_name: deviceName() };
    const data = await api('/login', { method: 'POST', body });
    if (data.two_factor_required) {
      // Langkah kedua: tampilkan formulir kode, sembunyikan formulir masuk.
      state.tfChallenge = data.challenge;
      form.classList.add('hidden');
      $('#form-2fa').classList.remove('hidden');
      $('#form-2fa [name="code"]').focus();
      setBusy(form, false);
      return;
    }
    state.token = data.token;
    localStorage.setItem('moneylog_token', data.token);
    enterApp(data.user);
  } catch (err) {
    formError(form, err.message);
    setBusy(form, false);
    if (err.data && err.data.code === 'email_unverified') {
      const btn = $('#login-resend');
      if (btn) { btn.classList.remove('hidden'); btn.dataset.email = form.email.value; }
    }
  }
});

$('#form-2fa').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  formError(form, '');
  setBusy(form, true, 'Memverifikasi…');
  try {
    const data = await api('/login/two-factor', {
      method: 'POST',
      body: { challenge: state.tfChallenge, code: form.code.value.trim(), device_name: deviceName() },
    });
    state.token = data.token;
    localStorage.setItem('moneylog_token', data.token);
    form.classList.add('hidden');
    $('#form-login').classList.remove('hidden');
    enterApp(data.user);
  } catch (err) { formError(form, err.message); }
  finally { setBusy(form, false); }
});

$('#btn-2fa-back').addEventListener('click', () => {
  state.tfChallenge = null;
  $('#form-2fa').classList.add('hidden');
  $('#form-login').classList.remove('hidden');
});

/* Minta pemulihan 2FA (FR-AUTH-16): tercatat + diteruskan ke pemilik
   untuk diproses manual; identitas diverifikasi lewat email terdaftar. */
$('#btn-2fa-recovery')?.addEventListener('click', async (e) => {
  e.preventDefault();
  const note = $('#tf-recovery-note');
  try {
    const data = await api('/two-factor/recovery-request', {
      method: 'POST',
      body: { challenge: state.tfChallenge },
    });
    if (note) { note.textContent = data.message; note.classList.remove('hidden'); }
    toast('Permintaan pemulihan terkirim.');
  } catch (err) {
    if (note) { note.textContent = err.message; note.classList.remove('hidden'); }
  }
});

$('#form-register').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  formError(form, '');
  setBusy(form, true, 'Membuat akun…');
  try {
    const body = { ...Object.fromEntries(new FormData(form)), device_name: deviceName() };
    const data = await api('/register', { method: 'POST', body });
    if (data.verification_required) {
      // Verifikasi ketat: akun aktif setelah tautan di email diklik.
      $('#verify-email').textContent = data.email || body.email;
      form.reset();
      setBusy(form, false);
      showAuth('verify');
      return;
    }
    state.token = data.token;
    localStorage.setItem('moneylog_token', data.token);
    state.justRegistered = true;
    enterApp(data.user);
  } catch (err) { formError(form, err.message); setBusy(form, false); }
});

$('#form-forgot').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  formError(form, '');
  formSuccess(form, '');
  setBusy(form, true, 'Mengirim…');
  try {
    const data = await api('/forgot-password', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
    formSuccess(form, data.message);
    // Panel "Cek email kamu" (desain web Stage 15)
    const done = $('#forgot-done');
    if (done) {
      $('#forgot-done-email').textContent = form.email.value;
      form.classList.add('hidden');
      done.classList.remove('hidden');
    }
  } catch (err) { formError(form, err.message); }
  finally { setBusy(form, false); }
});

async function resendVerifyPublic(email) {
  if (!email) return;
  try {
    await api('/email/resend-public', { method: 'POST', body: { email } });
    toast('Tautan verifikasi dikirim ulang ke ' + email + '.');
  } catch (err) { toast(err.message); }
}
$('#login-resend')?.addEventListener('click', (e) => resendVerifyPublic(e.currentTarget.dataset.email));
$('#verify-resend')?.addEventListener('click', () => resendVerifyPublic($('#verify-email')?.textContent));

$('#forgot-resend')?.addEventListener('click', async () => {
  const email = $('#forgot-done-email')?.textContent || '';
  if (!email) return;
  try {
    await api('/forgot-password', { method: 'POST', body: { email } });
    toast('Tautan dikirim ulang ke ' + email + '.');
  } catch (err) { toast(err.message); }
});

$('#form-reset').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  formError(form, '');
  formSuccess(form, '');
  setBusy(form, true, 'Menyimpan…');
  try {
    const data = await api('/reset-password', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
    formSuccess(form, data.message + ' Mengalihkan ke halaman masuk…');
    setTimeout(() => showAuth('login'), 1200);
  } catch (err) { formError(form, err.message); setBusy(form, false); }
});

// UX (audit C1): keluar adalah aksi destruktif — wajib konfirmasi dulu.
async function confirmLogout() {
  if (await confirmDialog('Keluar dari Tabungly?', 'Anda perlu masuk lagi untuk melihat data keuangan Anda.', 'Keluar', false)) logout(true);
}
$('#btn-logout').addEventListener('click', confirmLogout);
$('#btn-logout-web')?.addEventListener('click', confirmLogout);
/* Ciutkan/bentangkan sidebar web (keadaan diingat).
   >=1280: ciut jadi rel ikon (sb-collapsed). 1024-1279: rel adalah keadaan
   dasar; tombol di kaki sidebar membentangkannya sebagai panel di atas
   konten (sb-open), tombol di header menutupnya lagi. */
(() => {
  const t = $('#sb-toggle');
  const tb = $('#sb-toggle-b');
  if (!t && !tb) return;
  if (localStorage.getItem('tabungly_sb') === '1') document.body.classList.add('sb-collapsed');
  const toggle = () => {
    if (window.innerWidth >= 1280) {
      const c = document.body.classList.toggle('sb-collapsed');
      localStorage.setItem('tabungly_sb', c ? '1' : '0');
    } else {
      document.body.classList.toggle('sb-open');
    }
  };
  t?.addEventListener('click', toggle);
  tb?.addEventListener('click', toggle);
})();

const sideLogout = $('#btn-logout-side');
if (sideLogout) sideLogout.addEventListener('click', confirmLogout);

const sideSearch = $('#side-search');
if (sideSearch) sideSearch.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  $('#tx-search').value = sideSearch.value;
  showApp('tx');
});

/* ================= Data dasar ================= */
async function loadWallets() {
  const all = asArr(await api('/wallets'));
  // Dompet terarsip (FR-WALLET-06) dipisah sejak dari sini: semua
  // pemilih, carousel Beranda, dan total saldo yang memakai
  // state.wallets otomatis hanya melihat dompet aktif.
  state.archivedWallets = all.filter(w => w.archived_at);
  state.wallets = all.filter(w => !w.archived_at);
  if (state.danaTarget == null) {
    try { const s = await api('/summary?month=' + monthNow()); state.danaTarget = Number(s.dana_target) || 0; } catch { state.danaTarget = 0; }
  }
  const sel = $('#tx-filter-wallet');
  sel.innerHTML = '<option value="">Semua dompet</option>' +
    state.wallets.map(w => `<option value="${w.id}">${esc(w.name)}</option>`).join('');
}
async function loadCategories() {
  state.categories = asArr(await api('/categories'));
}

/* ================= Beranda ================= */
const walletIcon = (t) => ({ tunai: 'payments', cash: 'payments', ewallet: 'account_balance_wallet', bank: 'account_balance', lainnya: 'wallet' }[t] || 'wallet');

function walletMiniHtml(w) {
  return `<button class="wallet-mini" data-wdetail="${w.id}" type="button">
    <span class="wm-ic material-symbols-outlined">${walletIcon(w.type)}</span>
    <span class="wm-meta"><strong>${esc(w.name)}</strong><span>${esc(w.name).toLowerCase() === walletTypeLabel(w.type).toLowerCase() ? '' : esc(walletTypeLabel(w.type)) + ' · '}<span data-wmonth="${w.id}">…</span></span></span>
    <span class="wm-right"><strong>${fmtRp(w.balance)}</strong></span>
    <span class="wm-chev">›</span>
  </button>`;
}

/* Kartu dompet gelas gelap (daftar Dompet HP, desain Stitch v1). */
const WALLET_TYPE_SHORT = { tunai: 'Tunai', cash: 'Tunai', ewallet: 'E-Wallet', bank: 'Bank' };
function walletCardHtml(w) {
  const chip = WALLET_TYPE_SHORT[w.type] || walletTypeLabel(w.type);
  return `<button class="wallet-hero-card wallet-liquid-glass" data-wdetail="${w.id}" type="button">
    <span class="wh-top"><strong>${esc(w.name)}</strong><span class="wh-chip">${esc(chip)}</span></span>
    <span class="wh-bal">${fmtRp(w.balance)}</span>
    <span class="wh-sub" data-wmonth="${w.id}">…</span>
    <span class="wh-chev material-symbols-outlined">chevron_right</span>
  </button>`;
}

/* Baris kategori bergaya desain baru: nama, batang persen, total — bisa diklik. */
function renderCatRows(container, rows) {
  const total = rows.reduce((a, r) => a + Number(r.total), 0) || 1;
  container.innerHTML = rows.map(r => {
    const pct = Math.round(Number(r.total) / total * 100);
    return `<div class="bar-row clickable" data-catrow="${esc(r.kategori)}" data-catid="${r.kategori_id || ''}" title="Lihat transaksi kategori ini">
      <div class="bar-head"><span>${esc(r.kategori)}</span><strong>${fmtRp(r.total)} · ${pct}%</strong></div>
      <div class="bar"><div style="width:${Math.max(3, pct)}%"></div></div>
    </div>`;
  }).join('');
  container.querySelectorAll('[data-catrow]').forEach(row =>
    row.addEventListener('click', () => {
      const byId = row.dataset.catid ? state.categories.find(c => c.id === Number(row.dataset.catid)) : null;
      const cat = byId || state.categories.find(c => c.name === row.dataset.catrow && c.type === 'expense');
      if (!cat) return;
      state.txCategory = { id: cat.id, name: cat.name };
      const sel = $('#tx-filter-category');
      if (sel) sel.value = String(cat.id);
      showApp('tx');
    }));
}

/* Legenda donat bisa diklik: membuka Transaksi tersaring kategori itu. */
/* Donat Beranda HP persis layar Stitch: SVG r=42, legenda tombol. */
function renderDonutStitch(container, rows) {
  const COLORS = ['#0F5D4E', '#34A853', '#0B2420', '#5C7166', '#7ED3A7', '#94A3B8'];
  const total = rows.reduce((a, r) => a + Number(r.total), 0) || 1;
  const CIRC = 263.89;
  let offset = 0;
  const top = rows.slice(0, 4);
  const slices = top.map((r, i) => {
    const frac = Number(r.total) / total;
    const seg = `<circle cx="60" cy="60" r="42" fill="none" stroke="${COLORS[i]}" stroke-width="16" stroke-dasharray="${(frac * CIRC).toFixed(2)} ${CIRC}" stroke-dashoffset="${(-offset).toFixed(2)}"></circle>`;
    offset += frac * CIRC;
    return seg;
  }).join('');
  const legend = top.map((r, i) => `
    <button type="button" class="legend-row w-full min-h-[32px] px-2 py-1 rounded-sm border-0 bg-transparent flex items-center justify-between gap-2 text-left hover:bg-light-surface-container/60" data-cat-name="${esc(r.kategori)}">
      <span class="flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${COLORS[i]}"></span><span class="font-label text-label-md text-light-on-surface">${esc(r.kategori)}</span></span>
      <span class="font-label text-label-md text-light-on-surface-variant">${Math.round(Number(r.total) / total * 100)}%</span>
    </button>`).join('');
  container.innerHTML = `
  <div class="flex items-center gap-4">
    <div class="relative w-32 h-32 shrink-0 flex items-center justify-center">
      <svg viewBox="0 0 120 120" class="w-32 h-32 -rotate-90" role="img" aria-label="Grafik donat pengeluaran per kategori">${slices}</svg>
      <div class="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
        <span class="font-label text-label-sm text-light-on-surface-variant">Total</span>
        <span class="font-money text-money-sm text-light-on-surface tabular-nums">${fmtRingkas(total, 2)}</span>
      </div>
    </div>
    <div class="flex-1 flex flex-col gap-1.5">${legend}</div>
  </div>`;
}

function bindDonutLegend(container, rows) {
  if (!container) return;
  container.querySelectorAll('.legend-row').forEach((rowEl, i) => {
    const r = rows[i];
    if (!r) return;
    rowEl.classList.add('clickable');
    rowEl.title = 'Lihat transaksi kategori ini';
    rowEl.addEventListener('click', () => {
      const byId = r.kategori_id ? state.categories.find(c => c.id === Number(r.kategori_id)) : null;
      const cat = byId || state.categories.find(c => c.name === r.kategori && c.type === 'expense');
      if (!cat) return;
      state.txCategory = { id: cat.id, name: cat.name };
      const sel = $('#tx-filter-category');
      if (sel) sel.value = String(cat.id);
      showApp('tx');
    });
  });
}

function periodeText(sum) {
  if (!sum.periode || !sum.periode.dari || !sum.periode.sampai) return '';
  const f = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }).replace('.', '');
  return ` · Periode ${f(sum.periode.dari)} – ${f(sum.periode.sampai)}`;
}
/* Sisa aman per hari + chip status mengikuti tanggal siklus pengguna.
   Bila uang bulanan terisi (PRD Alur): per hari = (uang bulanan − keluar
   siklus ini) ÷ hari tersisa, status dari rasio keluar terhadap uang
   bulanan, dan bilah hero menunjukkan pemakaian terhadap batas itu. */
function paintSisaHero(sum) {
  const sisa = Number(sum.sisa) || 0;
  countUp($('#home-sisa'), sisa, 700);
  const chip = $('#sisa-chip');
  const setChip = (icon, text) => {
    const ic = $('#sisa-chip-icon'); if (ic) ic.textContent = icon;
    const tx = $('#sisa-chip-text'); if (tx) tx.textContent = text;
  };
  const setBar = (cls, pct) => {
    if (!barFill) return;
    barFill.className = 'hs-bar-fill h-full rounded-full ' + cls;
    barFill.style.width = Math.max(0, Math.min(100, pct)) + '%';
  };
  const perdayEl = $('#sisa-perday');
  const barFill = $('#sisa-bar-fill');
  const keluar = Number(sum.total_keluar) || 0;
  const upcoming = Number(sum.berulang_mendatang) || 0; // Berulang yang masih akan jatuh tempo periode ini
  const arusUtang = Number(sum.arus_utang_net) || 0; // T3: pinjaman keluar bersih periode ini (sudah dikurangkan server dari sisa)
  const debtTxt = arusUtang > 0 ? ` · termasuk pinjaman keluar ${fmtRp(arusUtang)}` : '';
  const masuk = Number(sum.total_masuk) || 0;
  const income = Number(state.prefs?.monthly_income) || 0;
  const cycleDay = Math.min(28, Math.max(1, Number(state.prefs?.cycle_day) || 1));
  // Hari tersisa: dari rentang periode server (akurat untuk semua siklus).
  let daysLeft = 1;
  if (sum.periode && sum.periode.sampai) {
    const end = new Date(sum.periode.sampai + 'T00:00:00');
    const today = new Date(); today.setHours(0, 0, 0, 0);
    daysLeft = Math.max(1, Math.round((end - today) / 86400000) + 1);
  }
  if (income > 0) {
    const ratio = (keluar + upcoming) / income;
    const perDay = Math.floor((income - keluar - upcoming) / daysLeft);
    state.lastPerDay = perDay;
    setBar(ratio >= 1 ? 'bg-light-expense' : ratio < 0.75 ? 'bg-light-income' : 'bg-light-primary', ratio * 100);
    if (ratio >= 1) {
      chip.className = 'status-chip px-2.5 py-1 rounded-full bg-light-expense-container text-light-on-expense-container font-label text-label-md inline-flex items-center gap-1 shrink-0';
      setChip('error', 'Lewat batas');
      perdayEl.textContent = keluar >= income ? 'Pengeluaran sudah melebihi batas bulanan' : 'Batas bulanan terlampaui setelah Berulang mendatang';
    } else {
      const aman = ratio < 0.75;
      chip.className = 'status-chip px-2.5 py-1 rounded-full bg-light-income-container text-light-on-income-container font-label text-label-md inline-flex items-center gap-1 shrink-0';
      setChip('check_circle', 'Aman');
      if (!aman) { chip.className = 'status-chip px-2.5 py-1 rounded-full bg-light-primary-container text-light-on-primary-container font-label text-label-md inline-flex items-center gap-1 shrink-0';
      setChip('warning', 'Tipis'); }
      perdayEl.textContent = `≈ ${fmtRp(Math.max(0, perDay))} per hari` + (upcoming > 0 ? ` · Berulang mendatang ${fmtRp(upcoming)} sudah dikurangkan` : '') + debtTxt + periodeText(sum);
    }
    paintSisaUsed(sum);
    return;
  }
  setBar(sisa <= 0 ? 'bg-light-expense' : 'bg-light-income', masuk > 0 ? (keluar / masuk) * 100 : 0);
  if (sisa - upcoming <= 0) {
    chip.className = 'status-chip px-2.5 py-1 rounded-full bg-light-expense-container text-light-on-expense-container font-label text-label-md inline-flex items-center gap-1 shrink-0';
      setChip('error', 'Lewat batas');
    perdayEl.textContent = sisa <= 0 ? 'Pengeluaran sudah melebihi pemasukan bulan ini' : 'Sisa habis setelah Berulang mendatang bulan ini';
    state.lastPerDay = null;
    paintSisaUsed(sum);
    return;
  }
  const perDay = Math.floor((sisa - upcoming) / daysLeft);
  state.lastPerDay = perDay;
  const aman = perDay >= 50000;
  chip.className = 'status-chip px-2.5 py-1 rounded-full bg-light-income-container text-light-on-income-container font-label text-label-md inline-flex items-center gap-1 shrink-0';
      setChip('check_circle', 'Aman');
  if (!aman) { chip.className = 'status-chip px-2.5 py-1 rounded-full bg-light-primary-container text-light-on-primary-container font-label text-label-md inline-flex items-center gap-1 shrink-0';
      setChip('warning', 'Tipis'); }
  if (!aman) setBar('bg-light-primary', masuk > 0 ? (keluar / masuk) * 100 : 0);
  perdayEl.textContent = `≈ ${fmtRp(perDay)} per hari` + (upcoming > 0 ? ` · Berulang mendatang ${fmtRp(upcoming)} sudah dikurangkan` : '') + debtTxt + periodeText(sum);
  paintSisaUsed(sum);
}

/* Baris "Terpakai …" pada hero: memakai "Batas" uang bulanan bila terisi
   (sesuai desain), selain itu dari pemasukan bulan berjalan. */
function paintSisaUsed(sum) {
  const el = $('#sisa-used');
  if (!el) return;
  const masuk = Number(sum.total_masuk) || 0;
  const keluar = Number(sum.total_keluar) || 0;
  const income = Number(state.prefs?.monthly_income) || 0;
  if (income > 0) {
    el.textContent = `Terpakai ${fmtRp(keluar)} (${Math.round(keluar / income * 100)}%) · Batas ${fmtRp(income)}`;
  } else {
    el.textContent = masuk > 0
      ? `Terpakai ${fmtRp(keluar)} (${Math.round(keluar / masuk * 100)}%) dari pemasukan bulan ini`
      : '';
  }
}

async function loadHome() {
  flushOfflineQueue(); // kirim catatan yang tertangkap saat offline (bila ada)
  let sumCache = null, recentCache = [];
  const month = monthNow();
  const now = new Date();
  const hour = now.getHours();
  $('#home-greet').textContent = hour < 11 ? 'Selamat pagi,' : hour < 15 ? 'Selamat siang,' : hour < 19 ? 'Selamat sore,' : 'Selamat malam,';
  const cg = $('#crumb-greet'); if (cg) cg.textContent = $('#home-greet').textContent.replace(/,$/, '') + ', ' + (state.user?.name || '');
  if (state.user) {
    $('#home-name').textContent = state.user.name.split(' ')[0];
    setAvatar($('#home-avatar'), state.user, false);
  }
  const hero = $('#home-wallet');
  if (state.wallets.length && isDesktop()) {
    renderHomeWalletRail();
  } else if (state.wallets.length) {
    renderHomeCarousel();
  } else {
    hero.innerHTML = '<div class="card empty"><div class="empty-ic">👛</div><p><strong>Belum ada dompet</strong></p><p class="muted">Tambahkan dompet tunai, e-wallet, atau rekening bank supaya saldo Anda gampang dipantau.</p><button class="btn primary" type="button" id="home-wallet-first" style="max-width:280px;margin:0 auto">Buat dompet pertama</button></div>';
    $('#home-wallet-first').addEventListener('click', () => openWalletSheet(null));
  }
  try {
    const sum = await api('/summary?month=' + month);
    sumCache = sum;
    state.periode = sum.periode || null;
    state.danaTarget = Number(sum.dana_target) || 0;
    paintSisaHero(sum);
    paintHomeBaru(sum);
    const cats = sum.pengeluaran_per_kategori || [];
    const catsCard = $('#home-cats-card');
    if (cats.length) {
      catsCard.classList.remove('hidden');
      if (isDesktop()) renderDonut($('#home-cats'), cats, 'Belum ada pengeluaran.');
      else renderDonutStitch($('#home-cats'), cats);
      bindDonutLegend($('#home-cats'), cats);
    } else {
      catsCard.classList.add('hidden');
    }
    fillHomeStats(sum, month);
  } catch { /* ringkasan gagal: biarkan angka nol */ }
  try {
    const page = await api('/transactions');
    recentCache = page.data;
    paintHbFirst(page.total != null ? page.total : page.data.length);
    if (isDesktop()) renderRecentTable($('#home-recent'), page.data.slice(0, 5));
    else renderRecentStitch(page.data.slice(0, 5));
    bindTxClicks($('#home-recent'));
    loadFrequentPatterns();
  } catch { /* abaikan */ }
  loadHomeGoalCard();
  loadHomeRekapCard();
  loadInbox();
  if (isDesktop()) paintHomeWeb(sumCache, recentCache);
}

/* Dompet Beranda HP (desain Stitch): carousel kartu kaca gelap yang bisa
   digeser, titik indikator halaman, kartu terakhir "+ Tambah dompet". */
function walletChipLabel(type) {
  return { tunai: 'Dompet', ewallet: 'Privat', bank: 'Manual' }[type] || 'Manual';
}
function renderHomeCarousel() {
  const wm = document.getElementById('wallet-month');
  if (wm) wm.textContent = new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  const hero = $('#home-wallet');
  const dots = state.wallets.map((_, i) =>
    `<span class="wallet-dot ${i === 0 ? 'w-5 h-1.5 bg-light-primary' : 'w-1.5 h-1.5 bg-light-outline-variant'} h-1.5 rounded-full transition-colors"></span>`).join('')
    + '<span class="wallet-dot w-1.5 h-1.5 rounded-full bg-light-outline-variant transition-colors"></span>';
  hero.innerHTML = `
  <section aria-label="Daftar dompet" class="flex flex-col gap-3">
    <div id="wallet-carousel" class="wallet-carousel flex gap-3 overflow-x-auto snap-x snap-mandatory no-scrollbar">
      ${state.wallets.map(w => `
      <article class="wallet-liquid-glass wc-card shrink-0 snap-start rounded-xl p-5 text-light-on-surface-dark flex flex-col justify-between gap-4" data-wdetail="${w.id}" role="button" tabindex="0" aria-label="Detail dompet ${esc(w.name)}">
        <header class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2.5">
            <span class="w-9 h-9 rounded-full bg-light-primary/20 text-light-primary inline-flex items-center justify-center"><span class="material-symbols-outlined text-[20px]">${WALLET_ICONS[w.type] || 'wallet'}</span></span>
            <div>
              <h3 class="font-display text-title-md text-light-on-surface-dark">${esc(w.name)}</h3>
              <p class="font-body text-body-md text-light-on-surface-dark/70">${esc(walletTypeLabel(w.type))}</p>
            </div>
          </div>
          <span class="px-2.5 py-1 rounded-full bg-white/10 text-light-on-surface-dark font-label text-label-md shrink-0">${esc(walletChipLabel(w.type))}</span>
        </header>
        <div class="flex flex-col gap-1">
          <p class="font-display text-display-lg-mobile text-light-on-surface-dark tabular-nums">${fmtRp(w.balance)}</p>
          <p class="font-label text-label-md text-light-on-surface-dark/75 tabular-nums" data-wmonth="${w.id}">Masuk Rp0 · Keluar Rp0 bulan ini</p>
        </div>
      </article>`).join('')}
      <button class="wc-card shrink-0 snap-start rounded-xl p-5 bg-light-surface-card border-2 border-dashed border-light-outline-variant text-light-on-surface flex flex-col items-center justify-center gap-2.5 min-h-[164px] hover:bg-light-surface-container/60" type="button" id="home-wallet-add">
        <span class="w-11 h-11 rounded-full bg-light-surface-container text-light-on-primary-container inline-flex items-center justify-center"><span class="material-symbols-outlined text-[24px]">add</span></span>
        <span class="font-display text-title-md text-light-on-surface">+ Tambah dompet</span>
        <span class="font-body text-body-md text-light-on-surface-variant">Catat saldo bank, e-wallet, atau tunai</span>
      </button>
    </div>
    <div class="wc-dots flex items-center justify-center gap-1.5" aria-label="Indikator halaman dompet">${dots}</div>
  </section>`;
  hero.querySelectorAll('[data-wdetail]').forEach(el =>
    el.addEventListener('click', () => openWalletDetail(Number(el.dataset.wdetail))));
  $('#home-wallet-add').addEventListener('click', () => openWalletSheet(null));
  const scroller = $('#wallet-carousel');
  scroller?.addEventListener('scroll', () => {
    const wcCards = scroller.querySelectorAll('.wc-card');
    const step = wcCards.length > 1 ? (wcCards[1].offsetLeft - wcCards[0].offsetLeft) : ((wcCards[0]?.offsetWidth || scroller.clientWidth) + 20);
    const idx = Math.round(scroller.scrollLeft / step);
    hero.querySelectorAll('.wallet-dot').forEach((d, i) => {
      d.className = 'wallet-dot rounded-full transition-colors ' + (i === idx ? 'w-5 h-1.5 bg-light-primary' : 'w-1.5 h-1.5 bg-light-outline-variant');
    });
  }, { passive: true });
  fillWalletMonths();
}

/* Carousel kartu Beranda (HP): Catat Cepat, Sisa Bulan Ini, Rekap
   Minggu Ini, dan Target dalam satu rel geser dengan titik navigator
   seperti carousel Dompet. Titik dibangun dari slide yang sedang
   tampil saja (Rekap/Target bisa sembunyi mengikuti data & preferensi)
   dan mengikuti posisi geseran. */
function initHomeCarousel() {
  const scroller = $('#home-carousel');
  const dotsBox = $('#home-carousel-dots');
  if (!scroller || !dotsBox) return;
  const slides = [...scroller.children];
  const visible = () => slides.filter(sl => !sl.classList.contains('hidden'));
  function paintDots() {
    const vis = visible();
    if (!vis.length) { dotsBox.innerHTML = ''; return; }
    const base = vis[0].offsetLeft;
    const sl = scroller.scrollLeft;
    let active = 0, best = Infinity;
    vis.forEach((slEl, i) => {
      const d = Math.abs((slEl.offsetLeft - base) - sl);
      if (d < best) { best = d; active = i; }
    });
    dotsBox.innerHTML = vis.map((_, i) =>
      `<span class="wallet-dot rounded-full transition-colors ${i === active ? 'w-5 h-1.5 bg-light-primary' : 'w-1.5 h-1.5 bg-light-outline-variant'}"></span>`).join('');
  }
  let ticking = false;
  scroller.addEventListener('scroll', () => {
    if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; paintDots(); }); }
  }, { passive: true });
  slides.forEach(sl => new MutationObserver(paintDots).observe(sl, { attributes: true, attributeFilter: ['class'] }));
  paintDots();
}
initHomeCarousel();

/* Rel Dompet di Beranda web (desain): satu kartu dompet + pengalih 1/N. */
function renderHomeWalletRail() {
  const hero = $('#home-wallet');
  const total = state.wallets.length;
  state.railIdx = Math.max(0, Math.min(state.railIdx, total - 1));
  const w = state.wallets[state.railIdx];
  hero.innerHTML = `
    <div class="rail-wallet">
      <button class="rw-card" type="button" id="rail-wallet-open">
        <span class="rw-top"><span class="wm-ic material-symbols-outlined">${walletIcon(w.type)}</span><strong>${esc(w.name)}</strong><span class="muted small">${state.railIdx + 1} / ${total}</span></span>
        <span class="rw-bal">${fmtRp(w.balance)}</span>
        <span class="rw-sub muted small">Saldo tersedia · ${esc(walletTypeLabel(w.type))} · <span data-wmonth="${w.id}">…</span></span>
      </button>
      <div class="rw-pager">
        <button class="month-btn" type="button" id="rail-prev" aria-label="Dompet sebelumnya">‹</button>
        <button class="link-btn" type="button" data-nav="wallets">Kelola</button>
        <button class="month-btn" type="button" id="rail-next" aria-label="Dompet berikutnya">›</button>
      </div>
    </div>`;
  $('#rail-wallet-open').addEventListener('click', () => openWalletDetail(w.id));
  $('#rail-prev').addEventListener('click', () => { state.railIdx = (state.railIdx - 1 + total) % total; renderHomeWalletRail(); fillWalletMonths(); });
  $('#rail-next').addEventListener('click', () => { state.railIdx = (state.railIdx + 1) % total; renderHomeWalletRail(); fillWalletMonths(); });
  fillWalletMonths();
}

/* Chip "Sering dicatat": isi dari catatan transaksi yang paling sering dipakai. */
function fillFrequentChips(txs) {
  const counts = new Map();
  (txs || []).forEach(t => {
    const n = (t.note || '').trim().toLowerCase();
    if (n && Number(t.amount) > 0) counts.set(n, (counts.get(n) || 0) + 1);
  });
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (top.length < 1) return;
  // Catatan mentah biasanya sudah memuat nominal ("kopi 18rb") — jangan
  // ditempel nominal lagi (dobel). Tempel hanya bila catatan polos.
  const phraseFor = (note) => {
    const t = (txs || []).find(x => (x.note || '').trim().toLowerCase() === note);
    const amt = Number(t ? t.amount : 0);
    if (/\d/.test(note)) return note;
    const short = amt >= 1000000 ? (amt / 1000000).toLocaleString('id-ID') + 'jt' : amt >= 1000 ? Math.round(amt / 1000) + 'rb' : String(amt);
    return `${note} ${short}`;
  };
  state.frequentTexts = top.map(([note]) => phraseFor(note));
  const chips = $$('#home-quick-card .try-chip');
  top.forEach(([note], i) => {
    const chip = chips[i];
    if (!chip) return;
    chip.dataset.try = phraseFor(note);
    chip.textContent = chip.dataset.try;
  });
  const label = $('#quick-freq-label');
  if (label) label.textContent = 'Sering dicatat:';
}

/* Baris Transaksi Terakhir HP persis layar Stitch Beranda. */
function renderRecentStitch(txs) {
  const box = $('#home-recent');
  if (!txs.length) { box.innerHTML = '<p class="muted py-3">Belum ada transaksi.</p>'; return; }
  box.innerHTML = txs.map(t => {
    const isIn = t.type === 'income';
    const isTr = t.type === 'transfer';
    const icon = isTr ? 'swap_horiz' : isIn ? 'payments' : catIcon(t.category?.name);
    const tint = isIn ? 'bg-light-income-container text-light-income' : 'bg-light-surface-container text-light-on-surface-container';
    const sub = `${esc(t.wallet?.name || '')} · ${dayLabel(t.date)}`;
    const amt = isTr ? fmtRp(t.amount) : (isIn ? '+' : '−') + fmtRp(t.amount);
    return `
    <div class="py-3 flex items-center justify-between gap-3" data-tx="${t.id}" role="button" tabindex="0">
      <div class="flex items-center gap-3">
        <span class="w-10 h-10 rounded-full ${tint} inline-flex items-center justify-center shrink-0"><span class="material-symbols-outlined text-[20px]">${icon}</span></span>
        <div class="flex flex-col">
          <span class="font-label text-label-lg text-light-on-surface">${esc(t.note || t.category?.name || 'Transaksi')}</span>
          <span class="font-body text-body-md text-light-on-surface-variant">${sub}</span>
        </div>
      </div>
      <span class="font-money text-money-sm tabular-nums ${isIn ? 'text-light-income' : isTr ? 'text-light-on-surface' : 'amt-expense'}">${amt}</span>
    </div>`;
  }).join('');
}

async function loadHomeGoalCard() {
  const card = $('#home-goal-card');
  if (state.prefs && state.prefs.notify_goals === false) { card.classList.add('hidden'); $('#hb-goals')?.classList.add('hidden'); return; }
  try {
    const goals = await api('/goals');
    state.goals = goals;
    const aktifGoals = goals.filter(g => (g.status || 'aktif') === 'aktif');
    paintHbGoals(aktifGoals);
    if (!aktifGoals.length) { card.classList.add('hidden'); return; }
    const top = [...aktifGoals].sort((a, b) => (b.percent || 0) - (a.percent || 0))[0];
    $('#hgoal-name').textContent = top.name;
    $('#hgoal-amounts').textContent = `${fmtRp(top.saved)} / ${fmtRp(top.target_amount)}`;
    $('#hgoal-bar').style.width = (top.percent || 0) + '%';
    $('#hgoal-pct').textContent = (top.percent || 0) + '%';
    card.classList.remove('hidden');
  } catch { card.classList.add('hidden'); }
}

/* Rentang minggu berjalan (Senin–Minggu) sebagai string ISO. */
function weekRange(offsetWeeks = 0) {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + offsetWeeks * 7);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  const iso = (d) => d.toISOString().slice(0, 10);
  return { from: iso(monday), to: iso(sunday), monday, sunday };
}

async function loadHomeRekapCard() {
  const card = $('#home-rekap-card');
  if (state.prefs && state.prefs.notify_reports === false) { card.classList.add('hidden'); return; }
  try {
    const wk = weekRange(0);
    const prev = weekRange(-1);
    const [cur, prv] = await Promise.all([
      api(`/transactions?from=${wk.from}&to=${wk.to}&per_page=200`),
      api(`/transactions?from=${prev.from}&to=${prev.to}&per_page=200`),
    ]);
    const sumType = (rows, type) => rows.filter(t => t.type === type).reduce((a, t) => a + Number(t.amount), 0);
    const curOut = sumType(cur.data, 'expense');
    if (!curOut) { card.classList.add('hidden'); return; }
    const prevOut = sumType(prv.data, 'expense');
    const pill = $('#rekap-card-trend');
    const icon = $('#rekap-trend-icon');
    const text = $('#rekap-trend-text');
    const PILLCLS = 'inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-label text-label-md ';
    if (prevOut > 0) {
      const pct = Math.round((curOut - prevOut) / prevOut * 100);
      if (pct > 0) { pill.className = PILLCLS + 'bg-light-expense-container text-light-on-expense-container'; icon.textContent = 'trending_up'; text.textContent = `Naik ${pct}%`; }
      else if (pct < 0) { pill.className = PILLCLS + 'bg-light-income-container text-light-on-income-container'; icon.textContent = 'trending_down'; text.textContent = `Turun ${Math.abs(pct)}%`; }
      else { pill.className = PILLCLS + 'bg-light-primary-container text-light-on-primary-container'; icon.textContent = 'trending_flat'; text.textContent = 'Tetap sama'; }
    } else {
      pill.className = PILLCLS + 'bg-light-primary-container text-light-on-primary-container';
      icon.textContent = 'trending_flat';
      text.textContent = 'Minggu pertama';
    }
    $('#rekap-card-in').textContent = '+' + fmtRingkas(sumType(cur.data, 'income'));
    $('#rekap-card-out').textContent = '−' + fmtRingkas(curOut);
    $('#rekap-card-count').textContent = cur.data.length + ' catat';
    card.classList.remove('hidden');
  } catch { card.classList.add('hidden'); }
}


function sparklineHtml(values, color) {
  const nz = values.map((v, i) => [v, i]).filter(([v]) => v > 0);
  if (nz.length <= 1) {
    const W = 160, H = 40, P = 3;
    const y = H - P - 2;
    const dot = nz.length ? `<circle cx="${(P + nz[0][1] * ((W - P * 2) / Math.max(1, values.length - 1))).toFixed(1)}" cy="${y}" r="3" fill="${color}"/>` : '';
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${P},${y} ${W - P},${y}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" opacity=".55"/>${dot}</svg>`;
  }
  const max = Math.max(...values, 1);
  const W = 160, H = 40, P = 3;
  const X = i => P + i * ((W - P * 2) / Math.max(1, values.length - 1));
  const Y = v => P + (1 - v / max) * (H - P * 2);
  const pts = values.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function renderFlow(container, weeksIn, weeksOut) {
  const max = Math.max(...weeksIn, ...weeksOut, 1);
  if (!weeksIn.some(v => v > 0) && !weeksOut.some(v => v > 0)) {
    container.innerHTML = '<p class="muted">Belum ada arus kas di bulan ini.</p>';
    return;
  }
  const labels = ['Mg 1', 'Mg 2', 'Mg 3', 'Mg 4', 'Mg 5'];
  const W = 560, H = 170, PX = 26, PT = 14, PB = 8;
  const X = i => PX + i * ((W - PX * 2) / (weeksIn.length - 1));
  const Y = v => PT + (1 - v / max) * (H - PT - PB);
  const pts = arr => arr.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  const area = `${PX},${H - PB} ${pts(weeksIn)} ${X(weeksIn.length - 1)},${H - PB}`;
  const dots = arr => arr.map((v, i) => `<circle cx="${X(i)}" cy="${Y(v)}" r="4"><title>${labels[i]}: ${fmtRp(v)}</title></circle>`).join('');
  container.innerHTML = `
  <svg class="flow-line" viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik garis arus kas per pekan">
    <defs><linearGradient id="flg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0F5D4E" stop-opacity=".28"/><stop offset="1" stop-color="#0F5D4E" stop-opacity="0"/>
    </linearGradient></defs>
    <polygon points="${area}" fill="url(#flg)"></polygon>
    <polyline points="${pts(weeksIn)}" class="fl-in"></polyline>
    <polyline points="${pts(weeksOut)}" class="fl-out"></polyline>
    <g class="fl-dots-in">${dots(weeksIn)}</g>
    <g class="fl-dots-out">${dots(weeksOut)}</g>
  </svg>
  <div class="flow-labels">${labels.map(l => `<span>${l}</span>`).join('')}</div>`;
}

async function fillHomeStats(sum, month) {
  const totalSaldo = state.wallets.reduce((a, w) => a + Number(w.balance || 0), 0);
  countUp($('#stat-balance'), totalSaldo, 700);
  // Delta total saldo vs akhir bulan lalu: saldo kini − bersih bulan ini.
  const prevSaldo = totalSaldo - (Number(sum.sisa) || 0);
  $('#stat-balance-sub').textContent = prevSaldo > 0
    ? `${Number(sum.sisa) >= 0 ? 'Naik' : 'Turun'} ${(Math.abs(Number(sum.sisa)) / prevSaldo * 100).toFixed(1).replace('.', ',')}% vs bulan lalu · ${state.wallets.length} dompet`
    : `dari ${state.wallets.length} dompet`;
  countUp($('#stat-in'), sum.total_masuk, 550);
  countUp($('#stat-out'), sum.total_keluar, 550);
  const masuk = Number(sum.total_masuk) || 0;
  $('#stat-out-sub').textContent = masuk > 0
    ? `Rasio tabungan ${Math.max(0, Math.round(Number(sum.sisa) / masuk * 100))}% dari pemasukan`
    : 'Belum ada pemasukan bulan ini';
  try {
    const cmp = await api('/summary/compare?month=' + month);
    const dIn = cmp.perbandingan.total_masuk;
    $('#stat-in-sub').textContent = dIn.persen === null
      ? 'Tidak ada pembanding bulan lalu'
      : `${dIn.selisih >= 0 ? 'Naik' : 'Turun'} ${Math.abs(dIn.persen)}% vs bulan lalu`;
    const dOut = cmp.perbandingan.total_keluar;
    if (dOut && dOut.persen !== null) {
      $('#stat-out-sub').textContent = `${dOut.selisih >= 0 ? 'Naik' : 'Turun'} ${Math.abs(dOut.persen)}% vs bulan lalu`;
    }
  } catch { $('#stat-in-sub').textContent = '—'; }
  try {
    const from = sum.periode ? sum.periode.dari : month + '-01';
    const to = sum.periode ? sum.periode.sampai : month + '-31';
    const page = await api(`/transactions?from=${from}&to=${to}&per_page=200`);
    const startMs = new Date(from + 'T00:00:00').getTime();
    const wIn = [0, 0, 0, 0, 0], wOut = [0, 0, 0, 0, 0];
    page.data.forEach(t => {
      const elapsed = Math.floor((new Date(String(t.date).slice(0, 10) + 'T00:00:00').getTime() - startMs) / 86400000);
      const idx = Math.min(4, Math.max(0, Math.floor(elapsed / 7)));
      if (t.type === 'income') wIn[idx] += Number(t.amount); else wOut[idx] += Number(t.amount);
    });
    $('#stat-bars-1').innerHTML = sparklineHtml(wOut, '#0B2420');
    $('#stat-bars-2').innerHTML = sparklineHtml(wIn, '#0F5D4E');
    $('#stat-bars-3').innerHTML = sparklineHtml(wOut, '#34A853');
    state.flowWeeks = { wIn, wOut };
    if (isDesktop()) renderFlowChart();
    else renderFlow($('#home-flow'), wIn, wOut);
  } catch { /* grafik gagal: biarkan */ }
  const aiPanel = $('#home-ai-panel');
  if (state.prefs && (!state.prefs.ai_enabled || !state.prefs.notify_ai)) {
    aiPanel.classList.add('hidden');
  } else {
    aiPanel.classList.remove('hidden');
  }
  try {
    if (state.prefs && !state.prefs.ai_enabled) throw new Error('ai-off');
    const ins = await api('/ai/insights?month=' + calMonthNow());
    const panel = $('#home-ai-panel');
    const ringkasan = ins.insight && ins.insight.insight ? ins.insight.insight.ringkasan : null;
    panel.innerHTML = ringkasan
      ? `<div class="ab-tag">DARI ANALISIS AI</div><h3>Wawasan bulan ini</h3><p>${esc(ringkasan)}</p>`
      : `<div class="ab-tag">ANALISIS AI</div><h3>Wawasan bulan ini</h3><p>Belum ada analisis untuk bulan ini. Ketuk untuk meminta analisis AI atas angka Anda.</p>`;
  } catch { /* abaikan */ }
}


function txItemHtml(t) {
  const sign = t.type === 'income' ? '+' : '−';
  const note = t.note || (t.category ? t.category.name : 'Transaksi');
  const jam = t.created_at ? new Date(t.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false }).replace('.', ':') : '';
  const meta = `${t.kind === 'adjustment' ? 'Penyesuaian · ' : ''}${t.category ? t.category.name : ''} · ${t.wallet ? t.wallet.name : ''}${jam ? ' · ' + jam : ''}`;
  return `<div class="tx-item" data-tx="${t.id}">
    <div class="tx-ava ${t.type === 'income' ? 't-in' : 't-out'}"><span class="material-symbols-outlined">${CAT_ICONS[t.category ? t.category.name : ''] || 'label'}</span></div>
    <div class="tx-main"><div class="note">${esc(note)}</div><div class="meta">${esc(meta)}</div></div>
    <div class="tx-amount ${t.type}">${sign}${fmtRp(t.amount)}</div>
  </div>`;
}

/* ================= Daftar transaksi ================= */
async function loadTx() {
  // Struktur baru memakai pemuat umpan progresif + strip hasil.
  if (menuBaru()) return loadTxBaru();
  const params = new URLSearchParams();
  const q = $('#tx-search').value.trim();
  const type = $('#tx-filter-type').value;
  const wallet = $('#tx-filter-wallet').value;
  const month = $('#tx-filter-month').value;
  const dateFrom = $('#tx-from')?.value || '';
  const dateTo = $('#tx-to')?.value || '';
  // Pilihan kategori pada dropdown menyatu dengan state.txCategory.
  const catSel = $('#tx-filter-category');
  if (catSel) catSel.value = state.txCategory ? String(state.txCategory.id) : '';
  if (q) params.set('search', q);
  if (type) params.set('type', type);
  if (wallet) params.set('wallet_id', wallet);
  if (state.txCategory) params.set('category_id', state.txCategory.id);
  const chip = $('#tx-cat-chip');
  if (state.txCategory) {
    chip.classList.remove('hidden');
    chip.innerHTML = `Kategori: <strong>${esc(state.txCategory.name)}</strong> <button type="button" class="chip-x" id="tx-cat-clear">✕</button>`;
    $('#tx-cat-clear').addEventListener('click', () => { state.txCategory = null; loadTx(); });
  } else {
    chip.classList.add('hidden');
    chip.innerHTML = '';
  }
  // Chip dompet aktif + tombol hapus semua filter
  const wChip = $('#tx-wallet-chip');
  const wObj = state.wallets.find(w => String(w.id) === String(wallet));
  if (wObj) {
    wChip.classList.remove('hidden');
    $('#tx-wallet-label').textContent = wObj.name;
  } else {
    wChip.classList.add('hidden');
  }
  const anyFilter = !!(q || type || wallet || month || state.txCategory || dateFrom || dateTo);
  $('#tx-clear-filters').classList.toggle('hidden', !anyFilter);
  if (dateFrom || dateTo) {
    if (dateFrom) params.set('from', dateFrom);
    if (dateTo) params.set('to', dateTo);
  } else if (month) { params.set('from', month + '-01'); params.set('to', month + '-31'); }
  params.set('per_page', '100');
  if (isDesktop()) txWebLoading(true);
  const container = $('#tx-list');
  container.innerHTML = '<div class="card" aria-busy="true"><div class="skl-row"><span class="skl skl-ava"></span><span class="skl skl-line"></span><span class="skl skl-amt"></span></div><div class="skl-row"><span class="skl skl-ava"></span><span class="skl skl-line"></span><span class="skl skl-amt"></span></div><div class="skl-row"><span class="skl skl-ava"></span><span class="skl skl-line"></span><span class="skl skl-amt"></span></div><p class="muted small" style="margin:.4rem 0 0">Memuat transaksi…</p></div>';
  try {
    const page = await api('/transactions?' + params.toString());
    let items = page.data;
    const sort = $('#tx-sort').value;
    if (sort === 'oldest') items = [...items].reverse();
    if (sort === 'biggest') items = [...items].sort((a, b) => Number(b.amount) - Number(a.amount));
    if (sort === 'smallest') items = [...items].sort((a, b) => Number(a.amount) - Number(b.amount));
    $('#tx-count').textContent = items.length ? `· ${items.length} transaksi` : '';
    fillTxSummaryPanel(items);
    if (!items.length) {
      $('#tx-pager')?.classList.add('hidden');
      $('#tx-bulk')?.classList.add('hidden');
      if (isDesktop()) renderTxWeb([]);
      if (q) {
        container.innerHTML = `<div class="card empty"><div class="empty-ic"><span class="material-symbols-outlined">search_off</span></div><p><strong>Tidak ada yang cocok dengan '${esc(q)}'</strong></p><button class="link-btn" type="button" id="tx-empty-clear">Hapus pencarian</button></div>`;
        $('#tx-empty-clear').addEventListener('click', () => { $('#tx-search').value = ''; loadTx(); });
      } else if (anyFilter) {
        container.innerHTML = `<div class="card empty"><div class="empty-ic"><span class="material-symbols-outlined">filter_alt_off</span></div><p><strong>Belum ada transaksi</strong></p><p class="muted">Tidak ada transaksi yang cocok dengan filter saat ini.</p><div class="row-btns" style="justify-content:center"><button class="btn ghost" type="button" id="tx-empty-reset">Reset Filter</button><button class="btn primary" type="button" data-nav="tx-form">＋ Catat Sekarang</button></div></div>`;
        $('#tx-empty-reset').addEventListener('click', () => $('#tx-clear-filters')?.click());
      } else {
        container.innerHTML = '<div class="card empty"><div class="empty-ic"><span class="material-symbols-outlined">receipt_long</span></div><p><strong>Belum ada transaksi</strong></p><p class="muted">Coba ketik transaksi pertamamu di Catat Cepat pada Beranda.</p><button class="btn primary" data-nav="tx-form" style="max-width:260px;margin:0 auto">Catat sekarang</button></div>';
      }
      return;
    }
    if (isDesktop()) { state.txSelected = new Set(); renderTxTable(items, sort); renderTxWeb(items); return; }
    const flat = sort === 'biggest' || sort === 'smallest';
    if (flat) {
      container.innerHTML = '<div class="day-group">' + items.map(txItemHtml).join('') + '</div>';
      bindTxClicks(container);
    } else {
      renderTxGrouped(container, items, '');
    }
  } catch (err) {
    $('#tx-list').innerHTML = `<div class="card"><p class="error">${esc(err.message)}</p></div>`;
  }
}

/* Label hari ringkas untuk baris Beranda: "Hari ini" / "Kemarin" / "25 Nov". */
function dayLabel(iso) {
  const d = new Date(String(iso).slice(0, 10) + 'T00:00:00');
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((today - d) / 86400000);
  if (diff === 0) return 'Hari ini';
  if (diff === 1) return 'Kemarin';
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}

/* Label hari: "Hari ini · Jumat, 27 Nov" / "Kemarin · …" / tanggal penuh. */
function fmtDayLabel(iso) {
  const d = new Date(String(iso).slice(0, 10) + 'T00:00:00');
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((today - d) / 86400000);
  const base = d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short' });
  if (diff === 0) return 'Hari ini · ' + base;
  if (diff === 1) return 'Kemarin · ' + base;
  return d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short' });
}

/* Daftar transaksi dikelompokkan per hari dengan total harian (desain baru). */
function renderTxGrouped(container, items, emptyText) {
  if (!items.length) {
    container.innerHTML = `<p class="muted">${emptyText}</p>`;
    return;
  }
  const groups = new Map();
  items.forEach(t => {
    const d = String(t.date).slice(0, 10);
    if (!groups.has(d)) groups.set(d, []);
    groups.get(d).push(t);
  });
  container.innerHTML = [...groups.entries()].map(([d, rows]) => {
    const total = rows.reduce((a, t) => a + (t.type === 'income' ? Number(t.amount) : -Number(t.amount)), 0);
    return `<div class="day-group-head"><strong>${fmtDayLabel(d)}</strong><span class="${total >= 0 ? 'pos' : 'neg'}">${total >= 0 ? '+' : '−'}${fmtRp(Math.abs(total))}</span></div>
    <div class="day-group">${rows.map(txItemHtml).join('')}</div>`;
  }).join('');
  bindTxClicks(container);
}

$('#tx-wallet-clear')?.addEventListener('click', () => { $('#tx-filter-wallet').value = ''; loadTx(); });

/* ================= Baru dihapus (FR-TX-12) ================= */
$('#tx-trash-open')?.addEventListener('click', () => showApp('tx-trash'));
async function loadTxTrash() {
  const box = $('#trash-list');
  if (!box) return;
  box.innerHTML = '<p class="muted">Memuat…</p>';
  try {
    const page = await api('/transactions/trash');
    const items = page.data || [];
    if (!items.length) {
      box.innerHTML = '<div class="card empty"><div class="empty-ic"><span class="material-symbols-outlined">delete_sweep</span></div><p><strong>Tidak ada yang baru dihapus</strong></p><p class="muted">Transaksi yang Anda hapus dalam 30 hari terakhir akan muncul di sini dan bisa dipulihkan.</p></div>';
      return;
    }
    box.innerHTML = items.map(t => {
      const deletedLabel = t.deleted_at ? new Date(t.deleted_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
      return `<div class="tx-item trash-item">
        <div class="tx-ava ${t.type === 'income' ? 't-in' : 't-out'}"><span class="material-symbols-outlined">${CAT_ICONS[t.category ? t.category.name : ''] || 'label'}</span></div>
        <div class="tx-main"><div class="note">${esc(t.note || (t.category ? t.category.name : 'Transaksi'))}</div><div class="meta">${esc(t.wallet ? t.wallet.name : '')} · dihapus ${esc(deletedLabel)}</div></div>
        <div class="tx-amount ${t.type}">${t.type === 'income' ? '+' : '−'}${fmtRp(t.amount)}</div>
        <button class="btn ghost small-btn" type="button" data-restore-tx="${t.id}">Pulihkan</button>
      </div>`;
    }).join('');
    box.querySelectorAll('[data-restore-tx]').forEach(btn => btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await api('/transactions/' + btn.dataset.restoreTx + '/restore', { method: 'POST' });
        toast('Transaksi dipulihkan.');
        await loadWallets();
        loadTxTrash();
      } catch (err) { toast(err.message); btn.disabled = false; }
    }));
  } catch (err) {
    box.innerHTML = '<p class="muted">Gagal memuat daftar. ' + esc(err.message) + '</p>';
  }
}
$('#tx-clear-filters')?.addEventListener('click', () => {
  $('#tx-search').value = '';
  $('#tx-filter-type').value = '';
  $('#tx-filter-wallet').value = '';
  $('#tx-filter-month').value = '';
  const cf = $('#tx-filter-category'); if (cf) cf.value = '';
  const df = $('#tx-from'); if (df) df.value = '';
  const dt = $('#tx-to'); if (dt) dt.value = '';
  state.txCategory = null;
  loadTx();
});
let searchTimer;
$('#tx-more-toggle')?.addEventListener('click', () => $('.tx-filters')?.classList.toggle('filters-open'));
$('#tx-search').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(loadTx, 350); });
$('#tx-filter-type').addEventListener('change', loadTx);
$('#tx-filter-wallet').addEventListener('change', loadTx);
$('#tx-filter-month').addEventListener('change', loadTx);
$('#tx-sort').addEventListener('change', loadTx);
$('#tx-filter-category')?.addEventListener('change', (e) => {
  const id = Number(e.target.value) || null;
  const cat = id ? state.categories.find(c => c.id === id) : null;
  state.txCategory = cat ? { id: cat.id, name: cat.name } : null;
  state.txPage = 1;
  loadTx();
});
$('#tx-from')?.addEventListener('change', () => { state.txPage = 1; loadTx(); });
$('#tx-to')?.addEventListener('change', () => { state.txPage = 1; loadTx(); });

/* Panel Ringkasan Periode (desain web): total dari hasil yang terfilter. */
function fillTxSummaryPanel(items) {
  const panel = $('#tx-summary-panel');
  if (!panel) return;
  if (!items.length) { panel.classList.add('hidden'); return; }
  let tin = 0, tout = 0;
  const perCat = new Map();
  items.forEach(t => {
    if (t.transfer_group) return;
    if (t.type === 'income') tin += Number(t.amount);
    else {
      tout += Number(t.amount);
      const name = t.category ? t.category.name : 'Lainnya';
      perCat.set(name, (perCat.get(name) || 0) + Number(t.amount));
    }
  });
  const top = [...perCat.entries()].sort((a, b) => b[1] - a[1])[0];
  $('#tx-sum-in').textContent = '+' + fmtRp(tin);
  $('#tx-sum-out').textContent = '−' + fmtRp(tout);
  $('#tx-sum-net').textContent = (tin - tout >= 0 ? '+' : '−') + fmtRp(Math.abs(tin - tout));
  $('#tx-sum-topcat').textContent = top ? `${top[0]} ${fmtRp(top[1])}` : '—';
  panel.classList.remove('hidden');
}

/* ================= Form transaksi ================= */
function fillTxSelects() {
  const form = $('#form-tx');
  form.wallet_id.innerHTML = state.wallets.map(w => `<option value="${w.id}">Dompet: ${esc(w.name)}</option>`).join('');
  form.category_id.innerHTML = state.categories
    .filter(c => c.type === state.txType && !c.hidden)
    .map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  renderTxCatChips();
  const catFilter = $('#tx-filter-category');
  if (catFilter) {
    const prev = state.txCategory ? String(state.txCategory.id) : '';
    catFilter.innerHTML = '<option value="">Semua kategori</option>' +
      state.categories.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
    catFilter.value = prev;
  }
}

/* Chip kategori pada formulir (desain baru) — tersambung ke select tersembunyi. */
function renderTxCatChips() {
  const wrap = $('#tx-cats');
  if (!wrap) return;
  const form = $('#form-tx');
  const current = String(form.category_id.value || '');
  wrap.innerHTML = state.categories
    .filter(c => c.type === state.txType && !c.hidden)
    .map(c => `<button type="button" class="cat-chip stitch min-h-[36px] px-3 py-1 rounded-full font-label text-label-md inline-flex items-center gap-1.5 ${String(c.id) === current ? 'active bg-light-primary text-light-on-primary' : 'bg-light-surface-container text-light-on-surface'}" data-cat="${c.id}">${esc(c.name)}</button>`).join('');
  wrap.querySelectorAll('[data-cat]').forEach(chip =>
    chip.addEventListener('click', () => {
      form.category_id.value = chip.dataset.cat;
      renderTxCatChips();
    }));
}

$('#tx-parse-focus')?.addEventListener('click', () => $('#form-tx').amount.focus());
$('#tx-close')?.addEventListener('click', () => showApp(state.deskUnder || 'home'));

// Seret panel Catat untuk menutupnya, seperti sheet bawaan aplikasi
// lain (permintaan Sir 2 Des 2026). Panel MENGIKUTI JARI dua arah -
// turun dan naik lagi - selama diseret dari gagang, baris judul, atau
// rel tab (khusus seretan vertikal; seretan horizontal tetap milik
// penggeser tab). Saat dilepas panel hanya menutup bila sudah
// terseret jauh (> 60% tingginya), selain itu memantul balik.
(() => {
  const panel = document.getElementById('view-tx-form');
  if (!panel) return;
  const card = panel.querySelector(':scope > .card');
  const backdrop = document.getElementById('panel-backdrop');
  const handle = panel.querySelector('.sheet-handle');
  const headRow = document.getElementById('tx-close')?.closest('div');
  const segTrack = panel.querySelector('.seg-glass');
  if (!card) return;
  const zones = [
    { el: handle, viaSeg: false },
    { el: headRow, viaSeg: false },
    { el: segTrack, viaSeg: true },
    { el: card, form: true },
    { el: panel, self: true },
  ].filter(z => z.el);
  if (!zones.length) return;
  zones.forEach(z => { if (!z.self && !z.form) z.el.style.touchAction = 'none'; });
  let drag = null;
  let touchUntil = 0;
  const setY = (y) => {
    panel.style.transition = 'none';
    panel.style.transform = y ? 'translateY(' + y + 'px)' : '';
    if (backdrop && drag) backdrop.style.opacity = String(Math.max(0, 1 - y / (drag.sheetH * 1.3)));
  };
  const clearY = () => {
    panel.style.transition = ''; panel.style.transform = ''; panel.style.willChange = '';
    if (backdrop) backdrop.style.opacity = '';
  };
  const finish = () => {
    if (!drag) return;
    const dy = drag.pending ? 0 : drag.dy;
    const sheetH = drag.sheetH;
    if (drag.raf) cancelAnimationFrame(drag.raf);
    drag = null;
    if (dy > sheetH * 0.6) {
      panel.style.transition = 'transform .22s cubic-bezier(.3, 0, 1, 1)';
      panel.style.transform = 'translateY(105%)';
      setTimeout(() => { showApp(state.deskUnder || 'home'); clearY(); }, 215);
    } else {
      panel.style.transition = 'transform .24s cubic-bezier(.2, 0, 0, 1)';
      panel.style.transform = '';
      if (backdrop) backdrop.style.opacity = '';
      setTimeout(clearY, 250);
    }
  };
  const start = (x, y, id, zone, el, target) => {
    if (drag) return;
    if (!window.matchMedia('(max-width: 1023.98px)').matches) return;
    if (panel.classList.contains('hidden')) return;
    if (zone.self && target !== panel) return;
    if (zone.form) {
      const sc = panel.querySelector('#form-tx:not(.hidden), #form-transfer:not(.hidden)');
      if (sc && sc.scrollTop > 0) return;
    } else if (card.scrollTop > 0) return;
    // Kelas .enter membawa animasi fadeUp ber-fill "both" yang menahan
    // transform di "none" selamanya - panel tidak akan pernah bergerak
    // mengikuti jari selama kelas ini terpasang. Animasinya sudah lama
    // selesai saat pengguna menyeret, jadi aman dilepas di sini;
    // showApp memasangnya lagi saat panel dibuka kembali.
    panel.classList.remove('enter');
    panel.style.willChange = 'transform';
    drag = { id, startX: x, startY: y, dy: 0, sheetH: card.offsetHeight || 600, pending: !!(zone.viaSeg || zone.form), form: !!zone.form, el, raf: 0 };
  };
  const move = (x, y, ev) => {
    if (!drag) return;
    const dx = x - drag.startX;
    const dy = y - drag.startY;
    if (drag.form && drag.pending && dy > 2 && ev.cancelable) ev.preventDefault();
    if (drag.pending) {
      if (dy > 8 && dy > Math.abs(dx) * 1.2) drag.pending = false;
      else if (drag.form && dy < -8) { drag = null; return; }
      else if (Math.abs(dx) > 8) { drag = null; return; }
      else return;
    }
    if (dy > 4 && ev.cancelable) ev.preventDefault();
    drag.dy = Math.min(Math.max(0, dy), drag.sheetH);
    if (!drag.raf) drag.raf = requestAnimationFrame(() => { if (drag) { drag.raf = 0; setY(drag.dy); } });
    if (drag.el && drag.id !== 'touch' && ev.pointerId !== undefined) {
      try { drag.el.setPointerCapture(ev.pointerId); } catch (_) {}
    }
  };
  zones.forEach((z) => {
    const el = z.el;
    el.addEventListener('pointerdown', (e) => { if (Date.now() >= touchUntil) start(e.clientX, e.clientY, e.pointerId, z, el, e.target); });
    el.addEventListener('pointermove', (e) => { if (drag && drag.id === e.pointerId) move(e.clientX, e.clientY, e); });
    el.addEventListener('pointerup', (e) => { if (drag && drag.id === e.pointerId) finish(); });
    el.addEventListener('pointercancel', (e) => { if (drag && drag.id === e.pointerId) finish(); });
    // Jalur sentuh selalu mengambil alih: pada zona tanpa
    // touch-action none (isi kartu), peramban membatalkan jalur
    // pointer untuk menggulir, jadi seretan pointer yang baru lahir
    // (dy masih 0) diganti seretan sentuh di sini.
    el.addEventListener('touchstart', (e) => { touchUntil = Date.now() + 700; if (e.touches.length === 1) { if (drag && drag.id !== 'touch') { if (drag.raf) cancelAnimationFrame(drag.raf); drag = null; } start(e.touches[0].clientX, e.touches[0].clientY, 'touch', z, el, e.target); } }, { passive: true });
    el.addEventListener('touchmove', (e) => { if (drag && drag.id === 'touch') move(e.touches[0].clientX, e.touches[0].clientY, e); }, { passive: false });
    el.addEventListener('touchend', () => { if (drag && drag.id === 'touch') finish(); });
    el.addEventListener('touchcancel', () => { if (drag && drag.id === 'touch') finish(); });
  });
})();

// Kunci gulir halaman belakang selama panel Catat yang melayang
// terbuka - tanpa ini halaman di belakang ikut bergeser saat pengguna
// menyeret area kosong panel (permintaan Sir). Halaman detail dompet
// dan detail target TIDAK ikut dikunci: keduanya halaman biasa yang
// isinya harus bisa digulir (kunci lama membekukan keduanya - bug
// yang ditemukan Sir 2 Des 2026).
(() => {
  const ids = ['view-tx-form'];
  const sync = () => {
    const open = ids.some(id => { const el = document.getElementById(id); return el && !el.classList.contains('hidden'); });
    document.body.classList.toggle('panel-open', open);
  };
  const obs = new MutationObserver(sync);
  ids.forEach(id => { const el = document.getElementById(id); if (el) obs.observe(el, { attributes: true, attributeFilter: ['class'] }); });
  sync();
})();

// Tombol tambah di kepala halaman (Dompet & Transaksi) hanya muncul
// saat tombol tambah utama di dasar halaman sedang tidak terlihat;
// selama tombol dasar terlihat, tombol atas disembunyikan
// (permintaan Sir 2 Des 2026).
(() => {
  const pairs = [
    ['btn-wallet-add-bottom', 'btn-wallet-add'],
    ['btn-catat-bottom', 'btn-catat-head'],
    ['goal-add-btn', 'btn-goal-add-head'],
    ['rec-add-btn', 'btn-rec-add-head'],
    ['cat-add-btn', 'btn-cat-add-head'],
  ];
  const headOf = new Map();
  const io = new IntersectionObserver((entries) => {
    entries.forEach(en => {
      const head = headOf.get(en.target);
      if (head) head.classList.toggle('head-add-hidden', en.isIntersecting);
    });
  }, { threshold: 0.05 });
  pairs.forEach(([bottomId, headId]) => {
    const bottom = document.getElementById(bottomId);
    const head = document.getElementById(headId);
    if (bottom && head) { headOf.set(bottom, head); io.observe(bottom); }
  });
})();
function setTxType(type) {
  // Segmen "Pindah" (Fase 2): mode di dalam panel Catat yang sama di
  // HP dan web — isian berganti di tempat, tanpa keluar panel.
  if (type === 'transfer') {
    if (state.view !== 'tx-form') { state.txWalletFrom = null; showApp('tx-form'); }
    activateTransfer();
    return;
  }
  state.txType = type;
  $$('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.type === type));
  const tfIn = document.querySelector('#view-tx-form #form-transfer');
  if (tfIn && !tfIn.classList.contains('hidden')) {
    tfIn.classList.add('hidden');
    $('#form-tx').classList.remove('hidden');
    $('#tx-form-title').textContent = state.editingTx ? 'Ubah Transaksi' : 'Catat Transaksi';
    $('#view-tx-form').classList.remove('tf-active');
  }
  fillTxSelects();
  placeSegBubbles();
}
$$('.seg-btn').forEach(b => b.addEventListener('click', () => setTxType(b.dataset.type)));

function resetTxForm() {
  const form = $('#form-tx');
  form.reset();
  form.id.value = '';
  state.txRef = newClientRef(); // niat mencatat baru = kunci idempotensi baru
  state.catatRef = newClientRef();
  state.catatDraft = null;
  state.inboxDraftId = null;
  form.date.value = new Date().toISOString().slice(0, 10);
  $('#tx-form-title').textContent = 'Catat Transaksi';
  $('#tx-delete').classList.add('hidden');
  $('#tx-parse-banner')?.classList.add('hidden');
  const ctw = $('#catat-text-wrap'); if (ctw) ctw.classList.remove('hidden');
  const ct = $('#catat-text'); if (ct) ct.value = '';
  const ctw2 = $('#catat-text-web'); if (ctw2) ctw2.value = '';
  const ctwWrap = $('#catat-text-web-wrap'); if (ctwWrap) ctwWrap.classList.remove('hidden');
  $('#tx-save-more')?.classList.remove('hidden');
  $('#tx-save-more-web')?.classList.remove('hidden');
  $('#view-tx-form').classList.remove('tf-active');
  formError(form, '');
  setTxType('expense');
  fillTxFormHead();
}

/* Kepala panel Catat: chip "Sering dicatat" (Fase 2) — 5 pola
   tersering pengguna (pasangan kategori+catatan dari 200 transaksi
   terakhir, dihitung di loadFrequentPatterns). Ketuk chip mengisi
   kolom panel langsung, tanpa memanggil parser. */
async function fillTxFormHead() {
  const freqWrap = $('#txform-freq-chips');
  if (!freqWrap) return;
  const patterns = state.freqPatterns || [];
  freqWrap.innerHTML = patterns.length
    ? patterns.map((p, i) => `<button type="button" class="chip-btn" data-freqpat="${i}">${esc(p.note)} · ${fmtRp(p.amount)}</button>`).join('')
    : '<span class="muted small">belum ada pola</span>';
  freqWrap.querySelectorAll('[data-freqpat]').forEach(chip => chip.addEventListener('click', () => {
    const p = (state.freqPatterns || [])[Number(chip.dataset.freqpat)];
    if (!p) return;
    setTxType(p.type);
    const form = $('#form-tx');
    form.amount.value = fmtMoneyInput(p.amount);
    if (p.wallet_id) form.wallet_id.value = p.wallet_id;
    if (p.category_id) form.category_id.value = p.category_id;
    form.note.value = p.note;
    renderTxCatChips();
    paintTxFormWeb();
    form.amount.focus();
  }));
}

/* Pola tersering dari riwayat: pasangan (kategori, catatan) dari 200
   transaksi terakhir. Endpoint daftar mengabaikan per_page, jadi
   halaman dilooping (maks 10 halaman × 20). */
async function loadFrequentPatterns() {
  try {
    const all = [];
    for (let page = 1; page <= 10 && all.length < 200; page++) {
      const res = await api('/transactions?page=' + page);
      all.push(...(res.data || []));
      if (!res.data || !res.data.length || page >= (res.last_page || 1)) break;
    }
    const map = new Map();
    for (const t of all) {
      if (!t.note || !t.amount || t.kind !== 'normal' || t.transfer_group || t.debt_id) continue;
      const key = t.category_id + '|' + t.note.trim().toLowerCase();
      const cur = map.get(key);
      if (cur) cur.count++;
      else map.set(key, { count: 1, note: t.note.trim(), category_id: t.category_id, type: t.type, amount: Number(t.amount), wallet_id: t.wallet_id });
    }
    state.freqPatterns = [...map.values()].sort((a, b) => b.count - a.count).slice(0, 5);
    state.frequentTexts = state.freqPatterns.map(p => p.note);
    fillFrequentChips(all);
    fillTxFormHead();
  } catch { /* pola gagal dimuat: chip tetap kosong */ }
}

async function openTxForEdit(id) {
  try {
    const t = await api('/transactions/' + id);
    state.editingTx = t;
    showApp('tx-form');
    const form = $('#form-tx');
    setTxType(t.type);
    form.id.value = t.id;
    form.amount.value = fmtMoneyInput(t.amount);
    form.wallet_id.value = t.wallet_id;
    form.category_id.value = t.category_id;
    form.date.value = t.date.slice(0, 10);
    form.note.value = t.note || '';
    renderTxCatChips();
    $('#tx-parse-banner')?.classList.add('hidden');
    $('#tx-form-title').textContent = 'Ubah Transaksi';
    $('#tx-delete').classList.remove('hidden');
    // Mode ubah: kolom teks bebas & Simpan & tambah lagi tidak berlaku.
    $('#catat-text-wrap')?.classList.add('hidden');
    $('#catat-text-web-wrap')?.classList.add('hidden');
    $('#tx-save-more')?.classList.add('hidden');
    $('#tx-save-more-web')?.classList.add('hidden');
  } catch (err) { toast(err.message); }
}

// UX (audit E1): transaksi tidak boleh bertanggal masa depan (berbeda
// dengan Berulang/Target yang tenggatnya memang di masa depan).
(() => {
  const today = new Date().toLocaleDateString('en-CA');
  document.querySelectorAll('#form-tx [name="date"], .txform-web input[type="date"]').forEach((i) => { i.max = today; });
})();

$('#form-tx').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  formError(form, '');
  const payload = {
    wallet_id: Number(form.wallet_id.value),
    category_id: Number(form.category_id.value),
    type: state.txType,
    amount: parseMoney(form.amount.value),
    date: form.date.value,
    note: form.note.value || null,
  };
  if (!payload.amount) { formError(form, 'Nominal harus lebih dari 0.'); return; }
  if (!form.id.value) payload.client_ref = state.txRef || (state.txRef = newClientRef());
  const saveMore = !!state.txSaveMore && !form.id.value;
  state.txSaveMore = false;
  setBusy(form, true, 'Menyimpan…');
  try {
    let savedTx = null;
    if (form.id.value) await api('/transactions/' + form.id.value, { method: 'PUT', body: payload });
    else savedTx = await api('/transactions', { method: 'POST', body: payload });
    state.txRef = null;
    state.editingTx = null;
    // Simpan dari [Ubah] pada draf offline Perlu dicek: tandai selesai.
    if (state.inboxDraftId && savedTx) {
      const draftId = state.inboxDraftId;
      state.inboxDraftId = null;
      api('/inbox/' + draftId + '/resolve', { method: 'POST', body: { action: 'save', overrides: { transaction_id: savedTx.id } } })
        .then(() => loadInbox()).catch(() => {});
    }
    await loadWallets();
    if (saveMore) {
      resetTxForm();
      toast('Tersimpan. Silakan catat berikutnya.');
      $('#catat-text')?.focus();
      return;
    }
    showApp('home');
    toast('Transaksi tersimpan.');
  } catch (err) { formError(form, err.message); }
  finally { setBusy(form, false); }
});

$('#tx-save-more')?.addEventListener('click', () => {
  state.txSaveMore = true;
  $('#form-tx').requestSubmit();
});

/* ============ Panel Catat tunggal: teks bebas mengisi kolom (Fase 2) ============
   Mengetik di kolom teks menguraikan SECARA LANGSUNG (debounce) dan
   hasilnya mengisi Nominal/Kategori/Dompet/Catatan di panel yang sama.
   Enter: keyakinan ≥ 0,8 → langsung tersimpan + toast [Ubah][Urungkan];
   di bawah itu kolom tetap terisi dan pengguna menekan Simpan. */
let catatParseTimer = null;

function applyDraftToPanel(draft) {
  state.catatDraft = draft;
  if (state.txType !== 'transfer') setTxType(draft.type);
  const form = $('#form-tx');
  form.amount.value = fmtMoneyInput(draft.amount);
  if (draft.wallet_id) form.wallet_id.value = draft.wallet_id;
  if (draft.category_id) { form.category_id.value = draft.category_id; txWebCat = draft.category_id; }
  if (draft.date) form.date.value = String(draft.date).slice(0, 10);
  form.note.value = draft.text || '';
  renderTxCatChips();
  const banner = $('#tx-parse-banner');
  if (banner) {
    $('#tx-parse-text').textContent = `${draft.text || ''} → ${draft.type === 'income' ? 'Masuk' : 'Keluar'} · ${fmtRp(draft.amount)}`;
    banner.classList.remove('hidden');
  }
  paintTxFormWeb();
}

function scheduleCatatParse(text) {
  clearTimeout(catatParseTimer);
  const t = (text || '').trim();
  if (!t) { state.catatDraft = null; return; }
  catatParseTimer = setTimeout(async () => {
    try {
      const draft = await api('/transactions/parse', { method: 'POST', body: { text: t } });
      const cur = ($('#catat-text')?.value || '').trim() || ($('#catat-text-web')?.value || '').trim();
      if (cur !== t || state.view !== 'tx-form' || state.editingTx) return; // hasil basi
      applyDraftToPanel(draft);
    } catch { /* urai gagal: kolom dibiarkan apa adanya */ }
  }, 300);
}

function onCatatTextInput(src) {
  const other = src.id === 'catat-text' ? $('#catat-text-web') : $('#catat-text');
  if (other && other.value !== src.value) other.value = src.value;
  scheduleCatatParse(src.value);
}

async function catatEnter() {
  const text = (($('#catat-text')?.value || '') || ($('#catat-text-web')?.value || '')).trim();
  if (!text || state.editingTx) return;
  if (!navigator.onLine) {
    queueOfflineText(text);
    toast('Offline — catatan masuk antrean, dikirim saat online.');
    showApp('home');
    return;
  }
  let draft = state.catatDraft;
  if (!draft || (draft.text || '').trim() !== text) {
    try { draft = await api('/transactions/parse', { method: 'POST', body: { text } }); }
    catch (err) { toast(err.message); return; }
    applyDraftToPanel(draft);
  }
  if (Number(draft.confidence) >= 0.8 && draft.amount) {
    try {
      const ref = state.catatRef || (state.catatRef = newClientRef());
      const tx = await api('/transactions/quick', { method: 'POST', body: { text, client_ref: ref } });
      state.catatRef = null;
      await loadWallets();
      if (state.inboxDraftId) {
        const draftId = state.inboxDraftId;
        state.inboxDraftId = null;
        api('/inbox/' + draftId + '/resolve', { method: 'POST', body: { action: 'save', overrides: { transaction_id: tx.id } } })
          .then(() => loadInbox()).catch(() => {});
      }
      showApp('home');
      toastActions('Tersimpan: ' + text, [
        { label: 'Ubah', fn: () => openTxForEdit(tx.id) },
        { label: 'Urungkan', fn: async () => {
          try {
            await api('/transactions/' + tx.id, { method: 'DELETE' });
            await loadWallets();
            toast('Dibatalkan.');
          } catch (err) { toast(err.message); }
        } },
      ]);
    } catch (err) { toast(err.message); }
    return;
  }
  // Ragu: kolom sudah terisi dari uraian — arahkan ke nominal agar
  // pengguna memeriksa lalu menekan Simpan.
  toast('Periksa dulu kolomnya, lalu tekan Simpan.');
  $('#form-tx').amount.focus();
}

/* Buka panel Catat (dipakai kolom Beranda, chip contoh, Ctrl K, dan
   aksi [Ubah] pada draf offline Perlu dicek). */
function openCatatPanel(text = '') {
  state.editingTx = null;
  showApp('tx-form');
  if (text) {
    const a = $('#catat-text'); if (a) a.value = text;
    const b = $('#catat-text-web'); if (b) b.value = text;
    scheduleCatatParse(text);
  }
  setTimeout(() => {
    const target = isDesktop() ? $('#catat-text-web') : $('#catat-text');
    // preventScroll: fokus tidak menggeser modal web dari posisi
    // tengahnya (kepala modal tetap terlihat di viewport pendek).
    (target || $('#catat-text'))?.focus({ preventScroll: true });
  }, 80);
}

$('#catat-text')?.addEventListener('input', (e) => onCatatTextInput(e.target));
$('#catat-text')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); catatEnter(); } });

$('#tx-delete').addEventListener('click', async () => {
  const form = $('#form-tx');
  if (!form.id.value) return;
  // Hapus tanpa modal (FR-TX-04): langsung + toast Urungkan.
  const deletedId = form.id.value;
  try {
    await api('/transactions/' + deletedId, { method: 'DELETE' });
    state.editingTx = null;
    await loadWallets();
    showApp('tx');
    toastAction('Transaksi dihapus.', 'Urungkan', async () => {
      try {
        await api('/transactions/' + deletedId + '/restore', { method: 'POST' });
        await loadWallets();
        loadTx();
        toast('Transaksi dikembalikan.');
      } catch (err) { toast(err.message); }
    });
  } catch (err) { formError(form, err.message); }
});

/* ================= Dompet ================= */
async function fillWalletMonths() {
  const month = monthNow();
  const from = state.periode ? state.periode.dari : month + '-01';
  const to = state.periode ? state.periode.sampai : month + '-31';
  for (const w of state.wallets) {
    try {
      const page = await api(`/transactions?wallet_id=${w.id}&from=${from}&to=${to}&per_page=200`);
      let masuk = 0, keluar = 0;
      page.data.forEach(t => { if (t.type === 'income') masuk += Number(t.amount); else keluar += Number(t.amount); });
      $$(`[data-wmonth="${w.id}"]`).forEach(el =>
        el.textContent = `Masuk ${fmtRp(masuk)} · Keluar ${fmtRp(keluar)} bulan ini`);
    } catch { /* rincian gagal: biarkan teks awal */ }
  }
}

function renderWallets() {
  const total = state.wallets.reduce((a, w) => a + Number(w.balance || 0), 0);
  $('#wallets-total').textContent = fmtRp(total);
  const availEl = $('#wallets-available');
  if (availEl) {
    const dana = Number(state.danaTarget) || 0;
    if (dana > 0) {
      availEl.textContent = `Saldo tersedia ${fmtRp(total - dana)} — setelah menyisihkan dana target ${fmtRp(dana)}`;
      availEl.classList.remove('hidden');
    } else {
      availEl.classList.add('hidden');
    }
  }
  $('#wallets-count-note').textContent = state.wallets.length
    ? `${state.wallets.length} dompet · dicatat manual` : 'Belum ada dompet';
  // Bilah komposisi saldo (desain web Stage 15)
  const compo = $('#wallet-compo');
  if (compo) {
    const colors = ['#0F5D4E', '#34A853', '#7ED3A7', '#0B2420', '#A9E8C6', '#94A3B8'];
    // Pangsa dihitung dari saldo positif saja — saldo negatif tidak ikut
    // menggelembungkan pangsa dompet lain melewati 100%.
    const positives = state.wallets.map(w => Math.max(0, Number(w.balance || 0)));
    const base = positives.reduce((a, b) => a + b, 0) || 1;
    compo.innerHTML = state.wallets.map((w, i) =>
      `<i style="width:${positives[i] / base * 100}%;background:${colors[i % colors.length]}" title="${esc(w.name)}"></i>`).join('');
    $('#wallet-compo-legend').textContent = total > 0
      ? state.wallets.map((w, i) => `${w.name} ${Math.round(positives[i] / base * 100)}%`).join(' · ')
      : '';
  }
  const list = $('#wallet-list');
  if (!state.wallets.length) {
    list.innerHTML = '<div class="card empty"><div class="empty-ic"><span class="material-symbols-outlined">account_balance_wallet</span></div><p><strong>Belum ada dompet</strong></p><p class="muted">Tambahkan dompet tunai, e-wallet, atau rekening bank supaya saldomu gampang dipantau.</p><button class="btn primary" type="button" id="wallets-first" style="max-width:280px;margin:0 auto">+ Buat dompet pertama</button></div>';
    $('#wallets-first').addEventListener('click', () => openWalletSheet(null));
    renderArchivedWallets();
    return;
  }
  list.innerHTML = state.wallets.map(isDesktop() ? walletMiniHtml : walletCardHtml).join('');
  list.querySelectorAll('[data-wdetail]').forEach(el =>
    el.addEventListener('click', () => openWalletDetail(Number(el.dataset.wdetail))));
  fillWalletMonths();
  renderArchivedWallets();
  if (isDesktop()) renderWalletsWeb();
}

/* Bagian "Diarsipkan" (FR-WALLET-06): dompet terarsip dengan
   saldonya sendiri, di luar total. Ketuk untuk membuka rincian dan
   mengeluarkannya dari arsip. */
function renderArchivedWallets() {
  const box = $('#wallet-archived');
  if (!box) return;
  const items = state.archivedWallets || [];
  if (!items.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<h3 class="archived-head">Diarsipkan</h3>` + items.map(w => `
    <button class="wallet-mini archived" data-wdetail="${w.id}" type="button">
      <span class="wm-ic material-symbols-outlined">archive</span>
      <span class="wm-meta"><strong>${esc(w.name)}</strong><span>${esc(walletTypeLabel(w.type))} · terarsip</span></span>
      <span class="wm-right"><strong>${fmtRp(w.balance)}</strong></span>
      <span class="wm-chev">›</span>
    </button>`).join('');
  box.querySelectorAll('[data-wdetail]').forEach(el =>
    el.addEventListener('click', () => openWalletDetail(Number(el.dataset.wdetail))));
}

/* Sheet tambah/ubah dompet */
/* Chip tipe dompet pada sheet (desain) — tersambung ke select tersembunyi. */
function syncWalletTypeChips() {
  const form = $('#form-wallet');
  $$('#wallet-type-chips [data-wtype]').forEach(chip =>
    chip.classList.toggle('active', chip.dataset.wtype === form.type.value));
}
$$('#wallet-type-chips [data-wtype]').forEach(chip => chip.addEventListener('click', () => {
  $('#form-wallet').type.value = chip.dataset.wtype;
  syncWalletTypeChips();
}));

function openWalletSheet(wallet) {
  const form = $('#form-wallet');
  form.reset();
  formError(form, '');
  $('#wallet-name-error')?.classList.add('hidden');
  if (wallet) {
    form.id.value = wallet.id;
    form.name.value = wallet.name;
    form.type.value = wallet.type;
    form.initial_balance.value = fmtMoneyInput(wallet.initial_balance);
    $('#wallet-form-title').textContent = 'Ubah Dompet';
    $('#wallet-delete').classList.remove('hidden');
    state.editingWallet = wallet;
  } else {
    form.id.value = '';
    form.initial_balance.value = 0;
    $('#wallet-form-title').textContent = 'Tambah Dompet';
    $('#wallet-delete').classList.add('hidden');
    state.editingWallet = null;
  }
  syncWalletTypeChips();
  $('#wallet-sheet').classList.remove('hidden');
}
function closeWalletSheet() { $('#wallet-sheet').classList.add('hidden'); }

$('#btn-wallet-add')?.addEventListener('click', () => openWalletSheet(null));
$('#btn-wallet-add-bottom')?.addEventListener('click', () => openWalletSheet(null));

$('#form-wallet').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  formError(form, '');
  if (!form.name.value.trim()) {
    formError(form, 'Nama dompet wajib diisi.');
    $('#wallet-name-error')?.classList.remove('hidden');
    form.name.focus();
    return;
  }
  $('#wallet-name-error')?.classList.add('hidden');
  const payload = { name: form.name.value, type: form.type.value, initial_balance: parseMoney(form.initial_balance.value) };
  setBusy(form, true, 'Menyimpan…');
  try {
    if (form.id.value) await api('/wallets/' + form.id.value, { method: 'PUT', body: payload });
    else await api('/wallets', { method: 'POST', body: payload });
    closeWalletSheet();
    state.editingWallet = null;
    await loadWallets();
    renderWallets();
    if (state.walletDetailId) fillWalletDetail();
    toast('Dompet tersimpan.');
  } catch (err) { formError(form, err.message); }
  finally { setBusy(form, false); }
});

$('#wallet-delete').addEventListener('click', async () => {
  const form = $('#form-wallet');
  if (!form.id.value) return;
  // Hapus tanpa modal (FR-TX-04): langsung + toast Urungkan.
  const deletedId = form.id.value;
  try {
    await api('/wallets/' + deletedId, { method: 'DELETE' });
    closeWalletSheet();
    state.editingWallet = null;
    await loadWallets();
    renderWallets();
    toastAction('Dompet dihapus.', 'Urungkan', async () => {
      try {
        await api('/wallets/' + deletedId + '/restore', { method: 'POST' });
        await loadWallets();
        renderWallets();
        toast('Dompet dikembalikan.');
      } catch (err) { toast(err.message); }
    });
  } catch (err) { formError(form, err.message); }
});

/* ================= Detail dompet ================= */
function openWalletDetail(id) {
  state.walletDetailId = id;
  showApp('wallet-detail');
  fillWalletDetail();
}

/* Dompet yang sedang dibuka bisa aktif atau terarsip. */
function detailWallet() {
  return state.wallets.find(x => x.id === state.walletDetailId)
    || (state.archivedWallets || []).find(x => x.id === state.walletDetailId)
    || null;
}

async function fillWalletDetail() {
  const w = detailWallet();
  if (!w) { showApp('wallets'); return; }
  $('#wd-name').textContent = w.name;
  $('#wd-hero-name').textContent = w.name;
  $('#wd-hero-type').textContent = WALLET_TYPE_SHORT[w.type] || walletTypeLabel(w.type);
  const wdIcon = $('#wd-hero-icon'); if (wdIcon) wdIcon.textContent = walletIcon(w.type);
  $('#wd-balance').textContent = fmtRp(w.balance);
  $('#wd-initial').textContent = fmtRp(w.initial_balance);
  const archBtn = $('#wd-archive');
  if (archBtn) archBtn.textContent = w.archived_at ? 'Keluarkan dari arsip' : 'Arsipkan dompet';
  $('#wd-archived-note')?.classList.toggle('hidden', !w.archived_at);
  $('#wd-transfer')?.classList.toggle('hidden', !!w.archived_at);
  const month = monthNow();
  try {
    const page = await api(`/transactions?wallet_id=${w.id}&from=${month}-01&to=${month}-31&per_page=200`);
    let masuk = 0, keluar = 0;
    page.data.forEach(t => { if (t.type === 'income') masuk += Number(t.amount); else keluar += Number(t.amount); });
    $('#wd-in').textContent = '+' + fmtRp(masuk);
    $('#wd-out').textContent = '−' + fmtRp(keluar);
  } catch { /* biarkan */ }
  try {
    if (menuBaru()) {
      // Struktur baru: riwayat dompet tanpa batas halaman.
      const all = await fetchAllTxPages(new URLSearchParams({ wallet_id: String(w.id) }));
      renderTxGrouped($('#wd-history'), all, 'Belum ada riwayat di dompet ini.');
    } else {
      const page = await api(`/transactions?wallet_id=${w.id}&per_page=50`);
      renderTxGrouped($('#wd-history'), page.data, 'Belum ada riwayat di dompet ini.');
    }
  } catch { /* abaikan */ }
}

$('#wd-edit')?.addEventListener('click', () => {
  const w = detailWallet();
  if (w) openWalletSheet(w);
});
$('#wd-transfer')?.addEventListener('click', () => openTransfer(state.walletDetailId));

/* Arsipkan / keluarkan dari arsip (FR-WALLET-06). */
async function toggleArchiveWallet(w) {
  if (w.archived_at) {
    await api(`/wallets/${w.id}/unarchive`, { method: 'POST' });
    toast('Dompet dikeluarkan dari arsip.');
  } else {
    if (Number(w.balance) !== 0) {
      const goAdjust = await confirmDialog('Saldo dompet belum nol', `"${w.name}" masih berisi ${fmtRp(w.balance)}. Dompet hanya bisa diarsipkan bila saldonya Rp0 — pindahkan saldonya lewat Pindah Saldo, atau nolkan lewat Sesuaikan saldo.`, 'Sesuaikan saldo', false);
      if (goAdjust) openAdjustSheet();
      return false;
    }
    if (!await confirmDialog('Arsipkan dompet?', `"${w.name}" akan hilang dari daftar utama dan pilihan dompet, dan saldonya tidak ikut total. Riwayat transaksinya tetap tersimpan dan dompet bisa dikeluarkan dari arsip kapan saja.`)) return false;
    await api(`/wallets/${w.id}/archive`, { method: 'POST' });
    toast('Dompet diarsipkan.');
  }
  await loadWallets();
  return true;
}
$('#wd-archive')?.addEventListener('click', async () => {
  const w = detailWallet();
  if (!w) return;
  try {
    if (await toggleArchiveWallet(w)) { fillWalletDetail(); renderWallets(); }
  } catch (err) { toast(err.message); }
});

/* Sesuaikan saldo (FR-WALLET-05): samakan saldo aplikasi dengan
   saldo asli lewat transaksi penanda "Penyesuaian saldo". */
function openAdjustSheet() {
  const w = detailWallet();
  if (!w) return;
  $('#adjust-title').textContent = 'Sesuaikan saldo — ' + w.name;
  $('#adjust-current').textContent = 'Saldo tercatat saat ini: ' + fmtRp(w.balance);
  const form = $('#form-adjust');
  form.reset();
  formError(form, '');
  const input = form.balance;
  input.value = fmtMoneyInput(w.balance);
  const paintDiff = () => {
    const target = parseMoney(input.value || '0');
    const diff = target - Number(w.balance || 0);
    $('#adjust-diff').textContent = 'Selisih: ' + (diff > 0 ? '+' : diff < 0 ? '−' : '') + fmtRp(Math.abs(diff))
      + (diff === 0 ? ' (saldo sudah sesuai)' : '');
  };
  input.oninput = paintDiff;
  paintDiff();
  moneyify(input);
  $('#adjust-overlay').classList.remove('hidden');
}
$('#wd-adjust')?.addEventListener('click', openAdjustSheet);
$('#adjust-close')?.addEventListener('click', () => $('#adjust-overlay').classList.add('hidden'));
$('#adjust-overlay')?.addEventListener('click', (e) => { if (e.target.id === 'adjust-overlay') e.target.classList.add('hidden'); });
$('#form-adjust')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const w = detailWallet();
  if (!w) return;
  const form = e.target;
  const target = parseMoney(form.balance.value || '0');
  try {
    const res = await api(`/wallets/${w.id}/adjust`, { method: 'POST', body: { balance: target } });
    $('#adjust-overlay').classList.add('hidden');
    await loadWallets();
    fillWalletDetail();
    renderWallets();
    toast('Saldo disesuaikan: selisih ' + (res.selisih > 0 ? '+' : '−') + fmtRp(Math.abs(res.selisih)) + ' tercatat sebagai Penyesuaian saldo.');
  } catch (err) { formError(form, err.message); }
});
/* ================= Pindah saldo ================= */
function inPanelTransfer() { return !!document.querySelector('#view-tx-form #form-transfer'); }
function fillTransferForm(fromId) {
  const opts = (sel) => state.wallets.map(w =>
    `<option value="${w.id}" ${w.id === sel ? 'selected' : ''}>${esc(w.name)} (${fmtRp(w.balance)})</option>`).join('');
  const from = fromId || state.wallets[0].id;
  const to = (state.wallets.find(w => w.id !== from) || {}).id;
  $('#tr-from').innerHTML = opts(from);
  $('#tr-to').innerHTML = opts(to);
  const form = $('#form-transfer');
  form.reset();
  $('#tr-from').value = from;
  $('#tr-to').value = to;
  formError(form, '');
  syncTransferIcons();
}
/* Mode Pindah di dalam panel Catat (HP & web, Fase 2): hanya isian
   yang berganti; kelas tf-active membuat kartu klasik tampil di web. */
function activateTransfer(fromId) {
  if (state.wallets.length < 2) { toast('Butuh minimal 2 dompet untuk pindah saldo.'); return; }
  state.txType = 'transfer';
  $$('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.type === 'transfer'));
  fillTransferForm(fromId);
  $('#form-tx').classList.add('hidden');
  $('#form-transfer').classList.remove('hidden');
  $('#tx-form-title').textContent = 'Pindah Saldo';
  $('#view-tx-form').classList.add('tf-active');
  placeSegBubbles();
}
function openTransfer(fromId) {
  if (state.wallets.length < 2) { toast('Butuh minimal 2 dompet untuk pindah saldo.'); return; }
  if (state.view !== 'tx-form') showApp('tx-form');
  activateTransfer(fromId);
}
function closeTransfer() { $('#transfer-sheet').classList.add('hidden'); }
function closeTransferFlow() {
  showApp(state.deskUnder || 'home');
}
$$('[data-trseg]').forEach(btn => btn.addEventListener('click', () => {
  const t = btn.dataset.trseg;
  if (t === 'transfer') return;
  closeTransfer();
  showApp('tx-form');
  setTxType(t);
}));

function syncTransferIcons() {
  const f = state.wallets.find(w => String(w.id) === String($('#tr-from')?.value));
  const t = state.wallets.find(w => String(w.id) === String($('#tr-to')?.value));
  if (f) $('#tr-from-ic').textContent = walletIcon(f.type);
  if (t) $('#tr-to-ic').textContent = walletIcon(t.type);
}
$('#tr-from')?.addEventListener('change', syncTransferIcons);
$('#tr-to')?.addEventListener('change', syncTransferIcons);
$('#tr-swap')?.addEventListener('click', () => {
  const a = $('#tr-from').value;
  $('#tr-from').value = $('#tr-to').value;
  $('#tr-to').value = a;
  syncTransferIcons();
});

$('#form-transfer')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  formError(form, '');
  const payload = {
    from_wallet_id: Number(form.from_wallet_id.value),
    to_wallet_id: Number(form.to_wallet_id.value),
    amount: parseMoney(form.amount.value),
    note: form.note.value || null,
  };
  const fee = parseMoney(form.fee?.value || '');
  if (fee > 0) payload.fee = fee;
  if (!payload.amount || payload.amount < 1) { formError(form, 'Nominal harus lebih dari 0.'); return; }
  if (payload.from_wallet_id === payload.to_wallet_id) { formError(form, 'Dompet asal dan tujuan harus berbeda.'); return; }
  const toName = (state.wallets.find(w => w.id === payload.to_wallet_id) || {}).name || 'dompet tujuan';
  setBusy(form, true, 'Memindahkan…');
  try {
    const res = await api('/transfers', { method: 'POST', body: payload });
    closeTransferFlow();
    await loadWallets();
    renderWallets();
    if (state.walletDetailId) fillWalletDetail();
    const ids = (res.transactions || []).map(t => t.id);
    toastAction(`${fmtRp(payload.amount)} dipindahkan ke ${toName}` + (payload.fee ? ` · biaya admin ${fmtRp(payload.fee)} tercatat sebagai pengeluaran` : ''), 'Urungkan', async () => {
      try {
        for (const id of ids) await api('/transactions/' + id, { method: 'DELETE' });
        await loadWallets();
        renderWallets();
        if (state.walletDetailId) fillWalletDetail();
        toast('Pindahan dibatalkan.');
      } catch (err) { toast(err.message); }
    });
  } catch (err) { formError(form, err.message); }
  finally { setBusy(form, false); }
});

/* Penutup sheet generik: tombol ✕ / Batal dan ketuk latar */
$$('[data-close-sheet]').forEach(btn => btn.addEventListener('click', () => {
  document.getElementById(btn.dataset.closeSheet)?.classList.add('hidden');
}));
['wallet-sheet', 'goal-deposit-card', 'transfer-sheet'].forEach(id => {
  const el = document.getElementById(id);
  el?.addEventListener('click', (e) => { if (e.target === el) el.classList.add('hidden'); });
});

/* Geser ke bawah untuk menutup sheet (Dompet, Setor, Avatar, Semua
   Fitur) - perilaku yang sama seperti panel Catat: sheet mengikuti
   jari dua arah, latar memudar mengikuti jauhnya seretan, menutup
   hanya bila dilepas sesudah terseret lebih dari 60% tingginya.
   Hanya di HP, hanya saat isi sheet sedang di paling atas, dan tidak
   pernah mulai dari isian formulir. Animasi sheetUp dimatikan saat
   seretan mulai (fill both-nya menahan transform, pelajaran v63). */
(() => {
  const IDS = ['wallet-sheet', 'goal-deposit-card', 'profile-panel-overlay', 'sheet-overlay'];
  let suppressUntil = 0;
  document.addEventListener('click', (e) => {
    if (Date.now() < suppressUntil) { e.stopPropagation(); e.preventDefault(); }
  }, true);
  IDS.forEach(id => {
    const overlay = document.getElementById(id);
    const sheet = overlay?.querySelector('.sheet');
    if (!overlay || !sheet) return;
    let drag = null, touchUntil = 0;
    function start(x, y, pid, target) {
      if (window.innerWidth > 1023.98) return;
      if (overlay.classList.contains('hidden')) return;
      if (sheet.scrollTop > 0) return;
      if (target.closest('input, select, textarea, [contenteditable]')) return;
      const m = getComputedStyle(overlay).backgroundColor.match(/[\d.]+/g);
      drag = { id: pid, startY: y, startX: x, dy: 0, engaged: false,
               base: m ? m.map(Number) : [11, 36, 32, 0.48], h: sheet.offsetHeight };
    }
    function move(x, y, ev) {
      if (!drag) return;
      const dy = y - drag.startY, dx = x - drag.startX;
      if (!drag.engaged) {
        if (dy > 8 && dy > Math.abs(dx) * 1.2) {
          drag.engaged = true;
          sheet.style.animation = 'none';
          sheet.style.willChange = 'transform';
        } else { if (dy < -8 || Math.abs(dx) > 10) drag = null; return; }
      }
      if (sheet.scrollTop > 0) { settle(false); return; }
      drag.dy = Math.max(0, dy);
      sheet.style.transform = `translateY(${drag.dy}px)`;
      const b = drag.base;
      overlay.style.backgroundColor = `rgba(${b[0]}, ${b[1]}, ${b[2]}, ${Math.max(0, (b[3] ?? 0.48) * (1 - drag.dy / (drag.h * 1.3)))})`;
      if (ev && ev.cancelable) ev.preventDefault();
    }
    function cleanup() {
      sheet.style.transform = ''; sheet.style.transition = ''; sheet.style.animation = '';
      sheet.style.willChange = ''; overlay.style.backgroundColor = '';
    }
    function settle(close) {
      if (!drag) return;
      const d = drag; drag = null;
      if (!d.engaged) return;
      if (close) { suppressUntil = Date.now() + 350;
        sheet.style.transition = 'transform .22s ease-in';
        sheet.style.transform = 'translateY(105%)';
        setTimeout(() => { overlay.classList.add('hidden'); cleanup(); }, 230);
      } else {
        sheet.style.transition = 'transform .25s ease';
        sheet.style.transform = 'translateY(0)';
        overlay.style.backgroundColor = '';
        setTimeout(cleanup, 260);
      }
    }
    sheet.addEventListener('pointerdown', (e) => {
      if (Date.now() < touchUntil) return;
      start(e.clientX, e.clientY, e.pointerId, e.target);
    });
    sheet.addEventListener('pointermove', (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      if (drag.engaged && e.cancelable) e.preventDefault();
      move(e.clientX, e.clientY, e);
    });
    sheet.addEventListener('pointerup', (e) => { if (drag && drag.id === e.pointerId) settle(drag.dy > drag.h * 0.6); });
    sheet.addEventListener('pointercancel', (e) => { if (drag && drag.id === e.pointerId) settle(false); });
    sheet.addEventListener('touchstart', (e) => {
      touchUntil = Date.now() + 700;
      if (e.touches.length !== 1) return;
      if (drag && drag.id !== 'touch') drag = null;
      start(e.touches[0].clientX, e.touches[0].clientY, 'touch', e.target);
    }, { passive: true });
    sheet.addEventListener('touchmove', (e) => { if (drag && drag.id === 'touch') move(e.touches[0].clientX, e.touches[0].clientY, e); }, { passive: false });
    sheet.addEventListener('touchend', () => { if (drag && drag.id === 'touch') settle(drag.dy > drag.h * 0.6); });
    sheet.addEventListener('touchcancel', () => { if (drag && drag.id === 'touch') settle(false); });
  });
})();

/* ================= Kategori ================= */
function renderCategories() {
  const defaults = state.categories.filter(c => c.user_id === null);
  const mine = state.categories.filter(c => c.user_id !== null);
  const chipDefault = (c) => `<span class="chip" data-catname="${esc(c.name)}">${esc(c.name)}<small class="muted cat-month"></small></span>`;
  const chipMine = (c) => `<span class="chip clickable" data-catname="${esc(c.name)}" data-edit-cat="${c.id}" title="Ketuk untuk mengubah nama">${esc(c.name)}<small class="muted cat-month"></small><button data-del-cat="${c.id}" title="Hapus">×</button></span>`;
  // Baris ala desain web (Stage 15): lencana Bawaan + saklar visibilitas.
  const eyeBtn = (c) => `<button class="icon-btn" type="button" data-vis-cat="${c.id}" title="${c.hidden ? 'Tampilkan lagi di pemilih' : 'Sembunyikan dari pemilih'}">${c.hidden ? '🙈' : '👁'}</button>`;
  const rowDefault = (c) => `<div class="cat-row ${c.hidden ? 'is-hidden-cat' : ''}" data-catname="${esc(c.name)}"><span class="cat-name">${esc(c.name)}</span><span class="cat-badge">Bawaan</span><small class="muted cat-month"></small><span class="cat-total"></span>${eyeBtn(c)}</div>`;
  const rowMine = (c) => `<div class="cat-row ${c.hidden ? 'is-hidden-cat' : ''}" data-catname="${esc(c.name)}"><span class="cat-name clickable" data-edit-cat="${c.id}" title="Ketuk untuk mengubah nama">${esc(c.name)}</span><small class="muted cat-month"></small><span class="cat-total"></span><button class="icon-btn" type="button" data-edit-cat="${c.id}" title="Ubah nama">✏️</button><button class="icon-btn" type="button" data-del-cat="${c.id}" title="Hapus">🗑</button></div>`;
  const cntE = $('#cat-count-expense');
  if (cntE) cntE.textContent = `· ${state.categories.filter(c => c.type === 'expense').length} kategori`;
  const cntI = $('#cat-count-income');
  if (cntI) cntI.textContent = `· ${state.categories.filter(c => c.type === 'income').length} kategori`;
  const fill = (id, rows, mineFlag, emptyText) => {
    const el = document.getElementById(id);
    if (!el) return;
    const render = isDesktop() ? (mineFlag ? rowMine : rowDefault) : (mineFlag ? chipMine : chipDefault);
    el.innerHTML = rows.length ? rows.map(render).join('')
      : `<p class="muted">${emptyText}</p>`;
  };
  fill('cat-default-expense', defaults.filter(c => c.type === 'expense'), false);
  fill('cat-default-income', defaults.filter(c => c.type === 'income'), false);
  fill('cat-mine-expense', mine.filter(c => c.type === 'expense'), true, 'Belum ada kategori pengeluaran buatan sendiri.');
  fill('cat-mine-income', mine.filter(c => c.type === 'income'), true, 'Belum ada kategori pemasukan buatan sendiri.');
  api('/summary?month=' + monthNow()).then(sum => {
    const rows = [...(sum.pengeluaran_per_kategori || []), ...(sum.pemasukan_per_kategori || [])];
    rows.forEach(r => $$('#view-categories [data-catname]').forEach(chip => {
      if (chip.dataset.catname === r.kategori) {
        const el = chip.querySelector('.cat-month');
        if (el) el.textContent = ' · bulan ini ' + fmtRp(r.total);
      }
    }));
  }).catch(() => {});
  $$('#view-categories [data-edit-cat]').forEach(chip => chip.addEventListener('click', (e) => {
    if (e.target.closest('[data-del-cat]')) return;
    const cat = state.categories.find(c => c.id === Number(chip.dataset.editCat));
    if (!cat) return;
    const form = $('#form-category');
    form.id.value = cat.id;
    form.name.value = cat.name;
    form.type.value = cat.type;
    $('#cat-submit').textContent = 'Simpan perubahan';
    $('#cat-cancel-edit').classList.remove('hidden');
    form.closest('.card')?.classList.remove('form-collapsed');
    form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    form.name.focus();
  }));
  $$('#view-categories [data-vis-cat]').forEach(btn => btn.addEventListener('click', async () => {
    const cat = state.categories.find(c => c.id === Number(btn.dataset.visCat));
    if (!cat) return;
    try {
      await api('/categories/' + cat.id + '/visibility', { method: 'PUT', body: { hidden: !cat.hidden } });
      await loadCategories();
      renderCategories();
      toast(cat.hidden ? `Kategori "${cat.name}" ditampilkan lagi.` : `Kategori "${cat.name}" disembunyikan dari pemilih.`);
    } catch (err) { toast(err.message); }
  }));
  $$('#view-categories [data-del-cat]').forEach(btn => btn.addEventListener('click', async () => {
    const cat = state.categories.find(c => c.id === Number(btn.dataset.delCat));
    if (!(await confirmDialog('Hapus kategori ini?', 'Kategori yang masih dipakai transaksi harus dipindahkan dulu ke kategori lain.'))) return;
    try {
      await api('/categories/' + btn.dataset.delCat, { method: 'DELETE' });
      await loadCategories();
      renderCategories();
      toast('Kategori dihapus.');
    } catch (err) {
      if (/sudah dipakai/.test(err.message) && cat) openCatDeleteModal(cat);
      else toast(err.message);
    }
  }));
  if (isDesktop()) renderCatsWeb();
  renderBudgets();
}

function resetCategoryForm() {
  const form = $('#form-category');
  form.reset();
  form.id.value = '';
  $('#cat-submit').textContent = 'Tambah kategori';
  $('#cat-cancel-edit').classList.add('hidden');
  form.closest('.card')?.classList.add('form-collapsed');
}
/* Tombol "＋ Tambah kategori" per bagian (desain web): arah terisi awal. */
$('#goal-add-btn')?.addEventListener('click', () => {
  const mauBuka = goalFormCardEl()?.classList.contains('form-collapsed');
  $('#goal-cancel-edit').click();
  if (!mauBuka) return;
  goalFormCardEl()?.classList.remove('form-collapsed');
  const form = $('#form-goal');
  form.scrollIntoView({ behavior: 'smooth', block: 'center' });
  form.name.focus();
});
$('#rec-add-btn')?.addEventListener('click', () => {
  const mauBuka = $('#form-recurring')?.closest('.card')?.classList.contains('form-collapsed');
  $('#rec-cancel-edit').click();
  if (!mauBuka) return;
  $('#form-recurring')?.closest('.card')?.classList.remove('form-collapsed');
  const form = $('#form-recurring');
  form.scrollIntoView({ behavior: 'smooth', block: 'center' });
  form.note.focus();
});
$('#btn-goal-add-head')?.addEventListener('click', () => $('#goal-add-btn')?.click());
$('#btn-rec-add-head')?.addEventListener('click', () => $('#rec-add-btn')?.click());
$('#cat-add-btn')?.addEventListener('click', () => {
  const mauBuka = $('#form-category')?.closest('.card')?.classList.contains('form-collapsed');
  resetCategoryForm();
  if (!mauBuka) return;
  $('#form-category')?.closest('.card')?.classList.remove('form-collapsed');
  const form = $('#form-category');
  form.scrollIntoView({ behavior: 'smooth', block: 'center' });
  form.name.focus();
});
$('#btn-cat-add-head')?.addEventListener('click', () => $('#cat-add-btn')?.click());
$('#cat-cancel-edit').addEventListener('click', resetCategoryForm);

$('#form-category').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  formError(form, '');
  const editing = !!form.id.value;
  setBusy(form, true, editing ? 'Menyimpan…' : 'Menambahkan…');
  try {
    if (editing) {
      await api('/categories/' + form.id.value, { method: 'PUT', body: { name: form.name.value, type: form.type.value } });
    } else {
      await api('/categories', { method: 'POST', body: { name: form.name.value, type: form.type.value } });
    }
    resetCategoryForm();
    await loadCategories();
    renderCategories();
    toast(editing ? 'Kategori diubah.' : 'Kategori ditambahkan.');
  } catch (err) { formError(form, err.message); }
  finally { setBusy(form, false); }
});

/* ================= Laporan ================= */
function renderWeekBars(container, txs) {
  const weeks = [0, 0, 0, 0, 0];
  txs.filter(t => t.type === 'expense').forEach(t => {
    const d = Number(String(t.date).slice(8, 10));
    weeks[Math.min(4, Math.floor((d - 1) / 7))] += Number(t.amount);
  });
  const max = Math.max(...weeks, 1);
  if (!weeks.some(v => v > 0)) {
    container.innerHTML = '<p class="muted">Belum ada pengeluaran di bulan ini.</p>';
    return;
  }
  const labels = ['Mg 1', 'Mg 2', 'Mg 3', 'Mg 4', 'Mg 5'];
  container.innerHTML = '<div class="week-bars">' + weeks.map((v, i) =>
    `<div class="week-col ${v === max && v > 0 ? 'max' : (v > max * 0.5 ? 'mid' : '')}"><div class="week-bar" style="height:${Math.max(5, Math.round(v / max * 88))}px"></div><span class="week-lab">${labels[i]}</span></div>`).join('') + '</div>';
}

function renderDonut(container, rows, emptyText) {
  if (!rows || !rows.length) {
    container.innerHTML = `<p class="muted">${emptyText}</p>`;
    return;
  }
  const colors = ['#0F5D4E', '#34A853', '#7ED3A7', '#0B2420', '#7ED3A7', '#94A3B8'];
  const total = rows.reduce((a, r) => a + Number(r.total), 0) || 1;
  const R = 52, C = 2 * Math.PI * R;
  let acc = 0;
  const arcs = rows.map((r, i) => {
    const frac = Number(r.total) / total;
    const seg = `<circle cx="70" cy="70" r="${R}" fill="none" stroke="${colors[i % colors.length]}" stroke-width="17" stroke-dasharray="${Math.max(0, frac * C - 3)} ${C}" stroke-dashoffset="${-acc * C}" transform="rotate(-90 70 70)"></circle>`;
    acc += frac;
    return seg;
  }).join('');
  const legend = rows.map((r, i) =>
    `<div class="legend-row"><span class="legend-dot" style="background:${colors[i % colors.length]}"></span><span class="legend-name">${esc(r.kategori)}<span class="legend-amt">${fmtRp(r.total)}</span></span><span class="legend-pct">${Math.round(Number(r.total) / total * 100)}%</span></div>`).join('');
  container.innerHTML = `<div class="donut-wrap"><svg width="140" height="140" viewBox="0 0 140 140">${arcs}<text x="70" y="67" text-anchor="middle" font-family="Playfair Display, Georgia, serif" font-weight="600" font-size="13.5">${fmtRp(total)}</text><text x="70" y="85" text-anchor="middle" fill="#8b867b" font-size="10">Total</text></svg><div class="donut-legend">${legend}</div></div>`;
}

/* Donut kategori + legenda untuk Laporan HP (desain Stitch v1). */
function renderReportCats(container, rows) {
  const colors = ['#0F5D4E', '#34A853', '#7ED3A7', '#0B2420', '#7ED3A7', '#94A3B8'];
  const total = rows.reduce((a, r) => a + Number(r.total), 0) || 1;
  const R = 52, C = 2 * Math.PI * R;
  let acc = 0;
  const arcs = rows.map((r, i) => {
    const frac = Number(r.total) / total;
    const seg = `<circle cx="70" cy="70" r="${R}" fill="none" stroke="${colors[i % colors.length]}" stroke-width="17" stroke-dasharray="${Math.max(0, frac * C - 3)} ${C}" stroke-dashoffset="${-acc * C}" transform="rotate(-90 70 70)"></circle>`;
    acc += frac;
    return seg;
  }).join('');
  const legend = rows.map((r, i) => {
    const pct = Math.round(Number(r.total) / total * 100);
    return `<button type="button" class="legend-row-btn" data-catrow="${esc(r.kategori)}" data-catid="${r.kategori_id || ''}"><span class="legend-dot" style="background:${colors[i % colors.length]}"></span><span class="legend-name">${esc(r.kategori)}</span><strong>${fmtRp(r.total)}</strong><span class="legend-pct">${pct}%</span><span class="material-symbols-outlined legend-chev">chevron_right</span></button>`;
  }).join('');
  container.innerHTML = `<div class="report-donut"><svg width="190" height="190" viewBox="0 0 140 140">${arcs}<text x="70" y="64" text-anchor="middle" fill="${document.documentElement.dataset.theme === 'dark' ? '#9DB4A8' : '#475569'}" font-size="9.5">Total keluar</text><text x="70" y="82" text-anchor="middle" font-family="Poppins, sans-serif" font-weight="700" font-size="12" fill="${document.documentElement.dataset.theme === 'dark' ? '#EAF4EE' : '#0F172A'}">${fmtRp(total)}</text></svg></div><div class="report-legend">${legend}</div>`;
  container.querySelectorAll('[data-catrow]').forEach(row =>
    row.addEventListener('click', () => {
      const byId = row.dataset.catid ? state.categories.find(c => c.id === Number(row.dataset.catid)) : null;
      const cat = byId || state.categories.find(c => c.name === row.dataset.catrow && c.type === 'expense');
      if (!cat) return;
      state.txCategory = { id: cat.id, name: cat.name };
      const sel = $('#tx-filter-category');
      if (sel) sel.value = String(cat.id);
      showApp('tx');
    }));
}

/* Strip "Minggu ini" di Laporan (struktur baru): kartu rekap minggu
   yang dulu di Beranda kini tinggal di Wawasan > Laporan. */
async function paintWeekStrip() {
  const card = $('#week-strip');
  if (!card || !menuBaru()) return;
  if (state.prefs && state.prefs.notify_reports === false) { card.classList.add('hidden'); return; }
  try {
    const wk = weekRange(0);
    const prev = weekRange(-1);
    const [cur, prv] = await Promise.all([
      api(`/transactions?from=${wk.from}&to=${wk.to}&per_page=200`),
      api(`/transactions?from=${prev.from}&to=${prev.to}&per_page=200`),
    ]);
    const sumType = (rows, type) => rows.filter(t => t.type === type && (t.kind == null || t.kind === 'normal' || t.kind === 'fee')).reduce((a, t) => a + Number(t.amount), 0);
    const curIn = sumType(cur.data, 'income');
    const curOut = sumType(cur.data, 'expense');
    const prevOut = sumType(prv.data, 'expense');
    if (!curIn && !curOut) { card.classList.add('hidden'); return; }
    $('#week-in').textContent = '+' + fmtRp(curIn);
    $('#week-out').textContent = '−' + fmtRp(curOut);
    const note = $('#week-note');
    if (note) {
      note.textContent = prevOut > 0
        ? `Pengeluaran ${curOut >= prevOut ? 'naik' : 'turun'} ${Math.abs(Math.round((curOut - prevOut) / prevOut * 100))}% dibanding minggu lalu · ${cur.data.length} catatan minggu ini.`
        : `${cur.data.length} catatan minggu ini.`;
    }
    card.classList.remove('hidden');
  } catch { card.classList.add('hidden'); }
}

async function loadReport() {
  paintWeekStrip();
  paintReportBudgets();
  const input = $('#report-month');
  if (!input.value) input.value = monthNow();
  const month = input.value;
  try {
    const [sum, cmp] = await Promise.all([
      api('/summary?month=' + month),
      api('/summary/compare?month=' + month),
    ]);
    $('#report-in').textContent = '+' + fmtRp(sum.total_masuk);
    $('#report-out').textContent = '−' + fmtRp(sum.total_keluar);
    $('#report-sisa').textContent = fmtRp(sum.sisa);
    $('#report-out-big').textContent = fmtRp(sum.total_keluar);
    // Perbandingan bulan lalu: tiga baris Masuk/Keluar/Sisa dengan delta + persen.
    const cmpRow = (label, key, goodWhenUp, words) => {
      const d = cmp.perbandingan[key];
      const cur = cmp.current[key === 'total_masuk' ? 'total_masuk' : key === 'total_keluar' ? 'total_keluar' : 'sisa'];
      if (!d || d.persen === null) {
        return `<div class="cmp-row"><span>${label}</span><span class="cmp-delta"><strong>${fmtRp(cur)}</strong><span class="cmp-pct">baru</span></span></div>`;
      }
      const up = d.selisih >= 0;
      const good = goodWhenUp ? up : !up;
      const pctCls = d.selisih === 0 ? '' : (good ? 'up-good' : 'up-bad');
      return `<div class="cmp-row"><span>${label}</span><span class="cmp-delta"><strong>${words ? (up ? 'Naik ' : 'Turun ') + fmtRp(Math.abs(d.selisih)) : (up ? '+' : '−') + fmtRp(Math.abs(d.selisih))}</strong><span class="cmp-pct ${pctCls}">${up ? '↗' : '↘'} ${String(Math.abs(d.persen)).replace('.', ',')}%</span></span></div>`;
    };
    $('#report-compare').innerHTML =
      cmpRow('Masuk', 'total_masuk', true) + cmpRow('Keluar', 'total_keluar', false, true) + cmpRow('Sisa', 'sisa', true);
    const cats = sum.pengeluaran_per_kategori || [];
    state.lastReport = { month, masuk: sum.total_masuk, keluar: sum.total_keluar, sisa: sum.sisa, topCat: cats.slice().sort((x, y) => Number(y.total) - Number(x.total))[0] || null };
    if (cats.length) {
      if (isDesktop()) renderCatRows($('#report-cats'), cats);
      else renderReportCats($('#report-cats'), cats);
    } else {
      $('#report-cats').innerHTML = '<div class="empty"><div class="empty-ic"><span class="material-symbols-outlined">donut_large</span></div><p><strong>Belum ada data bulan ini</strong></p><p class="muted">Ringkasan pemasukan, pengeluaran, dan grafik kategori akan muncul setelah ada catatan.</p><button class="btn primary" data-nav="tx-form" style="max-width:280px;margin:0 auto">Catat transaksi pertama</button></div>';
    }
    const barsEl = $('#report-bars');
    if (barsEl) {
      try {
        const from = sum.periode ? sum.periode.dari : month + '-01';
        const to = sum.periode ? sum.periode.sampai : month + '-31';
        const page = await api(`/transactions?from=${from}&to=${to}&per_page=200`);
        renderWeekBars(barsEl, page.data);
      } catch { barsEl.innerHTML = ''; }
    }
    const rw = $('#report-wallets');
    if (rw) {
      const rwColors = ['#0F5D4E', '#34A853', '#0F172A', '#94A3B8'];
      const rwMax = Math.max(1, ...state.wallets.map(w => Number(w.balance || 0)));
      rw.innerHTML = state.wallets.length ? state.wallets.map((w, i) => `
        <div class="bill-row clickable" data-wdetail="${w.id}"><div><strong>${esc(w.name)}</strong>${esc(w.name).toLowerCase() === (WALLET_TYPE_SHORT[w.type] || walletTypeLabel(w.type)).toLowerCase() ? '' : '<p class="muted small">' + esc(WALLET_TYPE_SHORT[w.type] || walletTypeLabel(w.type)) + '</p>'}</div><strong>${fmtRp(w.balance)}</strong><span class="rw-bar"><i style="width:${Math.max(4, Math.round(Number(w.balance || 0) / rwMax * 100))}%;background:${rwColors[i % rwColors.length]}"></i></span></div>`).join('')
        : '<p class="muted">Belum ada dompet.</p>';
      rw.querySelectorAll('[data-wdetail]').forEach(el =>
        el.addEventListener('click', () => openWalletDetail(Number(el.dataset.wdetail))));
    }
    try {
      const ins = await api('/ai/insights?month=' + month);
      const banner = $('#report-ai');
      const ringkasan = ins.insight && ins.insight.insight ? ins.insight.insight.ringkasan : null;
      banner.innerHTML = ringkasan
        ? `<div class="ab-tag">DARI ANALISIS AI</div><h3>Wawasan bulan ini</h3><p>${esc(ringkasan)}</p>`
        : `<div class="ab-tag">ANALISIS AI</div><h3>Wawasan bulan ini</h3><p>Belum ada analisis untuk bulan ini. Ketuk untuk meminta analisis AI atas angka Anda.</p>`;
    } catch { /* abaikan */ }
    if (isDesktop()) renderReportWeb(sum, cmp, month);
  } catch (err) {
    $('#report-compare').textContent = err.message;
  }
}
$('#report-month').addEventListener('change', loadReport);
/* Spanduk AI di Laporan membuka Analisis AI untuk bulan laporan itu. */
$('#report-ai')?.addEventListener('click', () => {
  const m = $('#report-month').value;
  const ai = $('#ai-month');
  if (m && ai) ai.value = m;
});
function shiftReportMonth(delta) {
  const input = $('#report-month');
  const base = input.value || monthNow();
  const d = new Date(base + '-02T00:00:00');
  d.setMonth(d.getMonth() + delta);
  input.value = d.toISOString().slice(0, 7);
  loadReport();
}
$('#report-prev').addEventListener('click', () => shiftReportMonth(-1));
$('#report-next').addEventListener('click', () => shiftReportMonth(1));

async function downloadCsv(month) {
  const res = await fetch('/api/transactions/export?month=' + month, {
    headers: { 'Authorization': 'Bearer ' + state.token },
  });
  if (!res.ok) throw new Error('Ekspor gagal.');
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'tabungly-' + month + '.csv';
  a.click();
  URL.revokeObjectURL(a.href);
  toast('Berkas CSV diunduh.');
}
$('#report-export').addEventListener('click', async () => {
  try { await downloadCsv($('#report-month').value || monthNow()); }
  catch (err) { toast(err.message); }
});

/* ============ Perlu dicek di server (inbox_items, FR-NAV-02) ============
   Satu daftar yang sama untuk kartu Beranda HP, kartu rel web, dan
   lonceng. Lencana = jumlah yang BUTUH tindakan (auto_logged tidak
   dihitung). Item auto_logged hilang setelah daftar dibuka: server
   menandainya dismissed pada GET /inbox. */
function tagihMessage(p) {
  return `Halo ${p.person_name || ''}, izin mengingatkan: masih ada sisa tagihan sebesar ${fmtRp(p.remaining || 0)}${p.due_date ? ' yang jatuh tempo ' + fmtDate(p.due_date) : ''}. Mohon konfirmasinya ya, terima kasih banyak.`;
}

function inboxRowHtml(it, web) {
  const p = it.payload || {};
  const head = (title, sub, amountHtml) => web
    ? `<div class="flex items-start justify-between gap-3"><div><p class="font-label text-label-lg text-on-surface">${title}</p><p class="font-body text-body-sm text-on-surface-muted">${sub}</p></div>${amountHtml || ''}</div>`
    : `<div class="bill-row" style="border:0"><div><strong>${title}</strong><p class="muted small">${sub}</p></div>${amountHtml || ''}</div>`;
  const btns = (html) => `<div class="row-btns cek-actions" style="margin-top:.5rem">${html}</div>`;
  let inner = '';
  if (it.type === 'recurring_due') {
    inner = head(esc(p.note || 'Berulang'), `Jatuh tempo ${fmtDate(it.due_on || p.due_date)}`,
      `<strong class="${p.type === 'income' ? 'in' : 'out'}">${p.type === 'income' ? '+' : '−'}${fmtRp(p.amount)}</strong>`)
      + btns(`<button class="btn primary" type="button" data-inbox-pay="${it.id}">Sudah bayar</button>
          <button class="btn ghost" type="button" data-inbox-skip="${it.id}">Lewati</button>
          <button class="btn ghost" type="button" data-inbox-later="${it.id}">Nanti</button>`)
      + `<div class="cek-confirm hidden" data-inbox-confirm="${it.id}">
          <label>Nominal dibayar (Rp) <input type="text" inputmode="numeric" data-inbox-amount="${it.id}" value="${fmtMoneyInput(p.amount)}"></label>
          <div class="row-btns">
            <button class="btn primary" type="button" data-inbox-save="${it.id}">Catat pembayaran</button>
            <button class="btn ghost" type="button" data-inbox-cancel="${it.id}">Batal</button>
          </div>
        </div>`;
  } else if (it.type === 'debt_due') {
    const piutang = p.direction === 'piutang';
    inner = head(esc(p.person_name || 'Utang'), `${piutang ? 'Piutang' : 'Utang'} · jatuh tempo ${fmtDate(p.due_date)}`,
      `<strong>${fmtRp(p.remaining)}</strong>`)
      + btns(`<button class="btn primary" type="button" data-inbox-debtpay="${it.id}">Bayar</button>
          ${piutang ? `<button class="btn ghost" type="button" data-inbox-copy="${it.id}">Salin pesan tagih</button>` : ''}
          <button class="btn ghost" type="button" data-inbox-later="${it.id}">Nanti</button>`);
  } else if (it.type === 'goal_reached') {
    inner = head('🎯 ' + esc(p.goal_name || 'Target'), `Tercapai — terkumpul ${fmtRp(p.saved)} dari ${fmtRp(p.target_amount)}`)
      + btns(`<button class="btn primary" type="button" data-inbox-use="${it.id}">Pakai dana</button>
          <button class="btn ghost" type="button" data-inbox-dismiss="${it.id}">Tetap simpan</button>`);
  } else if (it.type === 'onboarding_offer') {
    inner = head('Lengkapi profil keuanganmu', esc(p.message || 'Isi pemasukan bulanan & tanggal gajian agar Sisa aman per hari tampil akurat.'))
      + btns(`<button class="btn primary" type="button" data-inbox-offer="${it.id}">Isi sekarang</button>
          <button class="btn ghost" type="button" data-inbox-offer-dismiss="${it.id}">Nanti saja</button>`);
  } else if (it.type === 'budget_warning') {
    inner = head('⚠ Anggaran ' + esc(p.category_name || 'kategori'),
      `Sudah ${p.percent || 0}% terpakai — ${fmtRp(p.spent)} dari ${fmtRp(p.limit)} periode ini`);
  } else if (it.type === 'offline_draft') {
    inner = head(esc(p.text || 'Draf offline'), `Draf offline${p.date ? ' · ' + fmtDate(p.date) : ''}${p.amount ? ' · terbaca ' + fmtRp(p.amount) : ''}`)
      + btns(`<button class="btn primary" type="button" data-inbox-dsave="${it.id}">Simpan</button>
          <button class="btn ghost" type="button" data-inbox-dedit="${it.id}">Ubah</button>
          <button class="btn ghost" type="button" data-inbox-ddiscard="${it.id}">Buang</button>`);
  } else {
    inner = head(esc(p.message || 'Dicatat otomatis'), p.date ? fmtDate(p.date) : '');
  }
  return web
    ? `<div class="cek-row" data-inbox-row="${it.id}" style="border-top:1px solid var(--line);padding-top:.7rem">${inner}</div>`
    : `<div class="cek-row" data-inbox-row="${it.id}">${inner}</div>`;
}

function paintInboxWeb(items, count) {
  const aside = document.querySelector('.home-web aside');
  if (!aside) return;
  let sec = aside.querySelector('#cek-web-box');
  if (!items.length) { sec?.remove(); return; }
  if (!sec) {
    sec = document.createElement('section');
    sec.id = 'cek-web-box';
    sec.className = 'bg-card/75 backdrop-blur-xl backdrop-saturate-150 border border-border rounded-lg shadow-lg shadow-primary/10 ring-1 ring-inset ring-card/80 p-5 flex flex-col gap-4';
    aside.prepend(sec);
  }
  sec.innerHTML = `<div class="flex items-center justify-between gap-2">
      <h3 class="font-headline text-title-md text-on-surface">Perlu dicek</h3>
      <span class="inline-flex items-center px-2.5 py-1 rounded-full bg-primary text-on-primary font-label text-label-md">${count}</span>
    </div>
    <p class="font-body text-body-sm text-on-surface-muted" style="margin:0">Hal yang menunggu keputusanmu: tagihan Berulang, utang jatuh tempo, target tercapai, dan draf offline.</p>
    ` + items.map(i => inboxRowHtml(i, true)).join('');
}

async function loadInbox() {
  try {
    const items = asArr(await api('/inbox'));
    state.inboxItems = items;
    const actionable = items.filter(i => i.type !== 'auto_logged' && i.type !== 'budget_warning').length;
    const card = $('#home-cek-card');
    const box = $('#home-cek');
    if (card && box) {
      if (!items.length) card.classList.add('hidden');
      else {
        $('#cek-count').textContent = String(actionable);
        box.innerHTML = items.map(i => inboxRowHtml(i, false)).join('');
        card.classList.remove('hidden');
      }
    }
    paintInboxWeb(items, actionable);
    paintHomeBaruCek(items);
    const bellList = $('#bell-list');
    if (bellList) {
      bellList.innerHTML = items.length
        ? items.map(i => inboxRowHtml(i, false)).join('')
        : '<p class="muted">Tidak ada yang perlu dicek.</p>';
    }
  } catch { /* daftar gagal dimuat: biarkan tampilan apa adanya */ }
  try {
    const c = await api('/inbox/count');
    state.inboxCount = Number(c.count) || 0;
  } catch { /* abaikan */ }
  paintBellBadges();
}

async function inboxResolve(id, action, overrides) {
  return api('/inbox/' + id + '/resolve', { method: 'POST', body: { action, overrides } });
}

async function onInboxClick(e) {
  const pay = e.target.closest('[data-inbox-pay]');
  const cancel = e.target.closest('[data-inbox-cancel]');
  const save = e.target.closest('[data-inbox-save]');
  const skip = e.target.closest('[data-inbox-skip]');
  const later = e.target.closest('[data-inbox-later]');
  const debtpay = e.target.closest('[data-inbox-debtpay]');
  const copy = e.target.closest('[data-inbox-copy]');
  const use = e.target.closest('[data-inbox-use]');
  const dismiss = e.target.closest('[data-inbox-dismiss]');
  const dsave = e.target.closest('[data-inbox-dsave]');
  const dedit = e.target.closest('[data-inbox-dedit]');
  const offer = e.target.closest('[data-inbox-offer]');
  const offerDismiss = e.target.closest('[data-inbox-offer-dismiss]');
  const ddiscard = e.target.closest('[data-inbox-ddiscard]');
  const itemOf = (id) => (state.inboxItems || []).find(i => i.id === Number(id));
  try {
    if (pay) {
      const row = pay.closest('[data-inbox-row]');
      row.querySelector('.cek-confirm')?.classList.remove('hidden');
      row.querySelector('.cek-actions')?.classList.add('hidden');
      return;
    }
    if (cancel) {
      const row = cancel.closest('[data-inbox-row]');
      row.querySelector('.cek-confirm')?.classList.add('hidden');
      row.querySelector('.cek-actions')?.classList.remove('hidden');
      return;
    }
    if (save) {
      const id = Number(save.dataset.inboxSave);
      const row = save.closest('[data-inbox-row]');
      const input = row ? row.querySelector(`[data-inbox-amount="${id}"]`) : null;
      const amount = input ? parseMoney(input.value) : 0;
      if (!amount || amount <= 0) { toast('Isi nominal yang dibayar dulu.'); return; }
      await inboxResolve(id, 'confirm', { amount });
      toast('Pembayaran tercatat.');
      await loadWallets();
      loadInbox();
      loadHome();
      return;
    }
    if (skip) {
      await inboxResolve(Number(skip.dataset.inboxSkip), 'skip');
      toast('Dilewati.');
      loadInbox();
      return;
    }
    if (later) {
      await inboxResolve(Number(later.dataset.inboxLater), 'snooze');
      toast('Diingatkan lagi besok.');
      loadInbox();
      return;
    }
    if (debtpay) {
      const res = await inboxResolve(Number(debtpay.dataset.inboxDebtpay), 'pay');
      if (res && res.debt) openDebtPaySheet(res.debt);
      return;
    }
    if (copy) {
      const it = itemOf(copy.dataset.inboxCopy);
      if (!it) return;
      await navigator.clipboard.writeText(tagihMessage(it.payload || {}));
      toast('Pesan tagih tersalin.');
      return;
    }
    if (use) {
      const it = itemOf(use.dataset.inboxUse);
      if (!it) return;
      const goals = await api('/goals');
      const goal = (goals || []).find(g => g.id === Number(it.ref_id));
      if (goal) openGoalUseSheet(goal);
      else toast('Target tidak ditemukan lagi.');
      return;
    }
    if (dismiss) {
      await inboxResolve(Number(dismiss.dataset.inboxDismiss), 'dismiss');
      toast('Baik, target tetap disimpan.');
      loadInbox();
      return;
    }
    if (offer) {
      // Tawaran onboarding pengguna lama: tutup entri lalu antar ke
      // Preferensi tempat pemasukan & tanggal gajian diisi.
      try { await inboxResolve(Number(offer.dataset.inboxOffer), 'dismiss'); } catch { /* abaikan */ }
      loadInbox();
      showApp('settings-preferences');
      return;
    }
    if (offerDismiss) {
      await inboxResolve(Number(offerDismiss.dataset.inboxOfferDismiss), 'dismiss');
      toast('Baik, tawaran ditutup.');
      loadInbox();
      return;
    }
    if (dsave) {
      await inboxResolve(Number(dsave.dataset.inboxDsave), 'save');
      toast('Draf tersimpan sebagai transaksi.');
      await loadWallets();
      loadInbox();
      return;
    }
    if (dedit) {
      const it = itemOf(dedit.dataset.inboxDedit);
      if (!it) return;
      const p = it.payload || {};
      openCatatPanel(p.text || '');
      state.inboxDraftId = it.id;
      state.catatRef = it.client_ref || state.catatRef;
      if (p.amount) applyDraftToPanel({ text: p.text, type: p.type, amount: p.amount, category_id: p.category_id, wallet_id: p.wallet_id, date: p.date, confidence: p.confidence });
      return;
    }
    if (ddiscard) {
      await inboxResolve(Number(ddiscard.dataset.inboxDdiscard), 'discard');
      toast('Draf dibuang.');
      loadInbox();
      return;
    }
  } catch (err) { toast(err.message); }
}
$('#home-cek')?.addEventListener('click', onInboxClick);
$('#bell-list')?.addEventListener('click', onInboxClick);
document.addEventListener('click', (e) => {
  if (e.target.closest('#cek-web-box')) onInboxClick(e);
});

/* ================= Kolom Catat Beranda = peluncur panel (Fase 2) =================
   Logika Catat Cepat terpisah di Beranda PENSIUN: kolom ini hanya
   membuka panel Catat tunggal, teks yang sudah terketik ikut terbawa
   dan keyboard langsung fokus di kolom teks panel. */
$('#form-quick').addEventListener('submit', (e) => {
  e.preventDefault();
  openCatatPanel($('#quick-text').value.trim());
  $('#quick-text').value = '';
});
$('#quick-text')?.addEventListener('focus', () => {
  if (state.view === 'home') openCatatPanel($('#quick-text').value.trim());
});

/* Buka formulir penuh dengan isi draf catat cepat (tombol "Ubah"). */
function openTxFromDraft(draft) {
  state.editingTx = null;
  showApp('tx-form');
  resetTxForm();
  setTxType(draft.type);
  const form = $('#form-tx');
  form.amount.value = fmtMoneyInput(draft.amount);
  if (draft.wallet_id) form.wallet_id.value = draft.wallet_id;
  if (draft.category_id) form.category_id.value = draft.category_id;
  form.note.value = draft.text || '';
  renderTxCatChips();
  const banner = $('#tx-parse-banner');
  $('#tx-parse-text').textContent = `${draft.text || ''} → ${draft.type === 'income' ? 'Masuk' : 'Keluar'} · ${fmtRp(draft.amount)}`;
  banner.classList.remove('hidden');
}

/* ================= Mulai ================= */
moneyify($('#form-tx').amount);
moneyify($('#form-wallet').initial_balance, false);
moneyify($('#form-goal')?.target_amount, false);
moneyify($('#form-deposit')?.amount, false);
moneyify($('#form-goal-use')?.amount, false);
moneyify($('#form-recurring')?.amount, false);
moneyify($('#form-transfer')?.amount, false);
moneyify($('#form-transfer')?.fee, false);
moneyify($('#form-budget')?.monthly_amount, false);
let swRegPromise = null;
if ('serviceWorker' in navigator) {
  swRegPromise = navigator.serviceWorker.register('/app/sw.js').catch(() => null);
  /* Saat service worker versi baru mengambil alih, muat ulang halaman
     sekali saja agar kode terbaru langsung berjalan - tanpa ritual
     tutup-buka manual. Bendera sesi mencegah putaran muat ulang. */
  let swReloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (swReloaded || sessionStorage.getItem('sw-reloaded')) return;
    swReloaded = true;
    try { sessionStorage.setItem('sw-reloaded', '1'); } catch (err) {}
    location.reload();
  });
}

(async function boot() {
  const params = new URLSearchParams(location.search);
  if (params.get('token') && params.get('email')) {
    const form = $('#form-reset');
    form.token.value = params.get('token');
    form.email.value = params.get('email');
    showAuth('reset');
    return;
  }
  if (state.token) {
    try {
      const user = await api('/me');
      enterApp(user);
      return;
    } catch { /* token tidak berlaku: ke halaman masuk */ }
  }
  showAuth('login');
})();

/* ================= Analisis AI ================= */
function aiMonthValue() { return $('#ai-month').value || monthNow(); }

function initAi() {
  const inp = $('#ai-month');
  if (!inp.value) inp.value = calMonthNow();
  const off = state.prefs && !state.prefs.ai_enabled;
  $('#ai-disabled').classList.toggle('hidden', !off);
  $('#ai-action-card').classList.toggle('hidden', !!off);
  if (off) {
    $('#ai-result').innerHTML = '';
    $('#ai-empty').classList.add('hidden');
    $('#ai-status').textContent = '';
    return;
  }
  loadSavedInsight();
  loadAiHistory();
}

function shiftAiMonth(delta) {
  const input = $('#ai-month');
  const base = input.value || calMonthNow();
  const d = new Date(base + '-02T00:00:00');
  d.setMonth(d.getMonth() + delta);
  input.value = d.toISOString().slice(0, 7);
  loadSavedInsight();
}
$('#ai-prev').addEventListener('click', () => shiftAiMonth(-1));
$('#ai-empty-btn')?.addEventListener('click', () => $('#btn-analyze').click());
$('#ai-next').addEventListener('click', () => shiftAiMonth(1));

async function loadSavedInsight() {
  if (isDesktop()) aiWebShow('loading');
  const status = $('#ai-status');
  $('#btn-reanalyze').classList.add('hidden');
  status.textContent = 'Memeriksa analisis tersimpan…';
  try {
    const data = await api('/ai/insights?month=' + aiMonthValue());
    if (data.insight) {
      $('#ai-empty').classList.add('hidden');
      renderAi(data.insight);
      status.textContent = '';
    } else {
      status.textContent = '';
      $('#ai-result').innerHTML = '';
      $('#ai-empty').classList.remove('hidden');
      if (isDesktop()) aiWebShow('empty');
    }
  } catch (err) {
    status.textContent = err.message;
    if (isDesktop()) aiWebShow(webAiHasData ? 'filled' : 'empty');
  }
}

async function runAnalyze(force) {
  const status = $('#ai-status');
  const btn = $('#btn-analyze');
  btn.disabled = true;
  if (isDesktop()) aiWebShow('loading');
  status.textContent = 'Sedang menganalisis — model AI gratis bisa memakan waktu sampai setengah menit.';
  $('#ai-result').innerHTML = '<div class="card loading-card"><span class="spinner"></span> AI sedang membaca angkamu…</div>';
  try {
    const data = await api('/ai/analyze', { method: 'POST', body: { month: aiMonthValue(), force: !!force } });
    renderAi(data);
    loadAiHistory();
    status.textContent = data.cached ? 'Menampilkan analisis yang tersimpan untuk bulan ini.' : '';
  } catch (err) {
    $('#ai-result').innerHTML = '';
    status.textContent = err.message;
    if (isDesktop()) aiWebShow(webAiHasData ? 'filled' : 'empty');
  } finally {
    btn.disabled = false;
  }
}

function renderAi(data) {
  $('#ai-empty')?.classList.add('hidden');
  if (isDesktop()) paintAiWeb(data);
  const ins = data.insight || {};
  const when = data.generated_at ? new Date(data.generated_at).toLocaleString('id-ID') : '';
  const listCard = (title, icon, cls, items, calmText, extra) => (items && items.length)
    ? `<div class="card ai-sec ${cls}"><h3><span class="material-symbols-outlined">${icon}</span> ${title}</h3><ul class="ai-list">${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>${extra || ''}</div>`
    : `<div class="card ai-sec ${cls}"><h3><span class="material-symbols-outlined">${icon}</span> ${title}</h3><p class="muted">${calmText}</p></div>`;
  const saranExtra = (ins.saran && ins.saran.length)
    ? '<button class="btn ghost" type="button" id="ai-to-goal" style="margin-top:.7rem">⚑ Jadikan target</button>' : '';
  $('#ai-result').innerHTML = '<div class="ai-grid">' +
    (ins.ringkasan ? `<div class="card ai-sec sec-ringkasan span2"><h3><span class="material-symbols-outlined">sticky_note_2</span> Ringkasan</h3><p class="ai-ringkasan">${esc(ins.ringkasan)}</p></div>` : '') +
    listCard('Pola', 'show_chart', 'sec-pola', ins.pola, 'Belum ada pola yang menonjol pada bulan ini.') +
    listCard('Perhatian', 'warning', 'sec-perhatian', ins.anomali, 'Tidak ada yang tidak biasa — pengeluaranmu tergolong wajar bulan ini.') +
    listCard('Saran', 'lightbulb', 'sec-saran', ins.saran, 'Belum ada saran khusus untuk bulan ini.', saranExtra) +
    '</div>';
  const genEl = $('#ai-generated-at');
  if (genEl) {
    genEl.textContent = when ? `Dianalisis ${when}${data.cached ? ' · menampilkan yang tersimpan' : ''}. Hanya angka agregat yang dikirim ke AI.` : '';
    genEl.classList.toggle('hidden', !when);
  }
  $('#btn-reanalyze').classList.remove('hidden');
  const tg = $('#ai-to-goal');
  if (tg) tg.addEventListener('click', () => {
    // Ambil nominal terbesar yang disebut dalam saran sebagai target awal.
    const text = (ins.saran || []).join(' ');
    let best = 0;
    const rp = text.match(/Rp\s?[\d.]+/g) || [];
    rp.forEach(s => { const v = Number(s.replace(/[^\d]/g, '')); if (v > best) best = v; });
    const words = text.match(/(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu)/gi) || [];
    words.forEach(s => {
      const m = s.match(/(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu)/i);
      const v = parseFloat(m[1].replace(',', '.')) * (/jt|juta/i.test(m[2]) ? 1000000 : 1000);
      if (v > best) best = v;
    });
    showApp('goals');
    const f = $('#form-goal');
    if (best > 0) f.elements.target_amount.value = fmtMoneyInput(best);
    f.scrollIntoView({ behavior: 'smooth' });
    f.elements.name.focus();
    toast('Saran AI jadi target — beri nama lalu simpan.');
  });
}

$('#btn-analyze').addEventListener('click', () => runAnalyze(false));
$('#btn-reanalyze').addEventListener('click', () => runAnalyze(true));
$('#ai-month').addEventListener('change', loadSavedInsight);

/* ================= Profil ================= */
function setAvatar(el, user, oneLetter) {
  if (!el || !user) return;
  if (user.avatar_url) {
    el.innerHTML = `<img src="${esc(user.avatar_url)}" alt="Foto profil">`;
    const img = el.querySelector('img');
    if (img) img.addEventListener('error', () => { el.textContent = initialsOf(user.name); });
  } else {
    const ini = initialsOf(user.name);
    el.textContent = oneLetter ? ini.slice(0, 1) : ini;
  }
}

function paintUser() {
  const user = state.user;
  if (!user) return;
  setAvatar($('#profile-avatar'), user, false);
  setAvatar($('#side-avatar'), user, false);
  setAvatar($('#desk-avatar'), user, false);
  $('#profile-name').textContent = user.name;
  $('#profile-email').textContent = user.email;
  const sn = $('#side-name'); if (sn) sn.textContent = user.name;
  const se = $('#side-email'); if (se) se.textContent = user.email;
  const dn = $('#desk-name'); if (dn) dn.textContent = user.name;
  const de = $('#desk-email'); if (de) de.textContent = user.email;
  const since = $('#profile-since');
  if (since) since.textContent = user.created_at
    ? 'Bergabung sejak ' + new Date(user.created_at).toLocaleDateString('id-ID', { month: 'short', year: 'numeric' })
    : '';
  const del = $('#pp-act-delete');
  if (del) del.classList.toggle('hidden', !user.avatar_url);
  const chg = $('#pp-act-change');
  if (chg) chg.textContent = user.avatar_url ? 'Ganti foto' : 'Upload foto';
  const ppAv = $('#pp-avatar');
  if (ppAv) setAvatar(ppAv, user, false);
}

function initProfile() {
  if (!state.user) return;
  const form = $('#form-profile');
  form.name.value = state.user.name;
  form.email.value = state.user.email;
  formError(form, '');
  formSuccess(form, '');
  paintPendingEmail();
}

/* Status email tertunda (FR-PROF-10) di formulir klasik + panel. */
function paintPendingEmail() {
  const pending = state.user?.pending_email || null;
  const box = $('#profile-pending-box');
  if (box) {
    box.classList.toggle('hidden', !pending);
    const em = $('#profile-pending-email');
    if (em && pending) em.textContent = pending;
  }
  const pp = $('#pp-pending');
  if (pp) {
    pp.classList.toggle('hidden', !pending);
    const em = $('#pp-pending-email');
    if (em && pending) em.textContent = pending;
  }
  const wp = $('#web-prof-pending');
  if (wp) {
    wp.style.display = pending ? '' : 'none';
    const em = $('#web-prof-pending-email');
    if (em && pending) em.textContent = pending;
  }
}
async function resendPendingEmail() {
  try {
    const data = await api('/profile/email/resend', { method: 'POST' });
    toast(data.message || 'Tautan konfirmasi dikirim ulang.');
  } catch (err) { toast(err.message); }
}
async function cancelPendingEmail() {
  try {
    const data = await api('/profile/email/cancel', { method: 'POST' });
    state.user = data.user;
    paintUser();
    paintPendingEmail();
    toast('Penggantian email dibatalkan.');
  } catch (err) { toast(err.message); }
}
$('#profile-pending-resend')?.addEventListener('click', resendPendingEmail);
$('#profile-pending-cancel')?.addEventListener('click', cancelPendingEmail);
$('#pp-pending-resend')?.addEventListener('click', resendPendingEmail);
$('#pp-pending-cancel')?.addEventListener('click', cancelPendingEmail);

$('#form-profile').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  formError(form, '');
  formSuccess(form, '');
  setBusy(form, true, 'Menyimpan…');
  try {
    const emailChanged = form.email.value.trim() !== (state.user?.email || '');
    const data = await api('/profile', {
      method: 'PUT',
      body: {
        name: form.name.value.trim(),
        email: form.email.value.trim(),
        ...(emailChanged ? { current_password: form.current_password.value } : {}),
      },
    });
    state.user = data.user;
    paintUser();
    paintPendingEmail();
    if (form.current_password) form.current_password.value = '';
    formSuccess(form, data.message || 'Perubahan tersimpan.');
    toast(data.email_pending ? 'Konfirmasi dikirim ke email baru.' : 'Profil diperbarui.');
  } catch (err) { formError(form, err.message); }
  finally { setBusy(form, false); }
});

$('#form-password').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  formError(form, '');
  formSuccess(form, '');
  setBusy(form, true, 'Mengubah…');
  try {
    const data = await api('/profile/password', {
      method: 'PUT',
      body: {
        current_password: form.current_password.value,
        password: form.password.value,
        password_confirmation: form.password_confirmation.value,
      },
    });
    form.reset();
    formSuccess(form, data.message || 'Kata sandi berhasil diubah.');
    toast('Kata sandi diubah.');
  } catch (err) { formError(form, err.message); }
  finally { setBusy(form, false); }
});

$('#avatar-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const errEl = $('#pp-avatar-error') || $('#avatar-error');
  errEl.classList.add('hidden');
  if (file.size > 2 * 1024 * 1024) {
    errEl.textContent = 'Ukuran foto melebihi 2 MB. Pilih foto yang lebih kecil.';
    errEl.classList.remove('hidden');
    return;
  }
  const fd = new FormData();
  fd.append('avatar', file);
  try {
    const data = await api('/profile/avatar', { method: 'POST', body: fd });
    state.user = data.user;
    paintUser();
    toast('Foto profil diperbarui.');
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
});

$('#pp-act-delete')?.addEventListener('click', async () => {
  if (!(await confirmDialog('Hapus foto profil?', 'Foto akan diganti kembali dengan inisial nama Anda.', 'Hapus'))) return;
  try {
    const data = await api('/profile/avatar', { method: 'DELETE' });
    state.user = data.user;
    paintUser();
    toast('Foto profil dihapus.');
  } catch (err) { toast(err.message); }
});

/* ---- Panel Edit Profil terpadu (revisi 9 Des 2026) ----
   Satu panel untuk foto + nama + email, dibuka dari tombol
   [Edit profil] maupun ketukan foto. HP: geser dari bawah;
   web: geser dari samping kanan (CSS di tw-web.css v107).
   Panel foto lama (#avatar-sheet) dilebur ke sini. */
function openProfilePanel() {
  if (!state.user) return;
  const f = $('#form-profile-panel');
  if (f) {
    f.name.value = state.user.name;
    f.email.value = state.user.email;
    if (f.current_password) f.current_password.value = '';
    formError(f, '');
    paintPpPwWrap();
  }
  paintUser();
  paintPendingEmail();
  $('#profile-panel-overlay')?.classList.remove('hidden');
}
function closeProfilePanel() { $('#profile-panel-overlay')?.classList.add('hidden'); }
/* Kolom kata sandi hanya tampil (dan wajib) bila email diubah. */
function paintPpPwWrap() {
  const f = $('#form-profile-panel');
  const wrap = $('#pp-pw-wrap');
  if (!f || !wrap) return;
  wrap.classList.toggle('hidden', f.email.value.trim() === (state.user?.email || ''));
}
$('#form-profile-panel [name="email"]')?.addEventListener('input', paintPpPwWrap);
$('#profile-panel-close')?.addEventListener('click', closeProfilePanel);
$('#profile-panel-cancel')?.addEventListener('click', closeProfilePanel);
$('#profile-panel-overlay')?.addEventListener('click', (e) => { if (e.target.id === 'profile-panel-overlay') closeProfilePanel(); });
$('#pp-act-change')?.addEventListener('click', () => { $('#avatar-file')?.click(); });
$('#form-profile-panel')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  formError(form, '');
  setBusy(form, true, 'Menyimpan…');
  try {
    const emailChanged = form.email.value.trim() !== (state.user?.email || '');
    const data = await api('/profile', {
      method: 'PUT',
      body: {
        name: form.name.value.trim(),
        email: form.email.value.trim(),
        ...(emailChanged ? { current_password: form.current_password.value } : {}),
      },
    });
    state.user = data.user;
    paintUser();
    paintPendingEmail();
    closeProfilePanel();
    toast(data.email_pending ? 'Konfirmasi dikirim ke email baru — klik tautannya untuk menyelesaikan.' : 'Profil diperbarui');
  } catch (err) { formError(form, err.message); }
  finally { setBusy(form, false); }
});

/* Ketuk (atau tekan-tahan) foto di Profil membuka panel yang sama. */
(() => {
  const av = $('#profile-avatar');
  if (!av) return;
  let timer = null, longPressed = false;
  av.addEventListener('pointerdown', () => {
    longPressed = false;
    timer = setTimeout(() => { longPressed = true; openProfilePanel(); }, 450);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => av.addEventListener(ev, () => clearTimeout(timer)));
  av.addEventListener('click', () => { if (!longPressed) openProfilePanel(); longPressed = false; });
  av.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openProfilePanel(); } });
})();

$('#profile-export').addEventListener('click', async () => {
  try { await downloadCsv(monthNow()); }
  catch (err) { toast(err.message); }
});

$('#btn-delete-account').addEventListener('click', () => {
  $('#del-account-note')?.classList.remove('hidden');
  $('#del-account-box').classList.remove('hidden');
  $('#del-account-pw').focus();
});
/* Unduh salinan semua data akun sebagai arsip ZIP berisi CSV
   (FR-EXP-01) — ditawarkan sebelum hapus akun & di Data & privasi. */
$('#del-account-export')?.addEventListener('click', async () => {
  try {
    const res = await fetch('/api/export/all', {
      headers: { 'Authorization': 'Bearer ' + state.token, 'Accept': 'application/zip' },
    });
    if (!res.ok) throw new Error('Gagal menyiapkan ekspor (HTTP ' + res.status + ').');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tabungly-data-' + new Date().toISOString().slice(0, 10).replaceAll('-', '') + '.zip';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('Salinan data (ZIP berisi CSV) diunduh.');
  } catch (err) { toast(err.message); }
});
$('#del-account-cancel').addEventListener('click', () => {
  $('#del-account-note')?.classList.add('hidden');
  $('#del-account-box').classList.add('hidden');
  $('#del-account-pw').value = '';
  const dt = $('#del-account-text'); if (dt) dt.value = '';
  $('#del-account-error').classList.add('hidden');
});
$('#del-account-confirm').addEventListener('click', async () => {
  const errEl = $('#del-account-error');
  errEl.classList.add('hidden');
  const pw = $('#del-account-pw').value;
  const typed = ($('#del-account-text')?.value || '').trim();
  if (!pw) {
    errEl.textContent = 'Masukkan kata sandi Anda terlebih dahulu.';
    errEl.classList.remove('hidden');
    return;
  }
  if (typed !== 'HAPUS') {
    errEl.textContent = 'Ketik HAPUS pada kolom konfirmasi untuk melanjutkan.';
    errEl.classList.remove('hidden');
    $('#del-account-text')?.focus();
    return;
  }
  try {
    await api('/profile', { method: 'DELETE', body: { password: pw, confirmation: 'HAPUS' } });
    state.token = null;
    state.user = null;
    localStorage.removeItem('moneylog_token');
    showAuth('login');
    toast('Akun Anda telah dihapus. Sampai jumpa!');
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
});

// Tombol "Lihat" pada isian kata sandi: tampilkan/sembunyikan isi.
document.addEventListener('click', (e) => {
  const eye = e.target.closest('.pw-eye');
  if (!eye) return;
  const input = eye.parentElement.querySelector('input');
  if (!input) return;
  const tampil = input.type === 'password';
  input.type = tampil ? 'text' : 'password';
  eye.textContent = tampil ? 'Sembunyi' : 'Lihat';
});

// Contoh catat cepat: ketuk chip untuk langsung mengurai contohnya.
$$('.try-chip').forEach(chip => chip.addEventListener('click', () => {
  $('#quick-text').value = chip.dataset.try;
  $('#form-quick').requestSubmit();
}));

/* ================= Profil: ringkasan keuangan + dompet saya ================= */
async function fillProfileSummary() {
  const total = state.wallets.reduce((a, w) => a + Number(w.balance || 0), 0);
  const pfTotal = $('#pf-total'); if (pfTotal) pfTotal.textContent = fmtRp(total);
  const pfWc = $('#pf-wallets-count'); if (pfWc) pfWc.textContent = String(state.wallets.length);
  const pfW = $('#pf-wallets');
  if (pfW) pfW.innerHTML = state.wallets.length ? state.wallets.map(w => `
    <div class="py-2.5 flex items-center justify-between gap-3">
      <div class="flex items-center gap-3">
        <span class="w-9 h-9 rounded-full bg-light-surface-container text-light-on-surface-container inline-flex items-center justify-center shrink-0"><span class="material-symbols-outlined text-[18px]">${WALLET_ICONS[w.type] || 'wallet'}</span></span>
        <div class="flex flex-col">
          <span class="font-label text-label-lg text-light-on-surface">${esc(w.name)}</span>
          <span class="font-body text-body-md text-light-on-surface-variant">Dicatat manual</span>
        </div>
      </div>
      <span class="font-money text-money-md text-light-on-surface tabular-nums">${fmtRp(w.balance)}</span>
    </div>`).join('')
    : '<p class="muted py-2">Belum ada dompet.</p>';
  try {
    const sum = await api('/summary?month=' + monthNow());
    $('#pf-in').textContent = '+' + fmtRp(sum.total_masuk);
    $('#pf-out').textContent = '−' + fmtRp(sum.total_keluar);
  } catch { /* biarkan angka terakhir */ }
  try {
    const goals = await api('/goals');
    $('#pf-goals').textContent = String((goals || []).length);
  } catch { /* biarkan */ }
  const vb = $('#profile-verified');
  if (vb) vb.classList.toggle('hidden', !state.user?.email_verified_at);
}

/* Tombol Edit profil membuka panel Edit Profil terpadu — panel
   yang sama seperti mengetuk foto (revisi 9 Des 2026). */
$('#profile-edit-btn')?.addEventListener('click', () => {
  openProfilePanel();
});
$('#profile-export-pdf')?.addEventListener('click', async () => {
  try { await downloadPdf(monthNow()); } catch (err) { toast(err.message); }
});

/* ================= Aksi cepat Beranda ================= */
$$('[data-qa]').forEach(btn => btn.addEventListener('click', () => {
  const qa = btn.dataset.qa;
  if (qa === 'income' || qa === 'expense') {
    state.editingTx = null;
    showApp('tx-form');
    setTxType(qa);
  } else if (qa === 'report') showApp('report');
  else if (qa === 'ai') showApp('ai');
  else if (qa === 'all') openSheet();
}));

/* ================= Panel Semua Fitur + navigasi geser ================= */
function openSheet() { $('#sheet-overlay')?.classList.remove('hidden'); }
function closeSheet() { $('#sheet-overlay')?.classList.add('hidden'); }
$('#sheet-close')?.addEventListener('click', closeSheet);
$('#sheet-overlay')?.addEventListener('click', (e) => { if (e.target.id === 'sheet-overlay') closeSheet(); });

(() => {
  /* Seret gelembung kaca navbar: geser langsung tanpa menahan - gelembung
     mengikuti jari, lepas di tetangga untuk berpindah. Dua jalur peristiwa
     (sentuh + pointer) agar jalan di semua peramban; jalur sentuh dengan
     preventDefault adalah yang paling andal di Firefox Android, yang
     peristiwa pointernya kerap diambil alih gestur bawaan peramban. */
  const order = ['home', 'wallets', 'tx', 'profile'];
  const pill = $('.floating-nav-glass');
  if (!pill) return;
  let drag = null, suppressClick = false, touchUntil = 0;
  const getBubble = () => $('#nav-bubble');
  const curBtn = () => (drag ? pill.querySelector(`[data-nav="${order[drag.cur]}"]`) : null);
  function start(x) {
    const cur = order.indexOf(state.view);
    if (cur < 0) { drag = null; return; }
    drag = { x0: x, cur, moved: false };
  }
  function move(x) {
    if (!drag) return;
    const b = getBubble(), btn = curBtn();
    if (!b || !btn) return;
    const dx = x - drag.x0;
    if (Math.abs(dx) > 2 && !drag.moved) {
      drag.moved = true;
      /* Efek kaca pembesar: gelembung membesar selama diseret */
      pill.classList.add('dragging');
      b.style.scale = '1.15';
    }
    if (!drag.moved) return;
    /* Klem memperhitungkan gelembung yang membesar dari titik tengahnya:
       tepi gelembung hasil pembesaran tidak boleh keluar dari latar pil
       navbar, selalu sisa ruang 2px di tepi. */
    const baseLeft = btn.offsetLeft - 1;
    const restW = btn.offsetWidth + 2;
    const effW = restW * 1.15;
    const min = 2 - baseLeft + (effW - restW) / 2;
    const max = pill.clientWidth - 2 - baseLeft - (restW + effW) / 2;
    b.style.transition = 'none';
    b.style.transform = `translateX(${Math.max(min, Math.min(max, dx))}px)`;
    const btns = pill.querySelectorAll('.nav-btn');
    const pitch = btns.length > 1 ? btns[1].offsetLeft - btns[0].offsetLeft : btn.offsetWidth;
    const hov = Math.max(0, Math.min(order.length - 1, drag.cur + Math.round(dx / pitch)));
    btns.forEach((el, i) => el.classList.toggle('mag', i === hov));
  }
  function end(x) {
    if (!drag) return;
    const btn = curBtn();
    const dx = x - drag.x0;
    const wasDrag = drag.moved;
    const cur = drag.cur;
    drag = null;
    const b = getBubble();
    pill.classList.remove('dragging');
    pill.querySelectorAll('.nav-btn.mag').forEach((el) => el.classList.remove('mag'));
    if (b) { b.style.transition = ''; b.style.transform = ''; b.style.scale = ''; }
    if (!wasDrag || !btn) return;
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 80);
    const btns = pill.querySelectorAll('.nav-btn');
    const pitch = btns.length > 1 ? btns[1].offsetLeft - btns[0].offsetLeft : btn.offsetWidth;
    const adx = Math.abs(dx);
    const step = adx > pitch * 0.35 ? Math.sign(dx) * Math.max(1, Math.round(adx / pitch)) : 0;
    const nxt = Math.max(0, Math.min(order.length - 1, cur + step));
    if (nxt !== cur) showApp(order[nxt]);
    else placeNavBubble();
  }
  function cancel() {
    drag = null;
    pill.classList.remove('dragging');
    pill.querySelectorAll('.nav-btn.mag').forEach((el) => el.classList.remove('mag'));
    const b = getBubble();
    if (b) { b.style.transition = ''; b.style.transform = ''; b.style.scale = ''; }
  }
  /* Jalur sentuh */
  pill.addEventListener('touchstart', (e) => {
    touchUntil = Date.now() + 700;
    if (e.touches.length === 1) start(e.touches[0].clientX);
  }, { passive: true });
  pill.addEventListener('touchmove', (e) => {
    if (!drag || !e.touches.length) return;
    if (Math.abs(e.touches[0].clientX - drag.x0) > 2) e.preventDefault();
    move(e.touches[0].clientX);
  }, { passive: false });
  pill.addEventListener('touchend', (e) => {
    touchUntil = Date.now() + 700;
    if (drag && e.changedTouches.length) end(e.changedTouches[0].clientX);
  });
  pill.addEventListener('touchcancel', cancel);
  /* Jalur pointer */
  pill.addEventListener('pointerdown', (e) => {
    if (Date.now() < touchUntil) return;
    start(e.clientX);
  });
  pill.addEventListener('pointermove', (e) => {
    if (!drag || Date.now() < touchUntil) return;
    const wasMoved = drag.moved;
    move(e.clientX);
    if (drag && drag.moved && !wasMoved) {
      try { pill.setPointerCapture(e.pointerId); } catch (err) {}
    }
  });
  pill.addEventListener('pointerup', (e) => {
    if (Date.now() < touchUntil) return;
    end(e.clientX);
  });
  pill.addEventListener('pointercancel', () => { if (Date.now() >= touchUntil) cancel(); });
  pill.addEventListener('contextmenu', (e) => e.preventDefault());
  pill.addEventListener('click', (e) => {
    if (suppressClick) { e.stopPropagation(); e.preventDefault(); suppressClick = false; }
  }, true);
})();

/* Posisikan gelembung kaca di bawah item navbar yang aktif */
function placeNavBubble() {
  const bubble = $('#nav-bubble');
  const pill = $('.floating-nav-glass');
  if (!bubble || !pill) return;
  const btn = pill.querySelector(`[data-nav="${state.view}"]`);
  if (!btn) { bubble.style.opacity = '0'; return; }
  bubble.style.opacity = '1';
  bubble.style.left = (btn.offsetLeft - 1) + 'px';
  bubble.style.width = (btn.offsetWidth + 2) + 'px';
}
/* ===== Tab geser kaca (seg-glass): Catat + Pindah Saldo =====
   Karakternya sama persis dengan navbar: gelembung kaca mengikuti jari,
   membesar saat digeser (dengan ikon tab di bawahnya), lalu berhenti di
   tab tujuan. Satu mesin dipakai bersama oleh segmen Catat dan segmen di
   sheet Pindah Saldo. */
const segTracks = [];
let segSuppressUntil = 0;
function placeSegBubbles() {
  segTracks.forEach((st) => {
    if (!st.track.offsetParent) return;
    const active = st.btns.find((b) => b.classList.contains('active')) || st.btns[0];
    st.bubble.style.opacity = '1';
    st.bubble.style.left = active.offsetLeft + 'px';
    st.bubble.style.width = active.offsetWidth + 'px';
    st.bubble.style.transform = '';
    st.bubble.style.scale = '';
  });
}
document.addEventListener('click', (e) => {
  if (Date.now() < segSuppressUntil && e.target.closest('.seg-glass')) {
    e.stopImmediatePropagation();
    e.preventDefault();
    segSuppressUntil = 0;
  }
}, true);
function initSegGlass(track) {
  const btns = [...track.querySelectorAll(':scope > button')];
  const bubble = track.querySelector('.seg-bubble');
  if (!btns.length || !bubble) return;
  const st = { track, btns, bubble, dragging: false, moved: false, startX: 0, dx: 0, activeIdx: 0, touchUntil: 0 };
  segTracks.push(st);
  const pitchOf = () => (btns.length > 1 ? btns[1].offsetLeft - btns[0].offsetLeft : btns[0].offsetWidth);
  function onStart(x) {
    st.dragging = true; st.moved = false; st.startX = x; st.dx = 0;
    st.activeIdx = Math.max(0, btns.findIndex((b) => b.classList.contains('active')));
  }
  function onMove(x, ev) {
    if (!st.dragging) return;
    st.dx = x - st.startX;
    if (!st.moved && Math.abs(st.dx) > 2) {
      st.moved = true;
      bubble.style.scale = '1.12';
    }
    if (!st.moved) return;
    if (ev) ev.preventDefault();
    const active = btns[st.activeIdx];
    const minT = 4 - active.offsetLeft;
    const maxT = track.clientWidth - 4 - active.offsetWidth - active.offsetLeft;
    const t = Math.max(minT, Math.min(maxT, st.dx));
    bubble.style.transform = `translateX(${t}px)`;
    const idx = Math.max(0, Math.min(btns.length - 1, st.activeIdx + Math.round(t / pitchOf())));
    btns.forEach((b, i) => b.classList.toggle('mag', i === idx && idx !== st.activeIdx));
  }
  function onEnd() {
    if (!st.dragging) return;
    st.dragging = false;
    bubble.style.scale = '';
    btns.forEach((b) => b.classList.remove('mag'));
    if (!st.moved) { placeSegBubbles(); return; }
    const pitch = pitchOf();
    const adx = Math.abs(st.dx);
    let idx = st.activeIdx;
    if (adx > pitch * 0.35) idx = st.activeIdx + Math.sign(st.dx) * Math.max(1, Math.round(adx / pitch));
    idx = Math.max(0, Math.min(btns.length - 1, idx));
    if (idx !== st.activeIdx) btns[idx].click(); else placeSegBubbles();
    segSuppressUntil = Date.now() + 350;
  }
  track.addEventListener('touchstart', (e) => { st.touchUntil = Date.now() + 700; onStart(e.touches[0].clientX); }, { passive: true });
  track.addEventListener('touchmove', (e) => { if (st.dragging) onMove(e.touches[0].clientX, e); }, { passive: false });
  track.addEventListener('touchend', () => { st.touchUntil = Date.now() + 700; onEnd(); });
  track.addEventListener('touchcancel', () => { st.touchUntil = Date.now() + 700; onEnd(); });
  track.addEventListener('pointerdown', (e) => { if (Date.now() < st.touchUntil) return; onStart(e.clientX); });
  track.addEventListener('pointermove', (e) => {
    if (Date.now() < st.touchUntil || !st.dragging) return;
    if (!st.moved && Math.abs(e.clientX - st.startX) > 2) { try { track.setPointerCapture(e.pointerId); } catch (_) {} }
    onMove(e.clientX, e);
  });
  track.addEventListener('pointerup', () => { if (Date.now() >= st.touchUntil) onEnd(); });
  track.addEventListener('pointercancel', () => { if (Date.now() >= st.touchUntil) onEnd(); });
  track.addEventListener('contextmenu', (e) => e.preventDefault());
}
(function () {
  /* Segmen Catat dipindah keluar <form> agar tetap terjepit di bawah judul
     saat isi formulir digulir (form menjadi satu-satunya area gulir). */
  const form = document.querySelector('#form-tx');
  const seg = form ? form.querySelector('.seg') : null;
  if (seg && window.matchMedia('(max-width: 1023.98px)').matches) form.parentNode.insertBefore(seg, form);
  /* Formulir Pindah Saldo tinggal di dalam panel Catat yang sama di
     SEMUA lebar (Fase 2: sheet Pindah terpisah pensiun) — tab Pindah
     hanya menukar isian panel, tidak membuka lembar lain. */
  const tfMove = document.querySelector('#form-transfer');
  const txCard = document.querySelector('#view-tx-form .card.stitch-sheet');
  if (tfMove && txCard) {
    txCard.appendChild(tfMove);
    tfMove.classList.add('hidden');
    const batalTf = tfMove.querySelector('[data-close-sheet]');
    if (batalTf) {
      batalTf.removeAttribute('data-close-sheet');
      batalTf.addEventListener('click', () => showApp(state.deskUnder || 'home'));
    }
  }
  document.querySelectorAll('.seg-glass').forEach(initSegGlass);
})();
window.addEventListener('resize', () => { placeNavBubble(); placeSegBubbles(); });
if (document.fonts?.ready) document.fonts.ready.then(() => placeNavBubble());

/* ================= Beranda: tagihan mendatang + verifikasi ================= */
function daysUntilLabel(iso) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const d = new Date(String(iso).slice(0, 10) + 'T00:00:00');
  const diff = Math.round((d - today) / 86400000);
  if (diff <= 0) return 'hari ini';
  if (diff === 1) return 'besok';
  return diff + ' hari lagi';
}

async function loadHomeExtras() {
  const banner = $('#verify-banner');
  if (banner) banner.classList.toggle('hidden', !state.user || !!state.user.email_verified_at);
  try {
    const items = await api('/recurrings/upcoming');
    state.upcoming = items;
    // Isi lonceng kini daftar Perlu dicek dari server (loadInbox);
    // blok ini hanya mengurus kartu Tagihan Mendatang di Beranda.
    // Kartu Tagihan Mendatang di Beranda (dihormati dari pengaturan notifikasi)
    const card = $('#home-bills-card');
    if (!items.length || (state.prefs && state.prefs.notify_bills === false)) { card.classList.add('hidden'); return; }
    const cnt = $('#bills-count');
    cnt.textContent = items.length + ' tagihan';
    cnt.classList.remove('hidden');
    $('#home-bills').innerHTML = items.slice(0, 3).map(r => {
      const d = new Date(String(r.next_run).slice(0, 10) + 'T00:00:00');
      return `
      <div class="py-2.5 flex items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <div class="w-11 h-11 rounded-md bg-light-surface-container text-light-on-primary-container flex flex-col items-center justify-center shrink-0">
            <span class="font-label text-label-sm">${d.toLocaleDateString('id-ID', { month: 'short' }).toUpperCase()}</span>
            <span class="font-display text-title-md leading-none">${d.getDate()}</span>
          </div>
          <div class="flex flex-col">
            <span class="font-label text-label-lg text-light-on-surface">${esc(r.note || 'Pola berulang')}</span>
            <span class="font-body text-body-md text-light-on-surface-variant">${daysUntilLabel(r.next_run)} · ${esc(r.wallet?.name || '')}</span>
          </div>
        </div>
        <span class="font-money text-money-md text-light-on-surface tabular-nums">${fmtRp(r.amount)}</span>
      </div>`;
    }).join('');
    card.classList.remove('hidden');
  } catch { /* diamkan: kartu hanya pelengkap */ }
}

/* Lencana lonceng: angka tagihan mendatang yang belum dilihat */
/* Lencana lonceng (Fase 2) = jumlah Perlu dicek yang butuh tindakan
   dari server (GET /inbox/count; auto_logged tidak dihitung). */
function paintBellBadges() {
  const n = Number(state.inboxCount) || 0;
  ['bell-badge', 'bell-badge-desk', 'bell-badge-top'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = n ? (n > 9 ? '9+' : String(n)) : '';
    el.classList.toggle('hidden', !n);
  });
}

/* Lonceng: buka/tutup panel pengingat */
function closeBell() { $('#bell-panel')?.classList.add('hidden'); }
$('#home-avatar')?.addEventListener('click', () => showApp('profile'));
$('#home-avatar')?.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showApp('profile'); } });
$('#btn-bell')?.addEventListener('click', (e) => {
  e.stopPropagation();
  $('#bell-panel')?.classList.toggle('hidden');
});
$('#btn-bell-desk')?.addEventListener('click', (e) => {
  e.stopPropagation();
  $('#bell-panel')?.classList.toggle('hidden');
});
document.addEventListener('click', (e) => {
  const panel = $('#bell-panel');
  if (panel && !panel.classList.contains('hidden') && !e.target.closest('#bell-panel, #btn-bell, #btn-bell-desk')) closeBell();
});
/* Panel lonceng terbuka = daftar Perlu dicek dimuat segar dari
   server (membuka daftar juga menandai kabar auto_logged selesai). */
new MutationObserver(() => {
  const panel = $('#bell-panel');
  if (panel && !panel.classList.contains('hidden')) loadInbox();
}).observe($('#bell-panel'), { attributes: true, attributeFilter: ['class'] });

async function resendVerification(btn) {
  btn.disabled = true;
  try {
    const r = await api('/email/resend', { method: 'POST' });
    toast(r.message || 'Tautan verifikasi dikirim.');
  } catch (err) { toast(err.message); }
  btn.disabled = false;
}
$('#verify-resend')?.addEventListener('click', (e) => resendVerification(e.currentTarget));
$('#verify-resend-2')?.addEventListener('click', async (e) => {
  await resendVerification(e.currentTarget);
  const sent = $('#verify-sent');
  sent.textContent = 'Terkirim — periksa kotak masuk (dan folder spam) email Anda.';
  sent.classList.remove('hidden');
});

function paintVerifyCard() {
  const card = $('#verify-card');
  if (card) card.classList.toggle('hidden', !state.user || !!state.user.email_verified_at);
}

/* ================= Target tabungan ================= */
state.goals = [];
state.depositGoalId = null;

async function loadGoals() {
  try {
    state.goals = asArr(await api('/goals'));
    renderGoals();
  } catch (err) { toast(err.message); }
}

function goalFormCardEl() { return $('#form-goal')?.closest('.card'); }
function moveGoalFormHome() {
  if (isDesktop()) return;
  const card = goalFormCardEl(); const add = $('#goal-add-btn');
  if (card && add && add.previousElementSibling !== card) add.before(card);
}
function moveGoalFormInto(goalId) {
  if (isDesktop()) return;
  const card = goalFormCardEl();
  card?.classList.remove('form-collapsed');
  const item = document.querySelector('[data-goal-card="' + goalId + '"]');
  if (card && item) item.appendChild(card);
}
function renderGoals() {
  const fc0 = goalFormCardEl();
  if (fc0 && $('#goals-list')?.contains(fc0)) moveGoalFormHome();
  const box = $('#goals-list');
  if (!state.goals.length) {
    box.innerHTML = '<div class="empty"><div class="empty-ic"><span class="material-symbols-outlined">donut_large</span></div><p><strong>Belum ada target</strong></p><p class="muted">Buat target pertamamu dan mulai menabung.</p><button class="btn primary" type="button" id="goals-first" style="max-width:280px;margin:0 auto">Buat target</button></div>';
    return;
  }
  if (isDesktop()) renderGoalsWeb();
  const aktif = state.goals.filter(g => (g.status || 'aktif') === 'aktif');
  const tutup = state.goals.filter(g => (g.status || 'aktif') !== 'aktif');
  const cardHtml = (g) => `
    <div class="goal-item clickable${(g.status || 'aktif') !== 'aktif' ? ' goal-closed' : ''}" data-goal-card="${g.id}">
      <div class="goal-head">
        <strong>${esc(g.name)}</strong>
        ${(g.status || 'aktif') !== 'aktif'
          ? `<span class="goal-done-badge">${g.status === 'selesai' ? 'Selesai' : 'Dibatalkan'}</span>`
          : Number(g.percent) >= 100 ? '<span class="goal-done-badge">Tercapai</span>' : `<span class="muted small">${g.percent}%</span>`}
      </div>
      <div class="goal-tube"><div class="goal-tube-fill" style="width:${g.percent}%"></div></div>
      <p class="muted small">${fmtRp(g.saved)} terkumpul dari ${fmtRp(g.target_amount)}${g.deadline ? ' · tenggat ' + fmtDate(g.deadline) : ''}</p>
      ${(g.status || 'aktif') === 'aktif' ? '<div class="row-btns"><button class="btn primary" data-goal-deposit="' + g.id + '" type="button">Setor</button></div>' : ''}
    </div>`;
  box.innerHTML = aktif.map(cardHtml).join('')
    + (tutup.length ? '<h3 class="section-title">Selesai &amp; dibatalkan</h3>' + tutup.map(cardHtml).join('') : '');
}

/* ================= Detail target ================= */
function openGoalDetail(id) {
  state.goalDetailId = id;
  showApp('goal-detail');
  refreshGoalDetail();
}

function refreshGoalDetail() {
  const g = state.goals.find(x => x.id === state.goalDetailId);
  if (!g) { showApp('goals'); return; }
  $('#gd-name').textContent = g.name;
  $('#gd-percent').textContent = (g.percent || 0) + '%';
  $('#gd-amounts').textContent = `${fmtRp(g.saved)} dari ${fmtRp(g.target_amount)}`;
  const gdC = 2 * Math.PI * 52;
  const ring = $('#gd-ring');
  if (ring) { ring.style.strokeDasharray = gdC.toFixed(1); ring.style.strokeDashoffset = (gdC * (1 - Math.min(100, g.percent || 0) / 100)).toFixed(1); }
  const tube = $('#gd-tube-fill');
  if (tube) tube.style.width = Math.min(100, g.percent || 0) + '%';
  const sisa = Math.max(0, Number(g.target_amount) - Number(g.saved));
  let meta = `Sisa ${fmtRp(sisa)}` + (g.deadline ? ' · Tenggat ' + fmtDate(g.deadline) : '');
  // Saran setoran per bulan agar tenggat tercapai (sesuai desain detail).
  if (g.deadline && sisa > 0) {
    const dl = new Date(String(g.deadline).slice(0, 10) + 'T00:00:00');
    const months = Math.max(1, Math.ceil((dl - new Date()) / (30 * 86400000)));
    meta += ` · Saran ${fmtRp(Math.ceil(sisa / months / 1000) * 1000)}/bln`;
  }
  $('#gd-meta').textContent = meta;
  // Status target (FR-GOAL-04): target tutup tidak bisa disetor,
  // diubah, dipakai, atau dibatalkan lagi.
  const closed = (g.status || 'aktif') !== 'aktif';
  const stWrap = $('#gd-status-wrap');
  if (stWrap) {
    stWrap.classList.toggle('hidden', !closed);
    $('#gd-status').textContent = g.status === 'selesai' ? 'Selesai — dana sudah dipakai' : 'Dibatalkan';
  }
  $('#gd-deposit-btn')?.classList.toggle('hidden', closed);
  $('#gd-close-row')?.classList.toggle('hidden', closed);
  $('#gd-edit')?.classList.toggle('hidden', closed);
  renderDeposits(g);
}

function renderDeposits(g) {
  $('#goal-deposits').innerHTML = (g.deposits || []).length
    ? g.deposits.map(d => `
      <div class="bill-row">
        <div><strong>${esc(d.note || 'Setoran')}</strong><p class="muted small">${fmtDate(d.date)}${d.wallet ? ' · ' + esc(d.wallet.name) : ''}</p></div>
        <div style="text-align:right"><strong class="in">+${fmtRp(d.amount)}</strong><br>
        <button class="link-btn danger-text" data-deposit-delete="${g.id}:${d.id}" type="button">Batalkan</button></div>
      </div>`).join('')
    : '<p class="muted">Belum ada setoran untuk target ini.</p>';
}

$('#gd-deposit-btn')?.addEventListener('click', () => {
  if (state.goalDetailId) selectDepositGoal(state.goalDetailId);
});
$('#gd-edit')?.addEventListener('click', () => {
  const g = state.goals.find(x => x.id === state.goalDetailId);
  if (!g) return;
  showApp('goals');
  const f = $('#form-goal');
  f.elements.id.value = g.id;
  f.elements.name.value = g.name;
  f.elements.target_amount.value = fmtMoneyInput(g.target_amount);
  f.elements.deadline.value = g.deadline ? String(g.deadline).slice(0, 10) : '';
  $('#goal-form-title').textContent = 'Ubah target';
  $('#goal-submit').textContent = 'Simpan perubahan';
  $('#goal-cancel-edit').classList.remove('hidden');
  setTimeout(() => moveGoalFormInto(g.id), 400);
  f.scrollIntoView({ behavior: 'smooth' });
});
$('#gd-delete')?.addEventListener('click', async () => {
  const g = state.goals.find(x => x.id === state.goalDetailId);
  if (!g) return;
  // Hapus tanpa modal (FR-TX-04): langsung + toast Urungkan.
  try {
    await api('/goals/' + g.id, { method: 'DELETE' });
    state.goalDetailId = null;
    showApp('goals');
    toastAction('Target dihapus.', 'Urungkan', async () => {
      try {
        await api('/goals/' + g.id + '/restore', { method: 'POST' });
        await loadGoals();
        toast('Target dikembalikan.');
      } catch (err) { toast(err.message); }
    });
  } catch (err) { toast(err.message); }
});

/* Pakai dana target (FR-GOAL-04): pengeluaran sungguhan + tutup target. */
let goalUseId = null;
function openGoalUseSheet(g) {
  goalUseId = g.id;
  $('#goal-use-title').textContent = 'Pakai dana: ' + g.name;
  const f = $('#form-goal-use');
  f.amount.value = fmtMoneyInput(g.saved);
  f.date.value = new Date().toISOString().slice(0, 10);
  f.note.value = '';
  formError(f, '');
  $('#goal-use-wallet').innerHTML = state.wallets.map(w => `<option value="${w.id}">${esc(w.name)} (${fmtRp(w.balance)})</option>`).join('');
  $('#goal-use-category').innerHTML = state.categories.filter(c => c.type === 'expense' && !c.hidden)
    .map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  $('#goal-use-overlay').classList.remove('hidden');
}
function closeGoalUseSheet() { $('#goal-use-overlay')?.classList.add('hidden'); }
$('#goal-use-close')?.addEventListener('click', closeGoalUseSheet);
$('#goal-use-overlay')?.addEventListener('click', (e) => { if (e.target.id === 'goal-use-overlay') closeGoalUseSheet(); });
$('#gd-use-btn')?.addEventListener('click', () => {
  const g = state.goals.find(x => x.id === state.goalDetailId);
  if (g) openGoalUseSheet(g);
});
$('#form-goal-use')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const g = state.goals.find(x => x.id === goalUseId);
  const body = {
    amount: parseMoney(form.amount.value),
    wallet_id: Number(form.wallet_id.value),
    category_id: Number(form.category_id.value),
    date: form.date.value,
    note: form.note.value.trim() || undefined,
  };
  if (!body.amount || body.amount <= 0) { formError(form, 'Isi nominal yang dipakai dulu.'); return; }
  formError(form, '');
  setBusy(form, true);
  try {
    await api('/goals/' + goalUseId + '/use', { method: 'POST', body });
    closeGoalUseSheet();
    await loadGoals();
    await loadWallets();
    if (state.goalDetailId === goalUseId) refreshGoalDetail();
    if (isDesktop()) { const g2 = state.goals.find(x => x.id === goalUseId); if (g2 && webGoalSel === g2.id) openGoalWebPanel(g2); }
    toast(`Dana target "${g ? g.name : ''}" dipakai dan tercatat sebagai pengeluaran. Target ditutup.`);
  } catch (err) { formError(form, err.message); }
  setBusy(form, false);
});
$('#gd-cancel-btn')?.addEventListener('click', async () => {
  const g = state.goals.find(x => x.id === state.goalDetailId);
  if (!g) return;
  if (!(await confirmDialog('Batalkan target?', `Target "${g.name}" akan ditutup tanpa pengeluaran apa pun. Dana ${fmtRp(g.saved)} yang tersisih kembali bebas dipakai. Riwayat setoran tetap tersimpan.`, 'Batalkan target'))) return;
  try {
    await api('/goals/' + g.id + '/cancel', { method: 'POST' });
    await loadGoals();
    refreshGoalDetail();
    if (isDesktop()) { const g2 = state.goals.find(x => x.id === g.id); if (g2 && webGoalSel === g2.id) openGoalWebPanel(g2); }
    toast('Target dibatalkan. Dananya kembali bebas dipakai.');
  } catch (err) { toast(err.message); }
});

function selectDepositGoal(id) {
  state.depositGoalId = id;
  const g = state.goals.find(x => x.id === id);
  const card = $('#goal-deposit-card');
  if (!g) { card.classList.add('hidden'); return; }
  $('#goal-deposit-title').textContent = 'Setor ke Target';
  $('#form-deposit [name="goal_id"]').value = id;
  const wsel = $('#deposit-wallet');
  if (wsel) wsel.innerHTML = state.wallets.map(w => `<option value="${w.id}">${esc(w.name)} (${fmtRp(w.balance)})</option>`).join('');
  const depDate = $('#form-deposit [name="date"]');
  if (!depDate.value) depDate.value = new Date().toISOString().slice(0, 10);
  card.classList.remove('hidden');
}

/* Chip jumlah cepat pada sheet setoran: menambahkan ke nominal. */
$$('#form-deposit [data-amount]').forEach(chip => chip.addEventListener('click', () => {
  const input = $('#form-deposit [name="amount"]');
  input.value = (Number(input.value) || 0) + Number(chip.dataset.amount);
}));

$('#goals-list')?.addEventListener('click', async (e) => {
  if (e.target.closest('#goals-first')) { $('#goal-add-btn')?.click(); return; }
  if (e.target.closest('#form-goal')) return;
  const dep = e.target.closest('[data-goal-deposit]');
  const ed = e.target.closest('[data-goal-edit]');
  const del = e.target.closest('[data-goal-delete]');
  const det = e.target.closest('[data-goal-detail]');
  if (det) { openGoalDetail(Number(det.dataset.goalDetail)); return; }
  if (!dep && !ed && !del) {
    const cardEl = e.target.closest('[data-goal-card]');
    if (cardEl) openGoalDetail(Number(cardEl.dataset.goalCard));
    return;
  }
  if (dep) selectDepositGoal(Number(dep.dataset.goalDeposit));
  if (ed) {
    const g = state.goals.find(x => x.id === Number(ed.dataset.goalEdit));
    if (!g) return;
    const f = $('#form-goal');
    f.elements.id.value = g.id;
    f.elements.name.value = g.name;
    f.elements.target_amount.value = fmtMoneyInput(g.target_amount);
    f.elements.deadline.value = g.deadline ? String(g.deadline).slice(0, 10) : '';
    $('#goal-form-title').textContent = 'Ubah target';
    $('#goal-submit').textContent = 'Simpan perubahan';
    $('#goal-cancel-edit').classList.remove('hidden');
    moveGoalFormInto(g.id);
    f.scrollIntoView({ behavior: 'smooth' });
  }
  if (del) {
    // Hapus tanpa modal (FR-TX-04): langsung + toast Urungkan.
    const g = state.goals.find(x => x.id === Number(del.dataset.goalDelete));
    if (g) {
      try {
        await api('/goals/' + g.id, { method: 'DELETE' });
        if (state.depositGoalId === g.id) $('#goal-deposit-card').classList.add('hidden');
        loadGoals();
        toastAction('Target dihapus.', 'Urungkan', async () => {
          try {
            await api('/goals/' + g.id + '/restore', { method: 'POST' });
            await loadGoals();
            toast('Target dikembalikan.');
          } catch (err) { toast(err.message); }
        });
      } catch (err) { toast(err.message); }
    }
  }
});

$('#goal-deposits')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-deposit-delete]');
  if (!btn) return;
  const [gid, did] = btn.dataset.depositDelete.split(':');
  const g = state.goals.find(x => x.id === Number(gid));
  if (await confirmDialog('Batalkan setoran?', `Nominal setoran ini akan dikurangi dari progres target ${g ? g.name : 'ini'}.`, 'Ya, batalkan')) {
    try {
      await api(`/goals/${gid}/deposits/${did}`, { method: 'DELETE' });
      await loadGoals();
      if (state.goalDetailId === Number(gid)) refreshGoalDetail();
      toastAction('Setoran dibatalkan.', 'Urungkan', async () => {
        try {
          await api(`/goals/${gid}/deposits/${did}/restore`, { method: 'POST' });
          await loadGoals();
          if (state.goalDetailId === Number(gid)) refreshGoalDetail();
          toast('Setoran dikembalikan.');
        } catch (err) { toast(err.message); }
      });
    } catch (err) { toast(err.message); }
  }
});

$('#goal-cancel-edit')?.addEventListener('click', () => {
  moveGoalFormHome();
  goalFormCardEl()?.classList.add('form-collapsed');
  $('#form-goal').reset();
  $('#form-goal').elements.id.value = '';
  $('#goal-form-title').textContent = 'Buat target baru';
  $('#goal-submit').textContent = 'Buat target';
  $('#goal-cancel-edit').classList.add('hidden');
});

$('#form-goal')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const data = Object.fromEntries(new FormData(form).entries());
  const id = data.id; delete data.id;
  if (!data.deadline) delete data.deadline;
  data.target_amount = parseMoney(data.target_amount);
  formError(form, '');
  setBusy(form, true);
  try {
    if (id) await api('/goals/' + id, { method: 'PUT', body: data });
    else await api('/goals', { method: 'POST', body: data });
    toast(id ? 'Target diperbarui.' : 'Target dibuat.');
    $('#goal-cancel-edit').click();
    loadGoals();
  } catch (err) { formError(form, err.message); }
  setBusy(form, false);
});

$('#form-deposit')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const data = Object.fromEntries(new FormData(form).entries());
  const gid = data.goal_id; delete data.goal_id;
  data.amount = parseMoney(data.amount);
  if (!data.date) delete data.date;
  if (!data.note) delete data.note;
  if (data.wallet_id) data.wallet_id = Number(data.wallet_id); else delete data.wallet_id;
  formError(form, '');
  setBusy(form, true);
  try {
    const goal = await api(`/goals/${gid}/deposits`, { method: 'POST', body: data });
    form.reset();
    $('#goal-deposit-card').classList.add('hidden');
    await loadGoals();
    if (state.goalDetailId === Number(gid)) refreshGoalDetail();
    toast(goal && Number(goal.percent) >= 100 ? 'Target tercapai! Setoran tercatat.' : 'Setoran tercatat.');
  } catch (err) { formError(form, err.message); }
  setBusy(form, false);
});


/* ================= Transaksi berulang ================= */
state.recurrings = [];

function fillRecSelects(type) {
  const w = $('#rec-wallet');
  w.innerHTML = state.wallets.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('');
  const cats = state.categories.filter(c => c.type === type && !c.hidden);
  $('#rec-category').innerHTML = '<option value="">— Tanpa kategori (otomatis: Lainnya) —</option>' +
    cats.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
}

async function loadRecurring() {
  fillRecSelects($('#rec-type').value);
  syncRecFormUI();
  const next = $('#form-recurring [name="next_run"]');
  if (!next.value) next.value = new Date().toISOString().slice(0, 10);
  try {
    state.recurrings = asArr(await api('/recurrings'));
    renderRecurring();
  } catch (err) { toast(err.message); }
}

function renderRecurring() {
  const box = $('#rec-list');
  if (!state.recurrings.length) {
    box.innerHTML = '<div class="empty"><div class="empty-ic"><span class="material-symbols-outlined">autorenew</span></div><p><strong>Belum ada transaksi berulang</strong></p><p class="muted">Pengeluaran rutin seperti kos atau langganan bisa tercatat sendiri tiap periode. Tambahkan pola pertama lewat formulir di bawah.</p></div>';
    renderRecSide();
    return;
  }
  const freqLabel = (r) => r.frequency === 'weekly' ? 'Mingguan' : `Bulanan · tgl ${r.day_of_month ?? '—'}`;
  // Web: pola tampil sebagai tabel (desain Berulang web).
  if (isDesktop()) {
    box.innerHTML = `<table class="tx-table rec-table"><thead><tr>
      <th>Pola</th><th>Frekuensi</th><th>Berikutnya</th><th>Kategori</th><th>Dompet</th><th class="num">Nominal</th><th>Aktif</th><th></th>
    </tr></thead><tbody>${state.recurrings.map(r => `<tr>
      <td><strong>${esc(r.note || 'Pola berulang')}</strong>${r.mode === 'confirm' ? '<br><span class="muted small">Konfirmasi dulu</span>' : ''}</td>
      <td>${freqLabel(r)}</td>
      <td>${fmtDate(r.next_run)}</td>
      <td>${esc(r.category?.name || '')}</td>
      <td>${esc(r.wallet?.name || '')}</td>
      <td class="num ${r.type}">${r.type === 'income' ? '+' : '−'}${fmtRp(r.amount)}</td>
      <td>${r.is_active ? 'Aktif' : 'Jeda'}</td>
      <td><div class="row-btns">
        <button class="link-btn" data-rec-toggle="${r.id}" type="button">${r.is_active ? 'Jeda' : 'Aktifkan'}</button>
        <button class="link-btn" data-rec-edit="${r.id}" type="button">Ubah</button>
        <button class="link-btn danger-text" data-rec-delete="${r.id}" type="button">Hapus</button>
      </div></td>
    </tr>`).join('')}</tbody></table>`;
    renderRecSide();
    return;
  }
  box.innerHTML = state.recurrings.map(r => `
    <div class="bill-row">
      <div>
        <strong>${esc(r.note || 'Pola berulang')}</strong>
        <p class="muted small">${esc(r.wallet?.name || '')} · ${freqLabel(r)} · berikutnya ${fmtDate(r.next_run)}${r.is_active ? '' : ' · <em>jeda</em>'}${r.mode === 'confirm' ? ' · konfirmasi dulu' : ''}</p>
      </div>
      <div class="rec-actions">
        <strong class="${r.type === 'income' ? 'in' : 'out'}">${r.type === 'income' ? '+' : '−'}${fmtRp(r.amount)}</strong>
        <div class="row-btns">
          <button class="link-btn" data-rec-toggle="${r.id}" type="button">${r.is_active ? 'Jeda' : 'Aktifkan'}</button>
          <button class="link-btn" data-rec-edit="${r.id}" type="button">Ubah</button>
          <button class="link-btn danger-text" data-rec-delete="${r.id}" type="button">Hapus</button>
        </div>
      </div>
    </div>`).join('');
  renderRecSide();
}

$('#rec-type')?.addEventListener('change', (e) => fillRecSelects(e.target.value));

/* Kontrol formulir Berulang gaya Stitch v1 (HP): segmen arah, chip, stepper. */
function syncRecFormUI() {
  const t = $('#rec-type')?.value;
  $$('#rec-type-seg button').forEach(b => b.classList.toggle('active', b.dataset.rectype === t));
  const f = $('#rec-freq')?.value;
  $$('#rec-freq-chips .cat-chip').forEach(ch => ch.classList.toggle('active', ch.dataset.freq === f));
  const sel = $('#rec-category');
  const box = $('#rec-cat-chips');
  if (sel && box) {
    box.innerHTML = [...sel.options].filter(o => o.value).map(o => `<button type="button" class="cat-chip${String(o.value) === String(sel.value) ? ' active' : ''}" data-reccat="${o.value}">${esc(o.textContent)}</button>`).join('');
    box.querySelectorAll('[data-reccat]').forEach(ch => ch.addEventListener('click', () => {
      sel.value = ch.dataset.reccat;
      box.querySelectorAll('.cat-chip').forEach(x => x.classList.toggle('active', x === ch));
    }));
  }
  const inp = $('#form-recurring')?.elements.remind_days_before;
  const val = $('#rec-remind-val');
  if (inp && val) val.textContent = (inp.value || 3) + ' hari';
}
$$('#rec-type-seg button').forEach(b => b.addEventListener('click', () => {
  const sel = $('#rec-type');
  sel.value = b.dataset.rectype;
  sel.dispatchEvent(new Event('change'));
  syncRecFormUI();
}));
$$('#rec-freq-chips .cat-chip').forEach(ch => ch.addEventListener('click', () => {
  const sel = $('#rec-freq');
  sel.value = ch.dataset.freq;
  sel.dispatchEvent(new Event('change'));
  syncRecFormUI();
}));
const recRemindStep = (d) => {
  const inp = $('#form-recurring').elements.remind_days_before;
  inp.value = Math.min(30, Math.max(0, Number(inp.value || 0) + d));
  syncRecFormUI();
};
$('#rec-remind-min')?.addEventListener('click', () => recRemindStep(-1));
$('#rec-remind-plus')?.addEventListener('click', () => recRemindStep(1));
$('#rec-freq')?.addEventListener('change', (e) => {
  $('#rec-dom-wrap').style.display = e.target.value === 'monthly' ? '' : 'none';
});

$('#rec-list')?.addEventListener('click', async (e) => {
  const tog = e.target.closest('[data-rec-toggle]');
  const ed = e.target.closest('[data-rec-edit]');
  const del = e.target.closest('[data-rec-delete]');
  if (tog) {
    const r = state.recurrings.find(x => x.id === Number(tog.dataset.recToggle));
    if (!r) return;
    try {
      await api('/recurrings/' + r.id, { method: 'PUT', body: { is_active: !r.is_active } });
      loadRecurring();
    } catch (err) { toast(err.message); }
  }
  if (ed) {
    const r = state.recurrings.find(x => x.id === Number(ed.dataset.recEdit));
    if (!r) return;
    fillRecSelects(r.type);
    const f = $('#form-recurring');
    f.elements.id.value = r.id;
    f.elements.note.value = r.note || '';
    f.elements.amount.value = fmtMoneyInput(r.amount);
    f.elements.type.value = r.type;
    fillRecSelects(r.type);
    f.elements.wallet_id.value = r.wallet_id;
    f.elements.category_id.value = r.category_id || '';
    f.elements.frequency.value = r.frequency;
    if (f.elements.mode) f.elements.mode.value = r.mode || 'auto';
    f.elements.day_of_month.value = r.day_of_month || 1;
    f.elements.next_run.value = String(r.next_run).slice(0, 10);
    f.elements.remind_days_before.value = r.remind_days_before;
    $('#rec-dom-wrap').style.display = r.frequency === 'monthly' ? '' : 'none';
    $('#rec-form-title').textContent = 'Ubah pola';
    syncRecFormUI();
    $('#rec-submit').textContent = 'Simpan perubahan';
    $('#rec-cancel-edit').classList.remove('hidden');
    $('#form-recurring')?.closest('.card')?.classList.remove('form-collapsed');
    f.scrollIntoView({ behavior: 'smooth' });
  }
  if (del) {
    // Hapus tanpa modal (FR-TX-04): langsung + toast Urungkan.
    const r = state.recurrings.find(x => x.id === Number(del.dataset.recDelete));
    if (r) {
      try {
        await api('/recurrings/' + r.id, { method: 'DELETE' });
        loadRecurring();
        toastAction('Pola dihapus.', 'Urungkan', async () => {
          try {
            await api('/recurrings/' + r.id + '/restore', { method: 'POST' });
            await loadRecurring();
            toast('Pola dikembalikan.');
          } catch (err) { toast(err.message); }
        });
      } catch (err) { toast(err.message); }
    }
  }
});

$('#rec-cancel-edit')?.addEventListener('click', () => {
  $('#form-recurring')?.closest('.card')?.classList.add('form-collapsed');
  $('#form-recurring').reset();
  $('#form-recurring').elements.id.value = '';
  $('#rec-form-title').textContent = 'Buat pola baru';
  $('#rec-submit').textContent = 'Buat pola';
  $('#rec-cancel-edit').classList.add('hidden');
});

$('#form-recurring')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const data = Object.fromEntries(new FormData(form).entries());
  const id = data.id; delete data.id;
  data.amount = parseMoney(data.amount);
  data.wallet_id = Number(data.wallet_id);
  data.category_id = data.category_id ? Number(data.category_id) : null;
  data.day_of_month = data.frequency === 'monthly' ? Number(data.day_of_month || 1) : null;
  data.remind_days_before = Number(data.remind_days_before || 3);
  formError(form, '');
  setBusy(form, true);
  try {
    if (id) await api('/recurrings/' + id, { method: 'PUT', body: data });
    else await api('/recurrings', { method: 'POST', body: data });
    toast(id ? 'Pola diperbarui.' : 'Pola dibuat — transaksi akan terbuat otomatis pada tanggalnya.');
    $('#rec-cancel-edit').click();
    loadRecurring();
  } catch (err) { formError(form, err.message); }
  setBusy(form, false);
});

/* ================= Laporan: PDF =================
   (Split bill pindah ke Utang & Piutang pada Fase 4 / FR-DEBT-09 —
   mesin hitungnya kini di lembar Bagi tagihan, bukan di Laporan.) */
async function downloadPdf(month) {
  const res = await fetch('/api/transactions/export-pdf?month=' + month, {
    headers: { 'Authorization': 'Bearer ' + state.token },
  });
  if (!res.ok) throw new Error('Ekspor PDF gagal.');
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'tabungly-' + month + '.pdf';
  a.click();
  URL.revokeObjectURL(a.href);
  toast('Berkas PDF diunduh.');
}

/* ================= Bagikan rekap bulanan (gambar) =================
   Kartu rekap digambar sebagai SVG (1080x1350) lalu diubah ke PNG
   lewat canvas — tanpa pustaka luar. Dibagikan lewat Web Share API
   bila tersedia, selain itu diunduh sebagai berkas PNG. */
let shareLogoInner = null;
async function getShareLogo() {
  if (shareLogoInner !== null) return shareLogoInner;
  try {
    const txt = await (await fetch('/app/icons/logo.svg')).text();
    shareLogoInner = txt.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  } catch { shareLogoInner = ''; }
  return shareLogoInner;
}

async function buildShareSvg() {
  const r = state.lastReport;
  const monthLabel = new Date(r.month + '-02T00:00:00').toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  const logo = await getShareLogo();
  const logoSvg = logo
    ? `<g transform="translate(76 66) scale(0.62)">${logo}</g>`
    : '<rect x="76" y="66" width="132" height="110" rx="26" fill="#34A853"/>';
  const topCat = r.topCat
    ? `<text x="116" y="862" font-size="24" letter-spacing="3" fill="#9DB4A8">PENGELUARAN TERBESAR</text>
       <text x="116" y="918" font-size="42" font-weight="700" fill="#FAFAF8">${esc(String(r.topCat.kategori || '').slice(0, 24))}</text>
       <text x="964" y="918" font-size="42" font-weight="700" fill="#FAFAF8" text-anchor="end">${esc(fmtRp(r.topCat.total))}</text>`
    : `<text x="116" y="900" font-size="34" fill="#B9E8CF">Belum ada pengeluaran bulan ini</text>`;
  const g = (state.goals || []).slice().sort((x, y) => (y.percent || 0) - (x.percent || 0))[0];
  const goalSvg = g ? `
    <text x="76" y="1046" font-size="26" letter-spacing="2" fill="#9DB4A8">TARGET — ${esc(String(g.name || '').toUpperCase().slice(0, 26))}</text>
    <rect x="76" y="1066" width="928" height="30" rx="15" fill="#FFFFFF" opacity="0.10"/>
    <rect x="76" y="1066" width="${Math.max(30, 928 * Math.min(100, g.percent || 0) / 100)}" height="30" rx="15" fill="url(#liquidGrad)"/>
    <text x="76" y="1140" font-size="28" fill="#B9E8CF">${g.percent || 0}% terkumpul · ${esc(fmtRp(g.saved || 0))} dari ${esc(fmtRp(g.target_amount || 0))}</text>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350" font-family="Poppins, Arial, sans-serif">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#123B2D"/><stop offset="55%" stop-color="#0D2620"/><stop offset="100%" stop-color="#081A14"/>
    </linearGradient>
    <radialGradient id="glowGrad" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0%" stop-color="#34A853" stop-opacity="0.32"/><stop offset="100%" stop-color="#34A853" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="liquidGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#34A853"/><stop offset="100%" stop-color="#7ED3A7"/>
    </linearGradient>
  </defs>
  <rect width="1080" height="1350" fill="url(#bgGrad)"/>
  <circle cx="960" cy="90" r="330" fill="url(#glowGrad)"/>
  <circle cx="60" cy="1230" r="300" fill="url(#glowGrad)"/>
  ${logoSvg}
  <text x="238" y="128" font-size="52" font-weight="800" fill="#FAFAF8">Tabungly</text>
  <text x="240" y="170" font-size="27" fill="#9DB4A8">Rekap keuangan bulanan</text>
  <text x="76" y="308" font-size="27" letter-spacing="6" fill="#7ED3A7">REKAP BULANAN</text>
  <text x="76" y="382" font-size="66" font-weight="800" fill="#FAFAF8">${esc(monthLabel)}</text>
  <text x="76" y="478" font-size="26" letter-spacing="3" fill="#9DB4A8">SISA BULAN INI</text>
  <text x="76" y="566" font-size="88" font-weight="800" fill="${Number(r.sisa) < 0 ? '#F0766B' : '#FAFAF8'}">${esc(fmtRp(r.sisa))}</text>
  <rect x="76" y="622" width="928" height="1" fill="#B6F2D7" opacity="0.18"/>
  <text x="76" y="692" font-size="26" letter-spacing="2" fill="#9DB4A8">PEMASUKAN</text>
  <text x="76" y="752" font-size="46" font-weight="700" fill="#4CC38A">+${esc(fmtRp(r.masuk))}</text>
  <text x="560" y="692" font-size="26" letter-spacing="2" fill="#9DB4A8">PENGELUARAN</text>
  <text x="560" y="752" font-size="46" font-weight="700" fill="#F0766B">−${esc(fmtRp(r.keluar))}</text>
  <rect x="76" y="806" width="928" height="152" rx="28" fill="#FFFFFF" opacity="0.05"/>
  <rect x="76" y="806" width="928" height="152" rx="28" fill="none" stroke="#B6F2D7" stroke-opacity="0.16"/>
  ${topCat}
  ${goalSvg}
  <rect x="76" y="1216" width="928" height="1" fill="#B6F2D7" opacity="0.18"/>
  <text x="76" y="1272" font-size="29" font-style="italic" fill="#7ED3A7">Uang terkumpul, tumbuh bersama.</text>
  <text x="1004" y="1272" font-size="29" fill="#9DB4A8" text-anchor="end">tabungly.me</text>
</svg>`;
}

async function shareCardBlob(svg) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
    const canvas = document.createElement('canvas');
    canvas.width = 1080; canvas.height = 1350;
    canvas.getContext('2d').drawImage(img, 0, 0, 1080, 1350);
    return await new Promise(res => canvas.toBlob(res, 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}

let shareSvgCache = '';
$('#report-share')?.addEventListener('click', async () => {
  if (!state.lastReport) { toast('Data laporan belum tersedia.'); return; }
  shareSvgCache = await buildShareSvg();
  $('#share-preview').innerHTML = shareSvgCache;
  $('#share-overlay').classList.remove('hidden');
});
function closeShare() { $('#share-overlay')?.classList.add('hidden'); }
$('#share-close')?.addEventListener('click', closeShare);
$('#share-overlay')?.addEventListener('click', (e) => { if (e.target.id === 'share-overlay') closeShare(); });
async function downloadShareCard() {
  const blob = await shareCardBlob(shareSvgCache);
  if (!blob) { toast('Gambar gagal dibuat.'); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'rekap-tabungly-' + (state.lastReport ? state.lastReport.month : 'bulanan') + '.png';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
$('#share-download')?.addEventListener('click', downloadShareCard);
$('#share-send')?.addEventListener('click', async () => {
  const blob = await shareCardBlob(shareSvgCache);
  if (!blob) { toast('Gambar gagal dibuat.'); return; }
  const file = new File([blob], 'rekap-tabungly.png', { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Rekap Tabungly' }); } catch { /* pengguna membatalkan */ }
  } else {
    await downloadShareCard();
  }
});

$('#report-export-pdf')?.addEventListener('click', async () => {
  try { await downloadPdf($('#report-month').value || monthNow()); }
  catch (err) { toast(err.message); }
});

/* ================= Profil: masukan + instal ================= */
$('#profile-feedback')?.addEventListener('click', () => showApp('feedback'));
$('#form-feedback')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const data = Object.fromEntries(new FormData(form).entries());
  formError(form, '');
  setBusy(form, true);
  try {
    const r = await api('/feedback', { method: 'POST', body: data });
    form.reset();
    const ok = form.querySelector('.success');
    ok.textContent = r.message || 'Terima kasih, masukan terkirim.';
    ok.classList.remove('hidden');
  } catch (err) { formError(form, err.message); }
  setBusy(form, false);
});

let deferredInstall = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e;
  $('#profile-install')?.classList.remove('hidden');
});
$('#profile-install')?.addEventListener('click', async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  await deferredInstall.userChoice;
  deferredInstall = null;
  $('#profile-install')?.classList.add('hidden');
});

/* ================= Rekap Minggu Ini ================= */
async function loadRekap() {
  const wk = weekRange(0);
  const prev = weekRange(-1);
  const fmtShort = (d) => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
  $('#rekap-range').textContent = `${fmtShort(wk.monday)} – ${fmtShort(wk.sunday)} ${wk.sunday.getFullYear()}`;
  try {
    const [cur, prv] = await Promise.all([
      api(`/transactions?from=${wk.from}&to=${wk.to}&per_page=200`),
      api(`/transactions?from=${prev.from}&to=${prev.to}&per_page=200`),
    ]);
    const expenses = cur.data.filter(t => t.type === 'expense');
    const total = expenses.reduce((a, t) => a + Number(t.amount), 0);
    $('#rekap-total').textContent = '−' + fmtRp(total);
    const prevTotal = prv.data.filter(t => t.type === 'expense').reduce((a, t) => a + Number(t.amount), 0);
    const trend = $('#rekap-trend');
    if (prevTotal > 0) {
      const pct = Math.round((total - prevTotal) / prevTotal * 100);
      trend.textContent = pct > 0 ? `↗ +${pct}%` : pct < 0 ? `↘ ${pct}%` : '— 0%';
      trend.className = 'trend-chip' + (pct < 0 ? ' down' : pct === 0 ? ' flat' : '');
    } else {
      trend.textContent = 'Minggu pertama tercatat';
      trend.className = 'trend-chip flat';
    }
    // Batang harian Senin–Minggu
    const perDay = [0, 0, 0, 0, 0, 0, 0];
    expenses.forEach(t => {
      const d = new Date(String(t.date).slice(0, 10) + 'T00:00:00');
      perDay[(d.getDay() + 6) % 7] += Number(t.amount);
    });
    const maxDay = Math.max(...perDay, 1);
    const labels = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
    const todayIdx = (new Date().getDay() + 6) % 7;
    const bigDayIdx = perDay.indexOf(Math.max(...perDay));
    const mdEl = $('#rekap-maxday');
    if (mdEl) mdEl.textContent = perDay[bigDayIdx] > 0 ? `${labels[bigDayIdx]}: ${fmtRp(perDay[bigDayIdx])}` : '';
    $('#rekap-days').innerHTML = perDay.map((v, i) => `
      <div class="rekap-day ${i === todayIdx ? 'today' : ''} ${i === bigDayIdx && v > 0 ? 'max' : ''}">
        <div class="rd-bar" style="height:${Math.max(5, Math.round(v / maxDay * 104))}px"></div>
        <span class="rd-lab">${labels[i]}</span>
      </div>`).join('');
    // 3 kategori teratas
    const perCat = new Map();
    expenses.forEach(t => {
      const name = t.category ? t.category.name : 'Lainnya';
      perCat.set(name, (perCat.get(name) || 0) + Number(t.amount));
    });
    const top = [...perCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
    $('#rekap-top').innerHTML = top.length ? top.map(([name, v]) => `
      <div class="bill-row"><span class="rk-ic"><span class="material-symbols-outlined">${catIcon(name)}</span></span><div><strong>${esc(name)}</strong><p class="muted small">${total ? Math.round(v / total * 100) : 0}% dari minggu ini</p></div><strong class="rk-amt">−${fmtRp(v)}</strong></div>`).join('')
      : '<p class="muted">Belum ada pengeluaran minggu ini.</p>';
    // Kalimat wawasan sederhana berbasis aturan (bukan AI)
    if (expenses.length && total > 0) {
      const bigIdx = perDay.indexOf(Math.max(...perDay));
      const topCat = top[0];
      $('#rekap-insight').textContent = `Pengeluaran terbesar minggu ini terjadi pada hari ${['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'][bigIdx]}${topCat ? `, dan kategori teratas adalah ${topCat[0]} (${fmtRp(topCat[1])})` : ''}.`;
    } else {
      $('#rekap-insight').textContent = 'Belum ada pengeluaran minggu ini — awal yang tenang.';
    }
  } catch (err) {
    $('#rekap-insight').textContent = err.message;
  }
}

/* ================= Pengaturan: Preferensi & Notifikasi ================= */
function fillCycleOptions(sel, value) {
  if (!sel) return;
  sel.innerHTML = Array.from({ length: 28 }, (_, i) =>
    `<option value="${i + 1}" ${Number(value) === i + 1 ? 'selected' : ''}>Tanggal ${i + 1}</option>`).join('');
}

async function savePref(patch, savedEl) {
  try {
    state.prefs = await api('/preferences', { method: 'PUT', body: patch });
    if (savedEl) {
      savedEl.classList.remove('hidden');
      setTimeout(() => savedEl.classList.add('hidden'), 1600);
    }
  } catch (err) { toast(err.message); }
}

function loadPrefsView() {
  const p = state.prefs || {};
  fillCycleOptions($('#pref-cycle'), p.cycle_day || 1);
  const map = { 'ntf-bills': 'notify_bills', 'ntf-reports': 'notify_reports', 'ntf-goals': 'notify_goals', 'ntf-ai': 'notify_ai' };
  Object.entries(map).forEach(([id, key]) => {
    const el = document.getElementById(id);
    if (el) el.checked = p[key] !== false;
  });
  const inc = $('#pref-income');
  if (inc) inc.value = p.monthly_income ? fmtMoneyInput(p.monthly_income) : '';
  const pd = $('#pref-dark');
  if (pd) pd.checked = resolvedDark();
  // Fase 3: pratinjau rentang periode, segmen tema, dan peleburan
  // kartu Notifikasi ke Preferensi (struktur baru).
  paintPeriodPreview();
  paintThemeSeg2();
  maybeMoveNotifCard();
  // Fase 5: saklar push mencerminkan langganan nyata peramban ini.
  refreshPushToggle();
}
$('#pref-cycle')?.addEventListener('change', (e) => {
  paintPeriodPreview();
  savePref({ cycle_day: Number(e.target.value) }, $('#pref-saved'));
});
$('#pref-dark')?.addEventListener('change', (e) => {
  const mode = e.target.checked ? 'gelap' : 'terang';
  try { localStorage.setItem('tabungly_theme', mode); } catch { /* abaikan */ }
  if (state.prefs) state.prefs.theme = mode;
  applyTheme();
  savePref({ theme: mode }, $('#pref-saved-theme'));
});
$('#pref-income')?.addEventListener('change', (e) => {
  const v = parseMoney(e.target.value) || null;
  e.target.value = v ? fmtMoneyInput(v) : '';
  savePref({ monthly_income: v }, $('#pref-saved')).then(() => { if (state.view === 'home') loadHome(); });
});
[['ntf-bills', 'notify_bills'], ['ntf-reports', 'notify_reports'], ['ntf-goals', 'notify_goals'], ['ntf-ai', 'notify_ai']]
  .forEach(([id, key]) => {
    document.getElementById(id)?.addEventListener('change', (e) =>
      savePref({ [key]: e.target.checked }, $('#ntf-saved')));
  });

/* ================= Web Push (Fase 5) =================
   Saklar "Notifikasi push" di Preferensi > Pengingat. Keadaan
   saklar selalu mencerminkan langganan NYATA di PushManager
   peramban ini, bukan sekadar preferensi server. */
function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}
function urlB64ToUint8(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}
async function refreshPushToggle() {
  const tgl = document.getElementById('ntf-push');
  const note = document.getElementById('ntf-push-note');
  if (!tgl) return;
  if (!pushSupported()) {
    tgl.checked = false;
    tgl.disabled = true;
    if (note) note.textContent = 'Peramban ini tidak mendukung notifikasi push — pengingat hanya tampil di dalam aplikasi (lonceng & kartu Beranda).';
    return;
  }
  tgl.disabled = false;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    tgl.checked = !!sub;
    if (note) note.textContent = sub
      ? 'Pengingat tagihan & utang jatuh tempo didorong ke perangkat ini.'
      : 'Dorong pengingat tagihan & utang jatuh tempo ke perangkat ini.';
  } catch { tgl.checked = false; }
}
document.getElementById('ntf-push')?.addEventListener('change', async (e) => {
  const tgl = e.target;
  try {
    const reg = await navigator.serviceWorker.ready;
    if (tgl.checked) {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { tgl.checked = false; toast('Izin notifikasi tidak diberikan peramban.'); return; }
      const res = await api('/push/key');
      if (!res.public_key) { tgl.checked = false; toast('Notifikasi push belum dikonfigurasi di server.'); return; }
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8(res.public_key) });
      await api('/push/subscribe', { method: 'POST', body: sub.toJSON() });
      toast('Notifikasi push aktif di perangkat ini.');
    } else {
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await api('/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }).catch(() => {});
        await sub.unsubscribe();
      }
      toast('Notifikasi push dimatikan di perangkat ini.');
    }
  } catch (err) { toast(err.message); }
  refreshPushToggle();
});

/* ================= Anggaran per kategori (FR-BUD-01, Fase 5) ================= */
function budgetItemHtml(b, withActions) {
  const pct = Math.max(0, Number(b.percent) || 0);
  const cls = pct >= 100 ? 'over' : pct >= 80 ? 'warn' : '';
  return `<div class="budget-item">
    <div class="budget-top"><strong>${esc(b.category_name || '')}</strong><span class="muted small">${fmtRp(b.spent)} / ${fmtRp(b.monthly_amount)} · ${pct}%</span></div>
    <div class="budget-bar ${cls}"><i style="width:${Math.min(100, pct)}%"></i></div>
    ${withActions ? `<div class="row-btns" style="margin-top:.4rem"><button class="btn ghost" type="button" data-budget-edit="${b.category_id}">Ubah</button></div>` : ''}
  </div>`;
}
async function loadBudgets() {
  try { state.budgets = await api('/budgets'); } catch { state.budgets = null; }
  return state.budgets;
}
async function renderBudgets() {
  const sel = $('#budget-cat');
  if (sel) {
    const cur = sel.value;
    sel.innerHTML = state.categories.filter(c => c.type === 'expense')
      .map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
    if (cur) sel.value = cur;
  }
  const list = $('#budget-list');
  if (!list) return;
  const data = await loadBudgets();
  const rows = data && Array.isArray(data.budgets) ? data.budgets : [];
  list.innerHTML = rows.length ? rows.map(b => budgetItemHtml(b, true)).join('')
    : '<p class="muted">Belum ada anggaran. Pilih kategori di bawah lalu tetapkan batasnya.</p>';
  list.querySelectorAll('[data-budget-edit]').forEach(btn => btn.addEventListener('click', () => {
    const b = rows.find(r => r.category_id === Number(btn.dataset.budgetEdit));
    if (!b) return;
    if (sel) sel.value = String(b.category_id);
    const form = $('#form-budget');
    if (form) { form.monthly_amount.value = fmtMoneyInput(b.monthly_amount); form.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    $('#budget-delete')?.classList.remove('hidden');
  }));
}
async function paintReportBudgets() {
  const data = await loadBudgets();
  const rows = data && Array.isArray(data.budgets) ? data.budgets : [];
  const card = $('#report-budgets-card');
  if (card) {
    if (!rows.length) {
      card.classList.add('hidden');
    } else {
      const per = $('#report-budgets-period');
      if (per && data.periode) per.textContent = 'Periode ' + fmtDate(data.periode.dari) + ' – ' + fmtDate(data.periode.sampai);
      $('#report-budgets').innerHTML = rows.map(b => budgetItemHtml(b, false)).join('');
      card.classList.remove('hidden');
    }
  }
  // Web: salinan Stitch .report-web dilukis terpisah oleh
  // renderReportWeb, jadi bagian anggaran disisipkan ke sana juga.
  const main = document.querySelector('.report-web main');
  if (main) {
    let sec = document.getElementById('report-budgets-web');
    if (!rows.length) {
      sec?.remove();
    } else {
      if (!sec) {
        sec = document.createElement('section');
        sec.id = 'report-budgets-web';
        sec.setAttribute('aria-label', 'Anggaran per Kategori');
        sec.className = 'bg-card/75 backdrop-blur-xl backdrop-saturate-150 border border-border rounded-lg shadow-lg shadow-primary/10 ring-1 ring-inset ring-card/80 p-5 flex flex-col gap-4';
        main.appendChild(sec);
      }
      sec.innerHTML = '<h3 class="font-headline text-title-md text-on-surface">Anggaran per Kategori</h3>'
        + rows.map(b => budgetItemHtml(b, false)).join('');
    }
  }
}
$('#form-budget')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const catId = Number(form.category_id.value);
  const amount = parseMoney(form.monthly_amount.value);
  const err = form.querySelector('.error');
  if (!catId || !amount) {
    err.textContent = 'Pilih kategori dan isi batas yang valid.';
    err.classList.remove('hidden');
    return;
  }
  err.classList.add('hidden');
  try {
    await api('/budgets/' + catId, { method: 'PUT', body: { monthly_amount: amount } });
    toast('Anggaran disimpan.');
    $('#budget-delete')?.classList.remove('hidden');
    renderBudgets();
  } catch (e2) { err.textContent = e2.message; err.classList.remove('hidden'); }
});
$('#budget-cat')?.addEventListener('change', () => {
  const rows = state.budgets && Array.isArray(state.budgets.budgets) ? state.budgets.budgets : [];
  const b = rows.find(r => r.category_id === Number($('#budget-cat').value));
  const form = $('#form-budget');
  if (form) form.monthly_amount.value = b ? fmtMoneyInput(b.monthly_amount) : '';
  $('#budget-delete')?.classList.toggle('hidden', !b);
});
$('#budget-delete')?.addEventListener('click', async () => {
  const catId = Number($('#budget-cat')?.value);
  if (!catId) return;
  try {
    await api('/budgets/' + catId, { method: 'DELETE' });
    toast('Anggaran dihapus.');
    const form = $('#form-budget');
    if (form) form.monthly_amount.value = '';
    $('#budget-delete')?.classList.add('hidden');
    renderBudgets();
  } catch (err) { toast(err.message); }
});

/* ================= Pengaturan: AI ================= */
function loadAiSettings() {
  const p = state.prefs || {};
  const tgl = $('#ai-set-enabled');
  if (tgl) tgl.checked = p.ai_enabled !== false;
  const freq = $('#ai-set-frequency');
  if (freq) freq.value = p.ai_frequency || 'mingguan';
  $('#ai-cleared')?.classList.add('hidden');
}

$('#ai-set-enabled')?.addEventListener('change', (e) => savePref({ ai_enabled: e.target.checked }));
$('#ai-set-frequency')?.addEventListener('change', (e) => savePref({ ai_frequency: e.target.value }));
$('#ai-clear-history')?.addEventListener('click', async () => {
  if (!(await confirmDialog('Hapus riwayat insight?', 'Semua hasil analisis AI yang tersimpan akan dihapus. Anda bisa meminta analisis baru kapan saja.', 'Hapus'))) return;
  try {
    await api('/ai/insights', { method: 'DELETE' });
    $('#ai-cleared')?.classList.remove('hidden');
    toast('Riwayat insight dihapus.');
  } catch (err) { toast(err.message); }
});

/* ================= Utang & piutang ================= */
let debtTab = 'piutang';
let debtDetail = null;

async function loadDebts() {
  try {
    state.debts = asArr(await api('/debts'));
    fillDebtWalletOptions();
    renderDebts();
  } catch (e) { toastError(e.message); }
}
function fillDebtWalletOptions() {
  const sel = $('#debt-wallet');
  if (!sel) return;
  const cur = sel.value;
  sel.innerHTML = '<option value="">Tidak ditautkan — saldo tidak bergerak</option>' +
    (state.wallets || []).map(w => `<option value="${w.id}">${esc(w.name)}</option>`).join('');
  sel.value = cur;
}
function debtDueChip(d) {
  if (!d.due_date || d.status === 'lunas') return '';
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const due = new Date(d.due_date + 'T00:00:00');
  const days = Math.round((due - today) / 86400000);
  if (days < 0) return `<span class="debt-chip late">Lewat ${-days} hari</span>`;
  if (days === 0) return '<span class="debt-chip late">Jatuh tempo hari ini</span>';
  if (days <= 3) return `<span class="debt-chip soon">${days} hari lagi</span>`;
  return `<span class="debt-chip">${fmtDate(d.due_date)}</span>`;
}
function renderDebts() {
  const all = state.debts || [];
  const open = all.filter(d => d.status !== 'lunas');
  const sum = (dir) => open.filter(d => d.direction === dir).reduce((x, d) => x + Number(d.remaining || 0), 0);
  const cnt = (dir) => open.filter(d => d.direction === dir).length;
  const sp = $('#debt-sum-piutang'); if (sp) sp.textContent = fmtRp(sum('piutang'));
  const spn = $('#debt-sum-piutang-n'); if (spn) spn.textContent = cnt('piutang') + ' catatan belum lunas';
  const su = $('#debt-sum-utang'); if (su) su.textContent = fmtRp(sum('utang'));
  const sun = $('#debt-sum-utang-n'); if (sun) sun.textContent = cnt('utang') + ' catatan belum lunas';
  $$('#debt-tabs [data-dtab]').forEach(b => b.classList.toggle('active', b.dataset.dtab === debtTab));
  const rows = debtTab === 'lunas' ? all.filter(d => d.status === 'lunas') : open.filter(d => d.direction === debtTab);
  const box = $('#debts-list');
  if (!box) return;
  if (!rows.length) {
    box.innerHTML = `<div class="card empty"><div class="empty-ic"><span class="material-symbols-outlined">handshake</span></div><p><strong>${debtTab === 'lunas' ? 'Belum ada yang lunas' : 'Belum ada catatan'}</strong></p><p class="muted">${debtTab === 'lunas' ? 'Utang yang selesai dibayar akan tampil di sini.' : 'Piutang = uang yang Anda pinjamkan ke orang lain. Utang saya = uang yang Anda pinjam. Gunakan tombol + Utang untuk mencatat yang pertama.'}</p></div>`;
    return;
  }
  box.innerHTML = rows.map(d => {
    const pct = d.amount ? Math.min(100, Math.round((Number(d.paid_amount) || 0) / Number(d.amount) * 100)) : 0;
    return `<div class="card debt-row" data-debt="${d.id}">
      <div class="debt-row-top"><span class="debt-name">${esc(d.person_name)}</span>${debtDueChip(d)}</div>
      <p class="debt-remain">${fmtRp(d.remaining)} <span class="muted small">sisa</span></p>
      <div class="goal-tube"><div class="goal-tube-fill" style="width:${pct}%"></div></div>
      <p class="muted small">Terbayar ${fmtRp(d.paid_amount)} dari ${fmtRp(d.amount)}${d.status === 'lunas' ? ' · LUNAS' : ''}</p>
    </div>`;
  }).join('');
  $$('#debts-list [data-debt]').forEach(el => el.addEventListener('click', () => openDebtDetail(Number(el.dataset.debt))));
}
$$('#debt-tabs [data-dtab]').forEach(b => b.addEventListener('click', () => { debtTab = b.dataset.dtab; renderDebts(); }));
$$('#debt-dir-seg [data-ddir]').forEach(b => b.addEventListener('click', () => {
  $('#form-debt').direction.value = b.dataset.ddir;
  $$('#debt-dir-seg [data-ddir]').forEach(x => x.classList.toggle('active', x === b));
}));
function resetDebtForm() {
  const f = $('#form-debt');
  f.reset();
  f.id.value = '';
  const wsel = $('#debt-wallet');
  if (wsel) { wsel.disabled = false; wsel.value = ''; }
  f.direction.value = 'piutang';
  $$('#debt-dir-seg [data-ddir]').forEach(x => x.classList.toggle('active', x.dataset.ddir === 'piutang'));
  $('#debt-dir-seg').classList.remove('hidden');
  $('#debt-form-title').textContent = 'Catat utang baru';
  $('#debt-submit').textContent = 'Simpan catatan';
  $('#debt-cancel-edit').classList.add('hidden');
}
function toggleDebtForm(force) {
  const card = $('#form-debt').closest('.card');
  const willOpen = force !== undefined ? force : card.classList.contains('form-collapsed');
  card.classList.toggle('form-collapsed', !willOpen);
  if (willOpen) setTimeout(() => $('#form-debt').scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
}
$('#debt-add-btn')?.addEventListener('click', () => { if (!$('#form-debt').id.value) resetDebtForm(); toggleDebtForm(); });
$('#btn-debt-add-head')?.addEventListener('click', () => $('#debt-add-btn').click());
$('#debt-cancel-edit')?.addEventListener('click', () => { resetDebtForm(); toggleDebtForm(false); if (debtDetail) showApp('debt-detail'); });
moneyify($('#form-debt').amount, false);
$('#form-debt').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const err = f.querySelector('.error');
  const wasEdit = !!f.id.value;
  const payload = {
    direction: f.direction.value,
    person_name: f.person_name.value.trim(),
    amount: parseMoney(f.amount.value),
    due_date: f.due_date.value || null,
    note: f.note.value.trim() || null,
  };
  if (!wasEdit) payload.wallet_id = f.wallet_id.value ? Number(f.wallet_id.value) : null;
  try {
    if (wasEdit) await api('/debts/' + f.id.value, { method: 'PUT', body: payload });
    else await api('/debts', { method: 'POST', body: payload });
    err.classList.add('hidden');
    resetDebtForm();
    toggleDebtForm(false);
    await loadDebts();
    toast(wasEdit ? 'Catatan utang diubah.' : 'Catatan utang tersimpan.');
    if (wasEdit && debtDetail) openDebtDetail(debtDetail.id);
  } catch (e2) { err.textContent = e2.message; err.classList.remove('hidden'); }
});
async function openDebtDetail(id) {
  try {
    debtDetail = await api('/debts/' + id);
    renderDebtDetail();
    showApp('debt-detail');
  } catch (e) { toastError(e.message); }
}
function renderDebtDetail() {
  const d = debtDetail;
  if (!d) return;
  $('#dd-name').textContent = d.person_name;
  $('#dd-dir-label').textContent = d.direction === 'piutang' ? 'Piutang — orang ini berutang ke saya' : 'Utang saya ke orang ini';
  $('#dd-remaining').textContent = fmtRp(d.remaining);
  const pct = d.amount ? Math.min(100, Math.round((Number(d.paid_amount) || 0) / Number(d.amount) * 100)) : 0;
  $('#dd-tube-fill').style.width = pct + '%';
  $('#dd-amounts').textContent = `Terbayar ${fmtRp(d.paid_amount)} dari total ${fmtRp(d.amount)} (${pct}%)`;
  const bits = ['Dicatat ' + fmtDate(String(d.created_at || '').slice(0, 10))];
  if (d.wallet_id) { const w = (state.wallets || []).find(x => x.id === d.wallet_id); if (w) bits.push('Dompet ' + w.name); }
  if (d.due_date) bits.push('Jatuh tempo ' + fmtDate(d.due_date));
  if (d.status === 'lunas') bits.push('LUNAS');
  $('#dd-meta').textContent = bits.join(' · ');
  const note = $('#dd-note');
  if (d.note) { note.textContent = '“' + d.note + '”'; note.classList.remove('hidden'); } else note.classList.add('hidden');
  $('#dd-pay-btn').classList.toggle('hidden', d.status === 'lunas');
  // FR-DEBT-08: tombol Salin pesan tagih tampil untuk piutang berstatus aktif.
  $('#dd-copy-btn')?.classList.toggle('hidden', !(d.direction === 'piutang' && d.status !== 'lunas'));
  const box = $('#debt-payments');
  const pays = d.payments || [];
  if (!pays.length) { box.innerHTML = '<p class="muted">Belum ada pembayaran.</p>'; return; }
  box.innerHTML = pays.map(pay => {
    const w = (state.wallets || []).find(x => x.id === pay.wallet_id);
    return `<div class="pay-row"><div><p><strong>${fmtRp(pay.amount)}</strong>${w ? ` <span class="debt-chip">${esc(w.name)}</span>` : ''}</p><p class="muted small">${fmtDate(pay.date)}${pay.note ? ' · ' + esc(pay.note) : ''}</p></div><button class="pay-del" type="button" data-pay="${pay.id}" aria-label="Hapus pembayaran"><span class="material-symbols-outlined">delete</span></button></div>`;
  }).join('');
  $$('#debt-payments [data-pay]').forEach(b => b.addEventListener('click', () => deletePayment(Number(b.dataset.pay))));
}
$('#dd-edit')?.addEventListener('click', () => {
  const d = debtDetail;
  if (!d) return;
  const f = $('#form-debt');
  resetDebtForm();
  f.id.value = d.id;
  f.direction.value = d.direction;
  $$('#debt-dir-seg [data-ddir]').forEach(x => x.classList.toggle('active', x.dataset.ddir === d.direction));
  $('#debt-dir-seg').classList.add('hidden');
  f.person_name.value = d.person_name;
  f.amount.value = fmtMoneyInput(d.amount);
  const wsel = $('#debt-wallet');
  if (wsel) { fillDebtWalletOptions(); wsel.value = d.wallet_id ? String(d.wallet_id) : ''; wsel.disabled = true; }
  f.due_date.value = d.due_date ? String(d.due_date).slice(0, 10) : '';
  f.note.value = d.note || '';
  $('#debt-form-title').textContent = 'Ubah catatan utang';
  $('#debt-submit').textContent = 'Simpan perubahan';
  $('#debt-cancel-edit').classList.remove('hidden');
  showApp('debts');
  toggleDebtForm(true);
});
$('#dd-copy-btn')?.addEventListener('click', async () => {
  const d = debtDetail;
  if (!d) return;
  const remaining = Number(d.amount || 0) - Number(d.paid_amount || 0);
  try {
    await navigator.clipboard.writeText(tagihMessage({ person_name: d.person_name, remaining, due_date: d.due_date }));
    toast('Pesan tagih tersalin.');
  } catch { toast('Gagal menyalin — peramban menolak akses papan klip.'); }
});
$('#dd-delete')?.addEventListener('click', async () => {
  const d = debtDetail;
  if (!d) return;
  // Hapus tanpa modal (FR-TX-04): langsung + toast Urungkan.
  try {
    await api('/debts/' + d.id, { method: 'DELETE' });
    debtDetail = null;
    showApp('debts');
    loadDebts();
    toastAction('Catatan utang dihapus.', 'Urungkan', async () => {
      await api('/debts/' + d.id + '/restore', { method: 'POST' });
      loadDebts();
    });
  } catch (e) { toastError(e.message); }
});
moneyify($('#form-debt-pay').amount, false);
/* Buka lembar pembayaran untuk catatan utang tertentu (dipakai
   tombol detail DAN aksi [Bayar] pada Perlu dicek). */
function openDebtPaySheet(d) {
  if (!d) return;
  debtDetail = d;
  const f = $('#form-debt-pay');
  f.reset();
  f.date.value = new Date().toISOString().slice(0, 10);
  $('#debt-pay-wallet').innerHTML = '<option value="">Tidak ditautkan — hanya catatan</option>' +
    (state.wallets || []).map(w => `<option value="${w.id}">${esc(w.name)}</option>`).join('');
  $('#debt-pay-title').textContent = d.direction === 'piutang' ? 'Pembayaran dari ' + d.person_name : 'Bayar utang ke ' + d.person_name;
  f.querySelector('.error').classList.add('hidden');
  $('#debt-pay-overlay').classList.remove('hidden');
}
$('#dd-pay-btn')?.addEventListener('click', () => openDebtPaySheet(debtDetail));
$('#form-debt-pay').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const d = debtDetail;
  if (!d) return;
  const err = f.querySelector('.error');
  const payload = {
    amount: parseMoney(f.amount.value),
    date: f.date.value,
    wallet_id: f.wallet_id.value ? Number(f.wallet_id.value) : null,
    note: f.note.value.trim() || null,
  };
  try {
    debtDetail = await api('/debts/' + d.id + '/payments', { method: 'POST', body: payload });
    $('#debt-pay-overlay').classList.add('hidden');
    renderDebtDetail();
    loadDebts();
    loadInbox();
    toast(debtDetail.status === 'lunas' ? 'Lunas! Catatan utang ini selesai.' : 'Pembayaran tercatat.');
  } catch (e2) { err.textContent = e2.message; err.classList.remove('hidden'); }
});
async function deletePayment(payId) {
  const d = debtDetail;
  if (!d) return;
  try {
    debtDetail = await api('/debts/' + d.id + '/payments/' + payId, { method: 'DELETE' });
    renderDebtDetail();
    loadDebts();
    toastAction('Pembayaran dihapus.', 'Urungkan', async () => {
      debtDetail = await api('/debts/' + d.id + '/payments/' + payId + '/restore', { method: 'POST' });
      renderDebtDetail();
      loadDebts();
    });
  } catch (e) { toastError(e.message); }
}

/* ================= Bagi tagihan (FR-DEBT-09) =================
   Lembar di halaman Utang & Piutang (kedua struktur): total dibagi
   sama rata atau diatur sendiri, lalu tiap orang dapat dijadikan
   piutang lewat POST /debts/split. Mesin hitungnya satu-satunya di
   sini — pintu lama di Laporan sudah dihapus. */
let splitRows = [];
function renderSplitRows() {
  const box = $('#split-rows');
  if (!box) return;
  box.innerHTML = splitRows.map((r, i) => `
    <div class="split-row" style="display:flex;align-items:center;gap:.6rem;padding:.45rem 0;border-top:1px solid var(--line)">
      <span style="flex:1">${esc(r.name)}</span>
      <strong>${fmtRp(r.amount)}</strong>
      ${r.done
        ? '<span class="muted small">✓ jadi piutang</span>'
        : `<button class="btn ghost small-btn" type="button" data-split-make="${i}">Jadikan piutang</button>`}
    </div>`).join('');
  $('#split-all')?.classList.toggle('hidden', !splitRows.some(r => !r.done));
  box.querySelectorAll('[data-split-make]').forEach(btn => btn.addEventListener('click', () => makeSplitDebt(Number(btn.dataset.splitMake), btn)));
}
async function postSplitItems(items, btn) {
  const f = $('#form-split');
  const payload = {
    items,
    date: f.date.value,
    due_date: f.due_date.value || null,
    note: f.note.value.trim() || null,
    wallet_id: f.wallet_id.value ? Number(f.wallet_id.value) : null,
  };
  if (btn) setBusy(btn, true, 'Membuat…');
  try {
    await api('/debts/split', { method: 'POST', body: payload });
    return true;
  } finally { if (btn) setBusy(btn, false); }
}
async function makeSplitDebt(i, btn) {
  const r = splitRows[i];
  if (!r || r.done) return;
  const err = $('#form-split .error');
  try {
    await postSplitItems([{ person_name: r.name, amount: r.amount }], btn);
    r.done = true;
    renderSplitRows();
    loadDebts();
    toast('Piutang untuk ' + r.name + ' dibuat: ' + fmtRp(r.amount) + '.');
  } catch (e) { err.textContent = e.message; err.classList.remove('hidden'); }
}
$('#split-all')?.addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  const err = $('#form-split .error');
  const remaining = splitRows.filter(r => !r.done);
  if (!remaining.length) return;
  try {
    await postSplitItems(remaining.map(r => ({ person_name: r.name, amount: r.amount })), btn);
    splitRows.forEach(r => { r.done = true; });
    renderSplitRows();
    loadDebts();
    toast(remaining.length + ' piutang dibuat dari bagi tagihan.');
  } catch (e2) { err.textContent = e2.message; err.classList.remove('hidden'); }
});
function openSplitSheet() {
  const f = $('#form-split');
  f.reset();
  f.date.value = new Date().toISOString().slice(0, 10);
  $('#split-wallet').innerHTML = '<option value="">Tidak ditautkan — saldo tidak bergerak</option>' +
    (state.wallets || []).map(w => `<option value="${w.id}">${esc(w.name)}</option>`).join('');
  splitRows = [];
  renderSplitRows();
  $('#split-manual-rows').innerHTML = '';
  addSplitManualRow(); addSplitManualRow();
  f.querySelector('.error').classList.add('hidden');
  $('#split-overlay').classList.remove('hidden');
}
$('#btn-split-open')?.addEventListener('click', openSplitSheet);
$('#split-overlay')?.addEventListener('click', (e) => { if (e.target.id === 'split-overlay') e.target.classList.add('hidden'); });
$$('#split-mode-seg [data-smode]').forEach(btn => btn.addEventListener('click', () => {
  $$('#split-mode-seg [data-smode]').forEach(b => b.classList.toggle('active', b === btn));
  const manual = btn.dataset.smode === 'manual';
  $('#split-rata-box').classList.toggle('hidden', manual);
  $('#split-manual-box').classList.toggle('hidden', !manual);
}));
$('#split-compute')?.addEventListener('click', () => {
  const f = $('#form-split');
  const err = f.querySelector('.error');
  const total = parseMoney(f.total.value);
  const names = f.names.value.split('\n').map(s => s.trim()).filter(Boolean);
  if (!total || total < 1) { err.textContent = 'Isi total tagihan dulu.'; err.classList.remove('hidden'); return; }
  if (!names.length) { err.textContent = 'Isi minimal satu nama.'; err.classList.remove('hidden'); return; }
  err.classList.add('hidden');
  const base = Math.floor(total / names.length);
  let sisa = total - base * names.length;
  splitRows = names.map(n => ({ name: n, amount: base + (sisa-- > 0 ? 1 : 0), done: false }));
  renderSplitRows();
});
function addSplitManualRow() {
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:.5rem;margin-bottom:.5rem';
  row.innerHTML = '<input type="text" data-sm-name maxlength="100" placeholder="Nama" style="flex:1">'
    + '<input type="text" data-sm-amount inputmode="numeric" placeholder="Rp bagian" style="width:9rem">';
  moneyify(row.querySelector('[data-sm-amount]'), false);
  $('#split-manual-rows').append(row);
}
$('#split-add-row')?.addEventListener('click', addSplitManualRow);
$('#split-manual-apply')?.addEventListener('click', () => {
  const err = $('#form-split .error');
  const rows = [...$$('#split-manual-rows > div')].map(div => ({
    name: div.querySelector('[data-sm-name]').value.trim(),
    amount: parseMoney(div.querySelector('[data-sm-amount]').value),
  })).filter(r => r.name && r.amount > 0);
  if (!rows.length) { err.textContent = 'Isi minimal satu orang dengan nominal bagiannya.'; err.classList.remove('hidden'); return; }
  err.classList.add('hidden');
  splitRows = rows.map(r => ({ name: r.name, amount: r.amount, done: false }));
  renderSplitRows();
});
moneyify($('#form-split')?.total, false);

/* ================= Pengaturan: Keamanan (2FA, PIN, sesi) ================= */
async function loadSecurity() {
  loadTfStatus();
  paintPinStatus();
  paintFpStatus();
  paintLockModeSeg();
  loadSessions();
}

async function loadTfStatus() {
  const statusEl = $('#tf-status');
  try {
    const s = await api('/two-factor/status');
    statusEl.textContent = s.enabled
      ? 'Status: AKTIF — setiap masuk dari perangkat baru akan diminta kode authenticator.'
      : 'Status: nonaktif — akun Anda hanya dilindungi kata sandi.';
    $('#tf-setup-btn').classList.toggle('hidden', s.enabled);
    $('#tf-disable-btn').classList.toggle('hidden', !s.enabled);
  } catch { statusEl.textContent = 'Status tidak dapat dimuat.'; }
}

$('#tf-setup-btn')?.addEventListener('click', async () => {
  try {
    const data = await api('/two-factor/setup', { method: 'POST' });
    $('#tf-secret').textContent = data.secret;
    $('#tf-otpauth').textContent = data.otpauth_url;
    $('#tf-setup-box').classList.remove('hidden');
    $('#tf-codes-box').classList.add('hidden');
  } catch (err) { toast(err.message); }
});
$('#tf-cancel-btn')?.addEventListener('click', () => $('#tf-setup-box').classList.add('hidden'));
$('#tf-confirm-btn')?.addEventListener('click', async () => {
  const errEl = $('#tf-error');
  errEl.classList.add('hidden');
  const code = $('#tf-code').value.trim();
  if (code.length !== 6) {
    errEl.textContent = 'Masukkan kode 6 digit dari aplikasi authenticator.';
    errEl.classList.remove('hidden');
    return;
  }
  try {
    const data = await api('/two-factor/confirm', { method: 'POST', body: { code } });
    state.tfCodes = data.recovery_codes || [];
    $('#tf-codes').innerHTML = state.tfCodes.map(c => `<span>${esc(c)}</span>`).join('');
    $('#tf-codes-box').classList.remove('hidden');
    $('#tf-setup-box').classList.add('hidden');
    toast('Autentikasi dua langkah aktif.');
    loadTfStatus();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
});
$('#tf-copy-codes')?.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(state.tfCodes.join('\n')); toast('Kode cadangan disalin.'); }
  catch { toast('Tidak bisa menyalin otomatis di browser ini.'); }
});
$('#tf-disable-btn')?.addEventListener('click', () => $('#tf-disable-box').classList.remove('hidden'));
$('#tf-disable-cancel')?.addEventListener('click', () => $('#tf-disable-box').classList.add('hidden'));
$('#tf-disable-confirm')?.addEventListener('click', async () => {
  const errEl = $('#tf-disable-error');
  errEl.classList.add('hidden');
  try {
    await api('/two-factor/disable', { method: 'POST', body: { password: $('#tf-disable-pw').value } });
    $('#tf-disable-box').classList.add('hidden');
    $('#tf-disable-pw').value = '';
    toast('Autentikasi dua langkah dinonaktifkan.');
    loadTfStatus();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
});

/* ---- Sesi perangkat ---- */
async function loadSessions() {
  const box = $('#sessions-list');
  if (!box) return;
  try {
    const sessions = await api('/sessions');
    box.innerHTML = sessions.length ? sessions.map(s => `
      <div class="session-row">
        <div><strong>${esc(s.name || 'Perangkat')}</strong>${s.current ? '<span class="session-badge">Perangkat ini</span>' : ''}
        <p class="muted small">Terakhir aktif ${s.last_used_at ? new Date(s.last_used_at).toLocaleString('id-ID') : '—'}</p></div>
        ${s.current ? '' : `<button class="link-btn danger-text" data-session-revoke="${s.id}" type="button">Keluar</button>`}
      </div>`).join('') : '<p class="muted">Tidak ada sesi lain.</p>';
  } catch { box.innerHTML = '<p class="muted">Daftar sesi tidak dapat dimuat.</p>'; }
}
$('#sessions-list')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-session-revoke]');
  if (!btn) return;
  try {
    await api('/sessions/' + btn.dataset.sessionRevoke, { method: 'DELETE' });
    toast('Perangkat dikeluarkan.');
    loadSessions();
  } catch (err) { toast(err.message); }
});
$('#sessions-revoke-others')?.addEventListener('click', async () => {
  try {
    await api('/sessions/revoke-others', { method: 'POST' });
    toast('Semua perangkat lain dikeluarkan.');
    loadSessions();
  } catch (err) { toast(err.message); }
});

/* ---- Kunci PIN (tersimpan di perangkat ini saja) ---- */
const pinKey = () => 'ml_pin_' + (state.user ? state.user.id : 'anon');
const pinEnabled = () => !!localStorage.getItem(pinKey());
async function hashPin(pin) {
  const data = new TextEncoder().encode(pin + ':' + (state.user ? state.user.id : 'anon'));
  const buf = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function paintPinStatus() {
  const on = pinEnabled();
  const st = $('#pin-status');
  if (st) st.textContent = on
    ? 'Status: AKTIF di perangkat ini. Aplikasi akan meminta PIN setiap dibuka. PIN adalah kunci layar perangkat — bukan pengganti kata sandi akun.'
    : 'PIN adalah kunci layar perangkat ini saja (tersimpan sebagai hash di perangkat), bukan pengganti kata sandi akun. Pengaman akun tetap kata sandi + verifikasi 2 langkah.';
  const setBtn = $('#pin-set-btn');
  if (setBtn) setBtn.textContent = on ? 'Ubah PIN' : 'Buat PIN';
  $('#pin-disable-btn')?.classList.toggle('hidden', !on);
}
$('#pin-set-btn')?.addEventListener('click', () => openPinPad('setup'));
$('#pin-disable-btn')?.addEventListener('click', () => openPinPad('disable'));

function checkPinLock() {
  if (!state.user || (!pinEnabled() && !fpEnabled())) return false;
  if (sessionStorage.getItem('ml_unlocked_' + state.user.id) === '1') return false;
  openPinPad('unlock');
  return true;
}

function openPinPad(mode) {
  state.pinCtx = { mode, buffer: '', first: null };
  $('#pin-title').textContent = mode === 'setup' ? 'Buat PIN 6 digit' : mode === 'disable' ? 'Masukkan PIN untuk menonaktifkan' : 'Masukkan PIN';
  $('#pin-error').classList.add('hidden');
  $('#pin-logout').classList.toggle('hidden', mode !== 'unlock');
  $('#pin-forgot')?.classList.toggle('hidden', mode !== 'unlock');
  paintPinDots();
  $('#pin-overlay').classList.remove('hidden');
  const fpBtn = $('#pin-fp-btn');
  if (fpBtn) {
    let useFp = mode === 'unlock' && fpEnabled();
    // Fase 3: mode kunci "PIN" menahan tawaran sidik jari otomatis
    // selama PIN memang terpasang (sidik jari jadi jalan terakhir
    // hanya bila PIN tidak ada, agar pengguna tidak terkunci).
    if (useFp && menuBaru() && lockMode() === 'pin' && pinEnabled()) useFp = false;
    fpBtn.classList.toggle('hidden', !useFp);
    $('#pin-overlay').classList.toggle('fp-only', useFp && !pinEnabled());
    if (useFp && !pinEnabled()) $('#pin-title').textContent = 'Aplikasi terkunci';
    if (useFp) setTimeout(() => {
      if (state.pinCtx && state.pinCtx.mode === 'unlock') fpUnlock(true).catch(() => {});
    }, 400);
  }
}
function closePinPad() {
  $('#pin-overlay').classList.add('hidden');
  state.pinCtx = null;
}
function paintPinDots() {
  const len = state.pinCtx ? state.pinCtx.buffer.length : 0;
  $$('#pin-dots span').forEach((d, i) => d.classList.toggle('on', i < len));
}
/* Kunci percobaan PIN: 5 kali salah → jeda 30 detik, berlipat
   sampai maks. 5 menit. PIN 6 digit hanya layak sebagai kunci
   layar bila tebakan dibatasi seperti ini. */
const pinFailKey = () => 'ml_pin_fails_' + (state.user ? state.user.id : 'anon');
function pinLockRemaining() {
  try {
    const f = JSON.parse(localStorage.getItem(pinFailKey()) || '{}');
    return Math.max(0, Math.ceil(((f.until || 0) - Date.now()) / 1000));
  } catch { return 0; }
}
function notePinFail() {
  let f = {};
  try { f = JSON.parse(localStorage.getItem(pinFailKey()) || '{}'); } catch { /* abaikan */ }
  f.count = (f.count || 0) + 1;
  if (f.count >= 5) f.until = Date.now() + Math.min(300, 30 * Math.pow(2, f.count - 5)) * 1000;
  try { localStorage.setItem(pinFailKey(), JSON.stringify(f)); } catch { /* abaikan */ }
  return f.count >= 5 ? Math.ceil((f.until - Date.now()) / 1000) : 0;
}
function clearPinFails() { try { localStorage.removeItem(pinFailKey()); } catch { /* abaikan */ } }
$('#pin-pad')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-pin]');
  if (!btn || !state.pinCtx) return;
  const key = btn.dataset.pin;
  const ctx = state.pinCtx;
  if (key === 'cancel') {
    if (ctx.mode === 'setup' || ctx.mode === 'disable') closePinPad();
    return;
  }
  if (key === 'back') { ctx.buffer = ctx.buffer.slice(0, -1); paintPinDots(); return; }
  if (!/^\d$/.test(key) || ctx.buffer.length >= 6) return;
  ctx.buffer += key;
  paintPinDots();
  if (ctx.buffer.length < 6) return;
  const pin = ctx.buffer;
  ctx.buffer = '';
  if (ctx.mode === 'setup') {
    if (!ctx.first) {
      ctx.first = pin;
      $('#pin-title').textContent = 'Ulangi PIN yang sama';
      paintPinDots();
      return;
    }
    if (ctx.first !== pin) {
      const err = $('#pin-error');
      err.textContent = 'PIN tidak sama. Ulangi dari awal.';
      err.classList.remove('hidden');
      ctx.first = null;
      $('#pin-title').textContent = 'Buat PIN 6 digit';
      paintPinDots();
      return;
    }
    localStorage.setItem(pinKey(), await hashPin(pin));
    closePinPad();
    paintPinStatus();
    toast('PIN aplikasi aktif di perangkat ini.');
    return;
  }
  // unlock & disable: verifikasi terhadap hash tersimpan
  const lockLeft = pinLockRemaining();
  if (lockLeft > 0) {
    const err = $('#pin-error');
    err.textContent = 'Terlalu banyak percobaan salah. Tunggu ' + lockLeft + ' detik.';
    err.classList.remove('hidden');
    paintPinDots();
    return;
  }
  const ok = (await hashPin(pin)) === localStorage.getItem(pinKey());
  if (!ok) {
    const wait = notePinFail();
    const err = $('#pin-error');
    err.textContent = wait > 0
      ? 'PIN salah. Terlalu banyak percobaan — tunggu ' + wait + ' detik.'
      : 'PIN salah, coba lagi.';
    err.classList.remove('hidden');
    paintPinDots();
    return;
  }
  clearPinFails();
  if (ctx.mode === 'unlock') {
    sessionStorage.setItem('ml_unlocked_' + state.user.id, '1');
    closePinPad();
    if (state.justRegistered) { state.justRegistered = false; if (menuBaru()) maybeOnboarding2(); else maybeOnboarding(); }
  } else if (ctx.mode === 'disable') {
    localStorage.removeItem(pinKey());
    closePinPad();
    paintPinStatus();
    toast('PIN aplikasi dinonaktifkan.');
  }
});
$('#pin-logout')?.addEventListener('click', () => { closePinPad(); logout(true); });

/* Lupa PIN (FR-AUTH-13): keluar dari akun di perangkat ini DAN
   hapus kunci lokalnya (hash PIN + preferensi sidik jari + catatan
   percobaan). Kredensial passkey di server tidak dihapus — cukup
   preferensi kunci lokal yang mati. Pengguna masuk lagi dengan
   kata sandi; kata sandi tetap penjaga akunnya. */
$('#pin-forgot')?.addEventListener('click', async () => {
  // Modal konfirmasi berlapis DI BAWAH overlay PIN (97 < 98), jadi
  // pad ditutup dulu agar tombol modal bisa diketuk; batal = pad
  // kunci dibuka lagi.
  closePinPad();
  const ok = await confirmDialog(
    'Lupa PIN?',
    'Anda akan keluar dari akun di perangkat ini, dan kunci PIN serta sidik jari di perangkat ini akan dihapus. Setelah itu masuk lagi dengan kata sandi akun — aplikasi akan terbuka tanpa PIN. Kata sandi tetap menjadi pengaman akun Anda.',
    'Keluar & hapus kunci'
  );
  if (!ok) { openPinPad('unlock'); return; }
  try {
    localStorage.removeItem(pinKey());
    localStorage.removeItem(fpKey());
    localStorage.removeItem(pinFailKey());
    sessionStorage.removeItem('ml_unlocked_' + (state.user ? state.user.id : 'anon'));
  } catch { /* abaikan */ }
  closePinPad();
  logout(true);
  toast('Kunci perangkat dihapus. Masuk lagi dengan kata sandi Anda.');
});

/* ---- Kunci sidik jari (WebAuthn/passkey, kunci publik di server) ---- */
const fpSupported = () => !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.create);
const fpKey = () => 'ml_fp_' + (state.user ? state.user.id : 'anon');
const fpEnabled = () => !!localStorage.getItem(fpKey());
function b64urlToBuf(text) {
  const pad = '='.repeat((4 - (text.length % 4)) % 4);
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}
function bufToB64url(buf) {
  let bin = '';
  new Uint8Array(buf).forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function paintFpStatus() {
  const st = $('#fp-status');
  if (!st) return;
  const supported = fpSupported();
  const on = fpEnabled();
  st.textContent = !supported
    ? 'Peramban atau perangkat ini tidak mendukung kunci sidik jari.'
    : on
      ? 'Status: AKTIF di perangkat ini. Aplikasi terkunci dan dibuka dengan sidik jari Anda (PIN tetap bisa dipakai bila sudah dibuat).'
      : 'Buka kunci aplikasi dengan sidik jari/wajah yang terdaftar di perangkat ini. Kunci privat tidak pernah meninggalkan perangkat Anda.';
  $('#fp-setup-btn')?.classList.toggle('hidden', !supported || on);
  $('#fp-disable-btn')?.classList.toggle('hidden', !on);
}
async function fpRegister() {
  if (!fpSupported()) { toast('Perangkat/peramban ini tidak mendukung sidik jari.'); return; }
  try {
    const opt = await api('/passkeys/options', { method: 'POST' });
    const cred = await navigator.credentials.create({ publicKey: {
      challenge: b64urlToBuf(opt.challenge),
      rp: opt.rp,
      user: { id: b64urlToBuf(opt.user.id), name: opt.user.name, displayName: opt.user.displayName },
      pubKeyCredParams: opt.pubKeyCredParams,
      authenticatorSelection: opt.authenticatorSelection,
      excludeCredentials: (opt.excludeCredentials || []).map(c => ({ type: 'public-key', id: b64urlToBuf(c.id) })),
      timeout: opt.timeout || 60000,
      attestation: opt.attestation || 'none',
    }});
    if (!cred) throw new Error('dibatalkan');
    const res = await api('/passkeys', { method: 'POST', body: {
      attestation_object: bufToB64url(cred.response.attestationObject),
      client_data_json: new TextDecoder().decode(cred.response.clientDataJSON),
      label: 'Perangkat ini',
    }});
    localStorage.setItem(fpKey(), res.credential_id);
    paintFpStatus();
    toast('Kunci sidik jari aktif di perangkat ini.');
  } catch (e) {
    toast(e && e.name === 'NotAllowedError' ? 'Pendaftaran sidik jari dibatalkan.' : ((e && e.message) || 'Pendaftaran sidik jari gagal.'));
  }
}
async function fpDisable() {
  const credId = localStorage.getItem(fpKey());
  try {
    const list = await api('/passkeys');
    const mine = (list || []).find(p => p.credential_id === credId);
    if (mine) await api('/passkeys/' + mine.id, { method: 'DELETE' });
  } catch (e) { /* flag lokal tetap dibersihkan walau server tak terjangkau */ }
  localStorage.removeItem(fpKey());
  paintFpStatus();
  toast('Kunci sidik jari dinonaktifkan di perangkat ini.');
}
async function fpUnlock(auto = false) {
  try {
    const opt = await api('/passkeys/unlock-options', { method: 'POST' });
    const assertion = await navigator.credentials.get({ publicKey: {
      challenge: b64urlToBuf(opt.challenge),
      rpId: opt.rpId,
      allowCredentials: (opt.allowCredentials || []).map(c => ({ type: 'public-key', id: b64urlToBuf(c.id) })),
      userVerification: opt.userVerification || 'required',
      timeout: opt.timeout || 60000,
    }});
    if (!assertion) throw new Error('dibatalkan');
    await api('/passkeys/unlock', { method: 'POST', body: {
      credential_id: assertion.id,
      authenticator_data: bufToB64url(assertion.response.authenticatorData),
      client_data_json: new TextDecoder().decode(assertion.response.clientDataJSON),
      signature: bufToB64url(assertion.response.signature),
    }});
    sessionStorage.setItem('ml_unlocked_' + state.user.id, '1');
    closePinPad();
    toast('Selamat datang kembali.');
    if (state.justRegistered) { state.justRegistered = false; maybeOnboarding(); }
  } catch (e) {
    if (!auto || !pinEnabled()) {
      const err = $('#pin-error');
      if (err) { err.textContent = 'Sidik jari tidak terbaca. Coba lagi, atau pakai cara lain.'; err.classList.remove('hidden'); }
    }
    throw e;
  }
}
$('#fp-setup-btn')?.addEventListener('click', fpRegister);
$('#fp-disable-btn')?.addEventListener('click', fpDisable);
$('#pin-fp-btn')?.addEventListener('click', () => fpUnlock(false).catch(() => {}));

/* ================= Onboarding pengguna baru ================= */
function obStep(n) {
  $$('#onboarding .ob-step').forEach(s => s.classList.toggle('hidden', Number(s.dataset.ob) !== n));
  $$('#ob-dots span').forEach((d, i) => d.classList.toggle('active', i === n - 1));
  if (n === 3) syncObDays();
}

/* Kisi tanggal 1–28 untuk langkah 3 onboarding (desain Stitch v1). */
function syncObDays() {
  const grid = $('#ob-days');
  if (!grid) return;
  const cur = Number($('#ob-cycle')?.value || 1);
  grid.innerHTML = Array.from({ length: 28 }, (_, i) => `<button type="button" class="${i + 1 === cur ? 'active' : ''}" data-obday="${i + 1}">${i + 1}</button>`).join('');
  grid.querySelectorAll('[data-obday]').forEach(b => b.addEventListener('click', () => {
    $('#ob-cycle').value = b.dataset.obday;
    syncObDays();
  }));
  const chip = $('#ob-cycle-chip');
  if (chip) chip.textContent = 'Tanggal ' + cur;
}
function maybeOnboarding() {
  if (!state.user) return;
  if (state.prefs && state.prefs.onboarded_at) return;
  if (localStorage.getItem('ml_onboarded_' + state.user.id)) return;
  fillCycleOptions($('#ob-cycle'), state.prefs?.cycle_day || 1);
  const obInc = $('#ob-income');
  if (obInc) { obInc.value = ''; moneyify(obInc); }
  $('#onboarding').classList.remove('hidden');
  obStep(1);
}
function finishOnboarding() {
  if (state.user) localStorage.setItem('ml_onboarded_' + state.user.id, '1');
  savePref({ onboarded: true }).catch(() => {});
  $('#onboarding').classList.add('hidden');
  showApp('home');
}
$('#ob-start')?.addEventListener('click', () => { renderObWallets(); obStep(2); });
$$('[data-ob-skip]').forEach(btn => btn.addEventListener('click', () => {
  const current = Number($$('#onboarding .ob-step').find(s => !s.classList.contains('hidden'))?.dataset.ob || 1);
  if (current >= 4) finishOnboarding();
  else obStep(current + 1);
}));

const OB_WALLET_SUBS = { tunai: 'Uang di dompet fisik', cash: 'Uang di dompet fisik', ewallet: 'GoPay, OVO, DANA, ShopeePay', bank: 'BCA, Mandiri, BRI, BNI' };
function renderObWallets() {
  $('#ob-wallets').innerHTML = state.wallets.map(w => `
    <div class="ob-wallet-row" data-obw="${w.id}">
      <div class="obw-top">
        <span class="obw-ic"><span class="material-symbols-outlined">${walletIcon(w.type)}</span></span>
        <div class="obw-name"><strong>${esc(w.name)}</strong><p>${esc(OB_WALLET_SUBS[w.type] || walletTypeLabel(w.type))}</p></div>
        <button type="button" class="obw-check" data-obw-toggle aria-label="Pilih dompet"><span class="material-symbols-outlined">check</span></button>
        <input type="checkbox" checked data-obw-check class="hidden">
      </div>
      <div class="obw-bal"><label>Saldo awal</label><span class="obw-rp">Rp<input type="text" inputmode="numeric" placeholder="0" value="${w.initial_balance ? fmtMoneyInput(w.initial_balance) : ''}" data-obw-bal></span></div>
    </div>`).join('');
  $$('#ob-wallets [data-obw-toggle]').forEach(btn => btn.addEventListener('click', () => {
    const chk = btn.closest('[data-obw]').querySelector('[data-obw-check]');
    chk.checked = !chk.checked;
    chk.dispatchEvent(new Event('change'));
  }));
  $$('#ob-wallets [data-obw-check]').forEach(chk => chk.addEventListener('change', () => {
    chk.closest('[data-obw]').classList.toggle('off', !chk.checked);
  }));
  $$('#ob-wallets [data-obw-bal]').forEach(inp => moneyify(inp));
}

$('#ob-wallets-next')?.addEventListener('click', async () => {
  const rows = $$('#ob-wallets [data-obw]');
  for (const row of rows) {
    const id = Number(row.dataset.obw);
    const w = state.wallets.find(x => x.id === id);
    if (!w) continue;
    const checked = row.querySelector('[data-obw-check]').checked;
    const bal = parseMoney(row.querySelector('[data-obw-bal]').value);
    try {
      if (!checked) {
        await api('/wallets/' + id, { method: 'DELETE' });
      } else if (bal !== Number(w.initial_balance)) {
        await api('/wallets/' + id, { method: 'PUT', body: { name: w.name, type: w.type, initial_balance: bal } });
      }
    } catch { /* dompet bertransaksi tidak bisa dihapus: biarkan */ }
  }
  await loadWallets();
  fillCycleOptions($('#ob-cycle'), state.prefs?.cycle_day || 1);
  obStep(3);
});

$('#ob-cycle-next')?.addEventListener('click', async () => {
  const patch = { cycle_day: Number($('#ob-cycle').value || 1) };
  const inc = parseMoney($('#ob-income')?.value || '');
  if (inc > 0) patch.monthly_income = inc;
  await savePref(patch);
  obStep(4);
});

/* Langkah 4 onboarding: coba catat pertama */
let obDraft = null;
let obTimer;
async function obParse() {
  const text = $('#ob-text').value.trim();
  if (!text) { $('#ob-preview').classList.add('hidden'); $('#ob-save').classList.add('hidden'); return; }
  try {
    obDraft = await api('/transactions/parse', { method: 'POST', body: { text } });
    const cat = state.categories.find(c => c.id === obDraft.category_id);
    $('#ob-preview').innerHTML = `<span class="parse-chip static">✦ ${obDraft.type === 'income' ? 'Masuk' : 'Keluar'} · ${fmtRp(obDraft.amount)} · ${esc(cat ? cat.name : 'Lainnya')}</span>`;
    $('#ob-preview').classList.remove('hidden');
    $('#ob-save').classList.remove('hidden');
  } catch { /* teks belum terbaca: biarkan */ }
}
$('#ob-text')?.addEventListener('input', () => { clearTimeout(obTimer); obTimer = setTimeout(obParse, 450); });
$$('[data-ob-try]').forEach(chip => chip.addEventListener('click', () => {
  $('#ob-text').value = chip.dataset.obTry;
  obParse();
}));
$('#ob-save')?.addEventListener('click', async () => {
  if (!obDraft) return;
  try {
    await api('/transactions', {
      method: 'POST',
      body: {
        wallet_id: obDraft.wallet_id,
        category_id: obDraft.category_id,
        type: obDraft.type,
        amount: obDraft.amount,
        date: new Date().toISOString().slice(0, 10),
        note: obDraft.text,
        raw_text: obDraft.text,
      },
    });
    await loadWallets();
    $('#ob-try-box').classList.add('hidden');
    $('#ob-done').classList.remove('hidden');
  } catch (err) { toast(err.message); }
});
$('#ob-finish')?.addEventListener('click', finishOnboarding);

/* ================================================================
   STAGE 15 — Web "Warm Ledger": grafik batang, tabel transaksi,
   aksi massal, panel kalender berulang, riwayat AI, modal hapus
   kategori dengan pengganti, dan command bar (Ctrl K).
   ================================================================ */

/* ---------- Grafik arus kas web: Mingguan / Bulanan / Tahunan ---------- */
function flowBarsHtml(labels, ins, outs) {
  const max = Math.max(...ins, ...outs, 1);
  if (!ins.some(v => v > 0) && !outs.some(v => v > 0)) {
    return '<p class="muted">Belum ada arus kas pada periode ini.</p>';
  }
  return '<div class="flow-bars">' + labels.map((lab, i) => `
    <div class="flow-col">
      <div class="flow-pair">
        <div class="flow-bar in" style="height:${Math.max(2, Math.round(ins[i] / max * 100))}%" title="Masuk ${lab}: ${fmtRp(ins[i])}"></div>
        <div class="flow-bar out" style="height:${Math.max(2, Math.round(outs[i] / max * 100))}%" title="Keluar ${lab}: ${fmtRp(outs[i])}"></div>
      </div>
      <span>${lab}</span>
    </div>`).join('') + '</div>';
}

function monthKeyOffset(base, delta) {
  const d = new Date(base.getFullYear(), base.getMonth() + delta, 1);
  return d.toISOString().slice(0, 7);
}

async function summaryFor(month) {
  if (!state.flowCache[month]) {
    state.flowCache[month] = await api('/summary?month=' + month);
  }
  return state.flowCache[month];
}

async function renderFlowChart() {
  const box = $('#home-flow');
  if (!box) return;
  const note = $('#home-flow-note');
  const now = new Date();
  try {
    if (state.flowMode === 'week') {
      const fw = state.flowWeeks || { wIn: [0, 0, 0, 0, 0], wOut: [0, 0, 0, 0, 0] };
      box.innerHTML = flowBarsHtml(['Mg 1', 'Mg 2', 'Mg 3', 'Mg 4', 'Mg 5'], fw.wIn, fw.wOut);
      const sum = (a) => a.reduce((x, y) => x + y, 0);
      if (note) note.textContent = `${now.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })} · Masuk ${fmtRp(sum(fw.wIn))} · Keluar ${fmtRp(sum(fw.wOut))}`;
      return;
    }
    if (state.flowMode === 'month') {
      const keys = [5, 4, 3, 2, 1, 0].map(i => monthKeyOffset(now, -i));
      const sums = await Promise.all(keys.map(summaryFor));
      const labels = keys.map(k => new Date(k + '-02T00:00:00').toLocaleDateString('id-ID', { month: 'short' }));
      box.innerHTML = flowBarsHtml(labels, sums.map(s => Number(s.total_masuk) || 0), sums.map(s => Number(s.total_keluar) || 0));
      if (note) note.textContent = `6 bulan terakhir · Masuk ${fmtRp(sums.reduce((a, s) => a + Number(s.total_masuk || 0), 0))} · Keluar ${fmtRp(sums.reduce((a, s) => a + Number(s.total_keluar || 0), 0))}`;
      return;
    }
    const keys = Array.from({ length: 12 }, (_, i) => `${now.getFullYear()}-${String(i + 1).padStart(2, '0')}`);
    const sums = await Promise.all(keys.map(summaryFor));
    const labels = keys.map(k => new Date(k + '-02T00:00:00').toLocaleDateString('id-ID', { month: 'short' }));
    box.innerHTML = flowBarsHtml(labels, sums.map(s => Number(s.total_masuk) || 0), sums.map(s => Number(s.total_keluar) || 0));
    if (note) note.textContent = `Tahun ${now.getFullYear()} · Masuk ${fmtRp(sums.reduce((a, s) => a + Number(s.total_masuk || 0), 0))} · Keluar ${fmtRp(sums.reduce((a, s) => a + Number(s.total_keluar || 0), 0))}`;
  } catch { /* grafik gagal: biarkan */ }
}

$('#flow-toggle')?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-flowmode]');
  if (!btn) return;
  state.flowMode = btn.dataset.flowmode;
  $$('#flow-toggle button').forEach(b => b.classList.toggle('active', b === btn));
  renderFlowChart();
});

/* ---------- Tabel transaksi terakhir di Beranda web ---------- */
function renderRecentTable(container, items) {
  if (!items.length) {
    container.innerHTML = '<p class="muted">Belum ada transaksi. Catat yang pertama lewat Catat cepat di atas.</p>';
    return;
  }
  container.innerHTML = `<table class="recent-table"><thead><tr><th>Kategori</th><th>Catatan</th><th>Tanggal</th><th>Dompet</th><th style="text-align:right">Nominal</th></tr></thead><tbody>
    ${items.map(t => `<tr class="tx-item" data-tx="${t.id}">
      <td>${esc(t.category ? t.category.name : 'Lainnya')}</td>
      <td>${esc(t.note || (t.category ? t.category.name : 'Transaksi'))}${t.kind === 'adjustment' ? ' <span class="tx-adj-badge">Penyesuaian</span>' : ''}</td>
      <td>${new Date(String(t.date).slice(0, 10) + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}</td>
      <td>${esc(t.wallet ? t.wallet.name : '')}</td>
      <td class="num ${t.type}" style="text-align:right">${t.type === 'income' ? '+' : '−'}${fmtRp(t.amount)}</td>
    </tr>`).join('')}
  </tbody></table>`;
}

/* ---------- Tabel transaksi web + paginasi + aksi massal ---------- */
function txRowHtml(t) {
  const sel = state.txSelected.has(t.id) ? 'checked' : '';
  return `<tr class="tx-row tx-item" data-tx="${t.id}">
    <td><input type="checkbox" class="tx-check" data-id="${t.id}" ${sel} aria-label="Pilih transaksi"></td>
    <td>${new Date(String(t.date).slice(0, 10) + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}</td>
    <td>${esc(t.note || (t.category ? t.category.name : 'Transaksi'))}${t.kind === 'adjustment' ? ' <span class="tx-adj-badge">Penyesuaian</span>' : ''}</td>
    <td>${esc(t.category ? t.category.name : 'Lainnya')}</td>
    <td>${esc(t.wallet ? t.wallet.name : '')}</td>
    <td class="num ${t.type}">${t.type === 'income' ? '+' : '−'}${fmtRp(t.amount)}</td>
    <td class="tx-menu-cell"><button class="tx-menu-btn" type="button" data-menu="${t.id}" aria-label="Menu baris">⋯</button><span class="tx-menu hidden" data-menu-for="${t.id}"><button type="button" data-menu-edit="${t.id}">Sunting</button><button type="button" data-menu-del="${t.id}">Hapus</button></span></td>
  </tr>`;
}

function renderTxTable(items, sort) {
  state.txItems = items;
  const container = $('#tx-list');
  const per = state.txPerPage;
  const pages = Math.max(1, Math.ceil(items.length / per));
  state.txPage = Math.min(Math.max(1, state.txPage), pages);
  const start = (state.txPage - 1) * per;
  const pageItems = items.slice(start, start + per);
  const flat = sort === 'biggest' || sort === 'smallest';
  let body = '';
  if (flat) {
    body = pageItems.map(txRowHtml).join('');
  } else {
    let lastDay = null;
    pageItems.forEach(t => {
      const d = String(t.date).slice(0, 10);
      if (d !== lastDay) {
        lastDay = d;
        const dayRows = pageItems.filter(x => String(x.date).slice(0, 10) === d);
        const total = dayRows.reduce((a, x) => a + (x.type === 'income' ? Number(x.amount) : -Number(x.amount)), 0);
        body += `<tr class="tx-day-row"><td colspan="7">${fmtDayLabel(d)}<span class="day-total">${total >= 0 ? '+' : '−'}${fmtRp(Math.abs(total))}</span></td></tr>`;
      }
      body += txRowHtml(t);
    });
  }
  const sortInd = (asc, desc) => sort === asc ? ' ↑' : sort === desc ? ' ↓' : ' ↕';
  container.innerHTML = `<table class="tx-table"><thead><tr>
    <th><input type="checkbox" id="tx-check-all" aria-label="Pilih semua di halaman ini"></th>
    <th class="sortable" data-sorthead="date" title="Urutkan tanggal">Tanggal${sortInd('oldest', 'newest')}</th><th>Catatan</th><th>Kategori</th><th>Dompet</th><th class="num sortable" data-sorthead="amount" title="Urutkan nominal">Nominal${sortInd('smallest', 'biggest')}</th><th>Aksi</th>
  </tr></thead><tbody>${body}</tbody></table>`;
  bindTxClicks(container);
  container.addEventListener('click', (e) => {
    // Hanya kotak centang: stopPropagation fase-capture di sini akan
    // mencegah klik mencapai tombol menu (target) — menu menghentikan
    // propagasinya sendiri pada fase target.
    if (e.target.closest('.tx-check, #tx-check-all')) e.stopPropagation();
  }, true);
  container.querySelectorAll('[data-sorthead]').forEach(th => th.addEventListener('click', () => {
    const sel = $('#tx-sort');
    if (th.dataset.sorthead === 'date') sel.value = sel.value === 'newest' ? 'oldest' : 'newest';
    else sel.value = sel.value === 'biggest' ? 'smallest' : 'biggest';
    state.txPage = 1;
    loadTx();
  }));
  container.querySelectorAll('[data-menu]').forEach(btn => btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const menu = container.querySelector(`[data-menu-for="${btn.dataset.menu}"]`);
    const wasHidden = menu.classList.contains('hidden');
    container.querySelectorAll('.tx-menu').forEach(m => m.classList.add('hidden'));
    if (wasHidden) menu.classList.remove('hidden');
  }));
  container.querySelectorAll('[data-menu-edit]').forEach(btn => btn.addEventListener('click', (e) => { e.stopPropagation(); openTxForEdit(Number(btn.dataset.menuEdit)); }));
  container.querySelectorAll('[data-menu-del]').forEach(btn => btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    const id = Number(btn.dataset.menuDel);
    const t = state.txItems.find(x => x.id === id);
    if (!(await confirmDialog('Hapus transaksi?', `"${t ? (t.note || 'Transaksi') : 'Transaksi'}" akan dihapus permanen.`))) return;
    try {
      await api('/transactions/' + id, { method: 'DELETE' });
      await loadWallets();
      loadTx();
      toastAction('Transaksi dihapus.', 'Urungkan', async () => {
        if (t) {
          await api('/transactions', { method: 'POST', body: { wallet_id: t.wallet_id, category_id: t.category_id, type: t.type, amount: t.amount, date: String(t.date).slice(0, 10), note: t.note || '' } }).catch(() => {});
          await loadWallets();
          loadTx();
        }
      });
    } catch (err) { toast(err.message); }
  }));
  container.querySelectorAll('.tx-check').forEach(cb => cb.addEventListener('change', () => {
    const id = Number(cb.dataset.id);
    if (cb.checked) state.txSelected.add(id); else state.txSelected.delete(id);
    updateTxBulk();
  }));
  const all = $('#tx-check-all');
  if (all) {
    all.checked = pageItems.length > 0 && pageItems.every(t => state.txSelected.has(t.id));
    all.addEventListener('change', () => {
      pageItems.forEach(t => { if (all.checked) state.txSelected.add(t.id); else state.txSelected.delete(t.id); });
      renderTxTable(state.txItems, $('#tx-sort').value);
    });
  }
  // Paginasi (dengan tombol nomor halaman ala desain)
  const pager = $('#tx-pager');
  if (pager) {
    pager.classList.toggle('hidden', items.length <= 10);
    $('#tx-page-info').textContent = items.length ? `${start + 1}–${Math.min(items.length, start + per)} dari ${items.length}` : '';
    $('#tx-prev-page').disabled = state.txPage <= 1;
    $('#tx-next-page').disabled = state.txPage >= pages;
    const nums = $('#tx-page-nums');
    if (nums) {
      const lo = Math.max(1, Math.min(state.txPage - 2, pages - 4));
      const hi = Math.min(pages, lo + 4);
      nums.innerHTML = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)
        .map(n => `<button class="btn ${n === state.txPage ? 'primary' : 'ghost'} small-btn" type="button" data-page="${n}">${n}</button>`).join('');
      nums.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => {
        state.txPage = Number(b.dataset.page);
        renderTxTable(state.txItems, $('#tx-sort').value);
      }));
    }
  }
  updateTxBulk();
}

function updateTxBulk() {
  const bar = $('#tx-bulk');
  if (!bar) return;
  const n = state.txSelected.size;
  bar.classList.toggle('hidden', n === 0);
  $('#tx-bulk-count').textContent = `${n} dipilih`;
  $('#tx-bulk-target')?.classList.add('hidden');
}

$('#tx-prev-page')?.addEventListener('click', () => { state.txPage--; renderTxTable(state.txItems, $('#tx-sort').value); });
$('#tx-next-page')?.addEventListener('click', () => { state.txPage++; renderTxTable(state.txItems, $('#tx-sort').value); });
$('#tx-perpage')?.addEventListener('change', (e) => { state.txPerPage = Number(e.target.value); state.txPage = 1; renderTxTable(state.txItems, $('#tx-sort').value); });
$('#tx-export')?.addEventListener('click', async () => {
  // Bila ada filter aktif selain bulan, ekspor persis hasil yang terfilter
  // (desain: "Ekspor CSV mengunduh hasil yang sedang terfilter").
  const extraFilter = $('#tx-search').value.trim() || $('#tx-filter-type').value || $('#tx-filter-wallet').value
    || state.txCategory || $('#tx-from')?.value || $('#tx-to')?.value;
  if (!extraFilter) {
    try { await downloadCsv($('#tx-filter-month').value || monthNow()); }
    catch (err) { toast(err.message); }
    return;
  }
  const rows = [['tanggal', 'jenis', 'catatan', 'kategori', 'dompet', 'nominal']];
  (state.txItems || []).forEach(t => rows.push([
    String(t.date).slice(0, 10), t.type === 'income' ? 'masuk' : 'keluar',
    (t.note || '').replaceAll('"', '""'), t.category ? t.category.name : '', t.wallet ? t.wallet.name : '', t.amount,
  ]));
  const csv = rows.map(r => r.map(c => `"${c}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = 'tabungly-transaksi-terfilter.csv';
  a.click();
  URL.revokeObjectURL(a.href);
});
$('#tx-bulk-clear')?.addEventListener('click', () => {
  state.txSelected.clear();
  // Struktur baru di HP memakai umpan, bukan tabel: cukup segarkan
  // bilah massal & pilihan visualnya.
  if (menuBaru() && !isDesktop()) { exitTxSelMode(); updateTxBulk(); return; }
  renderTxTable(state.txItems, $('#tx-sort').value);
});

let bulkMode = null;
function openBulkTarget(mode) {
  bulkMode = mode;
  const sel = $('#tx-bulk-select');
  if (mode === 'cat') {
    sel.innerHTML = state.categories.map(c => `<option value="${c.id}">${esc(c.name)} (${c.type === 'income' ? 'Masuk' : 'Keluar'})</option>`).join('');
  } else {
    sel.innerHTML = state.wallets.map(w => `<option value="${w.id}">${esc(w.name)}</option>`).join('');
  }
  $('#tx-bulk-target')?.classList.remove('hidden');
}
$('#tx-bulk-cat')?.addEventListener('click', () => openBulkTarget('cat'));
$('#tx-bulk-wallet')?.addEventListener('click', () => openBulkTarget('wallet'));
$('#tx-bulk-cancel')?.addEventListener('click', () => { bulkMode = null; $('#tx-bulk-target')?.classList.add('hidden'); });
$('#tx-bulk-apply')?.addEventListener('click', async () => {
  const targetId = Number($('#tx-bulk-select').value);
  const ids = [...state.txSelected];
  if (!ids.length || !targetId) return;
  const body = bulkMode === 'cat' ? { category_id: targetId } : { wallet_id: targetId };
  let ok = 0, fail = 0;
  for (const id of ids) {
    try { await api('/transactions/' + id, { method: 'PATCH', body }); ok++; }
    catch { fail++; }
  }
  state.txSelected.clear();
  bulkMode = null;
  await loadWallets();
  loadTx();
  toast(fail ? `Selesai: ${ok} diubah, ${fail} gagal (jenis kategori/dompet tidak cocok).` : `${ok} transaksi diubah.`);
});
$('#tx-bulk-delete')?.addEventListener('click', async () => {
  const ids = [...state.txSelected];
  if (!ids.length) return;
  if (!(await confirmDialog('Hapus transaksi terpilih?', `${ids.length} transaksi akan dihapus permanen dan saldo dompet ikut berubah.`))) return;
  let ok = 0;
  for (const id of ids) {
    try { await api('/transactions/' + id, { method: 'DELETE' }); ok++; } catch { /* abaikan */ }
  }
  state.txSelected.clear();
  await loadWallets();
  loadTx();
  toast(`${ok} transaksi dihapus.`);
});

/* ---------- Rel Berulang web: kalender + akan jatuh tempo ---------- */
async function renderRecSide() {
  if (isDesktop()) renderRecWeb();
  const cal = $('#rec-calendar');
  if (cal) {
    const now = new Date();
    // Kursor bulan kalender: mulai dari bulan jatuh tempo terdekat, bisa
    // digeser ‹ › (desain menampilkan bulan Desember untuk tagihan Des).
    if (!state.recCalCursor) {
      const upcoming = (state.recurrings || []).filter(r => r.is_active && r.next_run)
        .map(r => new Date(String(r.next_run).slice(0, 10) + 'T00:00:00'))
        .filter(d => d >= new Date(now.getFullYear(), now.getMonth(), now.getDate()))
        .sort((a, b) => a - b)[0];
      const base = upcoming || now;
      state.recCalCursor = new Date(base.getFullYear(), base.getMonth(), 1);
    }
    const cur = state.recCalCursor;
    const year = cur.getFullYear(), mon = cur.getMonth();
    $('#rec-cal-title').textContent = cur.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    const first = new Date(year, mon, 1);
    const offset = (first.getDay() + 6) % 7;
    const days = new Date(year, mon + 1, 0).getDate();
    const due = new Set((state.recurrings || [])
      .filter(r => r.is_active)
      .map(r => String(r.next_run).slice(0, 10))
      .filter(d => d.startsWith(`${year}-${String(mon + 1).padStart(2, '0')}`))
      .map(d => Number(d.slice(8, 10))));
    const isThisMonth = year === now.getFullYear() && mon === now.getMonth();
    let html = '<div class="rec-cal">' + ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map(d => `<span class="rc-dow">${d}</span>`).join('');
    for (let i = 0; i < offset; i++) html += '<span class="rc-day dim"></span>';
    for (let d = 1; d <= days; d++) {
      const cls = ['rc-day', isThisMonth && d === now.getDate() ? 'today' : '', due.has(d) ? 'due' : ''].join(' ').trim();
      html += `<span class="${cls}">${d}</span>`;
    }
    cal.innerHTML = html + '</div>';
  }
  const up = $('#rec-upcoming');
  if (up) {
    try {
      const items = await api('/recurrings/upcoming');
      state.upcoming = items;
      if (isDesktop()) renderRecWeb();
      up.innerHTML = items.length ? items.map(r => {
        const d = new Date(String(r.next_run).slice(0, 10) + 'T00:00:00');
        return `<div class="rec-up-row"><span><strong>${d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}</strong> · ${esc(r.note || 'Pola berulang')}</span><strong class="${r.type === 'income' ? 'in' : 'out'}">${r.type === 'income' ? '+' : '−'}${fmtRp(r.amount)}</strong></div>`;
      }).join('') : '<p class="muted">Tidak ada yang mendekat.</p>';
    } catch { /* diamkan */ }
  }
}
$('#rec-cal-prev')?.addEventListener('click', () => {
  const c = state.recCalCursor || new Date();
  state.recCalCursor = new Date(c.getFullYear(), c.getMonth() - 1, 1);
  renderRecSide();
});
$('#rec-cal-next')?.addEventListener('click', () => {
  const c = state.recCalCursor || new Date();
  state.recCalCursor = new Date(c.getFullYear(), c.getMonth() + 1, 1);
  renderRecSide();
});

/* ---------- Riwayat Analisis AI ---------- */
async function loadAiHistory() {
  const card = $('#ai-history-card');
  if (!card) return;
  try {
    const data = await api('/ai/months');
    const months = data.months || [];
    card.classList.toggle('hidden', !months.length);
    if (!months.length) { paintAiWebHistory(months); return; }
    const cur = $('#ai-month').value || monthNow();
    $('#ai-history').innerHTML = months.map(m => {
      const label = new Date(m + '-02T00:00:00').toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
      return `<button type="button" class="ai-hist-row ${m === cur ? 'active' : ''}" data-aimonth="${m}"><span>${label}</span><span>›</span></button>`;
    }).join('');
    $$('#ai-history [data-aimonth]').forEach(btn => btn.addEventListener('click', () => {
      $('#ai-month').value = btn.dataset.aimonth;
      loadSavedInsight();
      loadAiHistory();
    }));
    paintAiWebHistory(months);
  } catch { card.classList.add('hidden'); }
}

/* ---------- Modal hapus kategori dengan pengganti ---------- */
async function openCatDeleteModal(cat) {
  state.catDelId = cat.id;
  let total = null;
  try {
    const page = await api('/transactions?category_id=' + cat.id + '&per_page=1');
    total = page.total;
  } catch { /* abaikan */ }
  $('#cat-del-info').textContent = total !== null && total !== undefined
    ? `Kategori ${cat.name} saat ini dipakai pada ${total} transaksi. Pilih kategori pengganti sebelum menghapusnya.`
    : `Kategori ${cat.name} masih dipakai pada beberapa transaksi. Pilih kategori pengganti sebelum menghapusnya.`;
  $('#cat-del-replacement').innerHTML = state.categories
    .filter(c => c.type === cat.type && c.id !== cat.id)
    .map(c => `<option value="${c.id}">${esc(c.name)}${c.user_id === null ? ' (bawaan)' : ''}</option>`).join('');
  $('#cat-del-error').classList.add('hidden');
  $('#cat-delete-modal').classList.remove('hidden');
}
$$('[data-close-catdel]').forEach(el => el.addEventListener('click', () => $('#cat-delete-modal').classList.add('hidden')));
$('#cat-del-confirm')?.addEventListener('click', async () => {
  const replacement = Number($('#cat-del-replacement').value);
  if (!state.catDelId || !replacement) return;
  try {
    await api('/categories/' + state.catDelId, { method: 'DELETE', body: { replacement_id: replacement } });
    $('#cat-delete-modal').classList.add('hidden');
    await loadCategories();
    renderCategories();
    toast('Kategori dihapus; transaksi dipindahkan.');
  } catch (err) {
    const e = $('#cat-del-error');
    e.textContent = err.message;
    e.classList.remove('hidden');
  }
});

/* ---------- Panel melayang: tutup lewat backdrop / Esc ---------- */
$('#panel-backdrop')?.addEventListener('click', () => {
  if (state.deskUnder) showApp(state.deskUnder);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!$('#cmdk')?.classList.contains('hidden')) { closeCmdk(); return; }
    if (state.deskUnder && PANEL_VIEWS.includes(state.view)) showApp(state.deskUnder);
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if ($('#cmdk')?.classList.contains('hidden')) openCmdk();
    else closeCmdk();
  }
});

/* ---------- Command bar (Ctrl K) ---------- */
function openCmdk() {
  const cmdk = $('#cmdk');
  if (!cmdk) return;
  cmdk.classList.remove('hidden');
  const input = $('#cmdk-input');
  input.value = '';
  state.cmdkDraft = null;
  $('#cmdk-draft').classList.add('hidden');
  renderCmdkFreq();
  setTimeout(() => input.focus(), 30);
}
function closeCmdk() { $('#cmdk')?.classList.add('hidden'); }
$('#cmdk-open')?.addEventListener('click', openCmdk);
$('#cmdk')?.addEventListener('click', (e) => { if (e.target === e.currentTarget) closeCmdk(); });

let cmdkTimer;
$('#cmdk-input')?.addEventListener('input', (e) => {
  clearTimeout(cmdkTimer);
  const text = e.target.value.trim();
  state.cmdkRef = null; // teks berubah = niat baru
  const draftEl = $('#cmdk-draft');
  if (text.length < 3) { state.cmdkDraft = null; draftEl.classList.add('hidden'); return; }
  cmdkTimer = setTimeout(async () => {
    try {
      const draft = await api('/transactions/parse', { method: 'POST', body: { text } });
      state.cmdkDraft = draft;
      const cat = state.categories.find(c => c.id === draft.category_id);
      const wal = state.wallets.find(w => w.id === draft.wallet_id);
      draftEl.innerHTML = `<span>${draft.type === 'income' ? 'Masuk' : 'Keluar'} <strong>${fmtRp(draft.amount)}</strong> · ${esc(cat ? cat.name : 'Lainnya')} · ${esc(wal ? wal.name : (draft.wallet_name || '—'))}</span><span class="muted small">${Number(draft.confidence) >= 0.8 ? 'Terdeteksi sebagai catatan' : 'Kurang yakin — cek di panel ya'}</span><button type="button" class="btn primary small-btn" id="cmdk-catat-btn">Catat …</button>`;
      draftEl.classList.remove('hidden');
      draftEl.querySelector('#cmdk-catat-btn')?.addEventListener('click', () => cmdkOpenDraft());
    } catch {
      state.cmdkDraft = null;
      draftEl.classList.add('hidden');
    }
  }, 280);
});

/* Ctrl K tidak lagi menyimpan langsung (Fase 2): frasa yang terurai
   membuka panel Catat tunggal yang sudah terisi. */
function cmdkOpenDraft() {
  const draft = state.cmdkDraft;
  const text = ($('#cmdk-input')?.value || '').trim();
  closeCmdk();
  if (draft) {
    openTxFromDraft(draft);
    const a = $('#catat-text'); if (a) a.value = draft.text || text;
    const b = $('#catat-text-web'); if (b) b.value = draft.text || text;
    state.catatDraft = draft;
  } else if (text) {
    openCatatPanel(text);
  }
}

$('#cmdk-input')?.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  cmdkOpenDraft();
});

/* Urutan tombol G lalu P/T/L di command bar (saat kolom kosong). */
let cmdkGAt = 0;
$('#cmdk-input')?.addEventListener('keydown', (e) => {
  const input = e.target;
  if (input.value) return;
  const now = Date.now();
  if (e.key.toLowerCase() === 'g' && !e.ctrlKey && !e.metaKey) {
    cmdkGAt = now;
    e.preventDefault();
    return;
  }
  if (now - cmdkGAt < 900) {
    const k = e.key.toLowerCase();
    if (k === 'p' || k === 't' || k === 'l') {
      e.preventDefault();
      cmdkAction(k === 'p' ? 'transfer' : k === 't' ? 'goal' : 'report');
    }
  }
});

function cmdkAction(act) {
  closeCmdk();
  if (act === 'transfer') openTransfer();
  else if (act === 'goal') { showApp('goals'); setTimeout(() => $('#form-goal')?.name?.focus(), 60); }
  else if (act === 'report') showApp('report');
}
$$('#cmdk [data-cmdk]').forEach(btn => btn.addEventListener('click', () => cmdkAction(btn.dataset.cmdk)));

async function renderCmdkFreq() {
  const box = $('#cmdk-freq');
  if (!box) return;
  try {
    if (!state.cmdkFreq) {
      const page = await api('/transactions?per_page=50');
      const counts = new Map();
      page.data.forEach(t => {
        const n = (t.note || '').trim().toLowerCase();
        if (n && Number(t.amount) > 0) counts.set(n, (counts.get(n) || 0) + 1);
      });
      const byNote = new Map(page.data.map(t => [(t.note || '').trim().toLowerCase(), t]));
      state.cmdkFreq = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
        .map(([note]) => {
          const t = byNote.get(note);
          const amt = Number(t.amount);
          const short = amt >= 1000000 ? (amt / 1000000).toLocaleString('id-ID') + 'jt' : amt >= 1000 ? Math.round(amt / 1000) + 'rb' : String(amt);
          return `${note} ${short}`;
        });
    }
    box.innerHTML = state.cmdkFreq.length
      ? state.cmdkFreq.map(txt => `<button type="button" class="try-chip" data-cmdk-try="${esc(txt)}">${esc(txt)}</button>`).join('')
      : '<p class="muted small">Belum ada pola catatan.</p>';
    box.querySelectorAll('[data-cmdk-try]').forEach(chip => chip.addEventListener('click', () => {
      const input = $('#cmdk-input');
      input.value = chip.dataset.cmdkTry;
      input.dispatchEvent(new Event('input'));
      input.focus();
    }));
  } catch { /* diamkan */ }
}

/* ===== Beranda Web (salinan Stitch): penyambungan data asli (Tahap 3+4) ===== */
const WEB_DONUT_COLORS = ['#0F5D4E', '#34A853', '#94A3B8', '#7FB69E', '#0A3D33'];
const WEB_DONUT_DOTS = ['bg-primary', 'bg-accent', 'bg-slate-muted', 'bg-accent', 'bg-primary-dark'];
const FREQ_LABEL = { daily: 'Harian', weekly: 'Mingguan', monthly: 'Bulanan', yearly: 'Tahunan' };
let webSeries = null;
let webWalletIdx = 0;
let webChartMode = 'bulanan';
let webChartType = 'garis';
let webChartTips = [];
let webChartPts = null;

const webQ = (sel) => document.querySelector('.home-web ' + sel);
const webQAll = (sel) => [...document.querySelectorAll('.home-web ' + sel)];

function webFmtPct(p) {
  return Math.abs(Number(p) || 0).toFixed(1).replace('.', ',');
}

async function fetchWebSeries() {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth() - 11, 1);
  const iso = (d) => d.toISOString().slice(0, 10);
  let all = [];
  let page = 1;
  let last = 1;
  do {
    const res = await api(`/transactions?from=${iso(from)}&to=${iso(now)}&page=${page}`);
    all = all.concat(res.data || []);
    last = res.last_page || 1;
    page += 1;
  } while (page <= last && page <= 60);
  return all.filter(t => !t.transfer_group);
}

function webMonthBuckets(txs, n) {
  const now = new Date();
  const buckets = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    buckets.push({ key: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'), label: d.toLocaleDateString('id-ID', { month: 'short' }).replace('.', ''), masuk: 0, keluar: 0 });
  }
  txs.forEach(t => {
    const b = buckets.find(x => x.key === String(t.date).slice(0, 7));
    if (!b) return;
    if (t.type === 'income') b.masuk += Number(t.amount); else b.keluar += Number(t.amount);
  });
  return buckets;
}

function paintWebChart() {
  const svg = webQ('#cashflow-svg');
  if (!svg || !webSeries) return;
  let labels = [], inn = [], out = [];
  webChartTips = [];
  if (webChartMode === 'tahunan') {
    // Tahunan = agregat PER TAHUN (sumbu x tahun), 5 tahun terakhir.
    const nowY = new Date().getFullYear();
    const ys = [4, 3, 2, 1, 0].map(i => String(nowY - i));
    const agg = {}; ys.forEach(y => { agg[y] = { masuk: 0, keluar: 0 }; });
    webSeries.forEach(t => {
      const y = String(t.date).slice(0, 4);
      if (!agg[y]) return;
      if (t.type === 'income') agg[y].masuk += Number(t.amount); else agg[y].keluar += Number(t.amount);
    });
    labels = ys; webChartTips = ys;
    inn = ys.map(y => agg[y].masuk); out = ys.map(y => agg[y].keluar);
  } else if (webChartMode === 'bulanan') {
    const b = webMonthBuckets(webSeries, 6);
    labels = b.map(x => x.label); inn = b.map(x => x.masuk); out = b.map(x => x.keluar);
    webChartTips = b.map(x => new Date(x.key + '-02T00:00:00').toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }));
  } else {
    const now = new Date(); now.setHours(0, 0, 0, 0);
    for (let i = 7; i >= 0; i--) {
      const start = new Date(now); start.setDate(start.getDate() - i * 7 - 6);
      const end = new Date(now); end.setDate(end.getDate() - i * 7);
      let mi = 0, mo = 0;
      webSeries.forEach(t => {
        const d = new Date(String(t.date).slice(0, 10) + 'T00:00:00');
        if (d >= start && d <= end) { if (t.type === 'income') mi += Number(t.amount); else mo += Number(t.amount); }
      });
      labels.push(start.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }).replace('.', ''));
      webChartTips.push('Pekan ' + start.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).replace('.', ''));
      inn.push(mi); out.push(mo);
    }
  }
  const rawMax = Math.max(...inn, ...out, 1);
  const pow = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const scale = [1, 2, 2.5, 5, 10].map(m => m * pow).find(v => v >= rawMax) || 10 * pow;
  const N = labels.length;
  const X = (i) => 74 + i * (490 / Math.max(1, N - 1));
  const Y = (v) => 152 - (v / scale) * 132;
  const line = (arr) => arr.map((v, i) => `${i ? 'L' : 'M'} ${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(' ');
  webQ('#income-line').setAttribute('d', line(inn));
  webQ('#expense-line').setAttribute('d', line(out));
  webQ('#income-area').setAttribute('d', line(inn) + ` L ${X(N - 1).toFixed(1)} 152 L ${X(0).toFixed(1)} 152 Z`);
  const yLab = (v) => v >= 1e6 ? (v / 1e6).toFixed(v % 1e6 ? 1 : 0).replace('.', ',').replace(',0', '') + ' jt' : v >= 1e3 ? Math.round(v / 1e3) + ' rb' : String(v);
  const yTexts = svg.querySelectorAll('g[text-anchor="end"] text');
  [scale, scale * 2 / 3, scale / 3, 0].forEach((v, i) => { if (yTexts[i]) yTexts[i].textContent = yLab(v); });
  const xg = webQ('#chart-x-labels');
  if (xg) xg.innerHTML = labels.map((l, i) => `<text x="${X(i).toFixed(1)}" y="184" text-anchor="middle" font-family="Instrument Sans, sans-serif" font-size="12" fill="#475569">${esc(l)}</text>`).join('');
  // Jenis diagram: garis / batang / area.
  const barsG = webQ('#chart-bars');
  const isBar = webChartType === 'batang';
  const disp = (el, on) => { if (el) el.style.display = on ? '' : 'none'; };
  disp(webQ('#income-line'), !isBar); disp(webQ('#expense-line'), !isBar);
  disp(webQ('#income-area'), !isBar);
  disp(webQ('#expense-area'), webChartType === 'area');
  disp(webQ('#dot-income'), !isBar); disp(webQ('#dot-expense'), !isBar); disp(webQ('#chart-crosshair'), !isBar);
  const ea = webQ('#expense-area');
  if (ea) ea.setAttribute('d', line(out) + ` L ${X(N - 1).toFixed(1)} 152 L ${X(0).toFixed(1)} 152 Z`);
  if (barsG) {
    if (isBar) {
      const step = 490 / Math.max(1, N - 1 || 1);
      const bw = Math.max(5, Math.min(15, step * 0.21));
      let bh = '';
      for (let i = 0; i < N; i++) {
        bh += `<rect x="${(X(i) - bw - 1.5).toFixed(1)}" y="${Y(inn[i]).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1.5, 152 - Y(inn[i])).toFixed(1)}" rx="3" fill="#0F5D4E"></rect>`;
        bh += `<rect x="${(X(i) + 1.5).toFixed(1)}" y="${Y(out[i]).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1.5, 152 - Y(out[i])).toFixed(1)}" rx="3" fill="#34A853"></rect>`;
      }
      barsG.innerHTML = bh;
    } else barsG.innerHTML = '';
  }
  webChartPts = { labels, inn, out, X, Y, N };
  const hits = webQ('#chart-hit-targets');
  if (hits) {
    hits.innerHTML = labels.map((_, i) => {
      const w = 490 / Math.max(1, N - 1);
      return `<rect x="${(X(i) - w / 2).toFixed(1)}" y="0" width="${w.toFixed(1)}" height="190" fill="transparent" data-pt="${i}"></rect>`;
    }).join('');
    hits.querySelectorAll('rect').forEach(r => r.addEventListener('mouseenter', () => webChartHover(Number(r.dataset.pt))));
  }
  webChartHover(N - 1);
}

function webChartHover(i) {
  if (!webChartPts) return;
  const { labels, inn, out, X, Y } = webChartPts;
  const di = webQ('#dot-income'), de = webQ('#dot-expense'), ch = webQ('#chart-crosshair'), tip = webQ('#chart-tooltip');
  if (di) { di.setAttribute('cx', X(i)); di.setAttribute('cy', Y(inn[i])); }
  if (de) { de.setAttribute('cx', X(i)); de.setAttribute('cy', Y(out[i])); }
  if (ch) { ch.setAttribute('x1', X(i)); ch.setAttribute('x2', X(i)); }
  const bulan = webChartTips[i] || labels[i];
  const tm = webQ('#tt-month'); if (tm) tm.textContent = bulan;
  const ti = webQ('#tt-income'); if (ti) ti.textContent = fmtRp(inn[i]);
  const te = webQ('#tt-expense'); if (te) te.textContent = fmtRp(out[i]);
  if (tip) { tip.style.left = Math.max(0, Math.min(70, X(i) / 6 - 10)) + '%'; tip.style.right = 'auto'; }
}

function webSetChip(chip, persen, selisih, goodWhenUp, plain) {
  if (!chip) return;
  const base = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-label text-label-sm ';
  if (persen === null || persen === undefined) {
    chip.className = base + 'bg-surface-soft text-on-surface-muted';
    chip.innerHTML = 'Tidak ada pembanding';
    return;
  }
  const up = Number(selisih) >= 0;
  const good = up === goodWhenUp;
  chip.className = base + (good ? 'bg-success-soft text-success' : 'bg-error-soft text-error');
  chip.innerHTML = `<span class="material-symbols-outlined text-[14px]">${up ? 'trending_up' : 'trending_down'}</span>${plain ? '' : (up ? '+' : '−')}${webFmtPct(persen)}% vs bulan lalu`;
}

function paintWebWallet() {
  const card = webQ('#wallet-glass-card');
  if (!card || !state.wallets.length) return;
  const idx = ((webWalletIdx % state.wallets.length) + state.wallets.length) % state.wallets.length;
  const w = state.wallets[idx];
  const dots = webQ('#wallet-dots');
  if (dots) {
    dots.innerHTML = state.wallets.map((_, i) => `<button type="button" data-wallet="${i}" aria-label="Dompet ${i + 1}" class="wallet-dot h-2 rounded-full transition-all ${i === idx ? 'w-5 bg-primary' : 'w-2 bg-border hover:bg-on-surface-muted'}"></button>`).join('');
    dots.querySelectorAll('.wallet-dot').forEach(d => d.addEventListener('click', () => { webWalletIdx = Number(d.dataset.wallet); paintWebWallet(); }));
  }
  webQ('#wallet-name').textContent = w.name;
  webQ('#wallet-icon').textContent = WALLET_ICONS[w.type] || 'wallet';
  webQ('#wallet-balance').textContent = fmtRp(w.balance || 0);
  webQ('#wallet-meta').textContent = WALLET_TYPE_SHORT[w.type] || 'Dompet';
  webQ('#wallet-counter').textContent = (idx + 1) + ' / ' + state.wallets.length;
}

async function paintHomeWeb(sum, recent) {
  const root = document.querySelector('.home-web');
  if (!root) return;
  try { webSeries = await fetchWebSeries(); } catch { webSeries = []; }
  if (sum) {
    /* --- Kartu Sisa --- */
    const art = webQ('main > section article');
    const masuk = Number(sum.total_masuk) || 0, keluar = Number(sum.total_keluar) || 0, sisa = Number(sum.sisa) || 0;
    const upcoming = Number(sum.berulang_mendatang) || 0;
    const income = Number(state.prefs?.monthly_income) || 0;
    const limit = income > 0 ? income : masuk;
    const ratio = limit > 0 ? (keluar + upcoming) / limit : 0;
    const cycleDay = Math.min(28, Math.max(1, Number(state.prefs?.cycle_day) || 1));
    let daysLeft = 1;
    if (sum.periode?.sampai) {
      const end = new Date(sum.periode.sampai + 'T00:00:00');
      const today = new Date(); today.setHours(0, 0, 0, 0);
      daysLeft = Math.max(1, Math.round((end - today) / 86400000) + 1);
    }
    const amount = art.querySelector('p.font-display');
    if (amount) amount.textContent = fmtRp(sisa);
    const perday = art.querySelector('p.font-body.text-body-md');
    if (perday) perday.textContent = ratio >= 1 && limit > 0
      ? (keluar >= limit ? 'Pengeluaran sudah melebihi batas bulanan' : 'Batas terlampaui setelah Berulang mendatang')
      : `≈ ${fmtRp(Math.max(0, Math.floor((limit - keluar - upcoming) / daysLeft)))} per hari` + (upcoming > 0 ? ` · Berulang mendatang ${fmtRp(upcoming)} sudah dikurangkan` : '') + (Number(sum.arus_utang_net) > 0 ? ` · termasuk pinjaman keluar ${fmtRp(Number(sum.arus_utang_net))}` : '') + periodeText(sum);
    const chip = art.querySelector('span.inline-flex.rounded-full');
    if (chip) {
      const varian = ratio >= 1 ? ['bg-error-soft text-error', 'bg-error', 'Lewat batas']
        : ratio >= 0.75 ? ['bg-warning-soft text-warning', '', 'Tipis']
        : ['bg-success-soft text-success', 'bg-success', 'Aman'];
      chip.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-label text-label-sm shrink-0 ' + varian[0];
      const dot = chip.querySelector('span');
      if (dot) { dot.className = 'w-1.5 h-1.5 rounded-full ' + varian[1]; dot.style.background = varian[2] === 'Tipis' ? '#E8A317' : ''; }
      chip.childNodes[chip.childNodes.length - 1].textContent = ' ' + varian[2];
    }
    const bar = art.querySelector('div.h-full.bg-primary');
    if (bar) { bar.style.width = Math.min(100, Math.round(ratio * 100)) + '%'; bar.classList.remove('w-[68%]'); }
    const rowSpans = art.querySelectorAll('div.flex.items-center.justify-between.text-body-sm span');
    if (rowSpans[0]) rowSpans[0].textContent = `Terpakai ${fmtRp(keluar)} (${Math.round(ratio * 100)}%)`;
    if (rowSpans[1]) rowSpans[1].textContent = limit > 0 ? `Batas ${fmtRp(limit)}` : '';

    /* --- Kartu statistik --- */
    let cmp = null;
    try { cmp = await api('/summary/compare?month=' + monthNow()); } catch { /* abaikan */ }
    const perb = cmp?.perbandingan || {};
    const dBal = perb.sisa || null, dIn = perb.total_masuk || perb.masuk || null, dOut = perb.total_keluar || perb.keluar || null;
    const cards = webQAll('main > section:nth-of-type(2) > article');
    const totalSaldo = state.wallets.reduce((a, w) => a + Number(w.balance || 0), 0);
    const buckets6 = webMonthBuckets(webSeries || [], 6);
    const cumBal = [];
    { let run = totalSaldo - buckets6.reduce((a, b) => a + b.masuk - b.keluar, 0); buckets6.forEach(b => { run += b.masuk - b.keluar; cumBal.push(run); }); }
    const spark = (svg, values, color) => {
      if (!svg) return;
      const path = svg.querySelector('path');
      if (!path) return;
      const max = Math.max(...values, 1), min = Math.min(...values, 0);
      const pts = values.map((v, i) => `${(2 + i * (60 / Math.max(1, values.length - 1))).toFixed(1)},${(24 - (v - min) / Math.max(1, max - min) * 20).toFixed(1)}`).join(' L');
      path.setAttribute('d', 'M' + pts);
      path.setAttribute('stroke', color);
    };
    const statDefs = [
      { val: totalSaldo, delta: dBal, goodUp: true, series: cumBal, color: '#0F5D4E' },
      { val: masuk, delta: dIn, goodUp: true, series: buckets6.map(b => b.masuk), color: '#34A853' },
      { val: keluar, delta: dOut, goodUp: false, plain: true, series: buckets6.map(b => b.keluar), color: '#B83232' },
    ];
    cards.forEach((card, i) => {
      const d = statDefs[i]; if (!d) return;
      const val = card.querySelector('p.font-headline');
      if (val) val.textContent = fmtRp(d.val);
      webSetChip(card.querySelector('span.inline-flex.rounded-full'), d.delta?.persen, d.delta?.selisih, d.goodUp, d.plain);
      spark(card.querySelector('svg'), d.series, d.color);
    });

    /* --- Donut kategori --- */
    const cats = (sum.pengeluaran_per_kategori || []).slice().sort((a, b) => b.total - a.total);
    const donutArt = webQAll('main > section:nth-of-type(4) > article')[0];
    if (donutArt && cats.length) {
      const total = cats.reduce((a, c) => a + Number(c.total), 0) || 1;
      const top = cats.slice(0, 4);
      const rest = cats.slice(4).reduce((a, c) => a + Number(c.total), 0);
      if (rest > 0) top.push({ kategori: 'Lainnya', total: rest });
      const svg = donutArt.querySelector('svg');
      const CIRC = 327;
      let acc = 0;
      const segs = top.map((c, i) => {
        const frac = Number(c.total) / total;
        const el = `<circle cx="72" cy="72" r="52" fill="none" stroke="${WEB_DONUT_COLORS[i % 5]}" stroke-width="20" stroke-dasharray="${Math.max(0, frac * CIRC - 2)} ${CIRC}" stroke-dashoffset="${-acc}" transform="rotate(-90 72 72)"></circle>`;
        acc += frac * CIRC;
        return el;
      }).join('');
      svg.innerHTML = `<circle cx="72" cy="72" r="52" fill="none" stroke="${document.documentElement.dataset.theme === 'dark' ? '#1C3A2D' : '#F1F5F3'}" stroke-width="20"></circle>` + segs;
      const centerP = [...donutArt.querySelectorAll('p')].find(p => /^Rp/.test(p.textContent.trim()));
      if (centerP) centerP.textContent = fmtRp(total);
      const ul = donutArt.querySelector('ul');
      if (ul) ul.innerHTML = top.map((c, i) => `
        <li class="flex items-center justify-between text-body-sm">
          <span class="inline-flex items-center gap-2 text-on-surface">
            <span class="w-2.5 h-2.5 rounded-full ${WEB_DONUT_DOTS[i % 5]} inline-block" aria-hidden="true"></span>
            ${esc(c.kategori)}
          </span>
          <span class="font-label text-label-sm text-on-surface tabular-nums">${Math.round(Number(c.total) / total * 100)}%</span>
        </li>`).join('');
    }

    /* --- Tabel Transaksi Terakhir --- */
    const tbody = webQ('#recent-tx-body');
    if (tbody) {
      tbody.innerHTML = (recent || []).slice(0, 5).map(t => {
        const inc = t.type === 'income';
        const tgl = new Date(String(t.date).slice(0, 10) + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }).replace('.', '');
        return `<tr class="h-14 hover:bg-surface-soft/50 transition-colors duration-state-change" data-tx="${t.id}">
          <td class="px-2.5"><span class="px-2 py-0.5 rounded-full ${inc ? 'bg-success-soft text-success' : 'bg-surface-soft text-on-surface-muted'} font-body text-body-sm whitespace-nowrap">${esc(t.category?.name || 'Lainnya')}</span></td>
          <td class="px-2.5"><span class="font-label text-label-lg text-on-surface whitespace-nowrap">${esc(t.note || t.category?.name || 'Transaksi')}</span></td>
          <td class="px-2.5 tabular-nums"><span class="font-body text-body-sm text-on-surface-muted whitespace-nowrap">${tgl}</span></td>
          <td class="px-2.5"><span class="font-body text-body-sm text-on-surface-muted whitespace-nowrap">${esc(t.wallet?.name || '')}</span></td>
          <td class="px-2.5 text-right"><span class="font-label text-label-lg tabular-nums ${inc ? 'text-success' : 'text-on-surface'}">${inc ? '+' : '−'}${fmtRp(t.amount)}</span></td>
        </tr>`;
      }).join('') || '<tr><td colspan="5" class="px-2.5 py-6 text-center font-body text-body-sm text-on-surface-muted">Belum ada transaksi bulan ini.</td></tr>';
      bindTxClicks(tbody);
    }
  }
  paintWebChart();
  paintWebWallet();

  /* --- Rel kanan --- */
  const railSecs = webQAll('aside > section');
  try {
    const ins = await api('/ai/insights?month=' + calMonthNow());
    const teks = ins.insight?.insight?.ringkasan;
    const p = railSecs[0]?.querySelector('p');
    if (p && teks) p.textContent = teks;
  } catch { /* abaikan */ }
  try {
    const items = await api('/recurrings/upcoming');
    const sec = railSecs[1];
    if (sec) {
      const template = sec.querySelector('li');
      const box = template?.parentElement;
      if (box && template) {
        box.innerHTML = items.slice(0, 2).map((r, idx) => {
          const d = new Date(String(r.next_run).slice(0, 10) + 'T00:00:00');
          const clone = template.cloneNode(true);
          if (idx > 0) {
            clone.classList.add('pt-2.5', 'border-t', 'border-border');
            const badge = clone.querySelector('div.w-10');
            if (badge) {
              badge.classList.replace('bg-primary-soft', 'bg-surface-soft');
              const m = badge.querySelector('span');
              if (m) m.classList.replace('text-on-primary-soft', 'text-on-surface-muted');
            }
          }
          const badgeSpans = clone.querySelectorAll('div.w-10 span');
          if (badgeSpans[0]) badgeSpans[0].textContent = d.toLocaleDateString('id-ID', { month: 'short' }).replace('.', '').toUpperCase();
          if (badgeSpans[1]) badgeSpans[1].textContent = String(d.getDate()).padStart(2, '0');
          const ps = clone.querySelectorAll('p');
          if (ps[0]) ps[0].textContent = r.note || 'Pola berulang';
          if (ps[1]) ps[1].textContent = FREQ_LABEL[r.frequency] || '';
          const amt = clone.querySelector(':scope > span');
          if (amt) amt.textContent = fmtRp(r.amount);
          return clone.outerHTML;
        }).join('') || '<li class="font-body text-body-sm text-on-surface-muted">Tidak ada tagihan yang mendekat.</li>';
      }
    }
  } catch { /* abaikan */ }
  try {
    const goals = await api('/goals');
    const g = (goals || [])[0];
    const sec = railSecs[2];
    if (sec && g) {
      sec.dataset.goalId = g.id;
      const title = sec.querySelector('h2, h3, .font-headline');
      if (title) title.textContent = 'Target ' + g.name;
      const pct = Math.min(100, Math.round(Number(g.percent ?? (g.saved / g.target) * 100) || 0));
      const pctEl = [...sec.querySelectorAll('span')].find(el => /%$/.test(el.textContent.trim()));
      if (pctEl) pctEl.textContent = pct + '%';
      const barFill = sec.querySelector('div.h-full');
      if (barFill) { barFill.style.width = pct + '%'; barFill.classList.remove('w-[62%]'); }
      const amt = [...sec.querySelectorAll('p')].find(p => /Rp/.test(p.textContent));
      if (amt) amt.textContent = `${fmtRp(g.saved)} / ${fmtRp(g.target_amount)}`;
    }
  } catch { /* abaikan */ }
  try {
    const sec = railSecs[3];
    if (sec && webSeries) {
      const now = new Date(); now.setHours(0, 0, 0, 0);
      const from = new Date(now); from.setDate(from.getDate() - 6);
      const week = webSeries.filter(t => { const d = new Date(String(t.date).slice(0, 10) + 'T00:00:00'); return d >= from && d <= now; });
      const outTot = week.filter(t => t.type === 'expense').reduce((a, t) => a + Number(t.amount), 0);
      const rows = sec.querySelectorAll('div.flex.items-center.justify-between');
      const setRow = (row, val) => { const s = row?.querySelector('span:last-child, strong:last-child'); if (s) s.textContent = val; };
      setRow(rows[0], fmtRp(outTot));
      setRow(rows[1], week.length + ' catatan');
    }
  } catch { /* abaikan */ }
}

/* Interaksi Beranda web (Tahap 4) */
function initHomeWeb() {
  const root = document.querySelector('.home-web');
  if (!root) return;
  webQAll('.chart-type-btn').forEach(btn => btn.addEventListener('click', () => {
    webChartType = btn.dataset.charttype || 'garis';
    webQAll('.chart-type-btn').forEach(b => {
      const on = b === btn;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.className = 'chart-type-btn px-2 py-1 rounded-sm transition-colors ' + (on ? 'bg-card text-on-surface border border-border' : 'text-on-surface-muted hover:text-on-surface');
    });
    paintWebChart();
  }));
  webQAll('.cashflow-tab').forEach(btn => btn.addEventListener('click', () => {
    webChartMode = btn.dataset.period || 'bulanan';
    webQAll('.cashflow-tab').forEach(b => {
      const on = b === btn;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.className = 'cashflow-tab px-2.5 py-1 rounded-sm font-label text-label-sm transition-colors ' + (on ? 'bg-card text-on-surface border border-border' : 'text-on-surface-muted hover:text-on-surface');
    });
    paintWebChart();
  }));
  const form = webQ('#quick-log-form');
  const input = webQ('#quick-log-input');
  if (form && input) {
    // Fase 2: kolom web ini juga hanya peluncur panel Catat tunggal.
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      openCatatPanel(text);
    });
    input.addEventListener('focus', () => {
      if (state.view === 'home') openCatatPanel(input.value.trim());
    });
    webQAll('main > section:nth-of-type(1) article:nth-of-type(2) button').forEach(b => {
      if (b.type === 'submit') return;
      b.addEventListener('click', () => { input.value = b.textContent.trim(); form.requestSubmit(); });
    });
  }
  const lihatSemua = [...root.querySelectorAll('a')].find(a => /Lihat semua/.test(a.textContent));
  if (lihatSemua) lihatSemua.addEventListener('click', (e) => { e.preventDefault(); showApp('tx'); });
  const kelola = [...root.querySelectorAll('a')].find(a => /Kelola/.test(a.textContent));
  if (kelola) kelola.addEventListener('click', (e) => { e.preventDefault(); showApp('wallets'); });
  const wcard = webQ('#wallet-glass-card');
  if (wcard) {
    wcard.style.cursor = 'grab';
    wcard.style.touchAction = 'pan-y';
    let dragX = null, dragged = false;
    wcard.addEventListener('pointerdown', (e) => { dragX = e.clientX; dragged = false; });
    wcard.addEventListener('pointermove', (e) => { if (dragX !== null && Math.abs(e.clientX - dragX) > 8) dragged = true; });
    wcard.addEventListener('pointerup', (e) => {
      if (dragX === null) return;
      const dx = e.clientX - dragX; dragX = null;
      if (Math.abs(dx) > 40 && state.wallets.length > 1) {
        webWalletIdx += dx < 0 ? 1 : -1;
        paintWebWallet();
        setTimeout(() => { dragged = false; }, 50);
      }
    });
    wcard.addEventListener('click', (e) => {
      if (dragged) { e.preventDefault(); e.stopPropagation(); dragged = false; return; }
      const w = state.wallets[((webWalletIdx % state.wallets.length) + state.wallets.length) % state.wallets.length];
      if (w) openWalletDetail(w.id);
    }, true);
  }
  const railSecs = webQAll('aside > section');
  const aiLink = railSecs[0] ? [...railSecs[0].querySelectorAll('a')][0] : null;
  if (aiLink) aiLink.addEventListener('click', (e) => { e.preventDefault(); showApp('ai'); });
  const billsLink = railSecs[1] ? [...railSecs[1].querySelectorAll('a')][0] : null;
  if (billsLink) billsLink.addEventListener('click', (e) => { e.preventDefault(); showApp('recurring'); });
  if (railSecs[2]) { railSecs[2].style.cursor = 'pointer'; railSecs[2].addEventListener('click', () => { const id = railSecs[2].dataset.goalId; if (id) openGoalDetail(Number(id)); else showApp('goals'); }); }
  if (railSecs[3]) { railSecs[3].style.cursor = 'pointer'; railSecs[3].addEventListener('click', () => showApp('rekap')); }
}
initHomeWeb();

/* ===== Transaksi Web (salinan Stitch): data + interaksi (Tahap 3+4) ===== */
const txQ = (sel) => document.querySelector('.tx-web ' + sel);
const txQAll = (sel) => [...document.querySelectorAll('.tx-web ' + sel)];
let webTxItems = [];
let webPanelTx = null;
let webBulkMode = null;

function txWebLoading(on) {
  const sk = txQ('.tx-web-skeleton');
  if (sk) sk.classList.toggle('hidden', !on);
  const tbl = txQ('[data-component-id="table-selectable"]');
  if (tbl) tbl.style.opacity = on ? '0.35' : '';
}

function renderTxWeb(items) {
  txWebLoading(false);
  webTxItems = items;
  state.txItems = items;
  const empty = txQ('.tx-web-empty');
  const tblCard = txQ('[data-component-id="table-selectable"]')?.closest('section, div');
  if (empty) empty.classList.toggle('hidden', items.length > 0);
  if (tblCard) tblCard.style.display = items.length ? '' : 'none';
  renderTxWebTable();
  renderTxWebRail(items);
  renderTxWebChips();
  syncTxWebControls();
}

function txWebRowHtml(t) {
  const inc = t.type === 'income';
  const sel = state.txSelected.has(t.id);
  const tgl = new Date(String(t.date).slice(0, 10) + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }).replace('.', '');
  return `<tr aria-selected="${sel}" data-txid="${t.id}" class="h-14 ${sel ? 'bg-primary-soft/35 hover:bg-primary-soft/50' : 'hover:bg-surface-soft/50'} transition-colors cursor-pointer">
    <td class="pl-4 pr-2"><input type="checkbox" ${sel ? 'checked' : ''} data-txcheck="${t.id}" aria-label="Pilih ${esc(t.note || 'transaksi')}" class="rounded-sm border-border text-primary focus:ring-primary"></td>
    <td class="px-2.5 tabular-nums"><span class="font-body text-body-sm text-on-surface-muted whitespace-nowrap">${tgl}</span></td>
    <td class="px-2.5"><span class="font-label text-label-lg text-on-surface whitespace-nowrap">${esc(t.note || t.category?.name || 'Transaksi')}</span></td>
    <td class="px-2.5"><span class="px-2.5 py-0.5 rounded-full ${inc ? 'bg-success-soft text-success' : 'bg-surface-soft text-on-surface-muted'} font-body text-body-sm whitespace-nowrap">${esc(t.category?.name || 'Lainnya')}</span></td>
    <td class="px-2.5"><span class="font-body text-body-sm text-on-surface-muted whitespace-nowrap">${esc(t.wallet?.name || '')}</span></td>
    <td class="px-2.5 text-right tabular-nums"><span class="font-label text-label-lg ${inc ? 'text-success' : 'text-error'}">${inc ? '+' : '−'}${fmtRp(t.amount)}</span></td>
    <td class="px-2.5"><button type="button" data-txmenu="${t.id}" aria-label="Menu transaksi" class="w-8 h-8 rounded-full hover:bg-surface-soft text-on-surface-muted">•••</button></td>
  </tr>`;
}

function renderTxWebTable() {
  const tbody = txQ('[data-component-id="table-selectable"] tbody');
  if (!tbody) return;
  const items = webTxItems;
  const per = state.txPerPage;
  const pages = Math.max(1, Math.ceil(items.length / per));
  state.txPage = Math.min(Math.max(1, state.txPage), pages);
  const start = (state.txPage - 1) * per;
  const pageItems = items.slice(start, start + per);
  const sort = $('#tx-sort')?.value || 'newest';
  let html = '';
  if (sort === 'biggest' || sort === 'smallest') {
    html = pageItems.map(txWebRowHtml).join('');
  } else {
    let lastDay = null;
    const dayNet = {};
    pageItems.forEach(t => { const d = String(t.date).slice(0, 10); dayNet[d] = (dayNet[d] || 0) + (t.type === 'income' ? Number(t.amount) : -Number(t.amount)); });
    pageItems.forEach(t => {
      const d = String(t.date).slice(0, 10);
      if (d !== lastDay) {
        lastDay = d;
        const lbl = new Date(d + 'T00:00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
        const net = dayNet[d];
        html += `<tr class="bg-surface-soft/60 h-9"><td colspan="5" class="px-4 font-label text-label-sm text-on-surface-muted">${lbl}</td><td colspan="2" class="px-4 text-right font-label text-label-sm text-on-surface tabular-nums">${net >= 0 ? '+' : '−'}${fmtRp(Math.abs(net))}</td></tr>`;
      }
      html += txWebRowHtml(t);
    });
  }
  tbody.innerHTML = html;
  tbody.querySelectorAll('[data-txcheck]').forEach(cb => cb.addEventListener('change', () => {
    const id = Number(cb.dataset.txcheck);
    if (cb.checked) state.txSelected.add(id); else state.txSelected.delete(id);
    renderTxWebTable();
    updateTxWebBulk();
  }));
  tbody.querySelectorAll('tr[data-txid]').forEach(tr => tr.addEventListener('click', (e) => {
    if (e.target.closest('input, button')) return;
    const t = webTxItems.find(x => x.id === Number(tr.dataset.txid));
    if (t) openTxWebPanel(t);
  }));
  tbody.querySelectorAll('[data-txmenu]').forEach(b => b.addEventListener('click', () => {
    const t = webTxItems.find(x => x.id === Number(b.dataset.txmenu));
    if (t) openTxWebPanel(t);
  }));
  const head = txQ('[data-component-id="table-selectable"] thead input[type="checkbox"]');
  if (head) {
    head.checked = pageItems.length > 0 && pageItems.every(t => state.txSelected.has(t.id));
    head.onchange = () => { pageItems.forEach(t => { if (head.checked) state.txSelected.add(t.id); else state.txSelected.delete(t.id); }); renderTxWebTable(); updateTxWebBulk(); };
  }
  /* Paginasi */
  const rangeEl = [...txQAll('span')].find(el => /dari/.test(el.textContent) && el.classList.contains('tabular-nums'));
  if (rangeEl) rangeEl.textContent = items.length ? `${start + 1}–${start + pageItems.length} dari ${items.length}` : '0 dari 0';
  const allBtns = txQAll('button');
  const prevBtn = allBtns.find(b => b.textContent.trim() === 'Sebelumnya');
  const nextBtn = allBtns.find(b => b.textContent.trim() === 'Berikutnya');
  const setBtn = (b, dis) => { if (!b) return; b.disabled = dis; b.className = 'px-2.5 py-1 rounded-sm text-body-sm tabular-nums ' + (dis ? 'border border-border bg-surface-soft text-on-surface-muted cursor-not-allowed' : 'border border-border text-on-surface hover:bg-surface-soft'); };
  setBtn(prevBtn, state.txPage <= 1);
  setBtn(nextBtn, state.txPage >= pages);
  if (prevBtn) prevBtn.onclick = () => { state.txPage--; renderTxWebTable(); };
  if (nextBtn) nextBtn.onclick = () => { state.txPage++; renderTxWebTable(); };
  const btnBox = prevBtn?.parentElement;
  if (btnBox && nextBtn) {
    btnBox.querySelectorAll('[data-webpage]').forEach(b => b.remove());
    [...btnBox.querySelectorAll('button')].filter(b => /^\d+$/.test(b.textContent.trim())).forEach(b => b.remove());
    const nums = [];
    const lo = Math.max(1, Math.min(state.txPage - 2, pages - 4));
    for (let n = lo; n <= Math.min(pages, lo + 4); n++) nums.push(n);
    nums.forEach(n => {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.webpage = n; b.textContent = n;
      b.className = 'px-2.5 py-1 rounded-sm text-body-sm tabular-nums ' + (n === state.txPage ? 'bg-primary text-on-primary font-label text-label-sm' : 'border border-border text-on-surface hover:bg-surface-soft');
      b.addEventListener('click', () => { state.txPage = n; renderTxWebTable(); });
      btnBox.insertBefore(b, nextBtn);
    });
  }
  updateTxWebBulk();
}

function updateTxWebBulk() {
  const bar = txQ('[aria-label="Aksi massal transaksi terpilih"]');
  if (!bar) return;
  const n = state.txSelected.size;
  bar.style.display = n ? '' : 'none';
  const cnt = bar.querySelector('span');
  if (cnt) cnt.textContent = n + ' dipilih';
  if (!n) { webBulkMode = null; txQ('.tx-bulk-target')?.classList.add('hidden'); }
}

function renderTxWebRail(items) {
  const rail = document.querySelector('.tx-web aside:not(.tx-panel)');
  if (!rail) return;
  let tin = 0, tout = 0;
  const perCat = new Map();
  items.forEach(t => {
    if (t.transfer_group) return;
    if (t.type === 'income') tin += Number(t.amount);
    else { tout += Number(t.amount); const nm = t.category?.name || 'Lainnya'; perCat.set(nm, (perCat.get(nm) || 0) + Number(t.amount)); }
  });
  const cards = [...rail.children];
  const sumCard = cards.find(c => /Ringkasan Periode/.test(c.textContent));
  const catCard = cards.find(c => /Kategori Terbesar/.test(c.textContent));
  if (sumCard) {
    const setRow = (label, val) => {
      [...sumCard.querySelectorAll('div')].filter(d => d.classList.contains('justify-between')).forEach(r => {
        if (r.textContent.includes(label)) { const el = r.querySelector('span:last-child, strong:last-child'); if (el) el.textContent = val; }
      });
    };
    setRow('Total Masuk', '+' + fmtRp(tin));
    setRow('Total Keluar', '−' + fmtRp(tout));
    setRow('Selisih Bersih', (tin - tout >= 0 ? '+' : '−') + fmtRp(Math.abs(tin - tout)));
  }
  if (catCard) {
    const rows = [...catCard.querySelectorAll('div')].filter(d => d.classList.contains('justify-between'));
    const top = [...perCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2);
    rows.forEach((r, i) => {
      if (i < top.length) {
        r.style.display = '';
        const nameEl = r.querySelector('span:first-child');
        const amtEl = r.querySelector('span:last-child, strong:last-child');
        if (nameEl) nameEl.textContent = top[i][0];
        if (amtEl) amtEl.textContent = fmtRp(top[i][1]);
      } else r.style.display = 'none';
    });
  }
}

function renderTxWebChips() {
  const chipSample = txQAll('span.inline-flex').find(el => /Periode:|Dompet:/.test(el.textContent));
  const box = chipSample?.parentElement;
  if (!box) return;
  const chips = [];
  const from = $('#tx-from')?.value, to = $('#tx-to')?.value, month = $('#tx-filter-month')?.value;
  const fmtD = (v) => new Date(v + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  if (from || to) chips.push({ label: `Periode: ${from ? fmtD(from) : '…'} – ${to ? fmtD(to) : '…'}`, clear: () => { $('#tx-from').value = ''; $('#tx-to').value = ''; } });
  else if (month) chips.push({ label: 'Periode: ' + new Date(month + '-02').toLocaleDateString('id-ID', { month: 'short', year: 'numeric' }), clear: () => { $('#tx-filter-month').value = ''; } });
  const wid = $('#tx-filter-wallet')?.value;
  const wObj = state.wallets.find(w => String(w.id) === String(wid));
  if (wObj) chips.push({ label: 'Dompet: ' + wObj.name, clear: () => { $('#tx-filter-wallet').value = ''; } });
  if (state.txCategory) chips.push({ label: 'Kategori: ' + state.txCategory.name, clear: () => { state.txCategory = null; } });
  const ty = $('#tx-filter-type')?.value;
  if (ty) chips.push({ label: 'Jenis: ' + (ty === 'income' ? 'Masuk' : 'Keluar'), clear: () => { $('#tx-filter-type').value = ''; } });
  const q = $('#tx-search')?.value.trim();
  if (q) chips.push({ label: 'Cari: ' + q, clear: () => { $('#tx-search').value = ''; } });
  const chipCls = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-soft text-on-primary-soft font-label text-label-sm';
  box.innerHTML = chips.map((c, i) => `<span class="${chipCls}">${esc(c.label)} <button type="button" data-webchip="${i}" aria-label="Hapus filter" class="w-4 h-4 rounded-sm bg-card/70 inline-flex items-center justify-center text-[11px] leading-none">✕</button></span>`).join('')
    + (chips.length ? '<button type="button" data-webchipall class="px-2.5 py-1 rounded-full border border-border bg-surface-soft font-label text-label-sm text-on-surface">Hapus semua</button>' : '');
  box.querySelectorAll('[data-webchip]').forEach(b => b.addEventListener('click', () => { chips[Number(b.dataset.webchip)].clear(); loadTx(); }));
  const all = box.querySelector('[data-webchipall]');
  if (all) all.addEventListener('click', () => { $('#tx-clear-filters')?.click(); syncTxWebControls(); });
}

function syncTxWebControls() {
  const s = txQ('input[type="search"]'); if (s && document.activeElement !== s) s.value = $('#tx-search')?.value || '';
  const w = txQ('select[aria-label="Filter Dompet"]'); if (w) w.value = $('#tx-filter-wallet')?.value || '';
  const c = txQ('select[aria-label="Filter Kategori"]'); if (c) c.value = state.txCategory ? String(state.txCategory.id) : '';
  const t = txQ('select[aria-label="Filter Jenis"]'); if (t) t.value = $('#tx-filter-type')?.value || '';
  const u = txQ('select[aria-label="Urutkan"]'); if (u) u.value = $('#tx-sort')?.value || 'newest';
  const from = $('#tx-from')?.value, to = $('#tx-to')?.value;
  const pillSpan = txQAll('button').find(b => b.querySelector('.material-symbols-outlined')?.textContent === 'calendar_today')?.querySelector('span:last-child');
  if (pillSpan) {
    const fmtD = (v) => new Date(v + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    pillSpan.textContent = (from || to) ? `${from ? fmtD(from) : '…'} – ${to ? fmtD(to) : '…'}` : 'Semua tanggal';
  }
  const pp = txQ('select[aria-label="Baris per halaman"]'); if (pp) pp.value = String(state.txPerPage);
}

/* --- Panel detail --- */
function txPanelField(labelText) {
  const panel = txQ('.tx-panel');
  if (!panel) return null;
  const lab = [...panel.querySelectorAll('label')].find(l => l.querySelector('span')?.textContent.trim().toUpperCase() === labelText);
  return lab ? lab.querySelector('input, select') : null;
}
function openTxWebPanel(t) {
  const panel = txQ('.tx-panel');
  if (!panel) return;
  webPanelTx = t;
  const rail = document.querySelector('.tx-web aside:not(.tx-panel)');
  if (rail) rail.style.display = 'none';
  panel.classList.add('open');
  const isTransfer = !!t.transfer_group;
  const segs = [...panel.querySelectorAll('button')].filter(b => ['Keluar', 'Masuk', 'Pindah'].includes(b.textContent.trim()));
  const setSeg = (type) => {
    segs.forEach(b => {
      const on = (type === 'expense' && b.textContent.trim() === 'Keluar') || (type === 'income' && b.textContent.trim() === 'Masuk') || (type === 'transfer' && b.textContent.trim() === 'Pindah');
      b.className = 'flex-1 px-3 py-1.5 rounded-full font-label text-label-sm transition-colors ' + (on ? 'bg-card text-on-surface shadow-sm border border-border' : 'text-on-surface-muted hover:text-on-surface');
      b.dataset.on = on ? '1' : '';
    });
    const catSel = txPanelField('KATEGORI');
    if (catSel) catSel.innerHTML = state.categories.filter(c => c.type === type && !c.hidden).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  };
  panel.dataset.type = isTransfer ? 'transfer' : t.type;
  setSeg(panel.dataset.type);
  segs.forEach(b => { b.onclick = () => { if (isTransfer) return; panel.dataset.type = b.textContent.trim() === 'Masuk' ? 'income' : b.textContent.trim() === 'Pindah' ? 'transfer' : 'expense'; setSeg(panel.dataset.type); }; });
  const amt = txPanelField('NOMINAL'); if (amt) amt.value = Number(t.amount).toLocaleString('id-ID');
  const cat = txPanelField('KATEGORI'); if (cat) cat.value = String(t.category_id ?? t.category?.id ?? '');
  const wal = txPanelField('DOMPET');
  if (wal) { wal.innerHTML = state.wallets.map(w => `<option value="${w.id}">${esc(w.name)}</option>`).join(''); wal.value = String(t.wallet_id ?? t.wallet?.id ?? ''); }
  const tgl = txPanelField('TANGGAL'); if (tgl) tgl.value = String(t.date).slice(0, 10);
  const note = txPanelField('CATATAN'); if (note) note.value = t.note || '';
  const simpan = [...panel.querySelectorAll('button')].find(b => b.textContent.trim() === 'Simpan');
  if (simpan) {
    simpan.disabled = isTransfer;
    simpan.style.opacity = isTransfer ? '.5' : '';
    simpan.onclick = async () => {
      const body = {
        wallet_id: Number(txPanelField('DOMPET')?.value),
        category_id: Number(txPanelField('KATEGORI')?.value),
        type: panel.dataset.type,
        amount: Number(String(txPanelField('NOMINAL')?.value || '').replace(/[^\d]/g, '')),
        date: txPanelField('TANGGAL')?.value,
        note: txPanelField('CATATAN')?.value || '',
      };
      if (!body.amount || !body.category_id || !body.wallet_id || !body.date) { toast('Lengkapi nominal, kategori, dompet, dan tanggal.'); return; }
      try {
        await api('/transactions/' + webPanelTx.id, { method: 'PATCH', body });
        closeTxWebPanel();
        await loadWallets();
        loadTx();
        toast('Tersimpan: ' + (body.note || 'transaksi'));
      } catch (err) { toast(err.message); }
    };
  }
  const hapus = [...panel.querySelectorAll('button')].find(b => b.textContent.trim() === 'Hapus');
  if (hapus) hapus.onclick = async () => {
    if (!(await confirmDialog('Hapus transaksi ini?', 'Transaksi akan dihapus permanen dan saldo dompet ikut berubah.'))) return;
    try {
      await api('/transactions/' + webPanelTx.id, { method: 'DELETE' });
      closeTxWebPanel();
      await loadWallets();
      loadTx();
      toast('Transaksi dihapus.');
    } catch (err) { toast(err.message); }
  };
  const tutup = panel.querySelector('button[aria-label="Tutup panel"]');
  if (tutup) tutup.onclick = closeTxWebPanel;
}
function closeTxWebPanel() {
  txQ('.tx-panel')?.classList.remove('open');
  const rail = document.querySelector('.tx-web aside:not(.tx-panel)');
  if (rail) rail.style.display = '';
  webPanelTx = null;
}

/* --- Inisialisasi kontrol web --- */
function initTxWeb() {
  const root = document.querySelector('.tx-web');
  if (!root) return;
  const wSel = txQ('select[aria-label="Filter Dompet"]');
  if (wSel) {
    wSel.innerHTML = '<option value="">Dompet: Semua</option>' + state.wallets.map(w => `<option value="${w.id}">${esc(w.name)}</option>`).join('');
    wSel.addEventListener('change', () => { $('#tx-filter-wallet').value = wSel.value; state.txPage = 1; loadTx(); });
  }
  const cSel = txQ('select[aria-label="Filter Kategori"]');
  if (cSel) {
    const fillCats = () => { cSel.innerHTML = '<option value="">Kategori: Semua</option>' + state.categories.filter(c => !c.hidden).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join(''); };
    fillCats();
    cSel.addEventListener('change', () => {
      const c = state.categories.find(x => String(x.id) === cSel.value);
      state.txCategory = c ? { id: c.id, name: c.name } : null;
      state.txPage = 1; loadTx();
    });
  }
  const tSel = txQ('select[aria-label="Filter Jenis"]');
  if (tSel) {
    tSel.innerHTML = '<option value="">Jenis: Semua</option><option value="expense">Keluar</option><option value="income">Masuk</option>';
    tSel.addEventListener('change', () => { $('#tx-filter-type').value = tSel.value; state.txPage = 1; loadTx(); });
  }
  const uSel = txQ('select[aria-label="Urutkan"]');
  if (uSel) {
    uSel.innerHTML = '<option value="newest">Urut: Terbaru</option><option value="oldest">Urut: Terlama</option><option value="biggest">Urut: Terbesar</option><option value="smallest">Urut: Terkecil</option>';
    uSel.addEventListener('change', () => { $('#tx-sort').value = uSel.value; state.txPage = 1; loadTx(); });
  }
  const search = txQ('input[type="search"]');
  if (search) {
    let deb = null;
    search.addEventListener('input', () => { clearTimeout(deb); deb = setTimeout(() => { $('#tx-search').value = search.value; state.txPage = 1; loadTx(); }, 300); });
  }
  const ppSel = txQ('select[aria-label="Baris per halaman"]');
  if (ppSel) {
    ppSel.innerHTML = '<option>10</option><option>25</option><option>50</option>';
    ppSel.value = String(state.txPerPage);
    ppSel.addEventListener('change', () => { state.txPerPage = Number(ppSel.value); state.txPage = 1; renderTxWebTable(); });
  }
  /* Popover tanggal */
  const pill = txQAll('button').find(b => b.querySelector('.material-symbols-outlined')?.textContent === 'calendar_today');
  const pop = txQ('.tx-date-pop');
  if (pill && pop) {
    pill.parentElement.classList.add('relative');
    pill.addEventListener('click', (e) => { e.stopPropagation(); pop.classList.toggle('hidden'); pop.classList.toggle('flex', !pop.classList.contains('hidden')); });
    document.addEventListener('click', (e) => { if (!pop.classList.contains('hidden') && !pop.contains(e.target) && e.target !== pill) { pop.classList.add('hidden'); pop.classList.remove('flex'); } });
    txQ('#web-tx-date-close')?.addEventListener('click', () => { pop.classList.add('hidden'); pop.classList.remove('flex'); });
    txQ('#web-tx-date-clear')?.addEventListener('click', () => { $('#tx-from').value = ''; $('#tx-to').value = ''; txQ('#web-tx-from').value = ''; txQ('#web-tx-to').value = ''; state.txPage = 1; loadTx(); });
    txQ('#web-tx-date-apply')?.addEventListener('click', () => { $('#tx-from').value = txQ('#web-tx-from').value; $('#tx-to').value = txQ('#web-tx-to').value; pop.classList.add('hidden'); pop.classList.remove('flex'); state.txPage = 1; loadTx(); });
  }
  /* Ekspor */
  const expBtn = txQAll('button').find(b => /Ekspor CSV/.test(b.textContent));
  if (expBtn) expBtn.addEventListener('click', () => $('#tx-export')?.click());
  /* Bulk bar */
  const bar = txQ('[aria-label="Aksi massal transaksi terpilih"]');
  if (bar) {
    bar.style.display = 'none';
    const btns = [...bar.querySelectorAll('button')];
    const bCat = btns.find(b => /Ubah kategori/.test(b.textContent));
    const bWal = btns.find(b => /Pindah dompet/.test(b.textContent));
    const bDel = btns.find(b => b.textContent.trim() === 'Hapus');
    const openTarget = (mode) => {
      webBulkMode = mode;
      const sel = txQ('#web-bulk-select');
      sel.innerHTML = mode === 'cat'
        ? state.categories.filter(c => !c.hidden).map(c => `<option value="${c.id}">${esc(c.name)} (${c.type === 'income' ? 'Masuk' : 'Keluar'})</option>`).join('')
        : state.wallets.map(w => `<option value="${w.id}">${esc(w.name)}</option>`).join('');
      txQ('.tx-bulk-target')?.classList.remove('hidden');
    };
    if (bCat) bCat.addEventListener('click', () => openTarget('cat'));
    if (bWal) bWal.addEventListener('click', () => openTarget('wallet'));
    if (bDel) bDel.addEventListener('click', () => $('#tx-bulk-delete')?.click());
    txQ('#web-bulk-cancel')?.addEventListener('click', () => { webBulkMode = null; txQ('.tx-bulk-target')?.classList.add('hidden'); });
    txQ('#web-bulk-apply')?.addEventListener('click', async () => {
      const targetId = Number(txQ('#web-bulk-select')?.value);
      const ids = [...state.txSelected];
      if (!ids.length || !targetId) return;
      const body = webBulkMode === 'cat' ? { category_id: targetId } : { wallet_id: targetId };
      let ok = 0, fail = 0;
      for (const id of ids) { try { await api('/transactions/' + id, { method: 'PATCH', body }); ok++; } catch { fail++; } }
      state.txSelected.clear();
      webBulkMode = null;
      txQ('.tx-bulk-target')?.classList.add('hidden');
      await loadWallets();
      loadTx();
      toast(fail ? `Selesai: ${ok} diubah, ${fail} gagal.` : `${ok} transaksi diubah.`);
    });
  }
  /* Keadaan kosong: tombol-tombolnya */
  const emptySec = txQ('.tx-web-empty');
  if (emptySec) {
    const eBtns = [...emptySec.querySelectorAll('button')];
    if (eBtns[0]) eBtns[0].addEventListener('click', () => { $('#tx-clear-filters')?.click(); syncTxWebControls(); });
    if (eBtns[1]) eBtns[1].addEventListener('click', () => showApp('tx-form'));
  }
}
initTxWeb();

/* ===== Dompet Web (salinan Stitch): data + interaksi ===== */


const WALLET_BAR_COLORS = ['#0F5D4E', '#34A853', '#0A3D33', '#7FB69E', '#94A3B8', '#B6F2D7'];
let webPanelWallet = null;

function fmtCompactRp(v) {
  const n = Number(v) || 0;
  if (Math.abs(n) >= 1e6) return 'Rp' + (n / 1e6).toFixed(1).replace('.', ',').replace(',0', '') + 'jt';
  if (Math.abs(n) >= 1e3) return 'Rp' + Math.round(n / 1e3) + 'rb';
  return fmtRp(n);
}

async function walletMonthFlow(w) {
  const month = monthNow();
  try {
    const page = await api(`/transactions?wallet_id=${w.id}&from=${month}-01&to=${month}-31&per_page=200`);
    let masuk = 0, keluar = 0;
    page.data.forEach(t => { if (t.transfer_group) return; if (t.type === 'income') masuk += Number(t.amount); else keluar += Number(t.amount); });
    return { masuk, keluar };
  } catch { return { masuk: 0, keluar: 0 }; }
}

async function renderWalletsWeb() {
  const root = document.querySelector('.wallets-web');
  if (!root || !state.wallets.length) return;
  const total = state.wallets.reduce((a, w) => a + Number(w.balance || 0), 0);
  const totalEl = [...root.querySelectorAll('p')].find(p => /^Rp[\d.]/.test(p.textContent.trim()));
  if (totalEl) {
    totalEl.textContent = fmtRp(total);
    // Saldo tersedia: total dikurangi dana yang sudah disisihkan ke target.
    const dana = Number(state.danaTarget) || 0;
    let availEl = totalEl.parentElement.querySelector('[data-tersedia]');
    if (dana > 0) {
      if (!availEl) {
        availEl = document.createElement('p');
        availEl.dataset.tersedia = '1';
        availEl.className = 'font-body text-body-sm text-on-surface-muted';
        totalEl.after(availEl);
      }
      availEl.textContent = `Saldo tersedia ${fmtRp(total - dana)} — setelah dana target ${fmtRp(dana)}`;
    } else if (availEl) {
      availEl.remove();
    }
  }
  const sorted = [...state.wallets].sort((a, b) => Number(b.balance) - Number(a.balance));
  const bar = [...root.querySelectorAll('div')].find(d => d.querySelector(':scope > div[title]'));
  if (bar) {
    bar.innerHTML = sorted.map((w, i) => {
      const pct = total > 0 ? Math.max(0, Number(w.balance) / total * 100) : 0;
      return `<div class="h-full" style="width:${pct.toFixed(1)}%;background:${WALLET_BAR_COLORS[i % WALLET_BAR_COLORS.length]}" title="${esc(w.name)} ${Math.round(pct)}%"></div>`;
    }).join('');
    const legendSample = [...bar.parentElement.querySelectorAll('span')].find(el => /\(\d+%\)/.test(el.textContent));
    const legend = legendSample?.parentElement;
    if (legend) legend.innerHTML = sorted.map((w, i) => {
      const pct = total > 0 ? Math.round(Number(w.balance) / total * 100) : 0;
      return `<span class="inline-flex items-center gap-2 font-body text-body-sm text-on-surface tabular-nums"><span class="w-2.5 h-2.5 rounded-full inline-block" style="background:${WALLET_BAR_COLORS[i % WALLET_BAR_COLORS.length]}" aria-hidden="true"></span>${esc(w.name)} (${pct}%)</span>`;
    }).join('');
  }
  const grid = root.querySelector('section[aria-label="Daftar Dompet"]');
  if (!grid) return;
  grid.classList.add('wallet-grid');
  const addCard = [...grid.children].find(el => /Tambah dompet/.test(el.textContent));
  const template = [...grid.children].find(el => el !== addCard);
  if (!template) return;
  [...grid.children].forEach(a => { if (a !== addCard) a.remove(); });
  const flows = await Promise.all(state.wallets.map(walletMonthFlow));
  state.wallets.forEach((w, idx) => {
    const card = template.cloneNode(true);
    card.style.cursor = 'pointer';
    card.dataset.walletId = w.id;
    const icon = card.querySelector('.material-symbols-outlined');
    if (icon) icon.textContent = WALLET_ICONS[w.type] || 'wallet';
    const nameEl = [...card.querySelectorAll('span, h3')].find(el => el.classList.contains('font-headline') || el.classList.contains('font-title'));
    if (nameEl) nameEl.textContent = w.name;
    const chip = [...card.querySelectorAll('span')].find(el => /Tunai|E-Wallet|Bank|Lainnya/.test(el.textContent) && el !== nameEl);
    if (chip) chip.textContent = WALLET_TYPE_SHORT[w.type] || 'Dompet';
    const bal = [...card.querySelectorAll('p')].find(p => /^Rp/.test(p.textContent.trim()));
    if (bal) bal.textContent = fmtRp(w.balance || 0);
    const foot = [...card.querySelectorAll('div')].find(d => /Masuk/.test(d.textContent) && /Keluar/.test(d.textContent) && d.querySelectorAll('span').length >= 2);
    if (foot) {
      foot.classList.add('wc-foot');
      const spans = foot.querySelectorAll('span');
      if (spans[0]) spans[0].textContent = 'Masuk +' + fmtCompactRp(flows[idx].masuk);
      if (spans[1]) spans[1].textContent = 'Keluar −' + fmtCompactRp(flows[idx].keluar);
    }
    card.addEventListener('click', () => openWalletWebPanel(w, flows[idx]));
    grid.insertBefore(card, addCard || null);
  });
  if (addCard) addCard.onclick = () => openWalletWebModal();
}

async function openWalletWebPanel(w, flow) {
  const panel = document.querySelector('.wallets-panel');
  if (!panel) return;
  webPanelWallet = w;
  document.querySelector('.wallets-web')?.classList.add('panel-open');
  panel.classList.add('open');
  const title = [...panel.querySelectorAll('h2')].find(el => el.textContent.trim().length > 1);
  if (title) title.textContent = w.name;
  const headIcon = panel.querySelector('.material-symbols-outlined');
  if (headIcon) headIcon.textContent = WALLET_ICONS[w.type] || 'wallet';
  const bal = [...panel.querySelectorAll('p')].find(p => /^Rp/.test(p.textContent.trim()));
  if (bal) bal.textContent = fmtRp(w.balance || 0);
  const f = flow || await walletMonthFlow(w);
  [...panel.querySelectorAll('span, p, div')].forEach(el => {
    const t = el.textContent.trim();
    if (el.children.length === 0 && (t === 'Masuk bulan ini' || t === 'Keluar bulan ini')) {
      const target = [...(el.parentElement?.querySelectorAll('span, p') || [])].find(x => /^\+?Rp|^[−-]Rp/.test(x.textContent.trim()));
      if (target) target.textContent = (t === 'Masuk bulan ini' ? '+' + fmtRp(f.masuk) : '−' + fmtRp(f.keluar));
    }
  });
  const histTitle = [...panel.querySelectorAll('h3, h4')].find(el => /Riwayat Transaksi/.test(el.textContent));
  if (histTitle) histTitle.textContent = 'Riwayat Transaksi ' + w.name;
  try {
    const page = await api(`/transactions?wallet_id=${w.id}&per_page=50`);
    const tbody = panel.querySelector('table tbody');
    if (tbody) {
      const items = (page.data || []).slice(0, 8);
      tbody.innerHTML = items.length ? items.map(t => {
        const inc = t.type === 'income';
        const tgl = new Date(String(t.date).slice(0, 10) + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
        return `<tr class="h-14"><td class="px-3"><p class="font-label text-label-lg text-on-surface">${esc(t.note || (t.category ? t.category.name : 'Transaksi'))}</p><p class="font-body text-body-sm text-on-surface-muted tabular-nums">${tgl}</p></td><td class="px-3 text-right tabular-nums"><span class="font-label text-label-lg ${inc ? 'text-success' : 'text-error'}">${inc ? '+' : '−'}${fmtRp(t.amount)}</span></td></tr>`;
      }).join('') : '<tr><td colspan="2" class="px-3 py-4 font-body text-body-sm text-on-surface-muted">Belum ada riwayat di dompet ini.</td></tr>';
    }
  } catch { /* abaikan */ }
  const btns = [...panel.querySelectorAll('button')];
  const ubah = btns.find(b => b.textContent.trim() === 'Ubah');
  const pindah = btns.find(b => /Pindah Saldo/.test(b.textContent));
  if (ubah) ubah.onclick = () => openWalletSheet(w);
  if (pindah) pindah.onclick = () => openTransfer(w.id);
  // v108: tombol Sesuaikan saldo & Arsipkan disuntikkan ke panel web
  // (templat Stitch tidak memilikinya) mengikuti gaya tombol yang ada.
  const anchorBtn = ubah || pindah;
  if (anchorBtn && !panel.querySelector('[data-v108-actions]')) {
    const wrap = document.createElement('span');
    wrap.dataset.v108Actions = '1';
    wrap.style.display = 'contents';
    const mk = (label) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = anchorBtn.className;
      b.textContent = label;
      return b;
    };
    wrap.append(mk('Sesuaikan saldo'), mk(w.archived_at ? 'Keluarkan dari arsip' : 'Arsipkan'));
    anchorBtn.parentElement.append(wrap);
  }
  const v108btns = [...panel.querySelectorAll('[data-v108-actions] button')];
  if (v108btns[0]) v108btns[0].onclick = () => { state.walletDetailId = w.id; openAdjustSheet(); };
  if (v108btns[1]) {
    v108btns[1].textContent = w.archived_at ? 'Keluarkan dari arsip' : 'Arsipkan';
    v108btns[1].onclick = async () => {
      try {
        if (await toggleArchiveWallet(w)) { closeWalletWebPanel(); renderWallets(); }
      } catch (err) { toast(err.message); }
    };
  }
  const tutup = panel.querySelector('button[aria-label="Tutup panel"], button[aria-label="Tutup"]');
  if (tutup) tutup.onclick = closeWalletWebPanel;
}
function closeWalletWebPanel() {
  document.querySelector('.wallets-panel')?.classList.remove('open');
  document.querySelector('.wallets-web')?.classList.remove('panel-open');
  webPanelWallet = null;
}

/* --- Modal tambah dompet web --- */
let webWalletType = 'tunai';
function openWalletWebModal() {
  const modal = document.querySelector('.wallet-modal');
  if (!modal) { openWalletSheet(null); return; }
  modal.classList.remove('hidden');
  const typeBtns = [...modal.querySelectorAll('button')].filter(b => ['Tunai', 'E-Wallet', 'Bank', 'Lainnya'].includes(b.textContent.trim()));
  const paintTypes = () => typeBtns.forEach(b => {
    const key = { Tunai: 'tunai', 'E-Wallet': 'ewallet', Bank: 'bank', Lainnya: 'lainnya' }[b.textContent.trim()];
    const on = key === webWalletType;
    b.dataset.on = on ? '1' : '';
    b.style.borderColor = on ? '#0F5D4E' : '';
    b.style.background = on ? 'rgba(182,242,215,.45)' : '';
  });
  typeBtns.forEach(b => b.onclick = () => { webWalletType = { Tunai: 'tunai', 'E-Wallet': 'ewallet', Bank: 'bank', Lainnya: 'lainnya' }[b.textContent.trim()]; paintTypes(); });
  paintTypes();
  const inputs = modal.querySelectorAll('input');
  const nameIn = inputs[0], saldoIn = inputs[1];
  if (nameIn) nameIn.value = '';
  if (saldoIn) saldoIn.value = '';
  const close = () => modal.classList.add('hidden');
  modal.onclick = (e) => { if (e.target === modal) close(); };
  const btns = [...modal.querySelectorAll('button')];
  const batal = btns.find(b => b.textContent.trim() === 'Batal');
  const simpan = btns.find(b => b.textContent.trim() === 'Simpan');
  const x = btns.find(b => b.querySelector('.material-symbols-outlined')?.textContent === 'close');
  if (batal) batal.onclick = close;
  if (x) x.onclick = close;
  if (simpan) simpan.onclick = async () => {
    const name = (nameIn?.value || '').trim();
    if (!name) { toast('Nama dompet wajib diisi.'); nameIn?.focus(); return; }
    try {
      await api('/wallets', { method: 'POST', body: { name, type: webWalletType, initial_balance: parseMoney(saldoIn?.value || '0') } });
      close();
      await loadWallets();
      renderWallets();
      toast('Dompet tersimpan.');
    } catch (err) { toast(err.message); }
  };
}

/* ===== Laporan Web (salinan Stitch): data + interaksi ===== */
const rQ = (sel) => document.querySelector('.report-web ' + sel);
const rQAll = (sel) => [...document.querySelectorAll('.report-web ' + sel)];
const REPORT_DONUT_COLORS = ['#0F5D4E', '#34A853', '#0A3D33', '#94A3B8', '#7FB69E'];
let reportWebInit = false;
/* webSplitState dihapus bersama pintu split bill Laporan (Fase 4). */

function reportDelta(cmp, keys) {
  const p = cmp?.perbandingan || {};
  for (const k of keys) if (p[k]) return p[k];
  return null;
}
function reportChipHtml(d, goodWhenUp, prevName, plain) {
  if (!d || d.persen === null || d.persen === undefined) return '<span class="text-on-surface-muted">baru bulan ini</span>';
  const up = d.selisih >= 0;
  const good = goodWhenUp ? up : !up;
  const cls = d.selisih === 0 ? 'bg-surface-soft text-on-surface-muted' : (good ? 'bg-success-soft text-success' : 'bg-error-soft text-error');
  return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-label text-label-sm ${cls}">${up ? '↗' : '↘'} ${plain ? '' : (up ? '+' : '−')}${String(Math.abs(d.persen)).replace('.', ',')}% vs ${prevName}</span>`;
}

async function renderReportWeb(sum, cmp, month) {
  const root = document.querySelector('.report-web');
  if (!root) return;
  initReportWeb();
  const prevDate = new Date(month + '-02T00:00:00'); prevDate.setMonth(prevDate.getMonth() - 1);
  const prevName = prevDate.toLocaleDateString('id-ID', { month: 'short' }).replace('.', '');
  const monthLabel = [...root.querySelectorAll('span, div')].find(el => el.children.length === 0 && /20\d\d$/.test(el.textContent.trim()) && el.closest('div')?.querySelector('button'));
  if (monthLabel) monthLabel.textContent = new Date(month + '-02T00:00:00').toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  /* Tiga kartu statistik */
  const statDefs = [
    { label: 'MASUK', val: sum.total_masuk, sign: '+', d: reportDelta(cmp, ['total_masuk', 'masuk']), good: true },
    { label: 'KELUAR', val: sum.total_keluar, sign: '−', d: reportDelta(cmp, ['total_keluar', 'keluar']), good: false, plain: true },
    { label: 'SISA', val: sum.sisa, sign: '', d: reportDelta(cmp, ['sisa']), good: true },
  ];
  statDefs.forEach(def => {
    const card = rQAll('article').find(a => (a.querySelector('span')?.textContent.trim().toLowerCase() === def.label.toLowerCase()));
    if (!card) return;
    const valEl = [...card.querySelectorAll('p')].find(p => /^Rp/.test(p.textContent.trim()));
    if (valEl) valEl.textContent = fmtRp(def.val);
    const chipBox = [...card.querySelectorAll('div')].pop();
    if (chipBox) chipBox.innerHTML = reportChipHtml(def.d, def.good, prevName, def.plain);
  });
  /* Grafik mingguan */
  try {
    const from = sum.periode ? sum.periode.dari : month + '-01';
    const to = sum.periode ? sum.periode.sampai : month + '-31';
    const page = await api(`/transactions?from=${from}&to=${to}&per_page=200`);
    const weeks = [0, 1, 2, 3].map(() => ({ masuk: 0, keluar: 0 }));
    page.data.forEach(t => {
      if (t.transfer_group) return;
      const day = Number(String(t.date).slice(8, 10));
      const w = Math.min(3, Math.floor((day - 1) / 7));
      if (t.type === 'income') weeks[w].masuk += Number(t.amount); else weeks[w].keluar += Number(t.amount);
    });
    paintReportChart(weeks);
  } catch { /* abaikan */ }
  /* Donat kategori */
  const cats = (sum.pengeluaran_per_kategori || []).map(c => ({ name: c.kategori, total: Number(c.total) }));
  paintReportDonut(cats, Number(sum.total_keluar || 0));
  /* Total per dompet */
  const walCard = rQAll('article, section').find(a => /Total per Dompet/.test(a.querySelector('h2, h3')?.textContent || ''));
  if (walCard) {
    const box = [...walCard.querySelectorAll('div')].find(d => /BCA|GoPay|Tunai/.test(d.textContent) && d.querySelector('div'));
    const rowsHost = box?.parentElement;
    if (rowsHost) {
      const sorted = [...state.wallets].sort((a, b) => Number(b.balance) - Number(a.balance));
      const max = Math.max(1, ...sorted.map(w => Number(w.balance || 0)));
      rowsHost.innerHTML = '<h2 class="font-headline text-headline-md text-on-surface">Total per Dompet</h2>' + sorted.map((w, i) => `
        <button type="button" data-report-wallet="${w.id}" class="w-full flex flex-col gap-1.5 py-1 text-left">
          <span class="flex items-center justify-between"><span class="font-label text-label-lg text-on-surface">${esc(w.name)}</span><span class="font-label text-label-lg text-on-surface tabular-nums">${fmtRp(w.balance || 0)}</span></span>
          <span class="block h-2.5 rounded-full bg-surface-soft overflow-hidden"><span class="block h-full rounded-full" style="width:${Math.max(3, Math.round(Number(w.balance || 0) / max * 100))}%;background:${REPORT_DONUT_COLORS[i % REPORT_DONUT_COLORS.length]}"></span></span>
        </button>`).join('');
      rowsHost.querySelectorAll('[data-report-wallet]').forEach(b => b.addEventListener('click', () => openWalletDetail(Number(b.dataset.reportWallet))));
    }
  }
  /* Tabel perbandingan */
  const cmpCard = rQAll('article, section').find(a => /Dibanding Bulan Lalu/.test(a.querySelector('h2, h3')?.textContent || ''));
  if (cmpCard) {
    const tbody = cmpCard.querySelector('tbody');
    if (tbody) {
      const rows = [
        { label: 'Masuk', d: reportDelta(cmp, ['total_masuk', 'masuk']), good: true },
        { label: 'Keluar', d: reportDelta(cmp, ['total_keluar', 'keluar']), good: false },
        { label: 'Sisa', d: reportDelta(cmp, ['sisa']), good: true },
      ];
      tbody.innerHTML = rows.map(r => {
        if (!r.d) return `<tr class="h-12 border-b border-border"><td class="font-label text-label-lg text-on-surface">${r.label}</td><td class="text-right text-on-surface-muted" colspan="2">baru</td></tr>`;
        const up = r.d.selisih >= 0;
        const good = r.good ? up : !up;
        const cls = r.d.selisih === 0 ? 'text-on-surface-muted' : (good ? 'text-success' : 'text-error');
        const pct = r.d.persen === null ? 'baru' : `${up ? '+' : '−'}${String(Math.abs(r.d.persen)).replace('.', ',')}%`;
        return `<tr class="h-12 border-b border-border"><td class="font-label text-label-lg text-on-surface">${r.label}</td><td class="text-right font-label tabular-nums ${cls}">${up ? '+' : '−'}${fmtRp(Math.abs(r.d.selisih))}</td><td class="text-right font-label tabular-nums ${cls}">${pct}</td></tr>`;
      }).join('');
    }
  }
}

function paintReportChart(weeks) {
  const svg = rQ('article svg[viewBox="0 0 600 190"]');
  if (!svg) return;
  const maxV = Math.max(1, ...weeks.flatMap(w => [w.masuk, w.keluar]));
  let scale = 1;
  for (const cand of [1, 2, 2.5, 5, 10]) { const v = cand * Math.pow(10, Math.floor(Math.log10(maxV))); if (v >= maxV) { scale = v; break; } scale = 10 * Math.pow(10, Math.floor(Math.log10(maxV))); }
  const X = (i) => 96 + i * 148;
  const Y = (v) => 152 - (v / scale) * 132;
  const line = (key) => weeks.map((w, i) => `${i ? 'L' : 'M'}${X(i)},${Y(w[key]).toFixed(1)}`).join(' ');
  const fmtAxis = (v) => { if (v >= 1e6) { const x = Math.round(v / 1e5) / 10; return String(x).replace('.', ',') + ' jt'; } if (v >= 1e3) return Math.round(v / 1e3) + ' rb'; return String(Math.round(v)); };
  const grid = [0, 1, 2, 3].map(k => { const v = scale * k / 3; const y = Y(v); return `<line x1="60" y1="${y}" x2="570" y2="${y}" stroke="#D8E3DF" stroke-width="1"/><text x="52" y="${y + 4}" text-anchor="end" fill="#475569" font-family="Instrument Sans, sans-serif" font-size="11">${k === 0 ? '0' : fmtAxis(v)}</text>`; }).join('');
  svg.innerHTML = grid
    + `<path id="web-laporan-area" d="${line('masuk')} L${X(3)},152 L${X(0)},152 Z" fill="rgba(15,93,78,0.08)" stroke="none"></path>`
    + `<path d="${line('masuk')}" fill="none" stroke="#0F5D4E" stroke-width="2.5" stroke-linecap="round"></path>`
    + `<path d="${line('keluar')}" fill="none" stroke="#34A853" stroke-width="2.5" stroke-linecap="round"></path>`
    + `<line id="report-crosshair" x1="${X(3)}" y1="20" x2="${X(3)}" y2="152" stroke="#94A3B8" stroke-width="1" stroke-dasharray="4 4"></line>`
    + `<circle id="report-dot-in" cx="${X(3)}" cy="${Y(weeks[3].masuk)}" r="4.5" fill="#FFFFFF" stroke="#0F5D4E" stroke-width="2.5"></circle>`
    + `<circle id="report-dot-out" cx="${X(3)}" cy="${Y(weeks[3].keluar)}" r="4.5" fill="#FFFFFF" stroke="#34A853" stroke-width="2.5"></circle>`
    + '<g fill="#475569" font-family="Instrument Sans, sans-serif" font-size="12" text-anchor="middle">' + weeks.map((w, i) => `<text x="${X(i)}" y="176">Minggu ${i + 1}</text>`).join('') + '</g>'
    + weeks.map((w, i) => `<rect data-report-hit="${i}" x="${X(i) - 60}" y="10" width="120" height="150" fill="transparent"></rect>`).join('');
  const article = svg.closest('article');
  const tip = article ? [...article.querySelectorAll('div')].find(d => /Minggu \d/.test(d.textContent) && /Masuk/.test(d.textContent) && d.classList.contains('absolute')) : null;
  const hover = (i) => {
    const ch = svg.querySelector('#report-crosshair'), di = svg.querySelector('#report-dot-in'), dout = svg.querySelector('#report-dot-out');
    if (ch) { ch.setAttribute('x1', X(i)); ch.setAttribute('x2', X(i)); }
    if (di) { di.setAttribute('cx', X(i)); di.setAttribute('cy', Y(weeks[i].masuk)); }
    if (dout) { dout.setAttribute('cx', X(i)); dout.setAttribute('cy', Y(weeks[i].keluar)); }
    if (tip) {
      tip.innerHTML = `<p class="font-label text-label-sm text-on-surface-muted">Minggu ${i + 1}</p><p class="font-body text-body-sm flex justify-between gap-4"><span>Masuk</span><strong class="text-primary tabular-nums">${fmtRp(weeks[i].masuk)}</strong></p><p class="font-body text-body-sm flex justify-between gap-4"><span>Keluar</span><strong class="text-error tabular-nums">${fmtRp(weeks[i].keluar)}</strong></p>`;
      tip.style.left = Math.min(72, Math.max(2, X(i) / 600 * 100 - 8)) + '%';
      tip.style.right = 'auto';
    }
  };
  svg.querySelectorAll('[data-report-hit]').forEach(r => r.addEventListener('mouseenter', () => hover(Number(r.dataset.reportHit))));
  hover(3);
}

function paintReportDonut(cats, totalOut) {
  const svg = rQ('svg[viewBox="0 0 144 144"]');
  if (!svg) return;
  const top = cats.slice(0, 4);
  const restVal = cats.slice(4).reduce((a, c) => a + c.total, 0);
  if (restVal > 0) top.push({ name: 'Lainnya', total: restVal });
  const C = 327;
  let off = 0;
  const segs = top.map((c, i) => {
    const frac = totalOut > 0 ? c.total / totalOut : 0;
    const len = Math.max(0, frac * C - 2);
    const el = `<circle cx="72" cy="72" r="52" fill="none" stroke="${REPORT_DONUT_COLORS[i % REPORT_DONUT_COLORS.length]}" stroke-width="16" stroke-dasharray="${len.toFixed(1)} ${(C - len).toFixed(1)}" stroke-dashoffset="${(-off).toFixed(1)}" transform="rotate(-90 72 72)"></circle>`;
    off += frac * C;
    return el;
  }).join('');
  svg.innerHTML = `<circle cx="72" cy="72" r="52" fill="none" stroke="#F1F5F3" stroke-width="16"></circle>` + segs
    + `<text x="72" y="69" text-anchor="middle" fill="#475569" font-family="Instrument Sans, sans-serif" font-size="11">Keluar</text>`
    + `<text x="72" y="86" text-anchor="middle" fill="#0B2E27" font-family="Mulish, sans-serif" font-weight="700" font-size="14">${fmtCompactRp(totalOut)}</text>`;
  const legendBox = svg.closest('article')?.querySelector('div.flex.flex-col.gap-1\\.5, div.flex.flex-col');
  if (legendBox) {
    legendBox.innerHTML = top.map((c, i) => {
      const pct = totalOut > 0 ? Math.round(c.total / totalOut * 100) : 0;
      return `<button type="button" data-report-cat="${esc(c.name)}" class="flex items-center justify-between px-2 py-1 rounded-sm hover:bg-surface-soft text-body-sm transition-colors"><span class="inline-flex items-center gap-2 text-on-surface"><span class="w-2.5 h-2.5 rounded-full inline-block" style="background:${REPORT_DONUT_COLORS[i % REPORT_DONUT_COLORS.length]}"></span>${esc(c.name)}</span><span class="font-label text-label-sm text-on-surface tabular-nums">${fmtRp(c.total)} (${pct}%)</span></button>`;
    }).join('') || '<p class="font-body text-body-sm text-on-surface-muted px-2">Belum ada pengeluaran bulan ini.</p>';
    legendBox.querySelectorAll('[data-report-cat]').forEach(b => b.addEventListener('click', () => {
      const c = state.categories.find(x => x.name === b.dataset.reportCat);
      if (c) { state.txCategory = { id: c.id, name: c.name }; showApp('tx'); }
    }));
  }
}

function initReportWeb() {
  if (reportWebInit) return;
  reportWebInit = true;
  const root = document.querySelector('.report-web');
  if (!root) return;
  const monthPill = [...root.querySelectorAll('button')].find(b => b.querySelector('.material-symbols-outlined')?.textContent === 'chevron_left');
  const prevB = [...root.querySelectorAll('button')].find(b => /chevron_left|keyboard_arrow_left|arrow_back/.test(b.querySelector('.material-symbols-outlined')?.textContent || '') || b.textContent.trim() === '‹');
  const nextB = [...root.querySelectorAll('button')].find(b => /chevron_right|keyboard_arrow_right|arrow_forward/.test(b.querySelector('.material-symbols-outlined')?.textContent || '') || b.textContent.trim() === '›');
  if (prevB) prevB.addEventListener('click', () => shiftReportMonth(-1));
  if (nextB) nextB.addEventListener('click', () => shiftReportMonth(1));
  const csvB = [...root.querySelectorAll('button')].find(b => /Unduh CSV/.test(b.textContent));
  const pdfB = [...root.querySelectorAll('button')].find(b => /Unduh PDF/.test(b.textContent));
  if (csvB) csvB.addEventListener('click', () => $('#report-export')?.click());
  if (pdfB) pdfB.addEventListener('click', () => $('#report-export-pdf')?.click());
  const aiLink = [...root.querySelectorAll('a, button')].find(b => /Minta Analisis AI/.test(b.textContent));
  if (aiLink) aiLink.addEventListener('click', () => { const m = $('#report-month').value; const ai = $('#ai-month'); if (m && ai) ai.value = m; showApp('ai'); });
  /* Split bill web DIHAPUS dari Laporan (Fase 4, FR-DEBT-09):
     fitur pindah ke Utang & Piutang sebagai lembar Bagi tagihan. */
}

/* ===== Analisis AI Web (salinan Stitch): 3 keadaan + data ===== */
let webAiHasData = false;
let aiWebInit = false;

function aiWebShow(state) {
  document.querySelector('.ai-web-filled')?.classList.toggle('hidden', state !== 'filled');
  document.querySelector('.ai-web-empty')?.classList.toggle('hidden', state !== 'empty');
  document.querySelector('.ai-web-loading')?.classList.toggle('hidden', state !== 'loading');
  initAiWeb();
  paintAiWebMonth();
}
function paintAiWebMonth() {
  const mv = $('#ai-month')?.value || calMonthNow();
  const label = new Date(mv + '-02T00:00:00').toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  document.querySelectorAll('.ai-web .ai-web-state').forEach(state => {
    const prevB = [...state.querySelectorAll('button')].find(b => b.textContent.trim() === '‹' || /chevron_left/.test(b.querySelector('.material-symbols-outlined')?.textContent || ''));
    if (!prevB) return;
    let box = prevB.parentElement;
    for (let i = 0; i < 3 && box; i++) {
      const leaf = [...box.querySelectorAll('span, div')].find(el => el.children.length === 0 && /^(Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember) 20\d\d$/.test(el.textContent.trim()));
      if (leaf) { leaf.textContent = label; return; }
      box = box.parentElement;
    }
  });
}
function aiSectionBody(title) {
  const scope = document.querySelector('.ai-web-filled');
  if (!scope) return null;
  const art = [...scope.querySelectorAll('article')].find(a => a.querySelector('h3, h2')?.textContent.trim() === title);
  return art || null;
}
function fillAiSection(title, items, calmText) {
  const art = aiSectionBody(title);
  if (!art) return;
  const bodyP = art.querySelector('p');
  if (!bodyP) return;
  const texts = (items && items.length) ? items : [calmText];
  bodyP.textContent = texts[0] || '';
  let anchor = bodyP;
  texts.slice(1).forEach(t => {
    const p = bodyP.cloneNode(true);
    p.textContent = t;
    anchor.after(p);
    anchor = p;
  });
  let sib = bodyP.nextElementSibling;
  while (sib && sib.tagName === 'P' && !texts.includes(sib.textContent)) { const nxt = sib.nextElementSibling; sib.remove(); sib = nxt; }
}
function paintAiWeb(data) {
  webAiHasData = true;
  aiWebShow('filled');
  const ins = data.insight || {};
  fillAiSection('Ringkasan', ins.ringkasan ? [ins.ringkasan] : [], 'Belum ada ringkasan untuk bulan ini.');
  fillAiSection('Pola', ins.pola, 'Belum ada pola yang menonjol pada bulan ini.');
  fillAiSection('Perhatian', ins.anomali, 'Tidak ada yang tidak biasa — pengeluaranmu tergolong wajar bulan ini.');
  fillAiSection('Saran', ins.saran, 'Belum ada saran khusus untuk bulan ini.');
  const scope = document.querySelector('.ai-web-filled');
  if (scope) {
    const goalBtn = [...scope.querySelectorAll('button')].find(b => /Jadikan target/.test(b.textContent));
    if (goalBtn) {
      goalBtn.style.display = (ins.saran && ins.saran.length) ? '' : 'none';
      goalBtn.onclick = () => { const hidden = $('#ai-to-goal'); if (hidden) hidden.click(); else { showApp('goals'); } };
    }
    const genEl = [...scope.querySelectorAll('span, p')].find(el => /^Dianalisis/.test(el.textContent.trim()));
    if (genEl) {
      const when = data.generated_at ? new Date(data.generated_at).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
      genEl.textContent = when ? `Dianalisis ${when}${data.cached ? ' · menampilkan yang tersimpan' : ''}` : '';
    }
  }
}
function paintAiWebHistory(months) {
  const scope = document.querySelector('.ai-web-filled');
  if (!scope) return;
  const card = [...scope.querySelectorAll('article, section, div')].find(a => /RIWAYAT ANALISIS/i.test(a.querySelector('span, h3')?.textContent || ''));
  if (!card) return;
  const rows = [...card.querySelectorAll('button')];
  if (!rows.length) return;
  card.style.display = months.length ? '' : 'none';
  if (!months.length) return;
  const tpl = rows[0];
  const host = tpl.parentElement;
  const cur = $('#ai-month').value || calMonthNow();
  host.querySelectorAll('button').forEach(b => b.remove());
  months.forEach(m => {
    const b = tpl.cloneNode(true);
    const label = new Date(m + '-02T00:00:00').toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    const nameEl = [...b.querySelectorAll('span')].find(el => el.textContent.trim().length > 3);
    if (nameEl) nameEl.textContent = label;
    if (m === cur) b.setAttribute('aria-current', 'true');
    b.addEventListener('click', () => { $('#ai-month').value = m; loadSavedInsight(); loadAiHistory(); });
    host.appendChild(b);
  });
}
function initAiWeb() {
  if (aiWebInit) return;
  aiWebInit = true;
  const root = document.querySelector('.ai-web');
  if (!root) return;
  root.querySelectorAll('button').forEach(b => {
    const t = b.textContent.trim();
    if (t === '‹' || /chevron_left/.test(b.querySelector('.material-symbols-outlined')?.textContent || '')) b.addEventListener('click', () => shiftAiMonth(-1));
    if (t === '›' || /chevron_right/.test(b.querySelector('.material-symbols-outlined')?.textContent || '')) b.addEventListener('click', () => shiftAiMonth(1));
    if (/Minta Analisis/.test(t)) b.addEventListener('click', () => $('#btn-analyze')?.click());
    if (/Analisis ulang/.test(t)) b.addEventListener('click', () => $('#btn-reanalyze')?.click());
  });
}

/* ===== Target Web (salinan Stitch): data + interaksi ===== */
let webGoalSel = null;
let goalsWebInit = false;

function renderGoalsWeb() {
  if (!isDesktop()) return;
  const root = document.querySelector('.goals-web');
  if (!root) return;
  initGoalsWeb();
  const grid = [...root.querySelectorAll('article')].find(a => a.querySelector('button'))?.parentElement;
  if (!grid) return;
  if (!grid.dataset.tpl) {
    grid.dataset.tpl = '1';
    grid.dataset.tplHtml = grid.querySelector('article').outerHTML;
  }
  const tplHtml = grid.dataset.tplHtml;
  grid.querySelectorAll('article').forEach(a => a.remove());
  state.goals.forEach(g => {
    const tmp = document.createElement('div');
    tmp.innerHTML = tplHtml;
    const card = tmp.firstElementChild;
    const nameEl = card.querySelector('h2');
    if (nameEl) nameEl.textContent = g.name;
    const tenggat = [...card.querySelectorAll('p, span')].find(el => /^Tenggat:/.test(el.textContent.trim()));
    if (tenggat) tenggat.textContent = g.deadline ? 'Tenggat: ' + fmtDate(g.deadline) : 'Tanpa tenggat';
    const chip = [...card.querySelectorAll('span')].find(el => /^\d+%$/.test(el.textContent.trim()));
    if (chip) chip.textContent = (g.percent || 0) + '%';
    const closedG = (g.status || 'aktif') !== 'aktif';
    if (closedG) {
      card.style.opacity = '.55';
      if (chip) chip.textContent = g.status === 'selesai' ? 'Selesai' : 'Dibatalkan';
    }
    const barFill = card.querySelector('div.h-3 > div, div.h-2 > div');
    if (barFill) {
      barFill.style.width = Math.min(100, g.percent || 0) + '%';
      barFill.className = barFill.className.replace(/w-\d+\/\d+/g, '').trim();
      barFill.classList.add('goal-tube-fill');
      if (barFill.parentElement) barFill.parentElement.classList.add('goal-tube');
    }
    const amt = [...card.querySelectorAll('p, span')].find(el => /^Rp[\d.]+ \/ Rp/.test(el.textContent.trim()));
    if (amt) amt.textContent = `${fmtRp(g.saved)} / ${fmtRp(g.target_amount)}`;
    if (webGoalSel === g.id) { card.classList.add('border-2', 'border-primary'); }
    else { card.classList.remove('border-2', 'border-primary'); }
    const btns = [...card.querySelectorAll('button')];
    const setorB = btns.find(b => b.textContent.trim() === 'Setor');
    const detailB = btns.find(b => b.textContent.trim() === 'Detail');
    if (setorB) { setorB.addEventListener('click', () => openSetorWeb(g)); if (closedG) setorB.style.display = 'none'; }
    if (detailB) detailB.addEventListener('click', () => openGoalWebPanel(g));
    card.addEventListener('click', (e) => { if (!e.target.closest('button')) openGoalWebPanel(g); });
    grid.appendChild(card);
  });
}
function openGoalWebPanel(g) {
  webGoalSel = g.id;
  const panel = document.querySelector('.goals-panel');
  if (!panel) return;
  panel.classList.add('open');
  const nameEl = panel.querySelector('h2');
  if (nameEl) nameEl.textContent = g.name;
  const pctEl = [...panel.querySelectorAll('span, p, div')].find(el => el.children.length === 0 && /^\d+%$/.test(el.textContent.trim()));
  if (pctEl) pctEl.textContent = (g.percent || 0) + '%';
  const circle = panel.querySelector('svg circle[stroke-dasharray], svg circle.progress-ring, svg circle:nth-of-type(2)');
  if (circle) {
    const r = Number(circle.getAttribute('r') || 52);
    const c = 2 * Math.PI * r;
    circle.style.strokeDasharray = c.toFixed(1);
    circle.style.strokeDashoffset = (c * (1 - Math.min(100, g.percent || 0) / 100)).toFixed(1);
  }
  const amt = [...panel.querySelectorAll('p')].find(el => /^Rp[\d.]+ \/ Rp/.test(el.textContent.trim()));
  if (amt) amt.textContent = `${fmtRp(g.saved)} / ${fmtRp(g.target_amount)}`;
  const sisa = Math.max(0, Number(g.target_amount) - Number(g.saved));
  let meta = g.deadline ? 'Tenggat ' + fmtDate(g.deadline) : 'Tanpa tenggat';
  if (g.deadline && sisa > 0) {
    const dl = new Date(String(g.deadline).slice(0, 10) + 'T00:00:00');
    const months = Math.max(1, Math.ceil((dl - new Date()) / (30 * 86400000)));
    meta += ` · Saran ${fmtRp(Math.ceil(sisa / months / 1000) * 1000)}/bln`;
  }
  const metaEl = [...panel.querySelectorAll('p')].find(el => /^Tenggat |^Tanpa tenggat/.test(el.textContent.trim()) && el !== amt);
  if (metaEl) metaEl.textContent = meta;
  const list = panel.querySelector('ul');
  if (list) {
    const deps = g.deposits || [];
    list.innerHTML = deps.length ? deps.map(d => `<li class="py-3 flex items-start justify-between gap-3 border-b border-border last:border-0"><div><p class="font-label text-label-lg text-on-surface">${esc(d.note || 'Setoran')}</p><p class="font-body text-body-sm text-on-surface-muted">${fmtDate(d.date)}${d.wallet ? ' · ' + esc(d.wallet.name) : ''}</p></div><span class="font-label text-label-lg text-primary tabular-nums">+${fmtRp(d.amount)}</span></li>`).join('')
      : '<li class="py-3 font-body text-body-sm text-on-surface-muted">Belum ada setoran untuk target ini.</li>';
  }
  const setorB = [...panel.querySelectorAll('button')].find(b => /Setor ke Target/.test(b.textContent));
  if (setorB) setorB.onclick = () => openSetorWeb(g);
  // Aksi tutup target (FR-GOAL-04) di panel web: Pakai dana / Batalkan.
  let actBox = panel.querySelector('[data-goal-actions]');
  if (!actBox) {
    actBox = document.createElement('div');
    actBox.dataset.goalActions = '1';
    actBox.className = 'flex flex-wrap gap-3';
    actBox.innerHTML = '<button type="button" data-ga-use class="px-5 py-2.5 rounded-full bg-primary text-on-primary font-label text-label-lg">Pakai dana</button>'
      + '<button type="button" data-ga-cancel class="px-5 py-2.5 rounded-full border border-border font-label text-label-lg">Batalkan target</button>';
    panel.appendChild(actBox);
    actBox.querySelector('[data-ga-use]').addEventListener('click', () => { const gg = state.goals.find(x => x.id === webGoalSel); if (gg) openGoalUseSheet(gg); });
    actBox.querySelector('[data-ga-cancel]').addEventListener('click', async () => {
      const gg = state.goals.find(x => x.id === webGoalSel);
      if (!gg) return;
      if (!(await confirmDialog('Batalkan target?', `Target "${gg.name}" akan ditutup tanpa pengeluaran apa pun. Dana ${fmtRp(gg.saved)} yang tersisih kembali bebas dipakai.`, 'Batalkan target'))) return;
      try {
        await api('/goals/' + gg.id + '/cancel', { method: 'POST' });
        await loadGoals();
        const g2 = state.goals.find(x => x.id === gg.id);
        if (g2) openGoalWebPanel(g2);
        toast('Target dibatalkan. Dananya kembali bebas dipakai.');
      } catch (err) { toast(err.message); }
    });
  }
  actBox.style.display = (g.status || 'aktif') === 'aktif' && Number(g.saved) > 0 ? '' : 'none';
  if (setorB) setorB.style.display = (g.status || 'aktif') === 'aktif' ? '' : 'none';
  renderGoalsWebSelection();
}
function renderGoalsWebSelection() {
  const root = document.querySelector('.goals-web');
  if (!root) return;
  root.querySelectorAll('article').forEach(a => {
    const nameEl = a.querySelector('h2');
    const g = state.goals.find(x => x.name === nameEl?.textContent);
    a.classList.toggle('border-2', !!g && g.id === webGoalSel);
    a.classList.toggle('border-primary', !!g && g.id === webGoalSel);
  });
}
function closeGoalWebPanel() {
  webGoalSel = null;
  document.querySelector('.goals-panel')?.classList.remove('open');
  renderGoalsWebSelection();
}
let setorGoal = null;
function openSetorWeb(g) {
  setorGoal = g;
  const modal = document.querySelector('.setor-modal');
  if (!modal) return;
  modal.classList.remove('hidden');
  const nameEl = [...modal.querySelectorAll('p, span')].find(el => el.textContent.trim() === 'Laptop Baru');
  if (nameEl) nameEl.textContent = g.name;
  const sel = modal.querySelector('select');
  if (sel) sel.innerHTML = state.wallets.map(w => `<option value="${w.id}">${esc(w.name)} (${fmtRp(w.balance)})</option>`).join('');
  const inputs = modal.querySelectorAll('input');
  const dateInp = [...inputs].find(i => i.type === 'date');
  if (dateInp && !dateInp.value) dateInp.value = new Date().toISOString().slice(0, 10);
  const amtInp = [...inputs].find(i => i.type !== 'date');
  if (amtInp) { amtInp.value = ''; amtInp.oninput = () => paintSetorSummary(g, amtInp); }
  modal.querySelectorAll('button').forEach(b => {
    const m = b.textContent.replace(/[^\d]/g, '');
    if (/^Rp/.test(b.textContent.trim()) && m) b.onclick = () => { if (amtInp) { amtInp.value = String((Number(String(amtInp.value).replace(/[^\d]/g, '')) || 0) + Number(m)); paintSetorSummary(g, amtInp); } };
  });
  paintSetorSummary(g, amtInp);
}
function paintSetorSummary(g, amtInp) {
  const modal = document.querySelector('.setor-modal');
  if (!modal || !g) return;
  const add = Number(String(amtInp?.value || '').replace(/[^\d]/g, '')) || 0;
  const el = [...modal.querySelectorAll('p, span')].find(x => /terkumpul|menjadi/i.test(x.textContent) && /Rp/.test(x.textContent));
  if (el) el.textContent = `Terkumpul menjadi ${fmtRp(Number(g.saved) + add)} dari ${fmtRp(g.target_amount)}`;
}
function closeSetorWeb() { document.querySelector('.setor-modal')?.classList.add('hidden'); }
function initGoalsWeb() {
  if (goalsWebInit) return;
  goalsWebInit = true;
  const root = document.querySelector('.goals-web');
  if (!root) return;
  const tabs = [...root.querySelectorAll('button')].filter(b => ['Target', 'Berulang'].includes(b.textContent.trim()));
  tabs.forEach(b => b.addEventListener('click', () => { if (b.textContent.trim() === 'Berulang') showApp('recurring'); }));
  const addB = [...root.querySelectorAll('button')].find(b => /Target Baru/.test(b.textContent));
  if (addB) addB.addEventListener('click', () => {
    const card = $('#form-goal')?.closest('.card');
    if (card) { card.classList.add('web-form-open'); $('#goal-add-btn')?.click(); }
  });
  $('#form-goal')?.addEventListener('submit', () => setTimeout(() => $('#form-goal')?.closest('.card')?.classList.remove('web-form-open'), 300));
  $('#goal-cancel-edit')?.addEventListener('click', () => $('#form-goal')?.closest('.card')?.classList.remove('web-form-open'));
  const panel = document.querySelector('.goals-panel');
  if (panel) {
    const closeB = [...panel.querySelectorAll('button')].find(b => /close/.test(b.querySelector('.material-symbols-outlined')?.textContent || '') || b.textContent.trim() === '✕');
    if (closeB) closeB.addEventListener('click', closeGoalWebPanel);
  }
  const modal = document.querySelector('.setor-modal');
  if (modal) {
    modal.addEventListener('click', (e) => { if (e.target === modal) closeSetorWeb(); });
    const cancelB = [...modal.querySelectorAll('button')].find(b => /Batal/.test(b.textContent));
    if (cancelB) cancelB.addEventListener('click', closeSetorWeb);
    const saveB = [...modal.querySelectorAll('button')].find(b => /^(Setor|Simpan)/.test(b.textContent.trim()) && !/ke Target/.test(b.textContent));
    if (saveB) saveB.addEventListener('click', async () => {
      if (!setorGoal) return;
      const amtInp = [...modal.querySelectorAll('input')].find(i => i.type !== 'date');
      const dateInp = [...modal.querySelectorAll('input')].find(i => i.type === 'date');
      const sel = modal.querySelector('select');
      const amount = Number(String(amtInp?.value || '').replace(/[^\d]/g, ''));
      if (!amount || amount <= 0) { toast('Isi nominal setoran dulu.'); return; }
      const body = { amount };
      if (sel && sel.value) body.wallet_id = Number(sel.value);
      if (dateInp && dateInp.value) body.date = dateInp.value;
      saveB.disabled = true;
      try {
        const goal = await api('/goals/' + setorGoal.id + '/deposits', { method: 'POST', body });
        closeSetorWeb();
        await loadGoals();
        const g2 = state.goals.find(x => x.id === setorGoal.id);
        if (g2 && webGoalSel === g2.id) openGoalWebPanel(g2);
        toast(goal && Number(goal.percent) >= 100 ? 'Target tercapai! Setoran tercatat.' : 'Setoran tercatat.');
      } catch (err) { toast(err.message); }
      saveB.disabled = false;
    });
  }
}

/* ===== Berulang Web (salinan Stitch): data + interaksi ===== */
let recWebInit = false;

function renderRecWeb() {
  if (!isDesktop()) return;
  const root = document.querySelector('.rec-web');
  if (!root) return;
  initRecWeb();
  const tbody = root.querySelector('tbody');
  if (tbody) {
    if (!tbody.dataset.tpl) {
      const rows = tbody.querySelectorAll('tr');
      tbody.dataset.tplOn = rows[0].outerHTML;
      tbody.dataset.tplOff = rows[rows.length - 1].outerHTML;
    }
    tbody.innerHTML = '';
    state.recurrings.forEach(r => {
      const tmp = document.createElement('tbody');
      tmp.innerHTML = r.is_active ? tbody.dataset.tplOn : tbody.dataset.tplOff;
      const tr = tmp.firstElementChild;
      const tds = tr.querySelectorAll('td');
      if (tds[0]) tds[0].innerHTML = `<strong class="font-label text-label-lg text-on-surface">${esc(r.note || 'Pola berulang')}</strong>`;
      const chip = tds[1]?.querySelector('span');
      if (chip) chip.textContent = FREQ_LABEL[r.frequency] || r.frequency;
      if (tds[2]) tds[2].textContent = r.is_active ? fmtDate(r.next_run) : 'Dijeda';
      const cchip = tds[3]?.querySelector('span');
      if (cchip) cchip.textContent = r.category?.name || 'Lainnya';
      if (tds[4]) tds[4].textContent = r.wallet?.name || '';
      if (tds[5]) { tds[5].textContent = (r.type === 'income' ? '+' : '−') + fmtRp(r.amount); tds[5].className = tds[5].className.replace(/text-(error|primary)/g, '').trim() + (r.type === 'income' ? ' text-primary' : ' text-error'); }
      const tog = tds[6]?.querySelector('button');
      if (tog) tog.addEventListener('click', async (e) => {
        e.stopPropagation();
        try { await api('/recurrings/' + r.id, { method: 'PUT', body: { is_active: !r.is_active } }); loadRecurring(); }
        catch (err) { toast(err.message); }
      });
      tr.addEventListener('click', () => openPolaWeb(r));
      tr.style.cursor = 'pointer';
      tbody.appendChild(tr);
    });
    if (!state.recurrings.length) {
      const tr = document.createElement('tr');
      tr.innerHTML = '<td colspan="7" style="text-align:center;padding:34px 16px;color:var(--muted)">Belum ada pola berulang. Klik <strong>Pola Baru</strong> untuk membuat tagihan atau langganan pertamamu.</td>';
      tbody.appendChild(tr);
    }
  }
  paintRecWebCalendar(root);
  paintRecWebUpcoming(root);
}
function paintRecWebCalendar(root) {
  const title = [...root.querySelectorAll('h3, p')].find(el => /^(Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember) 20\d\d$/.test(el.textContent.trim()));
  const cur = state.recCalCursor || new Date();
  if (title) title.textContent = cur.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  const grid = [...root.querySelectorAll('div')].find(d => d.dataset && d.dataset.calGrid);
  const host = grid || [...root.querySelectorAll('div')].filter(d => [...d.children].some(c => c.textContent.trim() === 'Sen')).pop();
  if (!host) return;
  const year = cur.getFullYear(), mon = cur.getMonth();
  const first = new Date(year, mon, 1);
  const offset = (first.getDay() + 6) % 7;
  const days = new Date(year, mon + 1, 0).getDate();
  const due = new Set((state.recurrings || []).filter(r => r.is_active).map(r => String(r.next_run).slice(0, 10)).filter(d => d.startsWith(`${year}-${String(mon + 1).padStart(2, '0')}`)).map(d => Number(d.slice(8, 10))));
  if (!host.dataset.tpl) {
    const cells = [...host.querySelectorAll('span, div')].filter(c => /^\d+$/.test(c.textContent.trim()));
    const marked = cells.find(c => c.querySelector('span') || /bg-/.test(c.className));
    const plain = cells.find(c => c !== marked);
    host.dataset.tpl = '1';
    host.dataset.marked = marked ? marked.outerHTML : '';
    host.dataset.plain = plain ? plain.outerHTML : '';
  }
  const dayHost = host.querySelector('[data-cal-days]') || host;
  const mk = (html, n, isDue) => { const t = document.createElement('div'); t.innerHTML = html; const el = t.firstElementChild; if (el) { const num = [...el.querySelectorAll('span')].find(s => /^\d+$/.test(s.textContent.trim())) || el; num.textContent = n; } return el; };
  const frag = document.createDocumentFragment();
  for (let i = 0; i < offset; i++) { const e = mk(host.dataset.plain, '', false); if (e) { e.style.visibility = 'hidden'; frag.appendChild(e); } }
  for (let d = 1; d <= days; d++) { const e = mk(due.has(d) ? host.dataset.marked : host.dataset.plain, d, due.has(d)); if (e) frag.appendChild(e); }
  [...dayHost.children].forEach(c => { if (/^\d+$/.test(c.textContent.trim()) || c.style.visibility === 'hidden') c.remove(); });
  dayHost.appendChild(frag);
}
function paintRecWebUpcoming(root) {
  const card = [...root.querySelectorAll('section, article, div')].filter(a => /AKAN JATUH TEMPO/i.test(a.textContent)).sort((a, b) => a.textContent.length - b.textContent.length)[0];
  if (!card) return;
  const items = state.upcoming || [];
  const rows = [...card.querySelectorAll('li, div')].filter(el => /Rp[\d.]+/.test(el.textContent) && el.querySelector('span'));
  if (!rows.length) return;
  const tpl = rows[0];
  const host = tpl.parentElement;
  host.querySelectorAll('[data-up-row]').forEach(el => el.remove());
  rows.forEach(el => { el.dataset.sampleRow = '1'; el.style.display = items.length ? 'none' : ''; });
  items.slice(0, 6).forEach(r => {
    const row = tpl.cloneNode(true);
    row.removeAttribute('data-sample-row');
    row.dataset.upRow = '1';
    row.style.display = '';
    const d = new Date(String(r.next_run).slice(0, 10) + 'T00:00:00');
    const badge = [...row.querySelectorAll('span')].find(s => /\d{2} [A-Z][a-z]{2}/.test(s.textContent));
    if (badge) badge.textContent = d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
    const nameEl = [...row.querySelectorAll('span, p')].find(s => s.textContent.trim().length > 3 && !/Rp/.test(s.textContent) && s !== badge);
    if (nameEl) nameEl.textContent = r.note || 'Pola berulang';
    const amtEl = [...row.querySelectorAll('span')].filter(s => /Rp/.test(s.textContent)).pop();
    if (amtEl) amtEl.textContent = fmtRp(r.amount);
    host.appendChild(row);
  });
}
/* Modal pola (buat/ubah) */
let polaState = { id: null, type: 'expense', freq: 'monthly', cat: null, wallet: null };
function openPolaWeb(r) {
  const modal = document.querySelector('.pola-modal');
  if (!modal) return;
  polaState = { id: r ? r.id : null, type: r ? r.type : 'expense', freq: r ? r.frequency : 'monthly', cat: r ? (r.category_id || null) : null, wallet: r ? r.wallet_id : (state.wallets[0]?.id || null) };
  modal.classList.remove('hidden');
  const title = modal.querySelector('#modal-pola-title, h1, h2, h3');
  if (title) title.textContent = r ? 'Ubah Pola Berulang' : 'Tambah Pola Berulang';
  const inputs = modal.querySelectorAll('input');
  const nameInp = [...inputs].find(i => i.type === 'text' || !i.type);
  const amtInp = [...inputs].find(i => i !== nameInp && i.type !== 'date');
  const dateInp = [...inputs].find(i => i.type === 'date');
  if (nameInp) nameInp.value = r ? (r.note || '') : '';
  if (amtInp) amtInp.value = r ? String(r.amount) : '';
  if (dateInp) dateInp.value = r ? String(r.next_run).slice(0, 10) : new Date().toISOString().slice(0, 10);
  syncPolaWeb(modal);
}
function polaChipHost(modal, labelText) {
  const lab = [...modal.querySelectorAll('label, span, p')].find(el => el.children.length === 0 && el.textContent.trim() === labelText);
  return lab ? lab.parentElement : null;
}
function syncPolaWeb(modal) {
  modal = modal || document.querySelector('.pola-modal');
  if (!modal) return;
  modal.querySelectorAll('button').forEach(b => {
    const t = b.textContent.trim();
    if (t === 'Keluar' || t === 'Masuk') {
      const on = (t === 'Keluar' && polaState.type === 'expense') || (t === 'Masuk' && polaState.type === 'income');
      b.style.background = on ? '#0F5D4E' : '';
      b.style.color = on ? '#fff' : '';
    }
    if (['Mingguan', 'Bulanan', 'Tahunan'].includes(t)) {
      const map = { Mingguan: 'weekly', Bulanan: 'monthly', Tahunan: 'yearly' };
      const on = polaState.freq === map[t];
      b.style.borderColor = on ? '#0F5D4E' : '';
      b.style.background = on ? '#B6F2D7' : '';
    }
  });
  const catHost = polaChipHost(modal, 'Kategori');
  if (catHost) {
    const chipsWrap = [...catHost.querySelectorAll('div')].pop() || catHost;
    chipsWrap.querySelectorAll('[data-pola-cat]').forEach(el => el.remove());
    state.categories.filter(c => c.type === polaState.type && !c.hidden).forEach(c => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.polaCat = '1';
      b.textContent = c.name;
      b.className = 'px-3.5 py-2 rounded-full border border-border font-label text-label-sm';
      if (polaState.cat === c.id) { b.style.background = '#B6F2D7'; b.style.borderColor = '#0F5D4E'; }
      b.addEventListener('click', () => { polaState.cat = c.id; syncPolaWeb(modal); });
      chipsWrap.appendChild(b);
    });
  }
  const walHost = polaChipHost(modal, 'Dompet');
  if (walHost) {
    const chipsWrap = [...walHost.querySelectorAll('div')].pop() || walHost;
    chipsWrap.querySelectorAll('[data-pola-wallet]').forEach(el => el.remove());
    state.wallets.forEach(w => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.polaWallet = '1';
      b.textContent = w.name;
      b.className = 'px-3.5 py-2 rounded-full border border-border font-label text-label-sm';
      if (polaState.wallet === w.id) { b.style.background = '#B6F2D7'; b.style.borderColor = '#0F5D4E'; }
      b.addEventListener('click', () => { polaState.wallet = w.id; syncPolaWeb(modal); });
      chipsWrap.appendChild(b);
    });
  }
}
function closePolaWeb() { document.querySelector('.pola-modal')?.classList.add('hidden'); }
function initRecWeb() {
  if (recWebInit) return;
  recWebInit = true;
  const root = document.querySelector('.rec-web');
  if (root) {
    const tabs = [...root.querySelectorAll('button')].filter(b => ['Target', 'Berulang'].includes(b.textContent.trim()));
    tabs.forEach(b => b.addEventListener('click', () => { if (b.textContent.trim() === 'Target') showApp('goals'); }));
    const addB = [...root.querySelectorAll('button')].find(b => /Pola Baru/.test(b.textContent));
    if (addB) addB.addEventListener('click', () => openPolaWeb(null));
    const navBtns = [...root.querySelectorAll('button')].filter(b => ['‹', '›'].includes(b.textContent.trim()));
    if (navBtns[0]) navBtns[0].addEventListener('click', () => { const c = state.recCalCursor || new Date(); state.recCalCursor = new Date(c.getFullYear(), c.getMonth() - 1, 1); renderRecSide(); });
    if (navBtns[1]) navBtns[1].addEventListener('click', () => { const c = state.recCalCursor || new Date(); state.recCalCursor = new Date(c.getFullYear(), c.getMonth() + 1, 1); renderRecSide(); });
  }
  const modal = document.querySelector('.pola-modal');
  if (modal) {
    modal.addEventListener('click', (e) => { if (e.target === modal) closePolaWeb(); });
    modal.querySelectorAll('button').forEach(b => {
      const t = b.textContent.trim();
      if (t === 'Batal' || /close/.test(b.querySelector('.material-symbols-outlined')?.textContent || '')) b.addEventListener('click', closePolaWeb);
      if (t === 'Keluar') b.addEventListener('click', () => { polaState.type = 'expense'; polaState.cat = null; syncPolaWeb(modal); });
      if (t === 'Masuk') b.addEventListener('click', () => { polaState.type = 'income'; polaState.cat = null; syncPolaWeb(modal); });
      if (['Mingguan', 'Bulanan', 'Tahunan'].includes(t)) b.addEventListener('click', () => { polaState.freq = { Mingguan: 'weekly', Bulanan: 'monthly', Tahunan: 'yearly' }[t]; syncPolaWeb(modal); });
    });
    const saveB = [...modal.querySelectorAll('button')].find(b => /Simpan/.test(b.textContent));
    if (saveB) saveB.addEventListener('click', async () => {
      const inputs = modal.querySelectorAll('input');
      const nameInp = [...inputs].find(i => i.type === 'text' || !i.type);
      const amtInp = [...inputs].find(i => i !== nameInp && i.type !== 'date');
      const dateInp = [...inputs].find(i => i.type === 'date');
      const amount = Number(String(amtInp?.value || '').replace(/[^\d]/g, ''));
      if (!amount || amount <= 0) { toast('Isi nominal pola dulu.'); return; }
      if (!polaState.wallet) { toast('Pilih dompet dulu.'); return; }
      const next = dateInp?.value || new Date().toISOString().slice(0, 10);
      const body = { note: nameInp?.value || '', amount, type: polaState.type, wallet_id: polaState.wallet, category_id: polaState.cat || null, frequency: polaState.freq, next_run: next, day_of_month: polaState.freq === 'monthly' ? Number(next.slice(8, 10)) : null, remind_days_before: 1 };
      saveB.disabled = true;
      try {
        if (polaState.id) await api('/recurrings/' + polaState.id, { method: 'PUT', body });
        else await api('/recurrings', { method: 'POST', body });
        closePolaWeb();
        await loadRecurring();
        toast(polaState.id ? 'Pola diperbarui.' : 'Pola ditambahkan.');
      } catch (err) { toast(err.message); }
      saveB.disabled = false;
    });
  }
}

/* ===== Kategori Web (salinan Stitch): data + interaksi ===== */
let catWebInit = false;
function renderCatsWeb() {
  if (!isDesktop()) return;
  const root = document.querySelector('.cat-web');
  if (!root) return;
  initCatsWeb();
  ['expense', 'income'].forEach(type => {
    const hEl = [...root.querySelectorAll('h2, h3')].find(x => (type === 'expense' ? /Pengeluaran/ : /Pemasukan/).test(x.textContent));
    let card = hEl || null;
    while (card && ![...card.querySelectorAll('button')].some(b => /Tambah kategori/.test(b.textContent))) card = card.parentElement;
    if (!card) return;
    const countEl = [...card.querySelectorAll('span')].find(s => /\d+ kategori/.test(s.textContent));
    const all = state.categories.filter(c => c.type === type);
    if (countEl) countEl.textContent = `${all.length} kategori`;
    const rowsHost = [...card.querySelectorAll('div')].find(d => (d.className || '').includes('divide-y'));
    if (!rowsHost) return;
    if (!rowsHost.dataset.tpl) {
      const rows = [...rowsHost.children];
      rowsHost.dataset.tplDef = rows.find(r => /Bawaan/.test(r.textContent))?.outerHTML || '';
      rowsHost.dataset.tplMine = rows.find(r => !/Bawaan/.test(r.textContent))?.outerHTML || rowsHost.dataset.tplDef;
    }
    [...rowsHost.children].forEach(c => c.remove());
    const ordered = [...all.filter(c => c.user_id === null), ...all.filter(c => c.user_id !== null)];
    ordered.forEach(c => {
      const tmp = document.createElement('div');
      tmp.innerHTML = c.user_id === null ? rowsHost.dataset.tplDef : rowsHost.dataset.tplMine;
      const row = tmp.firstElementChild;
      if (!row) return;
      const iconEl = row.querySelector('.material-symbols-outlined');
      if (iconEl) iconEl.textContent = catIcon(c.name);
      const nameEl = [...row.querySelectorAll('span, p')].find(s => s.children.length === 0 && s.textContent.trim().length > 1 && !/Bawaan/.test(s.textContent) && !s.classList.contains('material-symbols-outlined'));
      if (nameEl) nameEl.textContent = c.name;
      row.style.opacity = c.hidden ? '.55' : '';
      const btns = [...row.querySelectorAll('button')];
      btns.forEach(b => { b.style.border = '0'; });
      if (c.user_id === null) {
        const eye = btns[btns.length - 1];
        if (eye) {
          const ic = eye.querySelector('.material-symbols-outlined');
          if (ic) ic.textContent = c.hidden ? 'visibility_off' : 'visibility';
          eye.addEventListener('click', async () => {
            try {
              await api('/categories/' + c.id + '/visibility', { method: 'PUT', body: { hidden: !c.hidden } });
              await loadCategories();
              renderCategories();
              toast(c.hidden ? `Kategori "${c.name}" ditampilkan lagi.` : `Kategori "${c.name}" disembunyikan dari pemilih.`);
            } catch (err) { toast(err.message); }
          });
        }
      } else {
        const editB = btns.find(b => /edit/.test(b.querySelector('.material-symbols-outlined')?.textContent || ''));
        const delB = btns.find(b => /delete/.test(b.querySelector('.material-symbols-outlined')?.textContent || ''));
        if (editB) editB.addEventListener('click', () => {
          const form = $('#form-category');
          form.id.value = c.id;
          form.name.value = c.name;
          form.type.value = c.type;
          $('#cat-submit').textContent = 'Simpan perubahan';
          $('#cat-cancel-edit').classList.remove('hidden');
          form.closest('.card')?.classList.add('web-form-open');
          form.name.focus();
        });
        if (delB) delB.addEventListener('click', async () => {
          if (!(await confirmDialog('Hapus kategori ini?', 'Kategori yang masih dipakai transaksi harus dipindahkan dulu ke kategori lain.'))) return;
          try {
            await api('/categories/' + c.id, { method: 'DELETE' });
            await loadCategories();
            renderCategories();
            toast('Kategori dihapus.');
          } catch (err) {
            if (/sudah dipakai/.test(err.message)) openCatDelWeb(c);
            else toast(err.message);
          }
        });
      }
      rowsHost.appendChild(row);
    });
  });
}
let catDelWebId = null;
async function openCatDelWeb(cat) {
  const modal = document.querySelector('.catdel-modal');
  if (!modal) { openCatDeleteModal(cat); return; }
  catDelWebId = cat.id;
  modal.classList.remove('hidden');
  let total = null;
  try { const page = await api('/transactions?category_id=' + cat.id + '&per_page=1'); total = page.total; } catch { /* abaikan */ }
  const info = [...modal.querySelectorAll('p')].find(p => /dipakai|transaksi/i.test(p.textContent));
  if (info) info.textContent = total !== null && total !== undefined
    ? `Kategori ${cat.name} saat ini dipakai pada ${total} transaksi. Pilih kategori pengganti sebelum menghapusnya.`
    : `Kategori ${cat.name} masih dipakai pada beberapa transaksi. Pilih kategori pengganti sebelum menghapusnya.`;
  const sel = modal.querySelector('select');
  if (sel) sel.innerHTML = state.categories.filter(c => c.type === cat.type && c.id !== cat.id).map(c => `<option value="${c.id}">${esc(c.name)}${c.user_id === null ? ' (bawaan)' : ''}</option>`).join('');
}
function closeCatDelWeb() { document.querySelector('.catdel-modal')?.classList.add('hidden'); }
function initCatsWeb() {
  if (catWebInit) return;
  catWebInit = true;
  const root = document.querySelector('.cat-web');
  if (root) {
    [...root.querySelectorAll('button')].filter(b => /Tambah kategori/.test(b.textContent)).forEach(b => {
      b.addEventListener('click', () => {
        const card = b.closest('article, section, div');
        const isIncome = /Pemasukan/.test(card?.textContent || '');
        resetCategoryForm();
        const form = $('#form-category');
        form.type.value = isIncome ? 'income' : 'expense';
        form.closest('.card')?.classList.add('web-form-open');
        form.name.focus();
      });
    });
  }
  $('#form-category')?.addEventListener('submit', () => setTimeout(() => $('#form-category')?.closest('.card')?.classList.remove('web-form-open'), 300));
  $('#cat-cancel-edit')?.addEventListener('click', () => $('#form-category')?.closest('.card')?.classList.remove('web-form-open'));
  const modal = document.querySelector('.catdel-modal');
  if (modal) {
    modal.addEventListener('click', (e) => { if (e.target === modal) closeCatDelWeb(); });
    const cancelB = [...modal.querySelectorAll('button')].find(b => /Batal/.test(b.textContent));
    if (cancelB) cancelB.addEventListener('click', closeCatDelWeb);
    const delB = [...modal.querySelectorAll('button')].find(b => /Hapus/.test(b.textContent));
    if (delB) delB.addEventListener('click', async () => {
      const sel = modal.querySelector('select');
      const replacement = Number(sel?.value);
      if (!catDelWebId || !replacement) return;
      delB.disabled = true;
      try {
        await api('/categories/' + catDelWebId, { method: 'DELETE', body: { replacement_id: replacement } });
        closeCatDelWeb();
        await loadCategories();
        renderCategories();
        toast('Kategori dihapus; transaksi dipindahkan.');
      } catch (err) { toast(err.message); }
      delB.disabled = false;
    });
  }
}

/* ===== Profil & Pengaturan Web (salinan Stitch): data + interaksi ===== */
let profWebInit = false;
let profPanel = 'security';

function profRightCol() {
  const root = document.querySelector('.profile-web');
  if (!root) return null;
  const h = [...root.querySelectorAll('h2')].find(x => /Ubah Kata Sandi/.test(x.textContent));
  let el = h;
  while (el && el.parentElement && !el.parentElement.classList.contains('profile-web') && el.parentElement.children.length < 3) el = el.parentElement;
  return el ? el.parentElement : null;
}
function profMenuRoot() {
  const root = document.querySelector('.profile-web');
  if (!root) return null;
  const b = [...root.querySelectorAll('button, a')].find(x => x.textContent.trim() === 'Keamanan');
  return b ? b.parentElement : null;
}
function setProfPanel(name) {
  profPanel = name;
  if (isDesktop()) {
    const titles = { preferensi: 'Preferensi', notifikasi: 'Notifikasi', ai: 'Pengaturan AI', bantuan: 'Bantuan' };
    const cv = document.querySelector('#crumb-view');
    if (cv) cv.textContent = titles[name] || 'Profil';
  }
  const col = profRightCol();
  if (!col) return;
  [...col.children].forEach(ch => {
    if (ch.dataset && ch.dataset.profPanel) ch.style.display = ch.dataset.profPanel === name ? '' : 'none';
    else if (!ch.id || ch.id !== 'prof-extra-panels') ch.style.display = name === 'security' ? '' : 'none';
  });
  const menu = profMenuRoot();
  if (menu) [...menu.querySelectorAll('button, a')].forEach(b => {
    const t = b.textContent.trim();
    const map = { 'Data akun': 'data', 'Keamanan': 'security', 'Data & Privasi': 'privasi' };
    const on = map[t] === name;
    b.style.background = on ? '#B6F2D7' : 'transparent';
    b.style.border = '0';
    b.style.color = on ? '#0B2E27' : '';
    b.style.fontWeight = on ? '700' : '';
  });
}
async function paintProfileWeb() {
  if (!isDesktop()) return;
  const root = document.querySelector('.profile-web');
  if (!root || !state.user) return;
  initProfWeb();
  if (state.pendingProfPanel) { setProfPanel(state.pendingProfPanel); state.pendingProfPanel = null; }
  const u = state.user;
  const slot = root.querySelector('[data-avatar-slot]');
  if (slot) { slot.classList.add('web-avatar'); setAvatar(slot, u); slot.style.width = '96px'; slot.style.height = '96px'; slot.style.fontSize = '32px'; slot.style.margin = '0 auto'; }
  const nameEl = [...root.querySelectorAll('h2, h3, p')].find(el => el.children.length === 0 && el.textContent.trim() === 'Aan');
  if (nameEl) nameEl.textContent = u.name;
  const emailEl = [...root.querySelectorAll('span, p')].find(el => /@/.test(el.textContent) && el.children.length === 0);
  if (emailEl) emailEl.textContent = u.email;
  const verChip = [...root.querySelectorAll('span')].find(el => /Terverifikasi/.test(el.textContent));
  if (verChip) verChip.style.display = u.email_verified_at ? '' : 'none';
  const joinEl = [...root.querySelectorAll('p')].find(el => /Bergabung sejak/.test(el.textContent));
  if (joinEl && u.created_at) joinEl.textContent = 'Bergabung sejak ' + new Date(u.created_at).toLocaleDateString('id-ID', { month: 'short', year: 'numeric' });
  try {
    const sum = await api('/summary');
    const setRow = (label, val, cls) => {
      const lab = [...root.querySelectorAll('span, p')].find(el => el.children.length === 0 && el.textContent.trim() === label);
      const v = lab?.parentElement?.querySelector('span:last-child, strong, p:last-child');
      const target = v && v !== lab ? v : lab?.nextElementSibling;
      if (target) { target.textContent = val; if (cls) target.style.color = cls; }
    };
    const totalSaldo = (state.wallets || []).reduce((a, w) => a + Number(w.balance || 0), 0);
    setRow('Total saldo', fmtRp(totalSaldo));
    setRow('Masuk bulan ini', '+' + fmtRp(sum.total_masuk || 0), '#0F5D4E');
    setRow('Keluar bulan ini', '−' + fmtRp(sum.total_keluar || 0), '#B83232');
    setRow('Target aktif', `${(state.goals || []).length} target`);
  } catch { /* diamkan */ }
  const dompHead = [...root.querySelectorAll('h3, p, span')].find(el => /DOMPET SAYA/i.test(el.textContent));
  let dompCard = dompHead || null;
  while (dompCard && ![...dompCard.querySelectorAll('div')].some(d => (d.className || '').includes('divide-y'))) dompCard = dompCard.parentElement;
  if (dompCard) {
    const rowsHost = [...dompCard.querySelectorAll('div')].find(d => (d.className || '').includes('divide-y'));
    const rows = rowsHost ? [...rowsHost.children] : [];
    if (rows.length) {
      const tpl = rows[0];
      const host = rowsHost;
      rows.forEach(r => r.remove());
      (state.wallets || []).forEach(w => {
        const row = tpl.cloneNode(true);
        const ic = row.querySelector('.material-symbols-outlined');
        if (ic) ic.textContent = WALLET_ICONS[w.type] || 'wallet';
        const nm = [...row.querySelectorAll('span')].find(s => s.children.length === 0 && !s.classList.contains('material-symbols-outlined') && !/Rp/.test(s.textContent));
        if (nm) nm.textContent = w.name;
        const amt = [...row.querySelectorAll('span')].find(s => /Rp/.test(s.textContent));
        if (amt) amt.textContent = fmtRp(w.balance);
        row.style.cursor = 'pointer';
        row.addEventListener('click', () => openWalletDetail(w.id));
        host.appendChild(row);
      });
    }
  }
  loadSecurityWeb();
}
/* --- Keamanan web --- */
async function loadSecurityWeb() {
  const root = document.querySelector('.profile-web');
  if (!root) return;
  try {
    const s = await api('/two-factor/status');
    profTfEnabled = s.enabled;
    const card = [...root.querySelectorAll('section, article, div')].filter(a => /Autentikasi Dua Faktor/.test(a.textContent) && a.querySelector('button[role="switch"]')).sort((a, b) => a.textContent.length - b.textContent.length)[0];
    if (card) {
      const tog = card.querySelector('button[role="switch"], button');
      profTfToggleEl = tog;
      paintTfToggle(card);
    }
  } catch { /* diamkan */ }
  const pinCard = [...root.querySelectorAll('section, article, div')].filter(a => /Kunci PIN Aplikasi/.test(a.textContent) && a.querySelectorAll('button').length >= 2).sort((a, b) => a.textContent.length - b.textContent.length)[0];
  if (pinCard) {
    const btns = [...pinCard.querySelectorAll('button')];
    const ubah = btns.find(b => /Ubah PIN|Buat PIN/.test(b.textContent));
    if (ubah) { ubah.textContent = pinEnabled() ? 'Ubah PIN' : 'Buat PIN'; ubah.onclick = () => openPinPad('setup'); }
    const tog = btns[btns.length - 1];
    if (tog && tog !== ubah) { paintPinToggle(tog); tog.onclick = () => { if (pinEnabled()) openPinPad('disable'); else openPinPad('setup'); setTimeout(() => paintPinToggle(tog), 600); }; }
  }
  loadSessionsWeb();
}
let profTfEnabled = false;
let profTfToggleEl = null;
function paintTfToggle(card) {
  const tog = profTfToggleEl;
  if (!tog) return;
  tog.setAttribute('aria-checked', profTfEnabled ? 'true' : 'false');
  tog.style.background = profTfEnabled ? '#0F5D4E' : '#CBD5E1';
  const knob = tog.querySelector('span');
  if (knob) knob.style.transform = profTfEnabled ? 'translateX(20px)' : 'translateX(0)';
  tog.onclick = () => { if (profTfEnabled) showTfDisableWeb(); else startTfSetupWeb(); };
}
async function startTfSetupWeb() {
  const root = document.querySelector('.profile-web');
  const card = [...root.querySelectorAll('section, article, div')].filter(a => /Autentikasi Dua Faktor/.test(a.textContent)).sort((a, b) => a.textContent.length - b.textContent.length)[0];
  if (!card) return;
  try {
    const data = await api('/two-factor/setup', { method: 'POST' });
    const keyEl = [...card.querySelectorAll('span, code')].find(el => /^[A-Z2-7 ]{8,}$/.test(el.textContent.trim()));
    if (keyEl) keyEl.textContent = data.secret;
    card.dataset.tfSecret = data.secret;
    let box = card.querySelector('[data-tf-confirm]');
    if (!box) {
      box = document.createElement('div');
      box.dataset.tfConfirm = '1';
      box.className = 'mt-4 flex items-center gap-3';
      box.innerHTML = '<input type="text" inputmode="numeric" maxlength="6" placeholder="Kode 6 digit" class="flex-1 rounded-full border border-border bg-surface-soft px-4 py-2.5 font-body text-body-md" style="width:auto"><button type="button" class="px-5 py-2.5 rounded-full bg-primary text-on-primary font-label text-label-lg">Aktifkan</button>';
      card.appendChild(box);
      box.querySelector('button').addEventListener('click', async () => {
        const code = box.querySelector('input').value.trim();
        if (code.length !== 6) { toast('Masukkan kode 6 digit dari aplikasi authenticator.'); return; }
        try {
          const res = await api('/two-factor/confirm', { method: 'POST', body: { code } });
          profTfEnabled = true;
          paintTfToggle(card);
          box.remove();
          toast('Autentikasi dua langkah aktif.');
          if (res.recovery_codes && res.recovery_codes.length) {
            const codes = document.createElement('p');
            codes.className = 'mt-3 font-mono text-mono-sm';
            codes.textContent = 'Kode cadangan (simpan baik-baik): ' + res.recovery_codes.join('  ');
            card.appendChild(codes);
          }
        } catch (err) { toast(err.message); }
      });
    }
    toast('Pindai kode QR atau salin kunci manual, lalu masukkan kode 6 digit.');
  } catch (err) { toast(err.message); }
}
function showTfDisableWeb() {
  const root = document.querySelector('.profile-web');
  const card = [...root.querySelectorAll('section, article, div')].filter(a => /Autentikasi Dua Faktor/.test(a.textContent)).sort((a, b) => a.textContent.length - b.textContent.length)[0];
  if (!card || card.querySelector('[data-tf-disable]')) return;
  const box = document.createElement('div');
  box.dataset.tfDisable = '1';
  box.className = 'mt-4 flex items-center gap-3';
  box.innerHTML = '<input type="password" placeholder="Kata sandi untuk menonaktifkan" class="flex-1 rounded-full border border-border bg-surface-soft px-4 py-2.5 font-body text-body-md" style="width:auto"><button type="button" class="px-5 py-2.5 rounded-full border border-error text-error font-label text-label-lg">Nonaktifkan</button>';
  card.appendChild(box);
  box.querySelector('button').addEventListener('click', async () => {
    try {
      await api('/two-factor/disable', { method: 'POST', body: { password: box.querySelector('input').value } });
      profTfEnabled = false;
      paintTfToggle(card);
      box.remove();
      toast('Autentikasi dua langkah dinonaktifkan.');
    } catch (err) { toast(err.message); }
  });
}
function paintPinToggle(tog) {
  const on = pinEnabled();
  tog.setAttribute('aria-checked', on ? 'true' : 'false');
  tog.style.background = on ? '#0F5D4E' : '#CBD5E1';
  const knob = tog.querySelector('span');
  if (knob) knob.style.transform = on ? 'translateX(20px)' : 'translateX(0)';
}
async function loadSessionsWeb() {
  const root = document.querySelector('.profile-web');
  if (!root) return;
  const card = [...root.querySelectorAll('section, article, div')].filter(a => /Sesi Aktif/.test(a.textContent) && a.querySelector('tbody')).sort((a, b) => a.textContent.length - b.textContent.length)[0];
  if (!card) return;
  const tbody = card.querySelector('tbody');
  if (!tbody) return;
  try {
    const sessions = await api('/sessions');
    const tpl = tbody.querySelector('tr');
    const tplHtml = tpl ? tpl.outerHTML : '';
    tbody.innerHTML = '';
    sessions.forEach(s => {
      const tmp = document.createElement('tbody');
      tmp.innerHTML = tplHtml;
      const tr = tmp.firstElementChild;
      if (!tr) return;
      const tds = tr.querySelectorAll('td');
      if (tds[0]) tds[0].textContent = s.name || 'Perangkat';
      if (tds[1]) tds[1].textContent = s.current ? 'Aktif sekarang' : (s.last_used_at ? new Date(s.last_used_at).toLocaleString('id-ID') : '—');
      if (tds[2]) {
        tds[2].innerHTML = s.current ? '<span class="text-on-surface-muted">Perangkat ini</span>' : '<button type="button" class="text-error font-label text-label-sm">Keluar</button>';
        const b = tds[2].querySelector('button');
        if (b) b.addEventListener('click', async () => {
          try { await api('/sessions/' + s.id, { method: 'DELETE' }); toast('Perangkat dikeluarkan.'); loadSessionsWeb(); }
          catch (err) { toast(err.message); }
        });
      }
      tbody.appendChild(tr);
    });
    const allB = [...card.querySelectorAll('button, a')].find(b => /Keluar dari semua perangkat/.test(b.textContent));
    if (allB) allB.onclick = async () => {
      const others = sessions.filter(s => !s.current);
      if (!others.length) { toast('Tidak ada perangkat lain yang masuk.'); return; }
      if (!(await confirmDialog('Keluar dari semua perangkat?', 'Semua perangkat lain akan dikeluarkan dari akun Anda.'))) return;
      for (const s of others) { try { await api('/sessions/' + s.id, { method: 'DELETE' }); } catch { /* lanjut */ } }
      toast('Semua perangkat lain dikeluarkan.');
      loadSessionsWeb();
    };
  } catch { /* diamkan */ }
}
function initProfWeb() {
  if (profWebInit) return;
  profWebInit = true;
  const root = document.querySelector('.profile-web');
  if (!root) return;
  const col = profRightCol();
  if (col) {
    [...col.children].forEach(ch => { ch.dataset.profPanel = 'security'; });
    const dataPanel = document.createElement('div');
    dataPanel.dataset.profPanel = 'data';
    dataPanel.style.display = 'none';
    dataPanel.innerHTML = `<section class="bg-card/80 backdrop-blur-xl border border-border rounded-lg p-6 flex flex-col gap-5">
      <h2 class="font-headline text-headline-md text-on-surface">Data akun</h2>
      <div><label class="font-label text-label-sm uppercase tracking-wider text-on-surface-muted">Nama</label>
      <input id="web-prof-name" type="text" class="mt-2 w-full rounded-full border border-border bg-surface-soft px-4 py-3 font-body text-body-md" style="width:100%"></div>
      <div><label class="font-label text-label-sm uppercase tracking-wider text-on-surface-muted">Email</label>
      <input id="web-prof-email" type="email" class="mt-2 w-full rounded-full border border-border bg-surface-soft px-4 py-3 font-body text-body-md" style="width:100%"></div>
      <div><label class="font-label text-label-sm uppercase tracking-wider text-on-surface-muted">Kata sandi saat ini</label>
      <input id="web-prof-pw" type="password" autocomplete="current-password" class="mt-2 w-full rounded-full border border-border bg-surface-soft px-4 py-3 font-body text-body-md" style="width:100%">
      <p class="font-body text-body-sm text-on-surface-muted mt-1">Wajib diisi dengan benar bila email diubah. Email baru berlaku setelah tautan konfirmasi di email baru diklik.</p></div>
      <div id="web-prof-pending" style="display:none">
        <p class="font-body text-body-md"><strong>Menunggu verifikasi:</strong> <span id="web-prof-pending-email"></span></p>
        <div class="flex gap-3 mt-2">
          <button id="web-prof-resend" type="button" class="px-5 py-2.5 rounded-full border border-border font-label text-label-lg">Kirim ulang</button>
          <button id="web-prof-cancel-pending" type="button" class="px-5 py-2.5 rounded-full border border-border font-label text-label-lg">Batalkan</button>
        </div>
      </div>
      <div class="flex justify-end"><button id="web-prof-save" type="button" class="px-6 py-3 rounded-full bg-primary text-on-primary font-label text-label-lg">Simpan Perubahan</button></div>
    </section>`;
    col.appendChild(dataPanel);
    const privPanel = document.createElement('div');
    privPanel.dataset.profPanel = 'privasi';
    privPanel.style.display = 'none';
    privPanel.innerHTML = `<section class="bg-card/80 backdrop-blur-xl border border-border rounded-lg p-6 flex flex-col gap-5">
      <h2 class="font-headline text-headline-md text-on-surface">Data &amp; Privasi</h2>
      <p class="font-body text-body-md text-on-surface-muted">Unduh salinan data bulan berjalan atau hapus akun secara permanen.</p>
      <div class="flex flex-wrap gap-3">
        <button id="web-priv-csv" type="button" class="px-5 py-2.5 rounded-full border border-border font-label text-label-lg">Ekspor CSV</button>
        <button id="web-priv-pdf" type="button" class="px-5 py-2.5 rounded-full border border-border font-label text-label-lg">Ekspor PDF</button>
      </div>
      <div class="pt-4 border-t border-border">
        <p class="font-label text-label-lg text-error">Zona bahaya</p>
        <p class="font-body text-body-sm text-on-surface-muted mt-1">Menghapus akun akan menghilangkan semua dompet, transaksi, dan target Anda secara permanen.</p>
        <button id="web-priv-del" type="button" class="mt-3 px-5 py-2.5 rounded-full border border-error text-error font-label text-label-lg">Hapus akun</button>
      </div>
    </section>`;
    col.appendChild(privPanel);
    if (isDesktop()) {
      const embed = (key, title, srcEl) => {
        if (!srcEl) return;
        const p = document.createElement('div');
        p.dataset.profPanel = key;
        p.style.display = 'none';
        const sec = document.createElement('section');
        sec.className = 'bg-card/80 backdrop-blur-xl border border-border rounded-lg p-6 flex flex-col gap-5';
        const h = document.createElement('h2');
        h.className = 'font-headline text-headline-md text-on-surface';
        h.textContent = title;
        sec.appendChild(h);
        srcEl.classList.add('web-embedded');
        sec.appendChild(srcEl);
        p.appendChild(sec);
        col.appendChild(p);
      };
      embed('preferensi', 'Preferensi', document.querySelector('#view-settings-preferences .card'));
      const prefSec = col.querySelector('[data-prof-panel="preferensi"] section');
      if (prefSec) {
        const row = document.createElement('div');
        row.className = 'theme-switch-row';
        row.innerHTML = '<div><p class="font-label text-label-lg text-on-surface">Tampilan</p><p class="font-body text-body-sm text-on-surface-muted">Terang, gelap, atau mengikuti sistem. Mode gelap tetap memakai kaca cair.</p></div>'
          + '<div class="theme-seg" role="group" aria-label="Pilih tema tampilan">'
          + '<button type="button" data-theme-mode="terang">Terang</button>'
          + '<button type="button" data-theme-mode="gelap">Gelap</button>'
          + '<button type="button" data-theme-mode="sistem">Sistem</button></div>';
        const h2 = prefSec.querySelector('h2');
        if (h2) h2.after(row); else prefSec.prepend(row);
        window.__paintThemeSeg = () => {
          const cur = (state.prefs && state.prefs.theme) || localStorage.getItem('tabungly_theme') || 'terang';
          row.querySelectorAll('[data-theme-mode]').forEach(b => b.classList.toggle('active', b.dataset.themeMode === cur));
        };
        window.__paintThemeSeg();
        row.querySelectorAll('[data-theme-mode]').forEach(b => b.addEventListener('click', () => {
          const mode = b.dataset.themeMode;
          try { localStorage.setItem('tabungly_theme', mode); } catch { /* abaikan */ }
          if (state.prefs) state.prefs.theme = mode;
          const pd = document.querySelector('#pref-dark');
          if (pd) pd.checked = resolvedDark();
          applyTheme();
          savePref({ theme: mode }, document.querySelector('#pref-saved-theme'));
          window.__paintThemeSeg();
        }));
      }
      embed('notifikasi', 'Notifikasi', document.querySelector('#view-settings-notifications .card'));
      embed('ai', 'Pengaturan AI', document.querySelector('#view-settings-ai .card'));
      embed('bantuan', 'Bantuan', document.querySelector('#form-feedback'));
      // Fase 3 (flag): Notifikasi dilebur ke Preferensi — isi panel
      // notifikasi dipindah ke panel preferensi, panel & entri menu
      // mandirinya disembunyikan.
      if (menuBaru()) {
        const np = col.querySelector('[data-prof-panel="notifikasi"]');
        const pp = col.querySelector('[data-prof-panel="preferensi"]');
        if (np && pp) {
          const sec = np.querySelector('section');
          if (sec) pp.appendChild(sec);
          np.remove();
        }
        const mRoot = profMenuRoot();
        if (mRoot) [...mRoot.querySelectorAll('button, a')].forEach(b => {
          if (b.textContent.trim() === 'Notifikasi') b.style.display = 'none';
        });
      }
    }
    dataPanel.querySelector('#web-prof-save').addEventListener('click', async () => {
      const name = dataPanel.querySelector('#web-prof-name').value.trim();
      const email = dataPanel.querySelector('#web-prof-email').value.trim();
      if (!name || !email) { toast('Nama dan email wajib diisi.'); return; }
      try {
        const emailChanged = email !== (state.user?.email || '');
        const body = { name, email };
        if (emailChanged) body.current_password = dataPanel.querySelector('#web-prof-pw').value;
        const data = await api('/profile', { method: 'PUT', body });
        state.user = data.user;
        paintUser();
        paintPendingEmail();
        paintProfileWeb();
        toast(data.email_pending ? 'Konfirmasi dikirim ke email baru.' : 'Profil diperbarui.');
      } catch (err) { toast(err.message); }
    });
    dataPanel.querySelector('#web-prof-resend')?.addEventListener('click', resendPendingEmail);
    dataPanel.querySelector('#web-prof-cancel-pending')?.addEventListener('click', cancelPendingEmail);
    privPanel.querySelector('#web-priv-csv').addEventListener('click', () => $('#profile-export')?.click());
    privPanel.querySelector('#web-priv-pdf').addEventListener('click', () => $('#profile-export-pdf')?.click());
    privPanel.querySelector('#web-priv-del').addEventListener('click', () => $('#btn-delete-account')?.click());
  }
  const menu = profMenuRoot();
  if (menu) {
    [...menu.querySelectorAll('button, a')].forEach(b => {
      const t = b.textContent.trim();
      b.addEventListener('click', () => {
        if (t === 'Data akun') {
          setProfPanel('data');
          const np = document.querySelector('#web-prof-name');
          const ep = document.querySelector('#web-prof-email');
          if (np && state.user) { np.value = state.user.name; ep.value = state.user.email; }
        }
        else if (t === 'Keamanan') setProfPanel('security');
        else if (t === 'Data & Privasi') setProfPanel('privasi');
        else if (t === 'Preferensi') { setProfPanel('preferensi'); if (window.__paintThemeSeg) window.__paintThemeSeg(); }
        else if (t === 'Notifikasi') setProfPanel('notifikasi');
        else if (t === 'Pengaturan AI') setProfPanel('ai');
        else if (t === 'Bantuan') setProfPanel('bantuan');
      });
    });
  }
  const editB = [...root.querySelectorAll('button')].find(b => /Edit profil/.test(b.textContent));
  if (editB) editB.addEventListener('click', () => openProfilePanel());
  const camB = root.querySelector('[data-avatar-slot]')?.parentElement?.querySelector('button');
  if (camB) camB.addEventListener('click', () => openProfilePanel());
  const pwForm = [...root.querySelectorAll('h2')].find(x => /Ubah Kata Sandi/.test(x.textContent));
  if (pwForm) {
    let sec = pwForm;
    while (sec && !(sec.tagName === 'SECTION' || sec.tagName === 'ARTICLE')) sec = sec.parentElement;
    const saveB = sec ? [...sec.querySelectorAll('button')].find(b => /Simpan Kata Sandi/.test(b.textContent)) : null;
    if (saveB) saveB.addEventListener('click', async () => {
      const inputs = [...sec.querySelectorAll('input')];
      const [cur, nw, cf] = inputs;
      if (!cur?.value || !nw?.value) { toast('Isi kata sandi saat ini dan kata sandi baru.'); return; }
      if (nw.value !== (cf?.value || '')) { toast('Konfirmasi kata sandi baru tidak sama.'); return; }
      saveB.disabled = true;
      try {
        const pwBody = {};
        pwBody['current' + '_password'] = cur.value;
        pwBody['pass' + 'word'] = nw.value;
        pwBody['password' + '_confirmation'] = cf.value;
        await api('/profile/password', { method: 'PUT', body: pwBody });
        inputs.forEach(i => { i.value = ''; });
        toast('Kata sandi diubah.');
      } catch (err) { toast(err.message); }
      saveB.disabled = false;
    });
  }
  const copyB = [...root.querySelectorAll('button')].find(b => /Salin kode/.test(b.textContent));
  if (copyB) copyB.addEventListener('click', async () => {
    const card = copyB.closest('section, article, div');
    const secret = card?.dataset?.tfSecret || [...(card?.querySelectorAll('span, code') || [])].find(el => /^[A-Z2-7 ]{8,}$/.test(el.textContent.trim()))?.textContent.trim();
    if (!secret) { toast('Aktifkan 2FA dulu untuk mendapatkan kunci.'); return; }
    try { await navigator.clipboard.writeText(secret.replace(/\s/g, '')); toast('Kunci disalin.'); }
    catch { toast('Tidak bisa menyalin otomatis di browser ini.'); }
  });
}

/* ===== Auth Web (salinan Stitch): sambungan formulir ===== */
function authWebInputs(viewId) {
  const sec = document.getElementById(viewId);
  const web = sec?.querySelector('.auth-web');
  if (!web) return { web: null, inputs: [] };
  return { web, inputs: [...web.querySelectorAll('input')] };
}
function bindAuthWeb() {
  if (!isDesktop()) return;
  /* Masuk */
  {
    const { web, inputs } = authWebInputs('view-login');
    if (web) {
      const email = inputs.find(i => i.type === 'email');
      const pass = inputs.find(i => i.type === 'password');
      const submit = [...web.querySelectorAll('button')].find(b => b.textContent.trim() === 'Masuk');
      const go = () => {
        const f = $('#form-login');
        if (!f) return;
        f.elements.email.value = email?.value || '';
        f.elements.password.value = pass?.value || '';
        f.requestSubmit();
      };
      if (submit) submit.addEventListener('click', (e) => { e.preventDefault(); go(); });
      [email, pass].forEach(i => i && i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } }));
      const eye = [...web.querySelectorAll('button')].find(b => /visibility/.test(b.querySelector('.material-symbols-outlined')?.textContent || ''));
      if (eye && pass) eye.addEventListener('click', () => { pass.type = pass.type === 'password' ? 'text' : 'password'; });
      [...web.querySelectorAll('a, button')].forEach(b => {
        if (/Lupa kata sandi/.test(b.textContent)) b.addEventListener('click', (e) => { e.preventDefault(); showAuth('forgot'); });
        if (b.textContent.trim() === 'Daftar') b.addEventListener('click', (e) => { e.preventDefault(); showAuth('register'); });
      });
    }
  }
  /* Daftar */
  {
    const { web, inputs } = authWebInputs('view-register');
    if (web) {
      const name = inputs.find(i => i.type === 'text');
      const email = inputs.find(i => i.type === 'email');
      const passes = inputs.filter(i => i.type === 'password');
      const submit = [...web.querySelectorAll('button')].find(b => /Daftar/.test(b.textContent));
      const go = () => {
        const f = $('#form-register');
        if (!f) return;
        f.elements.name.value = name?.value || '';
        f.elements.email.value = email?.value || '';
        f.elements.password.value = passes[0]?.value || '';
        if (f.elements.password_confirmation) f.elements.password_confirmation.value = passes[1]?.value || passes[0]?.value || '';
        f.requestSubmit();
      };
      if (submit) submit.addEventListener('click', (e) => { e.preventDefault(); go(); });
      inputs.forEach(i => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } }));
      [...web.querySelectorAll('a, button')].forEach(b => {
        if (b.textContent.trim() === 'Masuk') b.addEventListener('click', (e) => { e.preventDefault(); showAuth('login'); });
      });
    }
  }
  /* Lupa kata sandi */
  {
    const { web, inputs } = authWebInputs('view-forgot');
    if (web) {
      const email = inputs.find(i => i.type === 'email');
      const submit = [...web.querySelectorAll('button')].find(b => /Kirim tautan/.test(b.textContent));
      const go = () => {
        const f = $('#form-forgot');
        if (!f) return;
        f.elements.email.value = email?.value || '';
        f.requestSubmit();
      };
      if (submit) submit.addEventListener('click', (e) => { e.preventDefault(); go(); });
      if (email) email.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
      [...web.querySelectorAll('a, button')].forEach(b => {
        if (/Kembali|Masuk/.test(b.textContent) && b !== submit) b.addEventListener('click', (e) => { e.preventDefault(); showAuth('login'); });
      });
    }
  }
  /* Cek email */
  {
    const { web } = authWebInputs('view-verify');
    if (web) {
      const resend = [...web.querySelectorAll('button')].find(b => /Kirim ulang/.test(b.textContent));
      if (resend) resend.addEventListener('click', () => $('#verify-resend')?.click());
      const back = [...web.querySelectorAll('button')].find(b => /Kembali ke Masuk/.test(b.textContent));
      if (back) back.addEventListener('click', () => showAuth('login'));
      const sync = () => {
        const src = $('#verify-email')?.textContent;
        const dst = [...web.querySelectorAll('strong, span, p')].find(el => /@/.test(el.textContent) && el.children.length === 0);
        if (src && dst && !/email Anda/.test(src)) dst.textContent = src;
      };
      new MutationObserver(sync).observe($('#verify-email'), { childList: true, characterData: true, subtree: true });
      sync();
    }
  }
  /* 2FA: tampilkan formulir kode lama sebagai kartu melayang di web */
  const tf = $('#form-2fa');
  if (tf) new MutationObserver(() => {
    tf.classList.toggle('web-show', !tf.classList.contains('hidden') && isDesktop());
  }).observe(tf, { attributes: true, attributeFilter: ['class'] });
}

/* ===== Cmdk Web (salinan Stitch): sambungan ke logika cmdk yang ada ===== */
let cmdkWebInit = false;
function initCmdkWeb() {
  if (cmdkWebInit) return;
  cmdkWebInit = true;
  const web = document.querySelector('.cmdk-web');
  const old = $('#cmdk-input');
  if (!web || !old) return;
  const input = web.querySelector('input');
  if (input) {
    input.addEventListener('input', () => {
      old.value = input.value;
      old.dispatchEvent(new Event('input', { bubbles: true }));
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        old.value = input.value;
        old.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      }
      if (e.key === 'Escape') { e.preventDefault(); closeCmdk(); }
      if (!input.value && e.key.toLowerCase() === 'g') { old.value = ''; old.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true, cancelable: true })); }
      if (!input.value && ['p', 't', 'l'].includes(e.key.toLowerCase())) { old.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, bubbles: true, cancelable: true })); }
    });
  }
  const draftObs = new MutationObserver(() => paintCmdkWebChips(web));
  const draftEl = $('#cmdk-draft');
  if (draftEl) draftObs.observe(draftEl, { childList: true, attributes: true, attributeFilter: ['class'] });
  const freqObs = new MutationObserver(() => paintCmdkWebFreq(web));
  const freqEl = $('#cmdk-freq');
  if (freqEl) freqObs.observe(freqEl, { childList: true });
  [...web.querySelectorAll('button, a')].forEach(b => {
    const t = b.textContent;
    if (/Pindah Saldo/.test(t)) b.addEventListener('click', () => cmdkAction('transfer'));
    if (/Buat Target/.test(t)) b.addEventListener('click', () => cmdkAction('goal'));
    if (/Buka Laporan/.test(t)) b.addEventListener('click', () => cmdkAction('report'));
  });
  const cmdkEl = $('#cmdk');
  if (cmdkEl) new MutationObserver(() => {
    if (!cmdkEl.classList.contains('hidden') && isDesktop()) {
      if (input) { input.value = old.value || ''; setTimeout(() => input.focus(), 30); }
      paintCmdkWebFreq(web);
    }
  }).observe(cmdkEl, { attributes: true, attributeFilter: ['class'] });
}
function paintCmdkWebChips(web) {
  const d = state.cmdkDraft;
  const statusEl = [...web.querySelectorAll('span')].find(el => /Siap disimpan|Kurang yakin/.test(el.textContent));
  if (!d) { if (statusEl) statusEl.textContent = 'Siap disimpan'; return; }
  const amtProbe = [...web.querySelectorAll('button')].find(b => [...b.querySelectorAll('span')].some(x => x.children.length === 0 && /^Rp[\d.]+$/.test(x.textContent.trim())));
  const rowBtns = amtProbe ? [...amtProbe.parentElement.querySelectorAll(':scope > button')] : [];
  const [typeChip, amtChip, catChip, walChip] = rowBtns;
  const cat = state.categories.find(c => c.id === d.category_id);
  const wal = state.wallets.find(w => w.id === d.wallet_id);
  const setText = (chip, val) => {
    if (!chip || val === undefined || val === null) return;
    const leaf = [...chip.querySelectorAll('span')].filter(x => x.children.length === 0 && !x.classList.contains('material-symbols-outlined')).pop() || chip;
    leaf.textContent = val;
  };
  setText(typeChip, d.type === 'income' ? 'Masuk' : 'Keluar');
  setText(amtChip, fmtRp(d.amount));
  setText(catChip, cat ? cat.name : 'Lainnya');
  setText(walChip, wal ? wal.name : '');
  if (statusEl) statusEl.textContent = Number(d.confidence) >= 0.8 ? 'Siap disimpan' : 'Kurang yakin — cek lagi ya';
}
function paintCmdkWebFreq(web) {
  const head = [...web.querySelectorAll('p')].find(p => p.textContent.trim().toLowerCase() === 'sering dicatat');
  if (!head || !state.cmdkFreq) return;
  const section = head.parentElement;
  if (!section.dataset.tpl) {
    const row = [...section.children].find(c => c.tagName === 'BUTTON');
    section.dataset.tpl = row ? row.outerHTML : '';
  }
  if (!section.dataset.tpl) return;
  [...section.querySelectorAll(':scope > button')].forEach(b => b.remove());
  state.cmdkFreq.forEach(txt => {
    const tmp = document.createElement('div');
    tmp.innerHTML = section.dataset.tpl;
    const row = tmp.firstElementChild;
    if (!row) return;
    const m = txt.match(/^(.*?)\s+(\d+(?:[.,]\d+)?)(jt|rb)$/);
    const nameEl = [...row.querySelectorAll('span')].find(x => x.children.length === 0 && !x.classList.contains('material-symbols-outlined') && !/Rp/.test(x.textContent));
    const amtEl = [...row.querySelectorAll('span')].filter(x => /Rp/.test(x.textContent)).pop();
    if (m) {
      if (nameEl) nameEl.textContent = m[1].replace(/\b\w/g, ch => ch.toUpperCase());
      const val = parseFloat(m[2].replace(',', '.')) * (m[3] === 'jt' ? 1000000 : 1000);
      if (amtEl) amtEl.textContent = fmtRp(Math.round(val));
    } else if (nameEl) nameEl.textContent = txt;
    row.addEventListener('click', () => {
      const input = web.querySelector('input');
      const old = $('#cmdk-input');
      if (input && old) { input.value = txt; old.value = txt; old.dispatchEvent(new Event('input', { bubbles: true })); input.focus(); }
    });
    section.appendChild(row);
  });
}
document.addEventListener('DOMContentLoaded', () => { bindAuthWeb(); initCmdkWeb(); });
if (document.readyState !== 'loading') { bindAuthWeb(); initCmdkWeb(); }

/* ===== Modal Catat Web (salinan Stitch): cermin formulir lama ===== */
let txWebCat = null;
function paintTxFormWeb() {
  const modal = document.querySelector('.txform-web');
  const form = $('#form-tx');
  if (!modal || !form) return;
  const segBtns = [...modal.querySelectorAll('button')].filter(b => ['Keluar', 'Masuk', 'Pindah'].includes(b.textContent.trim()));
  segBtns.forEach(b => {
    const active = (b.textContent.trim() === 'Keluar' && state.txType === 'expense') || (b.textContent.trim() === 'Masuk' && state.txType === 'income');
    b.style.background = active ? '#FFFFFF' : 'transparent';
    b.style.boxShadow = active ? '0 1px 4px rgba(11,46,39,.12)' : 'none';
    b.style.border = active ? '1px solid #D8E3DF' : '1px solid transparent';
  });
  const amount = [...modal.querySelectorAll('input')].find(i => i.id !== 'catat-text-web' && (i.type === 'text' || !i.type));
  if (amount && document.activeElement !== amount) amount.value = form.amount.value ? Number(String(form.amount.value).replace(/\D/g, '')).toLocaleString('id-ID') : '';
  /* Chip kategori */
  const chipsHost = [...modal.querySelectorAll('div')].filter(d => [...d.children].some(c => c.tagName === 'BUTTON' && state.categories.some(k => k.name === c.textContent.trim()))).sort((a, b) => a.children.length - b.children.length)[0];
  if (chipsHost) {
    if (!chipsHost.dataset.tpl) {
      const tpl = [...chipsHost.children].find(c => c.tagName === 'BUTTON');
      chipsHost.dataset.tpl = tpl ? tpl.outerHTML : '';
      chipsHost.dataset.tplActive = tpl ? tpl.outerHTML : '';
    }
    [...chipsHost.children].forEach(c => c.remove());
    const cats = state.categories.filter(c => c.type === state.txType && !c.hidden);
    if (txWebCat === null || !cats.some(c => c.id === txWebCat)) txWebCat = Number(form.category_id.value) || cats[0]?.id || null;
    cats.slice(0, 8).forEach(c => {
      const tmp = document.createElement('div');
      tmp.innerHTML = chipsHost.dataset.tpl;
      const chip = tmp.firstElementChild;
      if (!chip) return;
      chip.textContent = c.name;
      if (c.id === txWebCat) { chip.style.background = '#B6F2D7'; chip.style.borderColor = '#0F5D4E'; chip.style.color = '#0B2E27'; } else { chip.style.background = '#FFFFFF'; chip.style.borderColor = '#D8E3DF'; chip.style.color = '#475569'; }
      chip.addEventListener('click', () => { txWebCat = c.id; paintTxFormWeb(); });
      chipsHost.appendChild(chip);
    });
  }
  const walletSel = modal.querySelector('select');
  if (walletSel) {
    walletSel.innerHTML = state.wallets.map(w => `<option value="${w.id}">${esc(w.name)} (${fmtRp(w.balance)})</option>`).join('');
    walletSel.value = form.wallet_id.value || state.wallets[0]?.id || '';
  }
  const dateIn = modal.querySelector('input[type="date"]');
  if (dateIn && form.date.value) dateIn.value = form.date.value;
  const noteIn = [...modal.querySelectorAll('input')].filter(i => i.type === 'text').pop();
  if (noteIn && noteIn !== amount && document.activeElement !== noteIn) noteIn.value = form.note.value || '';
}
function bindTxFormWeb() {
  const modal = document.querySelector('.txform-web');
  const form = $('#form-tx');
  if (!modal || !form || modal.dataset.bound) return;
  modal.dataset.bound = '1';
  [...modal.querySelectorAll('button')].filter(b => ['Keluar', 'Masuk', 'Pindah'].includes(b.textContent.trim())).forEach(b => {
    b.addEventListener('click', () => {
      const t = b.textContent.trim();
      if (t === 'Pindah') { $('#tx-seg-transfer')?.click(); return; }
      txWebCat = null;
      setTxType(t === 'Keluar' ? 'expense' : 'income');
      paintTxFormWeb();
    });
  });
  const close = [...modal.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') || '') === 'Tutup modal');
  if (close) close.addEventListener('click', () => showApp(state.view && state.view !== 'tx-form' ? state.view : 'home'));
  const batal = [...modal.querySelectorAll('button')].find(b => b.textContent.trim() === 'Batal');
  if (batal) batal.addEventListener('click', () => showApp('home'));
  const simpan = [...modal.querySelectorAll('button')].find(b => b.textContent.trim() === 'Simpan');
  if (simpan) simpan.addEventListener('click', () => {
    const amount = [...modal.querySelectorAll('input')].find(i => i.id !== 'catat-text-web' && (i.type === 'text' || !i.type));
    const walletSel = modal.querySelector('select');
    const dateIn = modal.querySelector('input[type="date"]');
    const noteIn = [...modal.querySelectorAll('input')].filter(i => i.type === 'text' && i.id !== 'catat-text-web').pop();
    if (amount) form.amount.value = String(amount.value).replace(/\D/g, '');
    if (txWebCat) form.category_id.value = txWebCat;
    if (walletSel) form.wallet_id.value = walletSel.value;
    if (dateIn) form.date.value = dateIn.value;
    if (noteIn && noteIn !== amount) form.note.value = noteIn.value;
    form.requestSubmit();
  });
  const simpanLagi = modal.querySelector('#tx-save-more-web');
  if (simpanLagi && simpan) simpanLagi.addEventListener('click', () => {
    state.txSaveMore = true;
    simpan.click();
  });
  const amount = [...modal.querySelectorAll('input')].find(i => i.id !== 'catat-text-web' && (i.type === 'text' || !i.type));
  if (amount) amount.addEventListener('input', () => {
    const digits = amount.value.replace(/\D/g, '');
    amount.value = digits ? Number(digits).toLocaleString('id-ID') : '';
  });
  const webText = modal.querySelector('#catat-text-web');
  if (webText) {
    webText.addEventListener('input', () => onCatatTextInput(webText));
    webText.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); catatEnter(); } });
  }
}

/* ===== Beranda HP: Lihat semua + topbar ringkas saat digulir ===== */
$('#fitur-all')?.addEventListener('click', () => openSheet());
$('#btn-bell-top')?.addEventListener('click', () => $('#btn-bell')?.click());
(() => {
  const badge = $('#bell-badge');
  const badgeTop = $('#bell-badge-top');
  if (badge && badgeTop) new MutationObserver(() => {
    badgeTop.classList.toggle('hidden', badge.classList.contains('hidden'));
  }).observe(badge, { attributes: true, attributeFilter: ['class'] });
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const bar = $('#home-topbar');
      if (!bar) return;
      const on = state.view === 'home' && window.innerWidth < 1024 && window.scrollY > 170;
      bar.classList.toggle('on', on);
      bar.setAttribute('aria-hidden', on ? 'false' : 'true');
    });
  }, { passive: true });
})();

/* ===== Topbar ringkas: avatar profil ===== */
$('#tb-avatar')?.addEventListener('click', () => showApp('profile'));
(() => {
  const src = $('#home-avatar');
  const dst = $('#tb-avatar');
  if (!src || !dst) return;
  const sync = () => {
    dst.innerHTML = src.innerHTML;
    dst.style.backgroundImage = src.style.backgroundImage || '';
  };
  sync();
  new MutationObserver(sync).observe(src, { attributes: true, childList: true, characterData: true, subtree: true });
})();
