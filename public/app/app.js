'use strict';

/* ================= Helper ================= */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const rp = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const fmtRp = (n) => rp.format(Number(n) || 0);
const monthNow = () => new Date().toISOString().slice(0, 7);
const fmtDate = (iso) => new Date(iso).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });


const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initialsOf = (name) => {
  const words = String(name || '?').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
};
const tintIdx = (v) => { let h = 0; for (const ch of String(v)) h = (h * 31 + ch.charCodeAt(0)) % 997; return h % 5; };
const walletTypeLabel = (t) => ({ cash: 'Tunai', tunai: 'Tunai', ewallet: 'E-Wallet', bank: 'Bank', lainnya: 'Lainnya' }[t] || t);
function bindTxClicks(container) {
  container.querySelectorAll('.tx-item').forEach(el =>
    el.addEventListener('click', () => openTxForEdit(Number(el.dataset.tx))));
}

const state = {
  token: localStorage.getItem('moneylog_token') || null,
  user: null,
  wallets: [],
  categories: [],
  txType: 'expense',
  editingTx: null,
  editingWallet: null,
  txCategory: null,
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
    throw new Error(firstError || data.message || 'Terjadi kesalahan (' + res.status + ').');
  }
  return data;
}

function formError(form, msg) {
  const el = $('.error', form);
  if (!el) return;
  el.textContent = msg || '';
  el.classList.toggle('hidden', !msg);
}
let toastTimer;
function showToast() {
  const el = $('#toast');
  el.classList.remove('hidden');
  requestAnimationFrame(() => el.classList.add('show'));
}
function hideToast() {
  const el = $('#toast');
  el.classList.remove('show');
  setTimeout(() => el.classList.add('hidden'), 250);
}
function toast(msg) {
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
  showToast();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 6000);
}

function confirmDialog(title, text, okLabel = 'Hapus') {
  return new Promise((resolve) => {
    const overlay = $('#modal');
    $('#modal-title').textContent = title;
    $('#modal-text').textContent = text;
    const okBtn = $('#modal-ok');
    okBtn.textContent = okLabel;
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
    btn.dataset.label = btn.textContent;
    btn.disabled = true;
    btn.textContent = busyLabel || 'Memproses…';
  } else {
    btn.disabled = false;
    if (btn.dataset.label) btn.textContent = btn.dataset.label;
  }
}

const parseMoney = (v) => Number(String(v ?? '').replace(/\D/g, '')) || 0;
function moneyify(input) {
  if (!input || input.dataset.money) return;
  input.dataset.money = '1';
  input.addEventListener('input', () => {
    const d = input.value.replace(/\D/g, '');
    input.value = d ? Number(d).toLocaleString('id-ID') : '';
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
const authViews = ['login', 'register', 'forgot', 'reset'];
const appViews = ['home', 'tx', 'tx-form', 'wallets', 'profile', 'categories', 'report', 'ai', 'goals', 'recurring'];

const VIEW_TITLES = { home: 'Beranda', tx: 'Transaksi', 'tx-form': 'Catat Transaksi', wallets: 'Dompet', profile: 'Profil', categories: 'Kategori', report: 'Laporan', ai: 'Analisis AI', goals: 'Target Tabungan', recurring: 'Transaksi Berulang' };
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
}
function showApp(view) {
  $('#auth').classList.add('hidden');
  $('#app').classList.remove('hidden');
  appViews.forEach(v => $('#view-' + v).classList.toggle('hidden', v !== view));
  $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.nav === view || (view === 'tx-form' && b.dataset.nav === 'tx-form')));
  $$('.side-btn').forEach(b => b.classList.toggle('active', b.dataset.nav === view));
  const crumb = $('#crumb-view');
  if (crumb) crumb.textContent = VIEW_TITLES[view] || 'Beranda';
  animateIn($('#view-' + view));
  closeSheet();
  if (view === 'home') { loadHome(); loadHomeExtras(); }
  if (view === 'tx') loadTx();
  if (view === 'goals') loadGoals();
  if (view === 'recurring') loadRecurring();
  if (view === 'wallets') renderWallets();
  if (view === 'categories') renderCategories();
  if (view === 'report') loadReport();
  if (view === 'ai') initAi();
  if (view === 'profile') { initProfile(); paintVerifyCard(); fillProfileSummary(); }
  if (view === 'tx-form' && !state.editingTx) resetTxForm();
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
function enterApp(user) {
  state.user = user;
  paintUser();
  const cd = $('#crumb-date');
  if (cd) cd.textContent = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  Promise.all([loadWallets(), loadCategories()]).then(() => showApp('home'));
}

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
    const data = await api('/login', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
    state.token = data.token;
    localStorage.setItem('moneylog_token', data.token);
    enterApp(data.user);
  } catch (err) { formError(form, err.message); setBusy(form, false); }
});

$('#form-register').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  formError(form, '');
  setBusy(form, true, 'Membuat akun…');
  try {
    const data = await api('/register', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
    state.token = data.token;
    localStorage.setItem('moneylog_token', data.token);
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
  } catch (err) { formError(form, err.message); }
  finally { setBusy(form, false); }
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

$('#btn-logout').addEventListener('click', () => logout(true));
const sideLogout = $('#btn-logout-side');
if (sideLogout) sideLogout.addEventListener('click', () => logout(true));

const sideSearch = $('#side-search');
if (sideSearch) sideSearch.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  $('#tx-search').value = sideSearch.value;
  showApp('tx');
});

/* ================= Data dasar ================= */
async function loadWallets() {
  state.wallets = await api('/wallets');
  const sel = $('#tx-filter-wallet');
  sel.innerHTML = '<option value="">Semua dompet</option>' +
    state.wallets.map(w => `<option value="${w.id}">${w.name}</option>`).join('');
}
async function loadCategories() {
  state.categories = await api('/categories');
}

