# QA — Laporan Akhir MoneyLog (Tahap 1–4)

Tanggal: 28 Nov 2026 · Branch: `polish/ui-qa` (dari main `96abbe1`) · **PEMBARUAN RILIS (28 Nov 2026 sore): semua sisa temuan backend selesai dikerjakan, branch digabung ke main dan dideploy ke produksi — lihat `DEPLOY-LAPORAN.md`. Temuan tersisa: hanya QA-15 (sengaja tidak diubah).**
Lingkungan uji: server dev (kode identik) + Firefox headless via WebDriver, akun QA khusus. Bukan Playwright/Chromium — harness WebDriver yang sudah terbukti di proyek ini dipakai sebagai pengganti setara; konsekuensinya Lighthouse tidak dijalankan (lihat bagian 4).

## 1. Ringkasan
- Temuan: **18** — Kritis 0 · Tinggi 4 · Sedang 7 · Rendah 7.
- Diperbaiki di frontend: **13** (QA-02 s.d. QA-15 kecuali QA-01 & QA-15-info).
- Tersisa **5**, semuanya butuh backend: QA-01, QA-16, QA-17, QA-18 (+ QA-15 catatan info). **→ Keempatnya SELESAI pada rilis QA sore harinya (cast tanggal Y-m-d, frekuensi daily/yearly + migrasi CHECK, skor parser bawaan ≥0,85, lang/id + locale id); bukti tes di DEPLOY-LAPORAN.md. Hasil gerbang akhir: apitest 45/45, apitest16b 8/8, e2e 127/127, qa_gap 31/31, qa_gap2 8/8, qa_fix_tests 34/34, uji tanggal 3 zona waktu lulus, audit akhir 43 layar 0 galat JS & 0 overflow.**
- Konsol: **0 galat JS** di semua layar sebelum dan sesudah. Overflow horizontal: 0 di semua layar sesudah perbaikan (sebelumnya: landing HP 30px, kartu Laporan melebar 104px di dalam wadahnya).

## 2. Tabel perbaikan
| ID | Masalah | Perubahan | Berkas | Bukti |
|----|---------|-----------|--------|-------|
| QA-02 | Nav landing overflow 30px di HP, tombol Mulai Gratis terpotong | Tautan bagian (Fitur/Cara Kerja/Bantuan) diberi kelas `nav-sec` dan disembunyikan ≤720px; nav tersisa logo + Masuk + Mulai Gratis | `resources/views/layouts/public.blade.php` | sebelum/sesudah `publik/landing-hp.png`; overflow 30→0 |
| QA-03 | Kartu Sisa di Laporan HP terpotong (grid min-content 499px dalam wadah 395px) | Grid menjadi `minmax(0,1fr)`, kartu `min-width:0`, padding & ukuran angka diperkecil di HP | `public/app/styles.css` | `hp/report.png`; scrollWidth 499→395 (=clientWidth) |
| QA-04 | Tombol aksi utama hitam di HP (＋Catat, ＋Tambah, Minta Analisis, Buat target, Setor, Tambah kategori) | Aturan media HP: `.btn.primary` = oranye #FF6B00 + teks tinta (kontras ±5,9:1) | `public/app/styles.css` | `hp/tx.png`, `hp/wallets.png`, `hp/ai.png`, `hp/goals.png` sesudah |
| QA-05 | Tombol "Minta Analisis" ganda | Tombol di kartu state kosong dihapus; teksnya mengarahkan ke tombol di atas | `public/app/index.html`, `app.js` | `hp/ai.png` sesudah |
| QA-06 | Formulir buat-baru selalu terbuka di atas daftar (Target/Berulang/Kategori) | Formulir dipindah ke bawah daftar; tombol "＋ Buat target baru"/"＋ Buat pola baru" menggulir + fokus ke formulir; tombol tambah kategori yang sudah ada tetap bekerja | `public/app/index.html`, `app.js` | `hp/goals.png` sesudah |
| QA-07 | Ikon emoji di daftar Dompet; baris Transaksi memakai inisial catatan | `walletIcon()` mengembalikan ikon Material Symbols; baris transaksi memakai ikon kategori (CAT_ICONS) | `public/app/app.js`, `styles.css` | `hp/wallets.png`, `hp/tx.png` sesudah |
| QA-08 | Beranda web: pil "Aman" menimpa nominal; kepala Catat Cepat bertumpuk; label sr-only terlihat | CSS desktop untuk hero & kartu Catat Cepat (baris fleksibel); `.sr-only` dibuat global (sebelumnya hanya ada di CSS khusus HP) | `public/app/styles.css` | `web/home.png` sesudah |
| QA-09 | Dua tombol ＋Catat di Transaksi web | Tombol di kepala halaman disembunyikan ≥1024px (topbar sudah punya) | `public/app/styles.css` | Inspeksi CSS + `web/tx.png` sebelum |
| QA-10 | Filter Transaksi HP berantakan (kotak kosong, teks terjepit) | Baris filter menjadi kisi 2 kolom, semua kontrol terbaca; rentang tanggal sepenuh baris | `public/app/styles.css` | `hp/tx.png` sesudah |
| QA-11 | Sub-label dompet mengulang tipe ("Tunai · Tunai") | Label tipe disembunyikan bila sama dengan nama dompet (daftar Dompet + Laporan) | `public/app/app.js` | `hp/wallets.png`, `hp/report.png` sesudah |
| QA-12 | Sparkline zigzag acak saat data minim | Bila ≤1 titik tak-nol: garis datar + titik penanda | `public/app/app.js` | `web/home.png` sesudah |
| QA-13 | Mockup landing memakai nama orang asli ("Aan") | Diganti nama contoh generik "Rani" | `resources/views/landing.blade.php` | `publik/landing-hp.png` sesudah |
| QA-14 | Hitungan judul Transaksi membungkus janggal | `#tx-count { white-space: nowrap }` | `public/app/styles.css` | `hp/tx.png` sesudah |

