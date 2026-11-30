> **Identitas baru 30 November 2026 (sore):** Aan menyerahkan papan identitas merek baru — logo **Leaf T** (ikon No. 1) dan palet hijau: Forest `#0F5D4E`, Sage `#34A853`, Mint `#B6F2D7`, Cream `#FAFAF8`, Slate `#94A3B8`; tagline "Uang terkumpul, tumbuh bersama." Palet oranye lama resmi pensiun; token di bawah sudah diperbarui.

> **Rebrand 30 November 2026:** MoneyLog berganti nama menjadi **Tabungly** (tabungly.me). Dokumen dan catatan QA dari masa sebelum tanggal ini masih memakai nama MoneyLog.

# MoneyLog — Sistem Desain

Dokumen ini mencatat keputusan desain MoneyLog agar tampilan konsisten dan tidak
bergeser ke pola generik. Identitas berasal dari papan merek pemilik (26 Nov 2026):
logo orbit dua busur + huruf M pita berpanah, digambar ulang sebagai SVG vektor.

## Warna

| Token | Nilai | Peran |
|---|---|---|
| `--bg` | `#FAFAF8` | Latar krem aplikasi |
| `--ink` | `#0B2420` | Teks utama & permukaan gelap (hero dompet, sidebar aktif, tombol utama) |
| `--olive`* | `#0F5D4E` | Hijau hutan — warna utama, hanya di momen kunci |
| `--khaki`* | `#34A853` | Hijau sage — aksen sekunder (tag, penanda di permukaan gelap) |
| `--muted` | `#5C7166` | Teks sekunder — kontras ±4,6:1 di atas krem |
| `--line` | `#DCE9E0` | Garis tepi kartu & pemisah |
| `--soft` | `#E9F7EF` | Isian isian formulir & permukaan lembut |
| `--green` | `#34A853` | Semantik pemasukan |
| `--red` | `#B3261E` | Semantik bahaya/pengeluaran di laporan |

*Nilai token lama dipertahankan namanya di CSS (`--olive`, `--khaki`) agar tidak
mematahkan gaya yang sudah terbit; maknanya kini oranye merek.

## Tipografi

- Poppins 600–800: judul, angka besar, wordmark ("Money" tinta, "Log" oranye).
- Inter 400–600: isi & antarmuka.
- Semua nominal uang memakai `font-variant-numeric: tabular-nums` agar digit sejajar.

## Radius & elevasi

- Radius: kecil 12px (isian, chip), kartu 20px, besar 28px (panel auth desktop), pil 999px (tombol).
- Elevasi: kartu polos rata + garis tepi (`--shadow-flat`). Bayangan kuat hanya untuk
  elemen yang memang terangkat: hero dompet, modal, toast, kartu statistik saat hover.

## Prinsip

1. Aksen oranye hanya di momen kunci (CTA utama, status aktif, fokus) — bukan di mana-mana.
2. Status ditandai bentuk + warna, bukan warna saja (mis. batang penanda nav aktif).
3. Keadaan kosong selalu menyebut sebab + tindakan berikutnya; keadaan memuat
   menunjukkan bentuk konten (skeleton), bukan spinner kosong.
4. Semua data nyata dari API — tidak ada angka/metrik karangan di antarmuka.
5. Gerak hanya menjawab aksi pengguna; `prefers-reduced-motion` selalu dihormati.
6. Target sentuh ≥ 44px; cincin fokus oranye terlihat untuk navigasi keyboard.

## Stage 14 — Desain Stitch (27 Nov 2026)

UI/UX diganti mengikuti rancangan Stitch dari Sir (31 layar + design system),
tanpa mengubah token merek di atas. Pola baru yang menjadi baku:

- **Beranda**: hero "Sisa bulan ini" (nominal + chip status Aman/Tipis/Lewat
  batas + sisa aman per hari mengikuti tanggal siklus pengguna), kartu Catat
  Cepat, daftar dompet baris-mini (bukan carousel), akses cepat 5, kartu
  Tagihan Mendatang dengan blok tanggal, kartu Rekap Minggu Ini, kartu target
  teratas, baris kategori persen yang bisa diklik, transaksi terakhir.
