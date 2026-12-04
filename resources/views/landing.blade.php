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
    background: rgba(255, 255, 255, .55);
    -webkit-backdrop-filter: blur(18px) saturate(160%); backdrop-filter: blur(18px) saturate(160%);
    border: 1px solid rgba(255, 255, 255, .8);
    box-shadow: 0 12px 32px -12px rgba(15, 93, 78, .28), inset 0 1px 0 rgba(255, 255, 255, .9);
  }
  section[id] { scroll-margin-top: 96px; }
  .nav-links { display: none; }
  @media (min-width: 768px) { .nav-links { display: flex; } }
  @media (max-width: 520px) { .nav-login { display: none; } .nav-pill { gap: 12px; padding-left: 14px; } }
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
        <a href="/app" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-primary text-on-primary shadow-sm shadow-primary/20 font-label text-label-lg hover:opacity-90 whitespace-nowrap">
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
          <a href="/app" class="inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-primary text-on-primary shadow-sm shadow-primary/20 font-label text-label-lg hover:opacity-90 whitespace-nowrap">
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
        <a href="/app" class="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full bg-primary text-on-primary shadow-sm shadow-primary/20 font-label text-label-lg hover:opacity-90 whitespace-nowrap shrink-0">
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
          <a href="/app" class="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-primary text-on-primary shadow-sm shadow-primary/20 font-label text-label-lg hover:opacity-90 whitespace-nowrap">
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
            <button type="submit" class="px-5 py-2.5 rounded-full bg-primary text-on-primary shadow-sm shadow-primary/20 font-label text-label-lg hover:opacity-90">
              <span>Kirim Masukan</span>
            </button>
            <p id="fb-ok" hidden class="font-body text-body-sm text-primary">Terima kasih! Masukanmu sudah kami terima.</p>
          </div>
        </form>
      </div>
    </section>

  </main>

  <!-- Footer -->
  <footer class="border-t border-border bg-card">
    <div class="max-w-6xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
      <div class="flex items-center gap-2.5">
        <span class="font-headline text-title-md">
          <span class="text-on-surface">Tabung</span><span class="text-primary" data-brand="1">ly</span>
        </span>
        <span class="font-body text-body-sm text-on-surface-muted">· Catatan keuangan pribadi yang simpel dan gratis.</span>
      </div>

      <div class="flex items-center gap-6">
        <a href="/privasi" class="font-label text-label-lg text-on-surface-muted hover:text-on-surface">Privasi</a>
        <a href="/syarat" class="font-label text-label-lg text-on-surface-muted hover:text-on-surface">Syarat</a>
        <a href="#masukan" class="font-label text-label-lg text-on-surface-muted hover:text-on-surface">Bantuan</a>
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