/* ================= Beranda ================= */
async function loadHome() {
  const month = monthNow();
  const now = new Date();
  const hour = now.getHours();
  $('#home-greet').textContent = hour < 11 ? 'Selamat pagi,' : hour < 15 ? 'Selamat siang,' : hour < 19 ? 'Selamat sore,' : 'Selamat malam,';
  if (state.user) {
    $('#home-name').textContent = state.user.name.split(' ')[0];
    setAvatar($('#home-avatar'), state.user, false);
  }
  $('#home-month').textContent = now.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  const hero = $('#home-wallet');
  if (state.wallets.length) {
    hero.innerHTML = '<div class="wallet-carousel">' + state.wallets.map((w, i) => `
      <div class="wallet-hero glass" data-goto-wallets>
        <div class="wh-top"><span>${esc(w.name)}</span>${i === 0 ? '<span class="wh-tag">UTAMA</span>' : ''}</div>
        <div class="wh-chip"></div>
        <div class="wh-num">${esc(walletTypeLabel(w.type))} &nbsp;••••</div>
        <div class="wh-bal">${fmtRp(w.balance)}</div>
        <p class="wh-month">Ketuk untuk rincian &amp; ubah dompet ini</p>
      </div>`).join('') + `
      <button class="wallet-add" data-nav="wallets" type="button"><span class="wa-plus">＋</span><span>Tambah dompet</span></button>
      </div><div class="wh-dots">${state.wallets.map((_, i) => `<span class="wh-dot${i === 0 ? ' active' : ''}"></span>`).join('')}</div>`;
    hero.querySelectorAll('[data-goto-wallets]').forEach(card =>
      card.addEventListener('click', () => showApp('wallets')));
    const track = hero.querySelector('.wallet-carousel');
    track.addEventListener('scroll', () => {
      const idx = Math.min(state.wallets.length - 1, Math.round(track.scrollLeft / track.clientWidth));
      hero.querySelectorAll('.wh-dot').forEach((d, i) => d.classList.toggle('active', i === idx));
    }, { passive: true });
    const firstBal = hero.querySelector('.wh-bal');
    if (firstBal) countUp(firstBal, state.wallets[0].balance, 750);
  } else {
    hero.innerHTML = '';
  }
  try {
    const sum = await api('/summary?month=' + month);
    countUp($('#home-sisa'), sum.sisa, 700);
    countUp($('#home-in'), sum.total_masuk, 550);
    countUp($('#home-out'), sum.total_keluar, 550);
    const cats = sum.pengeluaran_per_kategori || [];
    const catsCard = $('#home-cats-card');
    if (cats.length) {
      catsCard.classList.remove('hidden');
      renderDonut($('#home-cats'), cats, 'Belum ada pengeluaran di bulan ini.');
      $$('#home-cats .legend-row').forEach((row, i) => {
        const cat = state.categories.find(c => c.name === cats[i].kategori && c.type === 'expense');
        if (!cat) return;
        row.classList.add('clickable');
        row.title = 'Lihat transaksi kategori ini';
        row.addEventListener('click', () => { state.txCategory = { id: cat.id, name: cat.name }; showApp('tx'); });
      });
    } else {
      catsCard.classList.add('hidden');
    }
    fillHomeStats(sum, month);
  } catch { /* ringkasan gagal: biarkan angka nol */ }
  try {
    const page = await api('/transactions');
    renderTxItems($('#home-recent'), page.data.slice(0, 5), 'Belum ada transaksi. Catat yang pertama lewat Catat cepat di atas.');
    bindTxClicks($('#home-recent'));
  } catch { /* abaikan */ }
}

function miniBarsHtml(values, cls) {
  const max = Math.max(...values, 1);
  return values.map(v =>
    `<div class="mini-col"><div class="mini-bar ${cls}" style="height:${Math.max(6, Math.round(v / max * 100))}%" title="${fmtRp(v)}"></div></div>`).join('');
}

function sparklineHtml(values, color) {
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
      <stop offset="0" stop-color="#ff6b00" stop-opacity=".28"/><stop offset="1" stop-color="#ff6b00" stop-opacity="0"/>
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
  $('#stat-balance-sub').textContent = `dari ${state.wallets.length} dompet`;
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
  } catch { $('#stat-in-sub').textContent = '—'; }
  try {
    const page = await api(`/transactions?from=${month}-01&to=${month}-31&per_page=200`);
    const wIn = [0, 0, 0, 0, 0], wOut = [0, 0, 0, 0, 0];
    page.data.forEach(t => {
      const d = Number(String(t.date).slice(8, 10));
      const idx = Math.min(4, Math.floor((d - 1) / 7));
      if (t.type === 'income') wIn[idx] += Number(t.amount); else wOut[idx] += Number(t.amount);
    });
    $('#stat-bars-1').innerHTML = sparklineHtml(wOut, '#1f1f1f');
    $('#stat-bars-2').innerHTML = sparklineHtml(wIn, '#ff6b00');
    $('#stat-bars-3').innerHTML = sparklineHtml(wOut, '#ff9f1c');
    renderFlow($('#home-flow'), wIn, wOut);
  } catch { /* grafik gagal: biarkan */ }
  try {
    const ins = await api('/ai/insights?month=' + month);
    const panel = $('#home-ai-panel');
    const ringkasan = ins.insight && ins.insight.insight ? ins.insight.insight.ringkasan : null;
    panel.innerHTML = ringkasan
      ? `<div class="ab-tag">DARI ANALISIS AI</div><h3>Wawasan bulan ini</h3><p>${esc(ringkasan)}</p>`
      : `<div class="ab-tag">ANALISIS AI</div><h3>Wawasan bulan ini</h3><p>Belum ada analisis untuk bulan ini. Ketuk untuk meminta analisis AI atas angka Anda.</p>`;
  } catch { /* abaikan */ }
}

function renderBars(container, rows, emptyText) {
  if (!rows || !rows.length) {
    container.innerHTML = `<p class="muted">${emptyText}</p>`;
    return;
  }
  const max = Math.max(...rows.map(r => r.total));
  container.innerHTML = rows.map(r => `
    <div class="bar-row">
      <div class="bar-head"><span>${r.kategori}</span><strong>${fmtRp(r.total)}</strong></div>
      <div class="bar"><div style="width:${Math.max(4, Math.round(r.total / max * 100))}%"></div></div>
    </div>`).join('');
}

function txItemHtml(t) {
  const sign = t.type === 'income' ? '+' : '−';
  const note = t.note || (t.category ? t.category.name : 'Transaksi');
  const meta = `${t.category ? t.category.name : ''} · ${t.wallet ? t.wallet.name : ''}`;
  return `<div class="tx-item" data-tx="${t.id}">
    <div class="tx-ava t${tintIdx(note)}">${esc(initialsOf(note))}</div>
    <div class="tx-main"><div class="note">${esc(note)}</div><div class="meta">${esc(meta)}</div></div>
    <div class="tx-amount ${t.type}">${sign}${fmtRp(t.amount)}</div>
  </div>`;
}
function renderTxItems(container, items, emptyText) {
  container.innerHTML = items.length ? items.map(txItemHtml).join('') : `<p class="muted">${emptyText}</p>`;
}