- **Kaca cair hanya di**: kartu dompet, nav bawah melayang, dan bottom sheet —
  sesuai aturan design system Stitch; permukaan lain tetap rata bergaris tepi.
- **Formulir catat**: banner hasil parse, chip kategori (bukan dropdown),
  keypad numerik, tampilan nominal besar. Draf catat cepat tampil sebagai
  chip yang bisa diketuk untuk diubah sebelum disimpan.
- **Pindah saldo** adalah fitur kelas satu: pasangan transaksi bertanda
  `transfer_group`, tidak dihitung sebagai pemasukan/pengeluaran di ringkasan.
- **Laporan**: tiga kartu statistik, perbandingan bulan lalu per kategori,
  total per dompet. **Analisis AI**: empat kartu (Ringkasan, Pola, Perhatian,
  Saran) + cap waktu + penafian.
- **Pengaturan nyata semua**: Preferensi (tanggal siklus; tema masih Terang —
  tema gelap belum tersedia dan dilabeli apa adanya), Notifikasi dalam aplikasi,
  Pengaturan AI (saklar + frekuensi + hapus riwayat), Keamanan (2FA TOTP +
  kode cadangan, daftar sesi/perangkat, PIN aplikasi 6 digit di perangkat).
- **Onboarding 4 langkah** untuk pendaftar baru: sambutan, dompet awal,
  tanggal siklus, catatan pertama dengan pratinjau parse langsung.
- Salinan antarmuka Bahasa Indonesia santai; nominal selalu bertanda +/−,
  tidak pernah dibedakan warna saja.

## Stage 15 — Web "Warm Ledger" (≥1024px)

Paket desain web Stitch Sir adalah sistem terpisah dari sistem mobile di atas,
dan hanya berlaku untuk pengalaman web (≥1024px) di `/app` serta halaman
publik (landing/auth). Mobile mempertahankan sistem Stage 14 apa adanya.

- **Token web**: primary `#0F5D4E`, primary-soft `#DFF5E7`, aksen `#34A853`,
  canvas `#FAFAF8`, kartu `#FFFFFF`, permukaan lembut `#E9F7EF`, garis
  `#DCE9E0`, tinta `#0B2420`, muted `#5C7166`, sukses `#166534`, galat
  `#BA1A1A`, peringatan `#9A3412`. Font: **Mulish** (judul/angka) +
  **Instrument Sans** (antarmuka) + Source Code Pro (petunjuk pintasan).
- **Kerangka**: sidebar 240px berkelompok (Utama: Beranda, Transaksi, Dompet,
  Laporan; Fitur: Analisis AI, Target, Berulang, Kategori; kartu Profil di
  bawah), topbar berisi breadcrumb, pemicu command bar, tanggal, lonceng,
  dan tombol utama "＋ Catat".
- **Command bar (Ctrl K)**: parse teks bebas → draf → Enter menyimpan;
  chip "Sering dicatat" dari frekuensi catatan nyata; aksi cepat Pindah
  Saldo (G P), Buat Target (G T), Buka Laporan (G L).
- **Beranda web**: hero Sisa + baris "Terpakai … dari pemasukan bulan ini"
  (desain menyebut "Batas"; MoneyLog tidak punya fitur anggaran, jadi label
  disesuaikan jujur), grafik arus kas batang berpasangan dengan saklar
  Mingguan/Bulanan/Tahunan, rel kanan 300px (dompet mini, donat kategori,
  wawasan AI), transaksi terakhir sebagai tabel.
- **Transaksi web**: tabel berkelompok hari + total harian, paginasi
  10/25/50, pilih massal (ubah kategori, pindah dompet, hapus), ekspor CSV.
  Baris tabel membawa kelas `.tx-item` untuk klik-edit — CSS wajib menjaga
  `display: table-row` agar kolom sejajar.
- **Panel melayang desktop**: detail dompet, detail target, dan formulir
  catat tampil sebagai panel/modal di atas tampilan sebelumnya (bukan
  mengganti halaman); Esc atau klik latar menutupnya.
- **Dompet web**: kartu total + bilah komposisi (pangsa dihitung dari saldo
  positif saja) + kartu dompet kaca 3 kolom.