Commit (branch `polish/ui-qa`): `30c2403` QA-04/05 · `9010ba5` QA-02/13 · `e2f2d9d` QA-06 · `c9f3454` QA-03/07/08/09/10/11/12/14 · `7035b72` QA-03 lanjutan · `888d25e` SW `moneylog-v21 → v22`.

## 3. Hasil tes
Suite lama (dijalankan pada kode hasil perbaikan, satu per satu):
- apitest16b **8/8** · e2e11 **28/28** · e2e12 **11/11** · e2e15 **21/21** · e2e14 **36/36** · e2e16 **31/31** — semua lulus.
- apitest **44/45**: satu-satunya gagal adalah "verifikasi 2FA terbitkan token" dengan **429** — artefak pacing suite melawan rate limiter auth (5/menit/IP yang dipakai bersama semua skrip uji). Alurnya dibuktikan lulus standalone: setup → confirm (8 kode cadangan) → login menantang 2FA → verify menerbitkan token (semua 200). Bukan cacat produk; limiter-nya sendiri justru terverifikasi bekerja (uji throttle khusus di suite yang sama lulus; login setelah 70 detik diam = 200).

Suite celah baru (`qa_gap.py` + `qa_gap2.py`, 42 pemeriksaan API):
- Lulus: validasi daftar (email/sandi/duplikat), ganti sandi wajib sandi lama, draf Catat Cepat benar untuk semua frasa uji, teks tanpa nominal 422, pindah saldo (saldo bergerak, laporan tidak berubah, dompet sama ditolak), hitungan saldo dompet, perlindungan hapus dompet/kategori, akses antar-pengguna 403, nominal 0/negatif ditolak, kategori beda jenis ditolak, nominal Rp999 miliar + emoji diterima, ekspor CSV, persen target & batal setor, mesin berulang mingguan membuat transaksi.
- Gagal (temuan backend): QA-16 ×3 frasa, QA-18 ×2 frekuensi. Satu cek "duplikat email" sempat 429 dalam rangkaian berurutan (lulus 422 saat dijalankan dengan jeda) — artefak yang sama seperti di atas.

Cakupan checklist yang tidak diuji otomatis dan alasannya: geser (swipe) antar tab & mode offline PWA — tidak dapat disintesis andal lewat WebDriver di lingkungan ini; keduanya diverifikasi lewat penelaahan kode (penangan geser ada dan terbatas pada tab utama; service worker memiliki fallback offline) dan dicatat sebagai sisa risiko rendah. Instal PWA (beforeinstallprompt) bergantung peramban — tombolnya terverifikasi hanya tampil bila peramban menawarkan (uji e2e12).