/* ================= Daftar transaksi ================= */
async function loadTx() {
  const params = new URLSearchParams();
  const q = $('#tx-search').value.trim();
  const type = $('#tx-filter-type').value;
  const wallet = $('#tx-filter-wallet').value;
  const month = $('#tx-filter-month').value;
  if (q) params.set('search', q);
  if (type) params.set('type', type);
  if (wallet) params.set('wallet_id', wallet);
  if (state.txCategory) params.set('category_id', state.txCategory.id);
  const chip = $('#tx-cat-chip');
  if (state.txCategory) {
    chip.classList.remove('hidden');
    chip.innerHTML = `Kategori: <strong>${esc(state.txCategory.name)}</strong> <button type="button" class="chip-x" id="tx-cat-clear">✕ tampilkan semua</button>`;
    $('#tx-cat-clear').addEventListener('click', () => { state.txCategory = null; loadTx(); });
  } else {
    chip.classList.add('hidden');
    chip.innerHTML = '';
  }
  if (month) { params.set('from', month + '-01'); params.set('to', month + '-31'); }
  params.set('per_page', '100');
  const container = $('#tx-list');
  container.innerHTML = '<div class="card" aria-busy="true"><div class="skl-row"><span class="skl skl-ava"></span><span class="skl skl-line"></span><span class="skl skl-amt"></span></div><div class="skl-row"><span class="skl skl-ava"></span><span class="skl skl-line"></span><span class="skl skl-amt"></span></div><div class="skl-row"><span class="skl skl-ava"></span><span class="skl skl-line"></span><span class="skl skl-amt"></span></div><p class="muted small" style="margin:.4rem 0 0">Memuat transaksi…</p></div>';
  try {
    const page = await api('/transactions?' + params.toString());
    let items = page.data;
    const sort = $('#tx-sort').value;
    if (sort === 'oldest') items = [...items].reverse();
    if (sort === 'biggest') items = [...items].sort((a, b) => Number(b.amount) - Number(a.amount));
    if (sort === 'smallest') items = [...items].sort((a, b) => Number(a.amount) - Number(b.amount));
    $('#tx-count').textContent = items.length
      ? `Menampilkan ${items.length} transaksi${month ? ' pada bulan terpilih' : ''}. Ketuk transaksi untuk mengubah atau menghapus.`
      : '';
    if (!items.length) {
      container.innerHTML = '<div class="card empty"><div class="empty-ic">☰</div><p><strong>Belum ada transaksi yang cocok</strong></p><p class="muted">Coba longgarkan filter, atau catat transaksi baru.</p><button class="btn primary" data-nav="tx-form" style="max-width:260px;margin:0 auto">＋ Catat transaksi</button></div>';
      return;
    }
    let lastDate = '';
    const flat = sort === 'biggest' || sort === 'smallest';
    container.innerHTML = items.map(t => {
      if (flat) return txItemHtml(t);
      const d = t.date.slice(0, 10);
      const head = d !== lastDate ? `<div class="tx-date-group">${fmtDate(t.date)}</div>` : '';
      lastDate = d;
      return head + txItemHtml(t);
    }).join('');
    container.querySelectorAll('.tx-item').forEach(el =>
      el.addEventListener('click', () => openTxForEdit(Number(el.dataset.tx))));
  } catch (err) {
    $('#tx-list').innerHTML = `<div class="card"><p class="error">${err.message}</p></div>`;
  }
}
let searchTimer;
$('#tx-search').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(loadTx, 350); });
$('#tx-filter-type').addEventListener('change', loadTx);
$('#tx-filter-wallet').addEventListener('change', loadTx);
$('#tx-filter-month').addEventListener('change', loadTx);
$('#tx-sort').addEventListener('change', loadTx);

/* ================= Form transaksi ================= */
function fillTxSelects() {
  const form = $('#form-tx');
  form.wallet_id.innerHTML = state.wallets.map(w => `<option value="${w.id}">${w.name}</option>`).join('');
  form.category_id.innerHTML = state.categories
    .filter(c => c.type === state.txType)
    .map(c => `<option value="${c.id}">${c.name}</option>`).join('');
}
function setTxType(type) {
  state.txType = type;
  $$('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.type === type));
  fillTxSelects();
}
$$('.seg-btn').forEach(b => b.addEventListener('click', () => setTxType(b.dataset.type)));

function resetTxForm() {
  const form = $('#form-tx');
  form.reset();
  form.id.value = '';
  form.date.value = new Date().toISOString().slice(0, 10);
  $('#tx-form-title').textContent = 'Catat Transaksi';
  $('#tx-delete').classList.add('hidden');
  formError(form, '');
  setTxType('expense');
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
    $('#tx-form-title').textContent = 'Ubah Transaksi';
    $('#tx-delete').classList.remove('hidden');
  } catch (err) { toast(err.message); }
}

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
  setBusy(form, true, 'Menyimpan…');
  try {
    if (form.id.value) await api('/transactions/' + form.id.value, { method: 'PUT', body: payload });
    else await api('/transactions', { method: 'POST', body: payload });
    state.editingTx = null;
    await loadWallets();
    showApp('home');
    toast('Transaksi tersimpan.');
  } catch (err) { formError(form, err.message); }
  finally { setBusy(form, false); }
});