- **Kategori**: baris web dengan lencana "Bawaan", saklar visibilitas per
  pengguna (kategori tersembunyi tidak muncul di pilihan catat), dan hapus
  kategori terpakai wajib memilih kategori pengganti (transaksi + pola
  berulang ikut dipindahkan).
- **Analisis AI web**: daftar Riwayat Analisis dari bulan-bulan yang punya
  simpanan wawasan (`GET /ai/months`).
- **Berulang web**: tab Target|Berulang, tabel pola, rel kalender bulan
  dengan titik jatuh tempo + daftar "Akan Jatuh Tempo".
- Service worker: `moneylog-v16`.

## Stage 16 — Revisi Figma + PRD Alur (27 Nov 2026)

Sumber kebenaran desain: file Figma Sir "MoneyLog — Prototipe UI (Gaya
Referensi)" (57 bingkai; bingkai-bingkainya berkorespondensi 1:1 dengan dua
paket Stitch Sir) + dokumen "Panduan Alur MoneyLog (HP dan Web)".

- **"Bulan ini" mengikuti siklus**: semua ringkasan memakai rentang tanggal
  siklus (dari tanggal siklus bulan label s.d. sehari sebelum tanggal siklus
  bulan berikutnya); label bulan kalender hanya nama. API ringkasan
  mengembalikan `periode {dari, sampai}` dan semua grafik memakai rentang itu.
- **Uang bulanan = "Batas"**: `monthly_income` kini disimpan (onboarding
  langkah 3 + Preferensi). Bila terisi, hero menampilkan bar pemakaian +
  "Terpakai Rp… (N%) · Batas Rp…" dan sisa aman per hari =
  (uang bulanan − keluar siklus ini) ÷ hari tersisa. Status: <75% Aman,
  <100% Tipis, ≥100% Lewat batas. Tanpa uang bulanan, rumus lama dari
  pemasukan aktual dipakai dan bar memakai rasio keluar/masuk.
- **Rentetan catat (streak)**: API ringkasan mengembalikan `streak` — hari
  berurutan dengan ≥1 transaksi sampai hari ini (atau kemarin). Hero
  menampilkan "🔥 N hari beruntun" untuk N ≥ 2.
- **Checklist "Mulai cepat"** di Beranda untuk pengguna baru (catat pertama,
  target pertama, pasang di HP); hilang permanen setelah semua selesai atau
  ditutup (localStorage per pengguna).
- **Tema gelap nyata**: preferensi tema terang/gelap/sistem; palet gelap
  diturunkan dari token merek (kanvas cokelat-oranye gelap, oranye
  dicerahkan) dan berlaku untuk token HP maupun web. Format angka "ringkas"
  (Rp1,28jt) tersedia sebagai preferensi.
- **Pengingat catat harian**: jam pengingat + jam tenang di Notifikasi;
  tampil sebagai item lonceng bila jamnya lewat, belum ada catatan hari ini,
  dan bukan jam tenang (tanpa infrastruktur push).
- **Cakupan AI**: pengguna dapat membatasi kategori/dompet yang boleh masuk
  agregat AI (kosong = semua). Agregat tetap satu-satunya yang dikirim.
- **Transaksi web lengkap**: filter kategori (dropdown menyatu dengan chip
  dari donat), rentang tanggal bebas, panel Ringkasan Periode dari hasil
  terfilter, ekspor CSV mengikuti filter aktif, urut via kepala kolom,
  menu baris ⋯ (Sunting/Hapus), paginasi bernomor.
- **Berulang web**: tabel pola + kalender yang bisa digeser ‹ › (mulai dari
  bulan jatuh tempo terdekat).
- **Kategori web dua kolom** (Pengeluaran | Pemasukan) + hitungan per bagian
  + tombol tambah per bagian; mata visibilitas hanya di kategori bawaan.
- **Setoran target** mencatat dompet asal (label saja, saldo tidak bergerak)
  dan riwayat menampilkannya; mencapai 100% memunculkan layar perayaan.
  Detail target menampilkan saran setoran per bulan menuju tenggat.
- **Saran AI → target**: tombol "⚑ Jadikan target" mengambil nominal
  terbesar dari teks saran sebagai target awal formulir target.
- **Hapus akun** kini dua lapis: kata sandi + mengetik HAPUS.
- **Onboarding** terikat status server (`onboarded_at`) selain localStorage.
- Service worker: `moneylog-v17`.

