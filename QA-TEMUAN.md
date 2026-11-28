# QA — Temuan Audit MoneyLog (Tahap 1)

Tanggal: 28 Nov 2026 · Basis kode: main `96abbe1` (branch `polish/ui-qa`)
Metode: penelusuran otomatis (WebDriver/Firefox headless) di server dev dengan kode identik produksi,
akun QA khusus, data semai terkendali. Ukuran: HP ~480×1000 CSS (di bawah breakpoint 1024) dan desktop 1440×900.
Screenshot: `qa-screenshots/sebelum/` (43 berkas). Konsol: **0 galat JS di semua layar**; overflow dokumen: 0 di semua layar aplikasi.

Catatan lingkungan: peramban uji berjalan di UTC dan locale en-US, sehingga kontrol tanggal/bulan bawaan
peramban tampil format AS (mm/dd/yyyy, "2026-11") — di perangkat id-ID tampil lokal. Ini memengaruhi QA-01 dan QA-15.

| ID | Layar | Perangkat | Masalah | Tingkat | Bukti |
|----|-------|-----------|---------|---------|-------|
| QA-01 | Transaksi, Target, Berulang | Semua | Tanggal kalender dari API diserialkan sebagai instan UTC (`date: 2026-11-27T17:00:00.000000Z` untuk transaksi 28 Nov) sehingga hari bergeser bagi perangkat di luar zona Asia/Jakarta: grup transaksi tampil "Jumat, 27 Nov", tenggat target 30 Jun 2027 tampil "29 Jun 2027" | Tinggi | Respons API mentah + hp/tx.png + hp/goals.png |
| QA-02 | Landing | HP | Overflow horizontal 30px: deretan nav atas tidak muat, tombol "Mulai Gratis" terpotong di tepi kanan | Tinggi | publik/landing-hp.png (overflow=30) |
| QA-03 | Laporan | HP | Kartu statistik ketiga ("Sisa") terpotong di tepi kanan — nominal tidak terbaca penuh ("Rp 2.9…") | Tinggi | hp/report.png |
| QA-04 | Transaksi, Dompet, Analisis AI, Target, Kategori | HP | Tombol aksi utama berwarna hitam, bukan oranye #FF6B00: "＋ Catat", "＋ Tambah", "Minta Analisis", "Buat target", "Setor", "Tambah kategori" | Sedang | hp/tx.png, hp/wallets.png, hp/ai.png, hp/goals.png, hp/categories.png |
| QA-05 | Analisis AI | HP | Tombol "Minta Analisis" muncul dua kali (kartu pengantar + kartu state kosong) | Sedang | hp/ai.png |
| QA-06 | Target, Berulang, Kategori | HP | Formulir buat-baru selalu terbuka di atas daftar sehingga konten utama terdorong ke bawah; di Kategori ada pula tombol "＋ Tambah kategori" kedua (CTA ganda) | Sedang | hp/goals.png, hp/recurring.png, hp/categories.png |
| QA-07 | Dompet, Transaksi | HP | Ikon tidak konsisten: daftar Dompet memakai emoji (💵📱🏦), sedangkan Profil memakai Material Symbols; baris Transaksi memakai inisial catatan (OJ/GA/NP), bukan ikon kategori | Sedang | hp/wallets.png, hp/tx.png (bandingkan hp/profile.png) |
| QA-08 | Beranda | Web | Pil status hero "Aman" tertata rusak: ikon menimpa nominal dan pil jatuh di bawah angka; kartu Catat Cepat: ikon dan judul bertumpuk janggal, label melayang | Sedang | web/home.png |
| QA-09 | Transaksi | Web | Dua tombol "＋ Catat" (topbar + halaman) dan satu kolom filter kosong tanpa label di baris filter tanggal | Rendah | web/tx.png |
| QA-10 | Transaksi | HP | Slot ikon kosong (kotak krem kosong) di kiri setiap baris filter | Rendah | hp/tx.png |
| QA-11 | Laporan, Dompet | Semua | Sub-label dompet mengulang tipe sebagai nama ("Tunai · Tunai", "E-Wallet · E-Wallet") | Rendah | web/report.png, hp/wallets.png |
| QA-12 | Beranda | Web | Sparkline kartu statistik tampak seperti garis acak saat data minim (satu-dua titik menjadi zigzag tajam) | Rendah | web/home.png |
| QA-13 | Landing | Semua | Mockup aplikasi memakai sapaan bernama orang asli ("Selamat siang, Aan") — data contoh menyaru sebagai data pengguna | Rendah | publik/landing-hp.png |
| QA-14 | Transaksi | HP | Judul "Transaksi · 3 transaksi" membungkus janggal ("· 3" menggantung di akhir baris) | Rendah | hp/tx.png |
| QA-15 | Laporan, Berulang, Catat | Semua | Kontrol tanggal/bulan bawaan peramban mengikuti locale perangkat (di uji: mm/dd/yyyy dan "2026-11", bukan "November 2026" seperti desain) | Rendah (info) | hp/report.png, hp/recurring.png |

## Ringkasan Tahap 1
- Kritis: 0 · Tinggi: 3 (QA-01 butuh backend; QA-02, QA-03 frontend) · Sedang: 5 · Rendah: 7
- Tidak ditemukan: galat konsol, request gagal, navigasi salah tujuan, scroll horizontal di dalam aplikasi.
- Temuan fungsional menyusul dari Tahap 2 (tes E2E) dan ditambahkan sebagai QA-16+.
| QA-16 | Catat Cepat | Semua | Frasa contoh desain sendiri ("ojol 12rb", "kopi 150k", "pulsa 25.000") hanya menjadi draf (keyakinan 0,70–0,75 < ambang simpan otomatis 0,8) padahal nominal + kategori tertebak benar dari kata kunci bawaan — alur unggulan terasa rusak | Tinggi | qa_gap.py: draf ojol={12000, Transportasi, 0.7}, pulsa={25000, Pulsa & Data, 0.75} |
| QA-17 | Semua formulir | Semua | Pesan validasi bawaan Laravel masih bahasa Inggris ("The note field must not be greater than 255 characters.", "The selected frequency is invalid.") dan tampil apa adanya ke pengguna | Sedang | Respons 422 API |
| QA-18 | Berulang | Semua | Formulir menawarkan 4 frekuensi (Harian/Mingguan/Bulanan/Tahunan) tetapi API hanya menerima `weekly`/`monthly` — memilih Harian/Tahunan selalu gagal 422 | Tinggi | qa_gap2.py: daily=422, yearly=422; RecurringController Rule::in(['weekly','monthly']) |