$('#tx-delete').addEventListener('click', async () => {
  const form = $('#form-tx');
  if (!form.id.value) return;
  if (!(await confirmDialog('Hapus transaksi ini?', 'Saldo dompet akan dihitung ulang. Anda masih bisa mengurungkan sesaat setelah menghapus.'))) return;
  const snapshot = state.editingTx ? { ...state.editingTx } : null;
  try {
    await api('/transactions/' + form.id.value, { method: 'DELETE' });
    state.editingTx = null;
    await loadWallets();
    showApp('tx');
    toastAction('Transaksi dihapus.', 'Urungkan', async () => {
      if (!snapshot) return;
      try {
        await api('/transactions', {
          method: 'POST',
          body: {
            wallet_id: snapshot.wallet_id,
            category_id: snapshot.category_id,
            type: snapshot.type,
            amount: snapshot.amount,
            date: String(snapshot.date).slice(0, 10),
            note: snapshot.note,
          },
        });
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
  for (const w of state.wallets) {
    try {
      const page = await api(`/transactions?wallet_id=${w.id}&from=${month}-01&to=${month}-31&per_page=200`);
      let masuk = 0, keluar = 0;
      page.data.forEach(t => { if (t.type === 'income') masuk += Number(t.amount); else keluar += Number(t.amount); });
      $$(`[data-wmonth="${w.id}"]`).forEach(el =>
        el.textContent = `Bulan ini: masuk ${fmtRp(masuk)} · keluar ${fmtRp(keluar)} · ${page.data.length} transaksi`);
    } catch { /* rincian gagal: biarkan teks awal */ }
  }
}

function renderWallets() {
  const list = $('#wallet-list');
  const total = state.wallets.reduce((a, w) => a + Number(w.balance || 0), 0);
  let html = `<div class="total-wallet"><p class="muted">Total saldo semua dompet</p><div class="serif-big">${fmtRp(total)}</div></div>`;
  if (!state.wallets.length) {
    html += '<div class="card empty"><div class="empty-ic">▣</div><p><strong>Belum ada dompet</strong></p><p class="muted">Buat dompet pertama Anda lewat formulir di samping.</p></div>';
  } else {
    const first = state.wallets[0];
    const rest = state.wallets.slice(1);
    html += `<div class="wallet-hero" data-wallet="${first.id}">
      <div class="wh-top"><span>${esc(first.name)}</span><span class="wh-tag">UTAMA</span></div>
      <div class="wh-chip"></div>
      <div class="wh-num">${esc(walletTypeLabel(first.type))} &nbsp;••••</div>
      <div class="wh-bal">${fmtRp(first.balance)}</div>
      <div class="wh-month" data-wmonth="${first.id}">Bulan ini: …</div>
      <button class="wh-tx" data-wtx="${first.id}">Lihat transaksi ›</button>
    </div>`;
    if (rest.length) {
      html += '<div class="card">' + rest.map(w => `<div class="wallet-item" data-wallet="${w.id}">
        <div><div class="w-name">${esc(w.name)}</div><div class="meta muted">${esc(walletTypeLabel(w.type))} · <span data-wmonth="${w.id}">bulan ini: …</span></div>
        <button class="w-tx-link" data-wtx="${w.id}">Lihat transaksi ›</button></div>
        <div class="w-bal">${fmtRp(w.balance)}</div></div>`).join('') + '</div>';
    }
  }
  list.innerHTML = html;
  list.querySelectorAll('[data-wtx]').forEach(btn =>
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      $('#tx-filter-wallet').value = btn.dataset.wtx;
      showApp('tx');
    }));
  fillWalletMonths();
  list.querySelectorAll('[data-wallet]').forEach(el =>
    el.addEventListener('click', () => {
      const w = state.wallets.find(x => x.id === Number(el.dataset.wallet));
      if (!w) return;
      state.editingWallet = w;
      const form = $('#form-wallet');
      form.id.value = w.id;
      form.name.value = w.name;
      form.type.value = w.type;
      form.initial_balance.value = fmtMoneyInput(w.initial_balance);
      $('#wallet-form-title').textContent = 'Ubah Dompet';
      $('#wallet-delete').classList.remove('hidden');
    }));
}

$('#form-wallet').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  formError(form, '');
  const payload = { name: form.name.value, type: form.type.value, initial_balance: parseMoney(form.initial_balance.value) };
  setBusy(form, true, 'Menyimpan…');
  try {
    if (form.id.value) await api('/wallets/' + form.id.value, { method: 'PUT', body: payload });
    else await api('/wallets', { method: 'POST', body: payload });
    form.reset();
    form.id.value = '';
    form.initial_balance.value = 0;
    $('#wallet-form-title').textContent = 'Tambah Dompet';
    $('#wallet-delete').classList.add('hidden');
    state.editingWallet = null;
    await loadWallets();
    renderWallets();
    toast('Dompet tersimpan.');
  } catch (err) { formError(form, err.message); }
  finally { setBusy(form, false); }
});

$('#wallet-delete').addEventListener('click', async () => {
  const form = $('#form-wallet');
  if (!form.id.value) return;
  if (!(await confirmDialog('Hapus dompet ini?', 'Dompet yang masih memiliki transaksi tidak bisa dihapus.'))) return;
  try {
    await api('/wallets/' + form.id.value, { method: 'DELETE' });
    form.reset();
    form.id.value = '';
    $('#wallet-form-title').textContent = 'Tambah Dompet';
    $('#wallet-delete').classList.add('hidden');
    await loadWallets();
    renderWallets();
    toast('Dompet dihapus.');
  } catch (err) { formError(form, err.message); }
});

/* ================= Kategori ================= */
function renderCategories() {
  const defaults = state.categories.filter(c => c.user_id === null);
  const mine = state.categories.filter(c => c.user_id !== null);
  $('#cat-default').innerHTML = defaults.map(c =>
    `<span class="chip">${c.name} <small class="muted">${c.type === 'income' ? 'masuk' : 'keluar'}</small></span>`).join('');
  $('#cat-mine').innerHTML = mine.length ? mine.map(c =>
    `<span class="chip clickable" data-catname="${esc(c.name)}" data-edit-cat="${c.id}" title="Ketuk untuk mengubah nama">${c.name} <small class="muted">${c.type === 'income' ? 'masuk' : 'keluar'}</small><small class="muted cat-month"></small><button data-del-cat="${c.id}" title="Hapus">×</button></span>`).join('')
    : '<p class="muted">Belum ada kategori buatan sendiri.</p>';
  $('#cat-default').querySelectorAll('.chip').forEach(chip => {
    const name = chip.textContent.replace(/\s*(masuk|keluar)\s*$/, '').trim();
    chip.dataset.catname = name;
    chip.insertAdjacentHTML('beforeend', '<small class="muted cat-month"></small>');
  });
  api('/summary?month=' + monthNow()).then(sum => {
    const rows = [...(sum.pengeluaran_per_kategori || []), ...(sum.pemasukan_per_kategori || [])];
    rows.forEach(r => $$('#view-categories [data-catname]').forEach(chip => {
      if (chip.dataset.catname === r.kategori) {
        const el = chip.querySelector('.cat-month');
        if (el) el.textContent = ' · bulan ini ' + fmtRp(r.total);
      }
    }));
  }).catch(() => {});
  $$('#cat-mine [data-edit-cat]').forEach(chip => chip.addEventListener('click', (e) => {
    if (e.target.closest('[data-del-cat]')) return;
    const cat = state.categories.find(c => c.id === Number(chip.dataset.editCat));
    if (!cat) return;
    const form = $('#form-category');
    form.id.value = cat.id;
    form.name.value = cat.name;
    form.type.value = cat.type;
    $('#cat-submit').textContent = 'Simpan perubahan';
    $('#cat-cancel-edit').classList.remove('hidden');
    form.name.focus();
  }));
  $$('#cat-mine [data-del-cat]').forEach(btn => btn.addEventListener('click', async () => {
    if (!(await confirmDialog('Hapus kategori ini?', 'Kategori yang masih dipakai transaksi tidak bisa dihapus.'))) return;
    try {
      await api('/categories/' + btn.dataset.delCat, { method: 'DELETE' });
      await loadCategories();
      renderCategories();
      toast('Kategori dihapus.');
    } catch (err) { toast(err.message); }
  }));
}

function resetCategoryForm() {
  const form = $('#form-category');
  form.reset();
  form.id.value = '';
  $('#cat-submit').textContent = 'Tambah kategori';
  $('#cat-cancel-edit').classList.add('hidden');
}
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
  const colors = ['#ff6b00', '#ff9f1c', '#ffb25e', '#1f1f1f', '#ffc98f', '#9c8a76'];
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

async function loadReport() {
  const input = $('#report-month');
  if (!input.value) input.value = monthNow();
  const month = input.value;
  try {
    const [sum, cmp] = await Promise.all([
      api('/summary?month=' + month),
      api('/summary/compare?month=' + month),
    ]);
    $('#report-in').textContent = fmtRp(sum.total_masuk);
    $('#report-out').textContent = fmtRp(sum.total_keluar);
    $('#report-sisa').textContent = fmtRp(sum.sisa);
    $('#report-out-big').textContent = fmtRp(sum.total_keluar);
    const d = cmp.perbandingan.total_keluar;
    $('#report-compare').textContent = d.persen === null
      ? 'Tidak ada data bulan sebelumnya untuk dibandingkan.'
      : `Pengeluaran bulan ini ${d.selisih >= 0 ? 'naik' : 'turun'} ${Math.abs(d.persen)}% dibanding bulan lalu (${d.selisih >= 0 ? '+' : '−'}${fmtRp(Math.abs(d.selisih))}).`;
    renderDonut($('#report-cats'), sum.pengeluaran_per_kategori, 'Belum ada pengeluaran di bulan ini.');
    try {
      const page = await api(`/transactions?from=${month}-01&to=${month}-31&per_page=200`);
      renderWeekBars($('#report-bars'), page.data);
    } catch { renderWeekBars($('#report-bars'), []); }
    try {
      const ins = await api('/ai/insights?month=' + month);
      const banner = $('#report-ai');
      const ringkasan = ins.insight && ins.insight.insight ? ins.insight.insight.ringkasan : null;
      banner.innerHTML = ringkasan
        ? `<div class="ab-tag">DARI ANALISIS AI</div><h3>Wawasan bulan ini</h3><p>${esc(ringkasan)}</p>`
        : `<div class="ab-tag">ANALISIS AI</div><h3>Wawasan bulan ini</h3><p>Belum ada analisis untuk bulan ini. Ketuk untuk meminta analisis AI atas angka Anda.</p>`;
    } catch { /* abaikan */ }
  } catch (err) {
    $('#report-compare').textContent = err.message;
  }
}
$('#report-month').addEventListener('change', loadReport);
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
  a.download = 'moneylog-' + month + '.csv';
  a.click();
  URL.revokeObjectURL(a.href);
  toast('Berkas CSV diunduh.');
}
$('#report-export').addEventListener('click', async () => {
  try { await downloadCsv($('#report-month').value || monthNow()); }
  catch (err) { toast(err.message); }
});

