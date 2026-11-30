<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>@yield('title', 'Tabungly — Catat Keuangan Semudah Mengirim Pesan')</title>
<meta name="description" content="@yield('desc', 'Tabungly membantu mencatat uang masuk dan keluar semudah mengirim pesan. Multi-dompet, analisis AI, target tabungan, dan transaksi berulang. Gratis.')">
<meta name="theme-color" content="#261813">
<link rel="icon" href="/app/icons/icon-192.png?v=3">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600&family=Mulish:wght@600;700;800&display=swap" rel="stylesheet">
<style>
  :root { --bg:#faf3e8; --ink:#261813; --orange:#bf4800; --accent:#ff9f1c; --muted:#6d5a53; --line:#f1ddbe; --card:#fffbf5; --soft:#ffead1; --pale:#fbf2e3; }
  ::selection { background:rgba(255,159,28,.45); }
  a:focus-visible, button:focus-visible, input:focus-visible, textarea:focus-visible, summary:focus-visible { outline:2px solid var(--orange); outline-offset:2px; }
  header.site nav a:not(.btn):hover { text-decoration:underline; text-underline-offset:4px; }
  .btn { transition:background .15s ease, transform .1s ease; }
  .btn:hover { background:#000; }
  .btn.orange:hover { background:#a53f00; }
  .btn:active { transform:scale(.985); }
  * { box-sizing: border-box; }
  body { margin:0; font-family:"Instrument Sans",system-ui,sans-serif; background:var(--bg); color:var(--ink); line-height:1.65; }
  h1,h2,h3 { font-family:"Mulish",sans-serif; line-height:1.25; }
  a { color:var(--orange); }
  .wrap { max-width:1020px; margin:0 auto; padding:0 1.2rem; }
  header.site { display:flex; align-items:center; gap:.6rem; padding:1.1rem 0; }
  header.site img { width:38px; height:38px; }
  header.site .brand { font-family:"Mulish",sans-serif; font-weight:800; font-size:1.3rem; color:var(--ink); text-decoration:none; }
  header.site .brand span { color:var(--orange); }
  header.site nav { margin-left:auto; display:flex; gap:1.1rem; align-items:center; font-size:.95rem; }
  header.site nav a { color:var(--ink); text-decoration:none; font-weight:500; }
  .btn { display:inline-block; background:var(--ink); color:#fff !important; padding:.7rem 1.5rem; border-radius:12px; font-weight:600; text-decoration:none; border:none; cursor:pointer; font-size:1rem; }
  .btn.orange { background:var(--orange); }
  main { padding:1rem 0 3rem; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:16px; padding:1.4rem; }
  footer.site { border-top:1px solid var(--line); padding:1.6rem 0 2.4rem; color:var(--muted); font-size:.9rem; }
  footer.site nav { display:flex; gap:1.1rem; flex-wrap:wrap; margin-bottom:.5rem; }
  footer.site a { color:var(--ink); text-decoration:none; font-weight:500; }
  .prose h2 { margin-top:2rem; }
  .prose li { margin-bottom:.35rem; }
  details { background:var(--card); border:1px solid var(--line); border-radius:14px; padding:.9rem 1.1rem; margin-bottom:.7rem; }
  summary { font-weight:600; cursor:pointer; font-family:"Mulish",sans-serif; }
  input, textarea { width:100%; padding:.75rem 1rem; border:1.5px solid var(--line); border-radius:12px; font:inherit; background:#fff; margin-bottom:.7rem; }
  input:focus, textarea:focus { outline:2px solid rgba(191,72,0,.35); border-color:var(--orange); }
  .hp { display:none !important; }
  @media (max-width: 720px) {
    header.site nav { gap:.85rem; }
    header.site nav a.nav-sec { display:none; }
    header.site .btn { padding:.6rem 1rem; }
  }
</style>
</head>
<body>
<div class="wrap">
  <header class="site">
    <a href="/"><img src="/app/icons/logo.svg" alt="Logo Tabungly"></a>
    <a class="brand" href="/">Tabung<span>ly</span></a>
    <nav>
      <a class="nav-sec" href="/#fitur">Fitur</a>
      <a class="nav-sec" href="/#cara-kerja">Cara Kerja</a>
      <a class="nav-sec" href="/bantuan">Bantuan</a>
      <a href="/app/">Masuk</a>
      <a class="btn orange" href="/app/">Mulai Gratis</a>
    </nav>
  </header>

  <main>
    @yield('content')
  </main>

  <footer class="site">
    <nav>
      <a href="/">Beranda</a>
      <a href="/bantuan">Bantuan</a>
      <a href="/privasi">Kebijakan Privasi</a>
      <a href="/syarat">Syarat Layanan</a>
      <a href="/app/">Aplikasi</a>
    </nav>
    <div>Tabungly — Track. Plan. Grow. Dibuat di Indonesia.</div>
  </footer>
</div>
@stack('scripts')
</body>
</html>
