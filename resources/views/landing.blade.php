@extends('layouts.public')

@section('content')
<style>
  .hero { display:grid; grid-template-columns:1.05fr .95fr; gap:2.2rem; align-items:center; padding:2.8rem 0 2rem; }
  .hero h1 { font-size:2.7rem; margin:.2rem 0 .6rem; letter-spacing:-.01em; }
  .hero .sub { color:var(--muted); font-size:1.1rem; max-width:480px; margin:0 0 1.5rem; }
  .hero .free-note { color:var(--muted); font-size:.9rem; margin-top:.7rem; }
  .demo { max-width:480px; margin-top:1.6rem; text-align:left; }
  .demo .bubble { background:var(--soft); border-radius:16px; padding:.8rem 1.1rem; font-size:1.02rem; }
  .demo .result { display:flex; justify-content:space-between; margin-top:.6rem; font-weight:600; }
  .demo .result .neg { color:#ba1a1a; }
  @media (max-width:760px) { .hero { grid-template-columns:1fr; text-align:center; } .hero .sub { margin-left:auto; margin-right:auto; } .demo { margin-left:auto; margin-right:auto; } }

  /* Tiruan aplikasi web: kartu kaca dompet, sisa bulan, hasil parse */
  .phone { width:320px; max-width:100%; margin:0 auto; background:var(--card); border:1px solid var(--line); border-radius:24px; padding:18px; box-shadow:0 24px 50px rgba(38,24,19,.13); }
  .phone .notch { display:flex; justify-content:space-between; align-items:center; font-weight:700; font-size:.92rem; margin-bottom:12px; }
  .phone .notch .aman { background:#dcfce7; color:#166534; font-size:.68rem; font-weight:700; padding:.18rem .6rem; border-radius:99px; }
  .appmock-sisa { display:flex; justify-content:space-between; align-items:baseline; padding:12px 2px 2px; font-size:.85rem; }
  .appmock-sisa strong { font-family:"Mulish"; font-size:1.05rem; }
  .mini-card { border-radius:20px; padding:14px 16px; color:#fff; background:
    radial-gradient(300px 140px at 85% -20%, rgba(255,159,28,.55), transparent 60%),
    radial-gradient(260px 160px at -10% 115%, rgba(255,107,0,.5), transparent 60%),
    linear-gradient(150deg, #2b2b2b, #1f1f1f 55%, #141414);
    box-shadow:inset 0 1px 0 rgba(255,255,255,.18); }
  .mini-card .mc-top { display:flex; justify-content:space-between; font-size:.78rem; font-weight:600; }
  .mini-card .mc-tag { color:var(--accent); font-size:.6rem; letter-spacing:.12em; font-weight:700; }
  .mini-card .mc-bal { font-family:"Mulish"; font-size:1.35rem; font-weight:800; margin-top:16px; }
  .mini-card .mc-sub { color:rgba(255,255,255,.7); font-size:.72rem; }
  .mini-qa { display:flex; justify-content:space-between; padding:14px 4px 4px; }
  .mini-qa div { text-align:center; font-size:.6rem; color:var(--muted); }
  .mini-qa i { display:block; width:38px; height:38px; margin:0 auto 4px; border-radius:50%; background:#fff; border:1px solid var(--line); box-shadow:0 4px 10px rgba(31,31,31,.07); font-style:normal; font-size:1rem; line-height:38px; color:var(--ink); }
  .mini-tx { display:flex; justify-content:space-between; align-items:center; padding:9px 2px; border-top:1px solid var(--line); font-size:.8rem; }
  .mini-tx small { display:block; color:var(--muted); font-size:.68rem; }
  .mini-tx .neg { color:#ba1a1a; font-weight:600; }
  .mini-tx .pos { color:#166534; font-weight:600; }

  .trust { display:flex; flex-wrap:wrap; gap:.5rem 1.6rem; justify-content:center; padding:1rem 0 0; color:var(--muted); font-size:.92rem; font-weight:500; }
  .trust strong { color:var(--ink); }

  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(230px,1fr)); gap:1rem; margin:2.8rem 0; }
  .grid .card h3 { margin:.2rem 0 .35rem; font-size:1.05rem; }
  .grid .card p { color:var(--muted); margin:0; font-size:.94rem; }
  .grid .ic { width:44px; height:44px; border-radius:12px; background:var(--soft); display:flex; align-items:center; justify-content:center; margin-bottom:.5rem; }
  .sec-head { text-align:center; max-width:620px; margin:2.6rem auto 0; }
  .sec-head p { color:var(--muted); margin:.2rem 0 0; }
  .grid .ic svg { width:24px; height:24px; color:var(--ink); }

  .band { background:var(--soft); border-radius:24px; padding:1.8rem 1.4rem 1rem; margin:0 0 2.8rem; }
  .band h2 { margin-top:0; }
  .steps { display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); gap:1rem; margin:0 0 1rem; text-align:center; }
  .steps .n { width:40px; height:40px; margin:0 auto .5rem; border-radius:50%; background:var(--orange); color:#fff; font-family:"Mulish"; font-weight:800; display:flex; align-items:center; justify-content:center; }
  .steps span { color:var(--muted); font-size:.92rem; }

  .free-panel { background:linear-gradient(150deg,#2b2b2b,#141414); color:#fff6ea; border-radius:24px; padding:2.2rem 2rem; margin:0 0 2.8rem; }
  .free-panel h2 { color:#fff; margin:.2rem 0 .4rem; font-size:1.7rem; }
  .free-panel .fp-sub { color:rgba(255,255,255,.7); margin:0 0 1.3rem; max-width:560px; }
  .free-list { display:grid; grid-template-columns:repeat(auto-fit,minmax(230px,1fr)); gap:.55rem 1.6rem; margin:0 0 1.6rem; padding:0; list-style:none; }
  .free-list li { display:flex; gap:.55rem; align-items:baseline; font-size:.97rem; }
  .free-list .ck { color:var(--accent); font-weight:700; }
  .btn.light { background:#fff; color:var(--ink) !important; }
  .btn.light:hover { background:var(--soft); }

  .cta { text-align:center; padding:2rem 1rem; }
  .feedback { max-width:520px; margin:0 auto; }
  .ok { color:#166534; font-weight:600; }
</style>

<section class="hero">
  <div>
    <img src="/app/icons/logo.svg" alt="Logo MoneyLog" width="72" height="72">
    <h1>Catat uang semudah kirim chat</h1>
    <p class="sub">Cukup ketik pengeluaranmu seperti pesan singkat — misalnya “nasi padang 25rb”. MoneyLog otomatis mengenali nominal, kategori, dan dompetnya tanpa ribet mengisi banyak kolom.</p>
    <a class="btn orange" href="/app/">Mulai Mencatat — Gratis</a>
    <p class="free-note">Tanpa kartu kredit. Tanpa iklan. Semua fitur terbuka.</p>
    <div class="demo card">
      <div class="bubble">“nasi padang 25rb”</div>
      <div class="result"><span>Makan &amp; Minum · Tunai</span><span class="neg">−Rp25.000</span></div>
    </div>
  </div>
  <div class="phone" aria-hidden="true">
    <div class="notch"><span>Selamat siang, Aan</span><span class="aman">Aman</span></div>
    <div class="mini-card">
      <div class="mc-top"><span>Bank · Tabungan</span><span class="mc-tag">DOMPET</span></div>
      <div class="mc-bal">Rp3.250.000</div>
      <div class="mc-sub">Saldo tercatat · diperbarui manual</div>
    </div>
    <div class="appmock-sisa"><span>Sisa bulan ini</span><strong>Rp1.280.000</strong></div>
    <div class="mini-tx"><div>Nasi padang<small>Makan &amp; Minum · Tunai</small></div><span class="neg">−Rp25.000</span></div>
    <div class="mini-tx"><div>Gajian<small>Gaji · Bank</small></div><span class="pos">+Rp3.000.000</span></div>
    <div class="mini-tx"><div>Ojol ke kampus<small>Transportasi · E-Wallet</small></div><span class="neg">−Rp12.000</span></div>
  </div>
</section>

<div class="trust">
  <span><strong>Tanpa kartu kredit</strong></span>
  <span><strong>100% gratis</strong> — semua fitur</span>
  <span><strong>Tanpa koneksi bank</strong> — data Anda privat</span>
  <span><strong>Bisa dipasang di HP</strong> seperti aplikasi</span>
</div>

<div class="sec-head" id="fitur">
  <h2>Semua alat pencatatan dalam satu tempat</h2>
  <p>Dirancang ringan untuk dipakai setiap hari, dari catatan kopi pagi hingga laporan akhir bulan.</p>
</div>

<section class="grid">
  <div class="card"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></div><h3>Catat cepat</h3><p>Ketik teks bebas atau tekan Ctrl K dari halaman mana pun untuk langsung mencatat — nominal, kategori, dan dompet terisi otomatis.</p></div>
  <div class="card"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M8 17v-5"/><path d="M13 17V8"/><path d="M18 17v-8"/></svg></div><h3>Laporan</h3><p>Grafik arus kas bulanan, rincian per kategori, dan perbandingan langsung dengan bulan lalu.</p></div>
  <div class="card"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4Z"/></svg></div><h3>Multi-dompet</h3><p>Tunai, e-wallet, dan bank terpisah rapi. Saldo selalu dihitung dari riwayat, tidak pernah mengarang.</p></div>
  <div class="card"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M8 17v-5"/><path d="M13 17V8"/><path d="M18 17v-8"/></svg></div><h3>Analisis AI</h3><p>Pola pengeluaran bulanan Anda dibacakan AI — hanya dari angka agregat, bukan catatan mentah Anda.</p></div>
  <div class="card"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg></div><h3>Transaksi berulang</h3><p>Kos, langganan, dan gaji tercatat sendiri tiap periode, lengkap dengan pengingat sebelum jatuh tempo.</p></div>
  <div class="card"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg></div><h3>Target tabungan</h3><p>Tentukan tujuan, setor sedikit demi sedikit, dan lihat kemajuannya sampai tercapai.</p></div>
  <div class="card"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></div><h3>Split bill</h3><p>Bagi tagihan patungan rata ke semua nama dalam sekali hitung, lalu salin hasilnya ke chat.</p></div>
  <div class="card"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/></svg></div><h3>Ekspor CSV &amp; PDF</h3><p>Unduh laporan bulanan untuk dibuka di Excel atau disimpan sebagai arsip PDF yang rapi.</p></div>
  <div class="card"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></div><h3>Privat &amp; aman</h3><p>Tidak terhubung ke rekening bank Anda, tanpa iklan, dan akun bisa dihapus permanen kapan saja.</p></div>
</section>

<section class="band" id="cara-kerja">
  <h2 style="text-align:center">Cara kerjanya</h2>
  <div class="steps">
    <div><div class="n">1</div><strong>Daftar gratis</strong><br><span>Cukup nama, email, dan kata sandi.</span></div>
    <div><div class="n">2</div><strong>Ketik pengeluaran</strong><br><span>Seperti mengirim chat, di mana saja.</span></div>
    <div><div class="n">3</div><strong>Lihat gambaran besar</strong><br><span>Laporan, perbandingan bulan, dan saran AI.</span></div>
    <div><div class="n">4</div><strong>Tumbuhkan tabungan</strong><br><span>Pasang target dan pantau kemajuannya.</span></div>
  </div>
</section>

<section class="free-panel">
  <h2>Semua fitur. Gratis. Selamanya.</h2>
  <p class="fp-sub">Tidak ada paket berbayar, tidak ada fitur yang dikunci. Yang Anda lihat adalah semua yang Anda dapatkan — untuk semua pengguna.</p>
  <ul class="free-list">
    <li><span class="ck">✓</span> Catat cepat gaya chat</li>
    <li><span class="ck">✓</span> Dompet tanpa batas</li>
    <li><span class="ck">✓</span> Analisis AI bulanan</li>
    <li><span class="ck">✓</span> Transaksi berulang &amp; pengingat</li>
    <li><span class="ck">✓</span> Target tabungan</li>
    <li><span class="ck">✓</span> Split bill patungan</li>
    <li><span class="ck">✓</span> Ekspor CSV &amp; PDF</li>
    <li><span class="ck">✓</span> Laporan &amp; perbandingan bulan</li>
  </ul>
  <a class="btn light" href="/app/">Buat akun gratis</a>
</section>

<section class="cta card">
  <h2>Siap menata uang Anda?</h2>
  <p style="color:var(--muted)">Gratis, tanpa iklan, dan bisa dipasang di HP seperti aplikasi biasa.</p>
  <a class="btn orange" href="/app/">Buka MoneyLog</a>
</section>

<section style="margin-top:2.6rem">
  <h2 style="text-align:center">Kirim masukan</h2>
  <form class="feedback" id="fb-form">
    <input type="email" name="email" placeholder="Email Anda (opsional)">
    <input type="text" name="website" class="hp" tabindex="-1" autocomplete="off">
    <textarea name="message" rows="4" required placeholder="Saran, laporan bug, atau permintaan fitur..."></textarea>
    <button class="btn" type="submit">Kirim Masukan</button>
    <p class="ok" id="fb-ok" hidden>Terima kasih! Masukan Anda sudah kami terima.</p>
  </form>
</section>
@endsection

@push('scripts')
<script>
document.getElementById('fb-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(e.target).entries());
  const res = await fetch('/api/feedback-public', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify(body),
  });
  if (res.ok) { e.target.reset(); document.getElementById('fb-ok').hidden = false; }
});
</script>
@endpush