/* ================= Catat cepat (parser teks bebas) ================= */
$('#form-quick').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const text = $('#quick-text').value.trim();
  if (!text) return;
  formError(form, '');
  setBusy(form, true, 'Mengurai…');
  const draftBox = $('#quick-draft');
  draftBox.innerHTML = '<p class="muted"><span class="spinner"></span> Mengurai teks Anda…</p>';
  draftBox.classList.remove('hidden');
  try {
    const draft = await api('/transactions/parse', { method: 'POST', body: { text } });
    renderQuickDraft(draft);
  } catch (err) {
    draftBox.innerHTML = '';
    draftBox.classList.add('hidden');
    formError(form, err.message);
  }
  finally { setBusy(form, false); }
});

function renderQuickDraft(draft) {
  const box = $('#quick-draft');
  const cats = state.categories.filter(c => c.type === draft.type);
  const pct = Math.round(draft.confidence * 100);
  box.innerHTML = `
    <div class="bar-row" style="margin-top:.8rem">
      <div class="bar-head"><span>${draft.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}</span><strong>${fmtRp(draft.amount)}</strong></div>
    </div>
    <label>Kategori
      <select id="quick-category">${cats.map(c => `<option value="${c.id}" ${c.id === draft.category_id ? 'selected' : ''}>${c.name}</option>`).join('')}</select>
    </label>
    <p class="muted">Dompet: ${draft.wallet_name || '—'} · Keyakinan parser ${pct}%${draft.source === 'user_keyword' ? ' · dipelajari dari koreksi Anda' : ''}</p>
    <button class="btn primary" type="button" id="quick-confirm">Simpan transaksi ini</button>
    <button class="btn ghost" type="button" id="quick-cancel">Batal</button>`;
  box.classList.remove('hidden');

  $('#quick-cancel').addEventListener('click', () => {
    box.innerHTML = '';
    box.classList.add('hidden');
  });
  $('#quick-confirm').addEventListener('click', async () => {
    try {
      await api('/transactions', {
        method: 'POST',
        body: {
          wallet_id: draft.wallet_id,
          category_id: Number($('#quick-category').value),
          type: draft.type,
          amount: draft.amount,
          date: new Date().toISOString().slice(0, 10),
          note: draft.text,
          raw_text: draft.text,
        },
      });
      $('#quick-text').value = '';
      box.innerHTML = '';
      box.classList.add('hidden');
      await loadWallets();
      loadHome();
      toast('Tersimpan dari catat cepat.');
    } catch (err) { toast(err.message); }
  });
}

/* ================= Mulai ================= */
moneyify($('#form-tx').amount);
moneyify($('#form-wallet').initial_balance);
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/app/sw.js').catch(() => {});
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
  if (!inp.value) inp.value = monthNow();
  loadSavedInsight();
}

