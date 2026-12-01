# Audit UX Tabungly — Prinsip Norman, Laws of UX, Gestalt, CRAP, Pola Komponen

Tanggal: 1 Des 2026. Cabang: `feat/ux-laws`. Metode: screenshot Playwright 390×844, 1265×550, 1920×900 (`design/ux/render/before/`), probe ukuran sentuh terukur, pemindaian kode (app.js/index.html/styles.css), dan axe-core (kontras + ARIA) pada Beranda/Transaksi/Profil.

## Ringkasan jujur

Fondasi UX aplikasi ini sudah kuat — banyak prinsip ternyata sudah diterapkan dari tahap-tahap sebelumnya. Yang ditemukan adalah sejumlah pelanggaran spesifik, kebanyakan soal ukuran target sentuh di mobile dan satu aksi destruktif tanpa konfirmasi. Tabel di bawah hanya memuat yang bermasalah, ditambah catatan "sudah baik" agar tidak diubah tanpa sengaja.

## Sudah baik (jangan diubah)

| Area | Bukti |
|---|---|
| Konfirmasi aksi destruktif | `confirmDialog()` dipakai untuk hapus transaksi (semua pintu masuk), hapus dompet, hapus kategori, hapus target, batalkan setoran, hapus pola berulang, hapus foto, hapus riwayat AI, hapus massal, dan hapus akun (kata sandi + ketik "HAPUS"). Tombol menyebut aksinya ("Hapus", "Ya, batalkan"), bukan "Ya" generik. |
| Snackbar | Satu mekanisme global (`toast`/`toastAction`) dengan aksi **Urungkan** untuk hapus transaksi, transfer, dan catat cepat — mengembalikan data lewat endpoint buat yang sudah ada. |
| Loading form | `setBusy()` (tombol nonaktif + label "Memproses…") dipakai di 35 titik alur form/auth. |
| Feedback tekan | `button:active { transform: scale(.985) }` global sudah ada. |
| Kontras | axe-core: **nol** pelanggaran kontras serius/kritis di Beranda, Transaksi, Profil (desktop). Palet teks (Ink #0F172A, Muted #475569, Forest #0F5D4E, Merah #B3261E) lolos AA; Slate #94A3B8 hanya untuk ikon/placeholder. |
| Hick's Law | Sidebar tergrup UTAMA (4) / FITUR (4) + Setting — di bawah 7 per grup; mobile memakai "Semua Fitur" sebagai progressive disclosure. |
| Constraints dasar | `inputmode="numeric"` di field nominal utama; parser teks bebas menerima "25rb"/"25.000"/"25000"; tanggal memakai picker, bukan teks bebas. |
| Empty state | Target, Transaksi, Dompet, Berulang punya empty state ber-CTA. |
| Mapping | Ikon Masuk = panah turun-kiri (hijau), Keluar = panah naik-kanan (merah) konsisten di ubin Fitur dan daftar. |
| Common Region | Kartu-dalam-kartu di Profil web sudah dinetralkan (panel tertanam transparan, bukan box-in-box visual). |

## Pelanggaran (diurutkan sesuai prioritas brief)

### (a) Aksi utama sulit ditekan — Fitts's Law

| # | Layar/elemen | Pelanggaran (terukur di 390×844) | Perbaikan | Status |
|---|---|---|---|---|
| A1 | Semua layar mobile: `.view-back` 40px, `.month-btn` 36–44px, select filter Transaksi 42px, `.small-btn` 44px, lonceng mobile 44px | Di bawah minimum 48px untuk `pointer: coarse` | Lapisan CSS `pointer: coarse` ≤1024px: min-height/min-width 48px untuk kontrol-kontrol ini | **Selesai** |
| A2 | Target (mobile): tombol baris Setor/Detail/Ubah/Hapus 42px; field form 47px | Di bawah 48px | Ikut lapisan A1 (`.btn` di dalam kartu daftar + input form) | **Selesai** |
| A3 | Beranda (mobile): `#fitur-all` "Lihat semua ›" tinggi 24px | Target teks terlalu kecil | Area sentuh diperluas ke 48px (min-height + inline-flex) di lapisan coarse | **Selesai** |
| A4 | Kategori (mobile): chip tipe berbentuk SPAN 29px | Kecil dan bukan elemen tombol (affordance lemah) | Min-height 48px di lapisan coarse; tampil sebagai pill yang jelas | **Selesai** |
| A5 | Desktop: chip filter & chip form ±29–36px | Di bawah 40px yang diminta brief untuk desktop | Min-height 40px untuk chip interaktif pada ≥1024px | **Selesai** |

### (b) Feedback

| # | Elemen | Pelanggaran | Perbaikan | Status |
|---|---|---|---|---|
| B1 | `.btn.primary:active { background: #000 }` (styles.css:161) | Tombol utama berubah **hitam** saat ditekan — feedback salah warna, di luar palet | Ganti ke Forest lebih gelap (#0A3D33) | **Selesai** |
| B2 | Pressed state global scale(.985) | Terlalu samar untuk terasa sebagai respons (brief menyarankan ±0.97) | Samakan 0.97 + transisi 120ms; nonaktif saat `prefers-reduced-motion` | **Selesai** |
| B3 | Form data utama (transaksi, dompet, kategori, target, setoran, berulang, transfer) | Tidak semua form memakai `setBusy` sehingga tombol kirim masih bisa ditekan dua kali | Pastikan form utama (transaksi, dompet, target, berulang, transfer, catat cepat) memakai `setBusy` | **Selesai** |

### (c) Aksi destruktif tanpa konfirmasi

| # | Elemen | Pelanggaran | Perbaikan | Status |
|---|---|---|---|---|
| C1 | **Keluar** (sidebar web + menu Profil mobile) | Langsung keluar tanpa dialog apa pun — satu-satunya aksi destruktif tanpa konfirmasi; brief secara eksplisit memasukkan "keluar" | `confirmDialog` "Keluar dari Tabungly?" dengan tombol aksi bernama "Keluar" (gaya non-danger); `confirmDialog` diperluas opsi `danger` agar tombolnya tidak merah | **Selesai** |

### (d) Hierarki, grouping, konsistensi istilah (Conceptual Model)

| # | Elemen | Pelanggaran | Perbaikan | Status |
|---|---|---|---|---|
| D1 | Judul web Target: "Target Tabungan" vs sidebar/mobile: "Target" | Dua istilah untuk satu konsep | Samakan menjadi "Target" (judul + aria-label web) | **Selesai** |
| D2 | Teks bantu "+ Tambah dompet": "Rekening bank, e-wallet, atau tunai" | Istilah "Rekening" menyimpang dari nama tipe resmi (Bank, E-Wallet, Tunai) | Ubah menjadi "Bank, e-wallet, atau tunai" | **Selesai** |
| D3 | Beranda: 1 temuan axe `aria-required-children` | Struktur role tidak lengkap pada satu komponen | Periksa dan perbaiki atribut role/aria pada komponen terkait | **Selesai** |

### (e) Constraints & discoverability

| # | Elemen | Pelanggaran | Perbaikan | Status |
|---|---|---|---|---|
| E1 | Form transaksi: tanggal bisa dipilih di masa depan | Transaksi masa depan mengacaukan ringkasan periode berjalan | `max` = hari ini pada input tanggal form transaksi (form web + mobile). Tidak diterapkan pada Berulang/Target (tenggat memang masa depan) | **Selesai** |
| E2 | Profil: ganti/hapus foto lewat klik/tekan-lama avatar | Gesture tanpa petunjuk apa pun | Keterangan kecil di bawah avatar: "Ketuk foto untuk mengubah atau menghapus" | **Selesai** |
| E3 | Focus-visible | Dicurigai belum seragam | Ternyata **sudah baik**: rule global `:focus-visible { outline: 2px solid #0F5D4E; outline-offset: 2px }` sudah ada di styles.css — tidak diubah | Sudah baik |

## Rekomendasi yang butuh backend (TIDAK dikerjakan, sesuai batasan)

1. **Undo untuk hapus dompet/kategori/target**: butuh soft-delete + endpoint restore di API. Saat ini hanya transaksi yang bisa di-urungkan karena pembuatan ulangnya aman dari payload yang sama; menghapus dompet/kategori yang sudah terhubung transaksi tidak bisa dibuat ulang dengan ID yang sama.
2. **Badge jumlah notifikasi real-time** di lonceng web/mobile: saat ini titik indikator statis; angka akurat butuh endpoint hitung yang ringan atau websocket.

## Catatan pengukuran untuk verifikasi

- Assertion "spacing kelipatan 4" akan diukur pada elemen kunci (padding kartu, gap daftar, margin seksi). Nilai warisan seperti 6px/10px/14px pada komponen kecil dicatat sebagai pengecualian, tidak ditulis ulang massal (bertentangan dengan "perubahan sehalus mungkin").
- Assertion kontras memakai axe-core (sudah bersih) + pemeriksaan manual pasangan teks kecil.
- Regresi responsif: matriks `scripts/responsive-check.py` harus tetap pada hasil fluid (desktop semua lolos).