## Stage 17 — Persis Stitch (28 Nov 2026)

Atas perintah Sir, patokan desain dikunci ke dua proyek Stitch miliknya
(HP: "MoneyLog Design System"; web: "MoneyLog Web Dashboard") dan diikuti
persis tanpa tambahan inisiatif. Yang dicabut dari Stage 16 karena tidak
ada di desain Stitch: tema gelap, format angka ringkas, garis streak,
checklist "Mulai cepat", strip statistik di kepala sheet Catat, pengingat
catat harian + jam tenang, cakupan data AI, dan modal perayaan target.
Yang disamakan ke desain: dompet Beranda HP menjadi carousel kartu kaca
gelap + titik halaman + kartu "+ Tambah dompet" (sebelumnya baris mini);
rel dompet web menjadi kartu kaca gelap; Beranda HP tanpa bar logo
(header = avatar + sapaan + lonceng, persis frame); label hero "Sisa
bulan ini"; kategori Beranda memakai donat + legenda yang bisa diklik;
target 100% ditandai lencana hijau "Tercapai" di kartu. Service worker:
`moneylog-v18`.

## Stage 18 — Port kode Stitch: Beranda + Profil HP (28 Nov 2026)

Metode berubah atas teguran Sir: bukan lagi meniru tampilan, melainkan
memakai kode hasil ekspor Stitch itu sendiri. Utilitas Tailwind
dikompilasi dari konfigurasi desain Stitch (token warna/font/spasi sama)
dengan preflight mati, dibungkus @media <1024px, dan disimpan sebagai
`public/app/tw.css`; ikon memakai font Material Symbols persis layar
Stitch. Beranda HP dibangun ulang dari markup `beranda_moneylog`:
header sapaan, hero Sisa (pil status + bilah berwarna per status:
Aman hijau, Tipis oranye, Lewat batas merah), Catat Cepat (tombol kirim
ikon oranye), carousel dompet `wallet-liquid-glass`, 5 aksi cepat
lingkaran oranye, Tagihan (maks 3 baris), Rekap (pil tren + 3 kotak
ringkas), Target, donat kategori r=42 + legenda tombol, Transaksi
Terakhir berikon kategori, dan navbar pil kaca melayang. Profil HP
dibangun ulang dari markup `profil_moneylog`: kartu header (foto +
tombol kamera, chip Terverifikasi, Edit profil), Ringkasan keuangan,
Dompet Saya, 4 grup menu berikon Material, tombol Keluar merah, dan
Zona bahaya. Service worker: `moneylog-v19`.

## Stage 18b — Sheet Catat + audit teliti (28 Nov 2026)

Revisi Sir: keypad angka kustom pada formulir transaksi DIHAPUS —
nominal kini diketik dengan keyboard bawaan HP. Formulir Catat tampil
sebagai bottom sheet persis layar Stitch (pegangan, tombol tutup,
banner terbaca + Ubah, segmen pil, kartu nominal terpusat, chip
kategori pil polos, pemilih "Dompet: …" + pil tanggal, catatan
berbingkai, Simpan oranye) melayang di atas tampilan asal dengan
latar redup. Chip "Sering dicatat" di dalam sheet dihapus (tetap ada
di Beranda & Ctrl K). Audit butir kecil Beranda/Profil: ritme spasi
mengikuti desain (Beranda gap 24px, Profil 20px), hitungan tagihan
kembali teks label polos, ikon navbar 20px, padding chip dipulihkan
(reset Stitch diturunkan specificitasnya), backdrop redup aktif di HP.
Service worker: `moneylog-v20`.

## Stage 19 — Verifikasi email ketat (28 Nov 2026, commit 7196227, SW v21)

Daftar → layar "Cek email kamu" (pola visual yang sama dengan panel lupa kata sandi: ikon amplop, alamat email tebal, tombol Kembali ke Masuk + Kirim ulang tautan). Login yang tertolak karena email belum terverifikasi menampilkan pesan kesalahan standar + tombol ghost "Kirim ulang tautan verifikasi" di bawah tombol Masuk. Tidak ada elemen visual baru di luar pola auth yang sudah ada.