function shiftAiMonth(delta) {
  const input = $('#ai-month');
  const base = input.value || monthNow();
  const d = new Date(base + '-02T00:00:00');
  d.setMonth(d.getMonth() + delta);
  input.value = d.toISOString().slice(0, 7);
  loadSavedInsight();
}
$('#ai-prev').addEventListener('click', () => shiftAiMonth(-1));
$('#ai-next').addEventListener('click', () => shiftAiMonth(1));

async function loadSavedInsight() {
  const status = $('#ai-status');
  $('#btn-reanalyze').classList.add('hidden');
  status.textContent = 'Memeriksa analisis tersimpan…';
  try {
    const data = await api('/ai/insights?month=' + aiMonthValue());
    if (data.insight) {
      renderAi(data.insight);
      status.textContent = '';
    } else {
      status.textContent = '';
      $('#ai-result').innerHTML = `<div class="card empty"><div class="empty-ic">✦</div><p><strong>Belum ada analisis untuk bulan ini</strong></p><p class="muted">AI akan membaca ringkasan angka Anda lalu menuliskan pola pengeluaran, hal yang tidak biasa, dan saran yang bisa langsung dipraktikkan.</p><button class="btn primary" id="ai-empty-cta" style="max-width:280px;margin:0 auto">Minta analisis bulan ini</button></div>`;
      $('#ai-empty-cta').addEventListener('click', () => runAnalyze(false));
    }
  } catch (err) {
    status.textContent = err.message;
  }
}

async function runAnalyze(force) {
  const status = $('#ai-status');
  const btn = $('#btn-analyze');
  btn.disabled = true;
  status.textContent = 'Sedang menganalisis — model AI gratis bisa memakan waktu sampai setengah menit.';
  $('#ai-result').innerHTML = '<div class="card loading-card"><span class="spinner"></span> AI sedang membaca angka Anda…</div>';
  try {
    const data = await api('/ai/analyze', { method: 'POST', body: { month: aiMonthValue(), force: !!force } });
    renderAi(data);
    status.textContent = data.cached ? 'Menampilkan analisis yang tersimpan untuk bulan ini.' : '';
  } catch (err) {
    $('#ai-result').innerHTML = '';
    status.textContent = err.message;
  } finally {
    btn.disabled = false;
  }
}

function renderAi(data) {
  const ins = data.insight || {};
  const when = data.generated_at ? new Date(data.generated_at).toLocaleString('id-ID') : '';
  const listCard = (title, items, calmText, warn) => (items && items.length)
    ? `<div class="card ${warn ? 'anomali-warn' : ''}"><h3>${title}</h3><ul class="ai-list">${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>`
    : `<div class="card"><h3>${title}</h3><p class="muted">${calmText}</p></div>`;
  $('#ai-result').innerHTML = '<div class="ai-grid">' +
    (ins.ringkasan ? `<div class="card ai-dark span2"><div class="ab-tag">RINGKASAN AI</div><p class="ai-ringkasan">${esc(ins.ringkasan)}</p></div>` : '') +
    listCard('Pola pengeluaran', ins.pola, 'Belum ada pola yang menonjol pada bulan ini.', false) +
    listCard('Yang tidak biasa', ins.anomali, 'Tidak ada yang tidak biasa — pengeluaran Anda tergolong wajar bulan ini.', true) +
    listCard('Saran untuk Anda', ins.saran, 'Belum ada saran khusus untuk bulan ini.', false) +
    '</div>' +
    (when ? `<p class="muted" style="margin-top:.8rem">Dibuat ${esc(when)}${data.cached ? ' · menampilkan yang tersimpan' : ''}. Hanya angka agregat yang dikirim ke AI.</p>` : '');
  $('#btn-reanalyze').classList.remove('hidden');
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
  setAvatar($('#topbar-user'), user, true);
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
    ? 'Bergabung sejak ' + new Date(user.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
    : '';
  const del = $('#avatar-delete');
  if (del) del.classList.toggle('hidden', !user.avatar_url);
}

function initProfile() {
  if (!state.user) return;
  const form = $('#form-profile');
  form.name.value = state.user.name;
  form.email.value = state.user.email;
  formError(form, '');
  formSuccess(form, '');
}

$('#form-profile').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  formError(form, '');
  formSuccess(form, '');
  setBusy(form, true, 'Menyimpan…');
  try {
    const data = await api('/profile', {
      method: 'PUT',
      body: { name: form.name.value.trim(), email: form.email.value.trim() },
    });
    state.user = data.user;
    paintUser();
    formSuccess(form, 'Perubahan tersimpan.');
    toast('Profil diperbarui.');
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
  const errEl = $('#avatar-error');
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

$('#avatar-delete').addEventListener('click', async () => {
  if (!(await confirmDialog('Hapus foto profil?', 'Foto akan diganti kembali dengan inisial nama Anda.', 'Hapus'))) return;
  try {
    const data = await api('/profile/avatar', { method: 'DELETE' });
    state.user = data.user;
    paintUser();
    toast('Foto profil dihapus.');
  } catch (err) { toast(err.message); }
});

$('#profile-export').addEventListener('click', async () => {
  try { await downloadCsv(monthNow()); }
  catch (err) { toast(err.message); }
});

$('#btn-delete-account').addEventListener('click', () => {
  $('#del-account-box').classList.remove('hidden');
  $('#del-account-pw').focus();
});
$('#del-account-cancel').addEventListener('click', () => {
  $('#del-account-box').classList.add('hidden');
  $('#del-account-pw').value = '';
  $('#del-account-error').classList.add('hidden');
});
$('#del-account-confirm').addEventListener('click', async () => {
  const errEl = $('#del-account-error');
  errEl.classList.add('hidden');
  const pw = $('#del-account-pw').value;
  if (!pw) {
    errEl.textContent = 'Masukkan kata sandi Anda terlebih dahulu.';
    errEl.classList.remove('hidden');
    return;
  }
  try {
    await api('/profile', { method: 'DELETE', body: { password: pw } });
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
  const pfW = $('#pf-wallets');
  if (pfW) pfW.innerHTML = state.wallets.length ? state.wallets.map(w => `
    <div class="bill-row"><div><strong>${esc(w.name)}</strong><p class="muted small">${esc(walletTypeLabel(w.type))} · tercatat manual</p></div><strong>${fmtRp(w.balance)}</strong></div>`).join('')
    : '<p class="muted">Belum ada dompet.</p>';
  try {
    const sum = await api('/summary?month=' + monthNow());
    $('#pf-in').textContent = fmtRp(sum.total_masuk);
    $('#pf-out').textContent = fmtRp(sum.total_keluar);
  } catch { /* biarkan angka terakhir */ }
  try {
    const goals = await api('/goals');
    $('#pf-goals').textContent = String((goals || []).length);
  } catch { /* biarkan */ }
  const vb = $('#profile-verified');
  if (vb) vb.classList.toggle('hidden', !state.user?.email_verified_at);
}

$('#profile-edit-btn')?.addEventListener('click', () => {
  $('#form-profile')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
  const order = ['home', 'wallets', 'tx', 'report', 'profile'];
  let sx = 0, sy = 0;
  document.addEventListener('touchstart', (e) => {
    const t = e.changedTouches[0]; sx = t.clientX; sy = t.clientY;
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (window.innerWidth >= 1024) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) < 72 || Math.abs(dy) > 48) return;
    if (e.target.closest('.wallet-carousel, input, textarea, select, .sheet, .modal-overlay')) return;
    const cur = order.findIndex(v => !$('#view-' + v)?.classList.contains('hidden'));
    if (cur < 0) return;
    const nxt = dx < 0 ? cur + 1 : cur - 1;
    if (nxt < 0 || nxt >= order.length) return;
    showApp(order[nxt]);
  }, { passive: true });
})();

/* ================= Beranda: tagihan mendatang + verifikasi ================= */
async function loadHomeExtras() {
  const banner = $('#verify-banner');
  if (banner) banner.classList.toggle('hidden', !state.user || !!state.user.email_verified_at);
  try {
    const items = await api('/recurrings/upcoming');
    const card = $('#home-bills-card');
    if (!items.length) { card.classList.add('hidden'); return; }
    $('#home-bills').innerHTML = items.map(r => `
      <div class="bill-row">
        <div>
          <strong>${esc(r.note || 'Pola berulang')}</strong>
          <p class="muted small">${esc(r.wallet?.name || '')} · ${fmtDate(r.next_run)}</p>
        </div>
        <strong class="${r.type === 'income' ? 'in' : 'out'}">${r.type === 'income' ? '+' : '−'}${fmtRp(r.amount)}</strong>
      </div>`).join('');
    card.classList.remove('hidden');
  } catch { /* diamkan: kartu hanya pelengkap */ }
}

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
    state.goals = await api('/goals');
    renderGoals();
  } catch (err) { toast(err.message); }
}