## 4. Lighthouse
Tidak dijalankan: lingkungan uji tidak memiliki Chromium/Playwright (harness proyek = Firefox + WebDriver). Pengganti yang terukur: waktu muat dingin `/app` di server dev lokal < 1 detik hingga interaktif pada sesi audit; 0 galat konsol; tidak ada gambar berukuran besar (aset = SVG + ikon font). Skor Lighthouse resmi tetap disarankan dijalankan sekali dari Chrome di laptop Sir sebelum rilis publik berikutnya — dicatat sebagai langkah lanjutan, bukan klaim.

## 5. Butuh backend — SELESAI pada rilis QA (lihat DEPLOY-LAPORAN.md)
1. **QA-01 (Tinggi) — Serialisasi tanggal.** Kolom tanggal (`transactions.date`, `goals.deadline`, `recurrings.next_run`, setoran) diserialkan sebagai instan UTC (`2026-11-27T17:00:00.000000Z` untuk tanggal 28 Nov) sehingga hari kalender bergeser di perangkat berzona selain Asia/Jakarta. Usulan: cast `'date' => 'date:Y-m-d'` (atau accessor `format('Y-m-d')`) pada model Transaction, SavingsGoal, GoalDeposit, RecurringTransaction — tanggal kalender bukan instan.
2. **QA-16 (Tinggi) — Keyakinan Catat Cepat.** Kata kunci bawaan yang cocok persis ("ojol"→Transportasi, "kopi", "pulsa") mentok di keyakinan 0,70–0,75 < ambang simpan otomatis 0,8, sehingga frasa contoh di desain sendiri selalu berakhir sebagai draf. Usulan: kecocokan kata kunci bawaan (nominal + kategori pasti) diberi skor ≥0,85, atau ambang simpan otomatis diturunkan menjadi 0,7 khusus sumber `builtin`.
3. **QA-18 (Tinggi) — Frekuensi berulang.** UI menawarkan Harian/Mingguan/Bulanan/Tahunan, API hanya menerima `weekly`/`monthly` (`RecurringController::validated`) dan model hanya memajukan dua itu. Usulan: terima `daily` (+1 hari) dan `yearly` (+1 tahun, hormati `day_of_month`) di validasi + `advance()`, atau — bila memang tidak didukung — hapus dua opsi itu dari formulir (keputusan produk; jangan biarkan seperti sekarang).
4. **QA-17 (Sedang) — Pesan validasi Inggris.** Tambahkan berkas bahasa `lang/id/validation.php` (+ atribut ramah) agar pesan 422 berbahasa Indonesia; saat ini pesan bawaan Laravel tampil apa adanya ke pengguna.

## 6. Sengaja tidak diubah
- **QA-15 (kontrol tanggal/bulan natif):** format mengikuti locale perangkat (di HP id-ID tampil lokal). Menggantinya dengan pemilih kustom = fitur baru di luar cakupan perapian.
- **Frekuensi Harian/Tahunan tidak disembunyikan dari formulir** sebagai tambalan: menghilangkannya berarti menghapus fitur yang dijanjikan desain/PRD; keputusan ada di pemilik backend/Sir (lihat Butuh backend #3).
- **Parser Catat Cepat tidak diakali dari frontend** (mis. menurunkan ambang di klien): ambang adalah logika bisnis di server; draf yang tampil pun sudah benar isinya.
- Struktur satu halaman responsif (HP/web) dan seluruh kontrak API dipertahankan.

## 7. Langkah berikutnya (prioritas)
1. Putuskan merge `polish/ui-qa` → main + deploy (menunggu kata Sir) — semua bukti sudah siap.
2. Bereskan QA-01 + QA-18 + QA-16 di backend (satu paket kecil), lalu naikkan versi SW lagi saat deploy.
3. Tambahkan `lang/id` untuk validasi (QA-17).
4. Jalankan Lighthouse dari Chrome sekali (target Performance ≥85, Accessibility ≥95) dan perbaiki temuan terbesarnya saja.
5. Port sisa layar Stitch yang belum dikerjakan (Transaksi/Dompet/Laporan versi markup persis) diteruskan terpisah dari branch ini agar tidak tercampur dengan perapian QA.

## Asumsi yang dicatat
- Audit & tes dijalankan di server dev berkode identik (commit yang sama) agar data produksi tidak tercemar akun/data uji; halaman publik produksi hanya dicek tampil (200).
- "390×844" diwakili jendela headless ~480 CSS px (di bawah breakpoint 1024 yang sama); perilaku breakpoint identik.
- Bukti visual: folder `qa-screenshots/sebelum/` dan `qa-screenshots/sesudah/` (masing-masing 43 berkas: HP, web, publik).
