@extends('layouts.public')

@section('content')
<style>
  .hero { text-align:center; padding:3.4rem 0 2rem; }
  .hero img { width:96px; height:96px; }
  .hero h1 { font-size:2.6rem; margin:.8rem 0 .4rem; letter-spacing:-.01em; }
  .hero p { color:var(--muted); max-width:560px; margin:0 auto 1.4rem; font-size:1.08rem; }
  .demo { max-width:520px; margin:1.8rem auto 0; text-align:left; }
  .demo .bubble { background:#ffedd6; border-radius:16px; padding:.8rem 1.1rem; font-size:1.02rem; }
  .demo .result { display:flex; justify-content:space-between; margin-top:.6rem; font-weight:600; }
  .demo .result .neg { color:#b3261e; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(230px,1fr)); gap:1rem; margin:2.8rem 0; }
  .grid .card h3 { margin:.2rem 0 .35rem; font-size:1.05rem; }
  .grid .card p { color:var(--muted); margin:0; font-size:.94rem; }
  .grid .ic { width:44px; height:44px; border-radius:12px; background:#ffedd6; display:flex; align-items:center; justify-content:center; margin-bottom:.5rem; }
  .grid .ic svg { width:24px; height:24px; color:var(--ink); }
  .band { background:#ffedd6; border-radius:24px; padding:1.8rem 1.4rem 1rem; margin:0 0 2.8rem; }
  .band h2 { margin-top:0; }
  .steps { display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:1rem; margin:0 0 1rem; text-align:center; }
  .steps .n { width:40px; height:40px; margin:0 auto .5rem; border-radius:50%; background:var(--orange); color:#fff; font-family:"Poppins"; font-weight:700; display:flex; align-items:center; justify-content:center; }
  .cta { text-align:center; padding:2rem 1rem; }
  .feedback { max-width:520px; margin:0 auto; }
  .ok { color:#2f7d4f; font-weight:600; }
</style>

<section class="hero">
  <img src="/app/icons/logo.svg" alt="Logo MoneyLog">
  <h1>Uang tercatat,<br> pikiran tenang.</h1>
  <p>MoneyLog mencatat uang masuk dan keluar semudah mengirim pesan. Ketik saja — biar aplikasi yang mengurus sisanya.</p>
  <a class="btn orange" href="/app/">Mulai Mencatat — Gratis</a>
  <div class="demo card">
    <div class="bubble">“nasi padang 25rb”</div>
    <div class="result"><span>Makan &amp; Minum · Tunai</span><span class="neg">−Rp25.000</span></div>
  </div>
</section>

<section class="grid">
  <div class="card"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg></div><h3>Catat cepat</h3><p>Ketik “ojol 12rb” atau “gajian 3jt” — nominal, kategori, dan dompet terisi otomatis dalam hitungan detik.</p></div>
  <div class="card"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4Z"/></svg></div><h3>Multi-dompet</h3><p>Tunai, e-wallet, dan bank terpisah rapi. Saldo selalu dihitung dari riwayat, tidak pernah mengarang.</p></div>
  <div class="card"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M8 17v-5"/><path d="M13 17V8"/><path d="M18 17v-8"/></svg></div><h3>Analisis AI</h3><p>Pola pengeluaran bulanan Anda dibacakan AI — hanya dari angka agregat, bukan catatan mentah Anda.</p></div>
  <div class="card"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg></div><h3>Transaksi berulang</h3><p>Kos, langganan, dan gaji tercatat sendiri tiap periode, lengkap dengan pengingat sebelum jatuh tempo.</p></div>
  <div class="card"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg></div><h3>Target tabungan</h3><p>Tentukan tujuan, setor sedikit demi sedikit, dan lihat kemajuannya sampai tercapai.</p></div>
  <div class="card"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></div><h3>Privat &amp; aman</h3><p>Tidak terhubung ke rekening bank Anda, tanpa iklan, dan akun bisa dihapus permanen kapan saja.</p></div>
</section>

<section class="band">
<h2 style="text-align:center">Cara kerjanya</h2>
<div class="steps">
  <div><div class="n">1</div><strong>Daftar gratis</strong><br><span style="color:var(--muted)">Cukup nama, email, dan kata sandi.</span></div>
  <div><div class="n">2</div><strong>Ketik pengeluaran</strong><br><span style="color:var(--muted)">Seperti mengirim chat, di mana saja.</span></div>
  <div><div class="n">3</div><strong>Lihat gambaran besar</strong><br><span style="color:var(--muted)">Laporan, perbandingan bulan, dan saran AI.</span></div>
</div>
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