function renderGoals() {
  const box = $('#goals-list');
  if (!state.goals.length) {
    box.innerHTML = '<div class="empty"><div class="empty-ic">◎</div><p><strong>Belum ada target tabungan</strong></p><p class="muted">Target membantu menyisihkan uang untuk satu tujuan. Buat target pertama Anda lewat formulir di bawah.</p></div>';
    return;
  }
  box.innerHTML = state.goals.map(g => `
    <div class="goal-item">
      <div class="goal-head">
        <strong>${esc(g.name)}</strong>
        <span class="muted small">${g.percent}%</span>
      </div>
      <div class="bar"><div style="width:${g.percent}%"></div></div>
      <p class="muted small">${fmtRp(g.saved)} terkumpul dari ${fmtRp(g.target_amount)}${g.deadline ? ' · tenggat ' + fmtDate(g.deadline) : ''}</p>
      <div class="row-btns">
        <button class="btn primary" data-goal-deposit="${g.id}" type="button">Setor</button>
        <button class="btn ghost" data-goal-edit="${g.id}" type="button">Ubah</button>
        <button class="btn ghost danger-text" data-goal-delete="${g.id}" type="button">Hapus</button>
      </div>
    </div>`).join('');
}

function selectDepositGoal(id) {
  state.depositGoalId = id;
  const g = state.goals.find(x => x.id === id);
  const card = $('#goal-deposit-card');
  if (!g) { card.classList.add('hidden'); return; }
  $('#goal-deposit-title').textContent = 'Setor: ' + g.name;
  $('#form-deposit [name="goal_id"]').value = id;
  const depDate = $('#form-deposit [name="date"]');
  if (!depDate.value) depDate.value = new Date().toISOString().slice(0, 10);
  $('#goal-deposits').innerHTML = (g.deposits || []).length
    ? '<h4>Riwayat setoran</h4>' + g.deposits.map(d => `
      <div class="bill-row">
        <div><strong>+${fmtRp(d.amount)}</strong><p class="muted small">${fmtDate(d.date)}${d.note ? ' · ' + esc(d.note) : ''}</p></div>
        <button class="link-btn danger-text" data-deposit-delete="${g.id}:${d.id}" type="button">Hapus</button>
      </div>`).join('')
    : '<p class="muted small">Belum ada setoran untuk target ini.</p>';
  card.classList.remove('hidden');
  card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

$('#goals-list')?.addEventListener('click', async (e) => {
  const dep = e.target.closest('[data-goal-deposit]');
  const ed = e.target.closest('[data-goal-edit]');
  const del = e.target.closest('[data-goal-delete]');
  if (dep) selectDepositGoal(Number(dep.dataset.goalDeposit));
  if (ed) {
    const g = state.goals.find(x => x.id === Number(ed.dataset.goalEdit));
    if (!g) return;
    const f = $('#form-goal');
    f.elements.id.value = g.id;
    f.elements.name.value = g.name;
    f.elements.target_amount.value = g.target_amount;
    f.elements.deadline.value = g.deadline ? String(g.deadline).slice(0, 10) : '';
    $('#goal-form-title').textContent = 'Ubah target';
    $('#goal-submit').textContent = 'Simpan perubahan';
    $('#goal-cancel-edit').classList.remove('hidden');
    f.scrollIntoView({ behavior: 'smooth' });
  }
  if (del) {
    const g = state.goals.find(x => x.id === Number(del.dataset.goalDelete));
    if (g && await confirmDialog('Hapus target?', `Target "${g.name}" beserta riwayat setorannya akan dihapus permanen.`)) {
      try {
        await api('/goals/' + g.id, { method: 'DELETE' });
        if (state.depositGoalId === g.id) $('#goal-deposit-card').classList.add('hidden');
        toast('Target dihapus.');
        loadGoals();
      } catch (err) { toast(err.message); }
    }
  }
});

$('#goal-deposits')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-deposit-delete]');
  if (!btn) return;
  const [gid, did] = btn.dataset.depositDelete.split(':');
  if (await confirmDialog('Hapus setoran?', 'Setoran ini akan dihapus dari riwayat target.')) {
    try {
      await api(`/goals/${gid}/deposits/${did}`, { method: 'DELETE' });
      await loadGoals();
      selectDepositGoal(Number(gid));
    } catch (err) { toast(err.message); }
  }
});

