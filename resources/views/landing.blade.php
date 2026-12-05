<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Tabungly — Catat Keuangan Semudah Mengirim Pesan</title>
<meta name="description" content="Tabungly membantu mencatat uang masuk dan keluar semudah mengirim pesan. Multi-dompet, analisis AI, target tabungan, dan transaksi berulang. Gratis.">
<meta name="theme-color" content="#0F5D4E">
<link rel="icon" href="/app/icons/icon-192.png?v=4">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=Mulish:wght@600;700;800&family=Source+Code+Pro:wght@500&display=swap" rel="stylesheet">
<link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200" rel="stylesheet">
<link rel="stylesheet" href="/landing-tw.css">
<style>
  *, *::before, *::after { box-sizing: border-box; }
    /* Fluid (1 Des 2026): gumpalan ambient dekoratif tidak boleh melebarkan
       halaman; tanpa ini header landing terdorong keluar layar di HP. */
    html, body { overflow-x: clip; }
  html { scroll-behavior: smooth; }
  body { margin: 0; background: #FAFAF8; }
  .material-symbols-outlined { font-variation-settings: 'FILL' 0, 'wght' 400, 'GRAD' 0, 'opsz' 24; vertical-align: middle; }
  h1, h2, h3, h4, p, ul, ol, figure { margin: 0; }
  button { cursor: pointer; font: inherit; }
  input, textarea { font: inherit; }
  ::selection { background: rgba(52,168,83,.45); }
  a { text-decoration: none; }
  /* Kaca cair landing (30 Nov 2026): latar diperkaya agar kartu terpisah jelas, setiap fitur
     satu kartu sendiri, dua kartu penutup dibuat sama ukuran */
  body { background: linear-gradient(160deg, #F2F8F4 0%, #E3F1E7 55%, #D7EBDD 100%); background-attachment: fixed; }
  [class*="bg-card/75"][class*="rounded-lg"] {
    background-color: rgba(255, 255, 255, .58);
    backdrop-filter: blur(22px) saturate(200%);
    -webkit-backdrop-filter: blur(22px) saturate(200%);
    border-color: rgba(255, 255, 255, .9);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, .95), inset 0 -1px 0 rgba(15, 93, 78, .05), 0 20px 38px -16px rgba(15, 93, 78, .30);
  }
  header[class*="bg-card/75"] { background-color: rgba(255, 255, 255, .62); }
  [class*="lg:grid-cols-4"] { gap: 26px; }
  [class*="lg:grid-cols-4"] > * { height: auto !important; }
  #masukan { align-items: stretch; }
  #masukan > div { height: auto !important; }
  [class*="blur-3xl"] { animation: landDrift 28s ease-in-out infinite alternate; }
  @keyframes landDrift { from { transform: translate(0, 0) scale(1); } to { transform: translate(50px, 26px) scale(1.12); } }
  @media (prefers-reduced-motion: reduce) { [class*="blur-3xl"] { animation: none; } }
  /* Navbar pil melayang transparan (5 Des 2026, gaya referensi Terra) */
  .nav-float { position: sticky; top: 12px; z-index: 30; padding: 10px 16px 0; }
  .nav-pill {
    max-width: 72rem; margin: 0 auto; display: flex; align-items: center; justify-content: space-between; gap: 24px;
    padding: 9px 10px 9px 18px; border-radius: 999px;
    background: linear-gradient(180deg, rgba(255, 255, 255, .72), rgba(255, 255, 255, .22) 50%, rgba(214, 246, 229, .3));
    -webkit-backdrop-filter: blur(20px) saturate(170%); backdrop-filter: blur(20px) saturate(170%);
    border: 1px solid rgba(255, 255, 255, .92);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 1), inset 0 -14px 24px rgba(255, 255, 255, .5), inset 0 0 0 1px rgba(255, 255, 255, .22),
      0 22px 42px -14px rgba(15, 93, 78, .42), 0 8px 22px rgba(52, 168, 83, .18);
  }
  /* Tombol kaca tebal 3D (referensi Glass Button Sir, warna merek Tabungly) */
  .glass-cta {
    background: linear-gradient(180deg, rgba(255, 255, 255, .66), rgba(255, 255, 255, .14) 42%, rgba(178, 240, 208, .18) 76%, rgba(255, 255, 255, .42)) !important;
    color: #0B2E27 !important;
    border: 1px solid rgba(255, 255, 255, .95);
    -webkit-backdrop-filter: blur(6px) saturate(150%); backdrop-filter: blur(6px) saturate(150%);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 1), inset 0 -14px 20px rgba(255, 255, 255, .5), inset 0 0 0 1px rgba(255, 255, 255, .3),
      0 14px 28px -8px rgba(15, 93, 78, .55), 0 4px 12px rgba(52, 168, 83, .3) !important;
    transition: transform .18s ease, box-shadow .18s ease;
  }
  .glass-cta:hover { transform: translateY(-1px); opacity: 1 !important; }
  .glass-cta:active { transform: translateY(1px) scale(.99); }
  section[id] { scroll-margin-top: 96px; }
  .nav-links { display: none; }
  @media (min-width: 768px) { .nav-links { display: flex; } }
  @media (max-width: 520px) { .nav-login { display: none; } .nav-pill { gap: 12px; padding-left: 14px; } }
  /* Footer tipografi gelap (5 Des 2026, referensi Nexora) */
  .tf-wrap { padding: 10px 16px 30px; }
  .tf-panel {
    position: relative; overflow: hidden; max-width: 72rem; margin: 0 auto;
    border-radius: 28px; padding: clamp(28px, 5vw, 54px);
    background:
      radial-gradient(560px 300px at 88% -10%, rgba(52, 168, 83, .38), rgba(52, 168, 83, 0) 62%),
      linear-gradient(125deg, #07170F 0%, #0D2620 58%, #0E2E21 100%);
    box-shadow: 0 30px 60px -24px rgba(7, 23, 15, .55), inset 0 1px 0 rgba(182, 242, 215, .14);
    color: #F2F8F4;
  }
  .tf-mark {
    position: absolute; right: -70px; bottom: -96px; width: 430px; max-width: 70%;
    opacity: .07; pointer-events: none; transform: rotate(-6deg);
  }
  .tf-top { position: relative; display: flex; align-items: flex-start; justify-content: space-between; gap: 28px; flex-wrap: wrap; }
  .tf-word {
    font-family: 'Mulish', sans-serif; font-weight: 800; letter-spacing: -.03em;
    font-size: clamp(4.2rem, 12vw, 9.5rem); line-height: .95; color: #FFFFFF;
  }
  .tf-ly { color: #4CC38A; }
  .tf-word-leaf { width: .16em; height: auto; vertical-align: super; margin-left: .06em; }
  .tf-side { display: flex; align-items: flex-start; gap: 18px; padding-top: clamp(6px, 1.6vw, 22px); }
  .tf-tag { max-width: 210px; font-size: .95rem; line-height: 1.55; color: rgba(242, 248, 244, .82); }
  .tf-arrow {
    flex: none; width: 52px; height: 52px; border-radius: 999px;
    border: 1px solid rgba(242, 248, 244, .45); color: #F2F8F4;
    display: inline-flex; align-items: center; justify-content: center;
    transition: background .2s, border-color .2s, transform .2s;
  }
  .tf-arrow:hover { background: rgba(182, 242, 215, .14); border-color: rgba(182, 242, 215, .7); transform: translateY(-2px); }
  .tf-links {
    position: relative; display: flex; flex-direction: column; gap: 10px;
    margin-top: clamp(26px, 4vw, 44px); padding-top: clamp(22px, 3.4vw, 34px);
    border-top: 1px solid rgba(242, 248, 244, .16);
  }
  .tf-links a { color: rgba(242, 248, 244, .88); font-weight: 600; font-size: .98rem; width: fit-content; transition: color .2s; }
  .tf-links a:hover { color: #4CC38A; }
  .tf-bottom {
    position: relative; display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap;
    margin-top: clamp(24px, 3.6vw, 38px); padding-top: 20px;
    border-top: 1px solid rgba(242, 248, 244, .16);
  }
  .tf-bottom p { font-size: .82rem; color: rgba(242, 248, 244, .55); }
  .tf-socials { display: flex; align-items: center; gap: 18px; }
  .tf-soc { color: rgba(242, 248, 244, .85); display: inline-flex; transition: color .2s, transform .2s; }
  .tf-soc:hover { color: #4CC38A; transform: translateY(-2px); }

</style>
</head>
<body class="bg-surface text-on-surface font-body">

  <div class="fixed inset-0 -z-10 pointer-events-none overflow-hidden" aria-hidden="true"><div class="absolute -top-32 -left-24 w-96 h-96 rounded-full bg-primary-soft/75 blur-3xl"></div><div class="absolute top-1/3 -right-24 w-96 h-96 rounded-full bg-accent/25 blur-3xl"></div><div class="absolute -bottom-32 left-1/3 w-96 h-96 rounded-full bg-primary/15 blur-3xl"></div></div>

  <!-- Navbar pil melayang transparan -->
  <header class="nav-float">
    <div class="nav-pill">
      <a href="/" class="flex items-center gap-2.5 shrink-0">
        <img src="/app/icons/logo.svg" alt="" class="w-9 h-9 shrink-0">
        <span class="font-headline text-headline-md tracking-tight">
          <span class="text-on-surface">Tabung</span><span class="text-primary" data-brand="1">ly</span>
        </span>
      </a>

      <nav aria-label="Navigasi Landing" class="nav-links items-center gap-7">
        <a href="#fitur" class="font-label text-label-lg text-on-surface-muted hover:text-on-surface whitespace-nowrap">Fitur</a>
        <a href="#cara-kerja" class="font-label text-label-lg text-on-surface-muted hover:text-on-surface whitespace-nowrap">Cara Kerja</a>
        <a href="#masukan" class="font-label text-label-lg text-on-surface-muted hover:text-on-surface whitespace-nowrap">Bantuan</a>
      </nav>

      <div class="flex items-center gap-4 shrink-0">
        <a href="/app" class="nav-login font-label text-label-lg text-on-surface-muted hover:text-on-surface whitespace-nowrap">
          <span>Masuk</span>
        </a>
        <a href="/app" class="inline-flex items-center gap-2 px-5 py-2.5 glass-cta rounded-full bg-primary text-on-primary shadow-sm shadow-primary/20 font-label text-label-lg hover:opacity-90 whitespace-nowrap">
          <span>Mulai Gratis</span>
          <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span>
        </a>
      </div>
    </div>
  </header>

  <main>

    <!-- Hero Two Columns -->
    <section aria-label="Pengenalan Tabungly" class="max-w-6xl mx-auto px-6 py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
      <div class="lg:col-span-7 flex flex-col gap-6">
        <h1 class="font-headline text-display-lg text-on-surface text-balance">
          Catat uang semudah kirim chat
        </h1>
        <p class="font-body text-body-md text-on-surface-muted max-w-prose text-pretty">
          Cukup ketik pengeluaranmu seperti pesan singkat—misalnya “nasi padang 25rb”. Tabungly otomatis mengenali nominal, kategori, dan dompetnya tanpa ribet mengisi banyak kolom.
        </p>

        <div class="flex flex-wrap items-center gap-4 pt-1">
          <a href="/app" class="inline-flex items-center gap-2 px-6 py-3.5 glass-cta rounded-full bg-primary text-on-primary shadow-sm shadow-primary/20 font-label text-label-lg hover:opacity-90 whitespace-nowrap">
            <span>Mulai Mencatat — Gratis</span>
            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span>
          </a>
          <span class="font-body text-body-sm text-on-surface-muted whitespace-nowrap">Tanpa kartu kredit</span>
        </div>

        <!-- Trust Row -->
        <div class="pt-4 border-t border-border flex flex-wrap items-center gap-x-6 gap-y-2">
          <div class="flex items-center gap-2">
            <span class="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">verified</span>
            <span class="font-label text-label-sm text-on-surface">100% gratis</span>
          </div>
          <div class="flex items-center gap-2">
            <span class="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">lock</span>
            <span class="font-label text-label-sm text-on-surface">Tanpa koneksi bank</span>
          </div>
          <div class="flex items-center gap-2">
            <span class="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">smartphone</span>
            <span class="font-label text-label-sm text-on-surface">Bisa dipasang di HP</span>
          </div>
        </div>
      </div>

      <!-- Right Side: Phone Mockup with Glass Wallet Card -->
      <div class="lg:col-span-5 flex justify-center">
        <div class="w-full max-w-xs rounded-xl bg-on-surface p-3 border border-border">
          <div class="rounded-lg bg-surface p-4 flex flex-col gap-4">
            <!-- Phone Top -->
            <div class="flex items-center justify-between">
              <span class="font-headline text-title-md text-on-surface">Selamat siang, Aan</span>
              <span class="px-2.5 py-0.5 rounded-full bg-success-soft text-success font-label text-label-sm">Aman</span>
            </div>

            <!-- Glass Wallet Card -->
            <div class="backdrop-blur-md bg-on-surface text-card rounded-lg p-4 flex flex-col gap-3 border border-border/20">
              <div class="flex items-center justify-between">
                <span class="font-label text-label-sm text-primary-soft">BCA · Tabungan</span>
                <span class="material-symbols-outlined text-[18px] text-accent" aria-hidden="true">account_balance_wallet</span>
              </div>
              <p class="font-headline text-headline-lg text-card tabular-nums">Rp3.250.000</p>
              <div class="flex items-center justify-between text-primary-soft">
                <span class="font-body text-body-sm tabular-nums">Sisa bulan ini</span>
                <span class="font-label text-label-sm text-accent tabular-nums">Rp1.280.000</span>
              </div>
            </div>

            <!-- Quick Chat Input Preview -->
            <div class="bg-card border border-border rounded-md p-3 flex flex-col gap-2">
              <div class="flex items-center justify-between gap-2 bg-surface-soft border border-border rounded px-2.5 py-2">
                <span class="font-body text-body-sm text-on-surface">nasi padang 25rb</span>
                <span class="w-7 h-7 rounded bg-primary text-on-primary flex items-center justify-center shrink-0">
                  <span class="material-symbols-outlined text-[16px]" aria-hidden="true">send</span>
                </span>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <span class="px-2 py-0.5 rounded-full bg-error-soft text-error font-label text-label-sm">Keluar</span>
                <span class="px-2 py-0.5 rounded-full bg-primary-soft text-on-primary-soft font-label text-label-sm tabular-nums">Rp25.000</span>
                <span class="px-2 py-0.5 rounded-full bg-surface-soft border border-border text-on-surface font-label text-label-sm">Makan</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- 8 Feature Cards -->
    <section id="fitur" aria-label="Fitur Utama Tabungly" class="max-w-6xl mx-auto px-6 py-12 flex flex-col gap-8">
      <div class="flex flex-col gap-2 max-w-xl">
        <h2 class="font-headline text-headline-lg text-on-surface">Semua alat pencatatan dalam satu tempat</h2>
        <p class="font-body text-body-md text-on-surface-muted text-balance">Dirancang ringan untuk dipakai setiap hari, dari catatan kopi pagi hingga laporan akhir bulan.</p>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gap-grid items-stretch">
        <article class="bg-card/75 backdrop-blur-xl backdrop-saturate-150 border border-border rounded-lg shadow-lg shadow-primary/10 ring-1 ring-inset ring-card/80 p-5 flex flex-col gap-3 h-full">
          <div class="w-10 h-10 rounded-md bg-primary-soft text-primary flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[20px]" aria-hidden="true">bolt</span>
          </div>
          <h3 class="font-title text-title-md text-on-surface">Catat Cepat</h3>
          <p class="font-body text-body-sm text-on-surface-muted text-pretty">Ketik teks bebas atau tekan Ctrl K dari halaman mana pun untuk langsung mencatat.</p>
        </article>

        <article class="bg-card/75 backdrop-blur-xl backdrop-saturate-150 border border-border rounded-lg shadow-lg shadow-primary/10 ring-1 ring-inset ring-card/80 p-5 flex flex-col gap-3 h-full">
          <div class="w-10 h-10 rounded-md bg-primary-soft text-primary flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[20px]" aria-hidden="true">account_balance_wallet</span>
          </div>
          <h3 class="font-title text-title-md text-on-surface">Multi-dompet</h3>
          <p class="font-body text-body-sm text-on-surface-muted text-pretty">Pisahkan saldo Tunai, e-wallet, dan rekening bank dengan mutasi yang selalu rapi.</p>
        </article>

        <article class="bg-card/75 backdrop-blur-xl backdrop-saturate-150 border border-border rounded-lg shadow-lg shadow-primary/10 ring-1 ring-inset ring-card/80 p-5 flex flex-col gap-3 h-full">
          <div class="w-10 h-10 rounded-md bg-primary-soft text-primary flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[20px]" aria-hidden="true">bar_chart</span>
          </div>
          <h3 class="font-title text-title-md text-on-surface">Laporan</h3>
          <p class="font-body text-body-sm text-on-surface-muted text-pretty">Grafik arus kas bulanan, rincian kategori, dan perbandingan langsung dengan bulan lalu.</p>
        </article>

        <article class="bg-card/75 backdrop-blur-xl backdrop-saturate-150 border border-border rounded-lg shadow-lg shadow-primary/10 ring-1 ring-inset ring-card/80 p-5 flex flex-col gap-3 h-full">
          <div class="w-10 h-10 rounded-md bg-primary-soft text-primary flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[20px]" aria-hidden="true">auto_awesome</span>
          </div>
          <h3 class="font-title text-title-md text-on-surface">Analisis AI</h3>
          <p class="font-body text-body-sm text-on-surface-muted text-pretty">Ringkasan pola belanja dan saran hemat dari total kategori tanpa membaca catatan mentah.</p>
        </article>

        <article class="bg-card/75 backdrop-blur-xl backdrop-saturate-150 border border-border rounded-lg shadow-lg shadow-primary/10 ring-1 ring-inset ring-card/80 p-5 flex flex-col gap-3 h-full">
          <div class="w-10 h-10 rounded-md bg-primary-soft text-primary flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[20px]" aria-hidden="true">flag</span>
          </div>
          <h3 class="font-title text-title-md text-on-surface">Target</h3>
          <p class="font-body text-body-sm text-on-surface-muted text-pretty">Pantau progres tabungan barang impian atau dana darurat dengan riwayat setoran.</p>
        </article>

        <article class="bg-card/75 backdrop-blur-xl backdrop-saturate-150 border border-border rounded-lg shadow-lg shadow-primary/10 ring-1 ring-inset ring-card/80 p-5 flex flex-col gap-3 h-full">
          <div class="w-10 h-10 rounded-md bg-primary-soft text-primary flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[20px]" aria-hidden="true">event_repeat</span>
          </div>
          <h3 class="font-title text-title-md text-on-surface">Berulang</h3>
          <p class="font-body text-body-sm text-on-surface-muted text-pretty">Jadwalkan kos, internet, dan langganan rutin lengkap dengan kalender jatuh tempo.</p>
        </article>

        <article class="bg-card/75 backdrop-blur-xl backdrop-saturate-150 border border-border rounded-lg shadow-lg shadow-primary/10 ring-1 ring-inset ring-card/80 p-5 flex flex-col gap-3 h-full">
          <div class="w-10 h-10 rounded-md bg-primary-soft text-primary flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[20px]" aria-hidden="true">receipt_long</span>
          </div>
          <h3 class="font-title text-title-md text-on-surface">Split Bill</h3>
          <p class="font-body text-body-sm text-on-surface-muted text-pretty">Hitung patungan makan bareng teman dalam hitungan detik dan salin hasilnya.</p>
        </article>

        <article class="bg-card/75 backdrop-blur-xl backdrop-saturate-150 border border-border rounded-lg shadow-lg shadow-primary/10 ring-1 ring-inset ring-card/80 p-5 flex flex-col gap-3 h-full">
          <div class="w-10 h-10 rounded-md bg-primary-soft text-primary flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[20px]" aria-hidden="true">download</span>
          </div>
          <h3 class="font-title text-title-md text-on-surface">Ekspor</h3>
          <p class="font-body text-body-sm text-on-surface-muted text-pretty">Unduh catatan transaksi dan laporan bulanan dalam format CSV atau PDF kapan saja.</p>
        </article>
      </div>
    </section>

    <!-- Cara Kerja: 4 Steps -->
    <section id="cara-kerja" aria-label="Cara Kerja Tabungly" class="max-w-6xl mx-auto px-6 py-12 flex flex-col gap-8">
      <div class="flex flex-col gap-2 max-w-xl">
        <h2 class="font-headline text-headline-lg text-on-surface">Cara Kerja</h2>
        <p class="font-body text-body-md text-on-surface-muted">Empat langkah sederhana untuk mulai memegang kendali arus kasmu.</p>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-gap-grid items-stretch">
        <div class="bg-card/75 backdrop-blur-xl backdrop-saturate-150 border border-border rounded-lg shadow-lg shadow-primary/10 ring-1 ring-inset ring-card/80 p-5 flex flex-col gap-3 h-full">
          <span class="font-label text-label-sm text-primary uppercase">Langkah 1</span>
          <h3 class="font-title text-title-md text-on-surface">Buat akun gratis</h3>
          <p class="font-body text-body-sm text-on-surface-muted text-pretty">Daftar dengan email tanpa perlu menghubungkan akun bank atau kartu kredit.</p>
        </div>

        <div class="bg-card/75 backdrop-blur-xl backdrop-saturate-150 border border-border rounded-lg shadow-lg shadow-primary/10 ring-1 ring-inset ring-card/80 p-5 flex flex-col gap-3 h-full">
          <span class="font-label text-label-sm text-primary uppercase">Langkah 2</span>
          <h3 class="font-title text-title-md text-on-surface">Siapkan dompet</h3>
          <p class="font-body text-body-sm text-on-surface-muted text-pretty">Tambahkan Tunai, GoPay, atau rekening BCA beserta saldo awal masing-masing.</p>
        </div>

        <div class="bg-card/75 backdrop-blur-xl backdrop-saturate-150 border border-border rounded-lg shadow-lg shadow-primary/10 ring-1 ring-inset ring-card/80 p-5 flex flex-col gap-3 h-full">
          <span class="font-label text-label-sm text-primary uppercase">Langkah 3</span>
          <h3 class="font-title text-title-md text-on-surface">Catat seperti chat</h3>
          <p class="font-body text-body-sm text-on-surface-muted text-pretty">Ketik catatan singkat setiap transaksi; kategori dan dompet terisi otomatis.</p>
        </div>

        <div class="bg-card/75 backdrop-blur-xl backdrop-saturate-150 border border-border rounded-lg shadow-lg shadow-primary/10 ring-1 ring-inset ring-card/80 p-5 flex flex-col gap-3 h-full">
          <span class="font-label text-label-sm text-primary uppercase">Langkah 4</span>
          <h3 class="font-title text-title-md text-on-surface">Lihat pola &amp; target</h3>
          <p class="font-body text-body-sm text-on-surface-muted text-pretty">Buka laporan bulanan dan wawasan AI untuk menjaga sisa anggaran tetap aman.</p>
        </div>
      </div>
    </section>

    <!-- Dark Panel: Semua fitur. Gratis. Selamanya. -->
    <section aria-label="Komitmen Gratis Selamanya" class="max-w-6xl mx-auto px-6 py-8">
      <div class="bg-on-surface text-card rounded-xl p-8 lg:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
        <div class="flex flex-col gap-3 max-w-2xl">
          <h2 class="font-headline text-display-lg text-card">
            Semua fitur. Gratis. Selamanya.
          </h2>
          <p class="font-body text-body-md text-primary-soft text-pretty">
            Tidak ada paket berbayar, tidak ada batasan jumlah dompet, dan tidak ada iklan. Tabungly dibuat agar pencatatan keuangan pribadi tetap terbuka untuk siapa saja.
          </p>
        </div>
        <a href="/app" class="inline-flex items-center justify-center gap-2 px-6 py-3.5 glass-cta rounded-full bg-primary text-on-primary shadow-sm shadow-primary/20 font-label text-label-lg hover:opacity-90 whitespace-nowrap shrink-0">
          <span>Mulai Mencatat — Gratis</span>
        </a>
      </div>
    </section>

    <!-- Closing CTA + Public Feedback Form -->
    <section id="masukan" aria-label="Ajakan dan Masukan Publik" class="max-w-6xl mx-auto px-6 py-12 grid grid-cols-1 lg:grid-cols-2 gap-gap-grid items-start">
      <div class="bg-card/75 backdrop-blur-xl backdrop-saturate-150 border border-border rounded-lg shadow-lg shadow-primary/10 ring-1 ring-inset ring-card/80 p-8 flex flex-col justify-between gap-6 h-full">
        <div class="flex flex-col gap-3">
          <h2 class="font-headline text-headline-lg text-on-surface text-balance">
            Siap merapikan arus kas bulan ini?
          </h2>
          <p class="font-body text-body-md text-on-surface-muted text-pretty">
            Buat akun dalam hitungan detik, catat transaksi pertamamu, dan rasakan tenangnya melihat sisa anggaran harian yang jelas.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-4">
          <a href="/app" class="inline-flex items-center gap-2 px-6 py-3 glass-cta rounded-full bg-primary text-on-primary shadow-sm shadow-primary/20 font-label text-label-lg hover:opacity-90 whitespace-nowrap">
            <span>Mulai Mencatat — Gratis</span>
          </a>
          <a href="/app" class="px-5 py-3 rounded-md bg-surface-soft border border-border font-label text-label-lg text-on-surface hover:bg-primary-soft whitespace-nowrap">
            <span>Masuk</span>
          </a>
        </div>
      </div>

      <!-- Public Feedback Form -->
      <div class="bg-card/75 backdrop-blur-xl backdrop-saturate-150 border border-border rounded-lg shadow-lg shadow-primary/10 ring-1 ring-inset ring-card/80 p-8 flex flex-col gap-4">
        <div class="flex flex-col gap-1">
          <h2 class="font-headline text-headline-md text-on-surface">Kirim Masukan</h2>
          <p class="font-body text-body-sm text-on-surface-muted">Punya saran fitur atau menemukan kendala? Tulis langsung di sini.</p>
        </div>

        <form class="flex flex-col gap-3" id="fb-form">
          <div class="flex flex-col gap-1.5">
            <label for="feedback-email" class="font-label text-label-sm text-on-surface-muted uppercase">Email (Opsional)</label>
            <input type="text" name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">
            <input id="feedback-email" name="email" type="email" placeholder="nama@email.com" class="w-full px-3.5 py-2.5 rounded-md bg-surface-soft border border-border font-body text-body-md text-on-surface placeholder:text-on-surface-muted focus:bg-card focus:border-primary focus-visible:ring-2 focus-visible:ring-primary outline-none">
          </div>

          <div class="flex flex-col gap-1.5">
            <label for="feedback-pesan" class="font-label text-label-sm text-on-surface-muted uppercase">Pesan</label>
            <textarea id="feedback-pesan" name="message" required rows="3" placeholder="Tulis masukan atau pertanyaanmu…" class="w-full px-3.5 py-2.5 rounded-md bg-surface-soft border border-border font-body text-body-md text-on-surface placeholder:text-on-surface-muted focus:bg-card focus:border-primary focus-visible:ring-2 focus-visible:ring-primary outline-none"></textarea>
          </div>

          <div class="pt-1 flex justify-end">
            <button type="submit" class="px-5 py-2.5 glass-cta rounded-full bg-primary text-on-primary shadow-sm shadow-primary/20 font-label text-label-lg hover:opacity-90">
              <span>Kirim Masukan</span>
            </button>
            <p id="fb-ok" hidden class="font-body text-body-sm text-primary">Terima kasih! Masukanmu sudah kami terima.</p>
          </div>
        </form>
      </div>
    </section>

  </main>

  <!-- Footer -->
  <!-- Footer tipografi (5 Des 2026, referensi Nexora) -->
  <footer class="tf-wrap">
    <div class="tf-panel">
      <img src="/app/icons/logo.svg" alt="" class="tf-mark" aria-hidden="true">
      <div class="tf-top">
        <p class="tf-word">Tabung<span class="tf-ly">ly</span><img src="/app/icons/logo.svg" alt="" class="tf-word-leaf" aria-hidden="true"></p>
        <div class="tf-side">
          <p class="tf-tag">Uang terkumpul, tumbuh bersama.</p>
          <a href="/app" class="tf-arrow" aria-label="Buka aplikasi Tabungly"><span class="material-symbols-outlined" aria-hidden="true">arrow_outward</span></a>
        </div>
      </div>
      <div class="tf-links">
        <a href="#fitur">Fitur</a>
        <a href="#cara-kerja">Cara Kerja</a>
        <a href="#masukan">Bantuan</a>
        <a href="/privasi">Privasi</a>
        <a href="/syarat">Syarat</a>
      </div>
      <div class="tf-bottom">
        <p>© 2026 Tabungly. Hak cipta dilindungi.</p>
        <div class="tf-socials">
          <a href="https://www.instagram.com/afarhnn_" target="_blank" rel="noopener" aria-label="Instagram Ahmad Farhan (@afarhnn_)" class="tf-soc"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077"/></svg></a>
          <a href="https://github.com/afarhnn" target="_blank" rel="noopener" aria-label="GitHub Ahmad Farhan (afarhnn)" class="tf-soc"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg></a>
          <a href="https://www.linkedin.com/in/ahmadfarhanashshiddieqy" target="_blank" rel="noopener" aria-label="LinkedIn Ahmad Farhan Ash Shiddieqy" class="tf-soc"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg></a>
        </div>
      </div>
    </div>
  </footer>




<script>
document.getElementById('fb-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(e.target).entries());
  try {
    const res = await fetch('/api/feedback-public', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) { e.target.reset(); document.getElementById('fb-ok').hidden = false; }
  } catch { /* abaikan */ }
});
</script>
</body>
</html>
