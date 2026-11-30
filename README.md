# Tabungly

**Uang terkumpul, tumbuh bersama.**

Tabungly adalah aplikasi pencatat keuangan pribadi: catat uang masuk dan keluar semudah mengirim pesan, kelola banyak dompet, pantau target tabungan, dan dapatkan ringkasan bulanan — semua dari satu aplikasi web yang bisa dipasang di HP (PWA).

**Coba langsung:** https://tabungly.me

## Fitur

- **Catat cepat** — ketik bebas seperti "nasi padang 25rb", aplikasi yang menguraikannya jadi transaksi.
- **Multi-dompet** — Tunai, E-Wallet, Bank, dan dompet kustom; saldo selalu dihitung dari transaksi, tidak pernah disimpan mentah.
- **Pindah saldo** antar dompet tanpa mengotori hitungan pemasukan/pengeluaran.
- **Target tabungan** dengan setoran dan cincin progres.
- **Transaksi berulang** — harian, mingguan, bulanan, tahunan, lengkap dengan pengingat tagihan.
- **Split bill** dan **ekspor** laporan (CSV/PDF).
- **Analisis AI** bulanan dari data agregat (bukan data mentah), atas permintaan pengguna.
- **Keamanan** — verifikasi email wajib, autentikasi dua faktor (TOTP) dengan kode pemulihan, dan sesi per perangkat yang bisa dicabut.
- **PWA** — bisa dipasang di layar utama, bekerja luring untuk cangkang aplikasi.

## Teknologi

- Laravel 13 (REST API + Sanctum) dan SQLite
- Frontend vanilla JavaScript (tanpa framework), satu halaman (SPA) yang juga PWA
- Desain: sistem kaca cair (liquid glass) dengan identitas hijau Tabungly — Forest `#0F5D4E`, Sage `#34A853`, Mint `#B6F2D7`, Cream `#FAFAF8`

## Menjalankan secara lokal

Butuh PHP 8.4+ dan Composer.

```bash
git clone https://github.com/afarhnn/tabungly.git
cd tabungly
composer install
cp .env.example .env
php artisan key:generate
touch database/database.sqlite
php artisan migrate
php artisan serve
```

Buka aplikasi di `http://127.0.0.1:8000/app`.

## Lisensi

MIT — lihat [LICENSE](LICENSE). Silakan pakai, ubah, dan kembangkan; cantumkan pemberitahuan hak ciptanya.