$('#goal-cancel-edit')?.addEventListener('click', () => {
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
  data.target_amount = Number(data.target_amount);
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
  data.amount = Number(data.amount);
  if (!data.date) delete data.date;
  if (!data.note) delete data.note;
  formError(form, '');
  setBusy(form, true);
  try {
    await api(`/goals/${gid}/deposits`, { method: 'POST', body: data });
    form.reset();
    toast('Setoran tercatat.');
    await loadGoals();
    selectDepositGoal(Number(gid));
  } catch (err) { formError(form, err.message); }
  setBusy(form, false);
});

/* ================= Transaksi berulang ================= */
state.recurrings = [];

function fillRecSelects(type) {
  const w = $('#rec-wallet');
  w.innerHTML = state.wallets.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('');
  const cats = state.categories.filter(c => c.type === type);
  $('#rec-category').innerHTML = '<option value="">— Tanpa kategori (otomatis: Lainnya) —</option>' +
    cats.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
}

async function loadRecurring() {
  fillRecSelects($('#rec-type').value);
  const next = $('#form-recurring [name="next_run"]');
  if (!next.value) next.value = new Date().toISOString().slice(0, 10);
  try {
    state.recurrings = await api('/recurrings');
    renderRecurring();
  } catch (err) { toast(err.message); }
}

function renderRecurring() {
  const box = $('#rec-list');
  if (!state.recurrings.length) {
    box.innerHTML = '<div class="empty"><div class="empty-ic">↻</div><p><strong>Belum ada transaksi berulang</strong></p><p class="muted">Pengeluaran rutin seperti kos atau langganan bisa tercatat sendiri tiap periode. Tambahkan pola pertama lewat formulir di bawah.</p></div>';
    return;
  }
  const freqLabel = (r) => r.frequency === 'weekly' ? 'Mingguan' : `Bulanan · tgl ${r.day_of_month ?? '—'}`;
  box.innerHTML = state.recurrings.map(r => `
    <div class="bill-row">
      <div>
        <strong>${esc(r.note || 'Pola berulang')}</strong>
        <p class="muted small">${esc(r.wallet?.name || '')} · ${freqLabel(r)} · berikutnya ${fmtDate(r.next_run)}${r.is_active ? '' : ' · <em>jeda</em>'}</p>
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
}

$('#rec-type')?.addEventListener('change', (e) => fillRecSelects(e.target.value));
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
    f.elements.amount.value = r.amount;
    f.elements.type.value = r.type;
    fillRecSelects(r.type);
    f.elements.wallet_id.value = r.wallet_id;
    f.elements.category_id.value = r.category_id || '';
    f.elements.frequency.value = r.frequency;
    f.elements.day_of_month.value = r.day_of_month || 1;
    f.elements.next_run.value = String(r.next_run).slice(0, 10);
    f.elements.remind_days_before.value = r.remind_days_before;
    $('#rec-dom-wrap').style.display = r.frequency === 'monthly' ? '' : 'none';
    $('#rec-form-title').textContent = 'Ubah pola';
    $('#rec-submit').textContent = 'Simpan perubahan';
    $('#rec-cancel-edit').classList.remove('hidden');
    f.scrollIntoView({ behavior: 'smooth' });
  }
  if (del) {
    const r = state.recurrings.find(x => x.id === Number(del.dataset.recDelete));
    if (r && await confirmDialog('Hapus pola berulang?', `Pola "${r.note || 'berulang'}" akan dihapus. Transaksi yang sudah terbuat tidak ikut terhapus.`)) {
      try {
        await api('/recurrings/' + r.id, { method: 'DELETE' });
        toast('Pola dihapus.');
        loadRecurring();
      } catch (err) { toast(err.message); }
    }
  }
});

$('#rec-cancel-edit')?.addEventListener('click', () => {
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
  data.amount = Number(data.amount);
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

/* ================= Laporan: PDF + split bill ================= */
async function downloadPdf(month) {
  const res = await fetch('/api/transactions/export-pdf?month=' + month, {
    headers: { 'Authorization': 'Bearer ' + state.token },
  });
  if (!res.ok) throw new Error('Ekspor PDF gagal.');
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'moneylog-' + month + '.pdf';
  a.click();
  URL.revokeObjectURL(a.href);
  toast('Berkas PDF diunduh.');
}
$('#report-export-pdf')?.addEventListener('click', async () => {
  try { await downloadPdf($('#report-month').value || monthNow()); }
  catch (err) { toast(err.message); }
});

$('#split-go')?.addEventListener('click', () => {
  const total = Number($('#split-total').value);
  const names = $('#split-people').value.split('\n').map(s => s.trim()).filter(Boolean);
  const box = $('#split-result');
  if (!total || total < 1) { box.innerHTML = '<p class="error">Isi total tagihan dulu.</p>'; return; }
  if (names.length < 2) { box.innerHTML = '<p class="error">Tulis minimal 2 nama (satu per baris).</p>'; return; }
  const base = Math.floor(total / names.length);
  let sisa = total - base * names.length;
  const rows = names.map(n => {
    const extra = sisa > 0 ? 1 : 0;
    if (sisa > 0) sisa--;
    return { n, v: base + extra };
  });
  box.innerHTML = '<h4>Hasil bagi rata</h4>' + rows.map(r => `
    <div class="bill-row"><span>${esc(r.n)}</span><strong>${fmtRp(r.v)}</strong></div>`).join('') +
    `<button class="btn ghost" type="button" id="split-copy">Salin hasil</button>`;
  $('#split-copy').addEventListener('click', async () => {
    const text = 'Split bill MoneyLog — total ' + fmtRp(total) + '\n' + rows.map(r => `${r.n}: ${fmtRp(r.v)}`).join('\n');
    try { await navigator.clipboard.writeText(text); toast('Hasil disalin — tinggal tempel ke chat.'); }
    catch { toast('Tidak bisa menyalin otomatis di browser ini.'); }
  });
});

/* ================= Profil: masukan + instal ================= */
$('#profile-feedback')?.addEventListener('click', () => {
  const f = $('#form-feedback');
  f.classList.remove('hidden');
  f.scrollIntoView({ behavior: 'smooth' });
});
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
