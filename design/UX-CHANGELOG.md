# Changelog UX Tabungly — Penerapan Prinsip Norman / Laws of UX / Gestalt / CRAP

Tanggal: 1 Des 2026. Cabang: `feat/ux-laws` (di atas `fix/responsive-web`). Audit: [UX-AUDIT.md](UX-AUDIT.md).
Screenshot sebelum/sesudah: `design/ux/render/before/` dan `design/ux/render/after/` (390×844, 1265×550, 1920×900 × 9 layar).
Skrip verifikasi: `scripts/ux-check.py` (dialog keluar, tanggal maks, anti dobel-kirim) + probe ukuran sentuh + axe-core + matriks responsif.

## Kesimpulan audit (penting)

Sebagian besar prinsip ternyata **sudah diterapkan** sebelum tugas ini: konfirmasi untuk semua aksi hapus (dengan tombol bernama aksi), snackbar global tunggal dengan Urungkan, `setBusy` untuk loading form auth, empty state ber-CTA, grup navigasi ≤7, kontras AA bersih menurut axe-core, dan rule `:focus-visible` global. Perubahan di bawah ini hanya menutup celah yang benar-benar ditemukan — tidak ada redesign.

## Perubahan per layar

### Semua layar (global)
- **Fitts (A1–A4)** — lapisan `pointer: coarse` ≤1024px: target sentuh minimum 48px untuk tombol kembali, tombol bulan, tombol tutup sheet, lonceng, tombol "Lihat semua", chip kategori, tombol aksi baris Target/Berulang, select filter, dan semua field form. Terukur: elemen interaktif <48px di 9 layar mobile turun dari **34 → 0**.
- **Fitts desktop (A5)** — chip interaktif (`.cat-chip`, `.chip-btn`, `.filter-chip`) minimum 40px tinggi pada ≥1024px.
- **Feedback (B1)** — `.btn.primary:active` tidak lagi hitam (`#000` → Forest gelap `#0A3D33`).
- **Feedback (B2)** — state ditekan diseragamkan scale 0.97 dengan transisi, dan dimatikan saat `prefers-reduced-motion`.
- **Feedback (B3)** — penjaga kirim ganda global: setiap submit form kini menonaktifkan tombol kirim ("Memproses…") sampai umpan balik (toast/pesan error) muncul atau maks 3 detik; `setBusy` dibuat idempoten agar aman berdampingan dengan pemakaian eksplisit yang sudah ada. Terbukti terukur: tombol nonaktif + label "Memproses…" selama request berjalan, pulih sesudahnya.
- **ARIA (D3)** — wadah titik pemilih dompet web: `role="tablist"` → `role="group"` (tombolnya bukan tab); area sentuh titik diperluas pada perangkat sentuh tanpa mengubah tampilan. axe-core kini **0 pelanggaran serius/kritis** di Beranda/Transaksi/Profil (sebelumnya 1).

### Profil & sidebar (web + mobile)
- **Konfirmasi (C1)** — **Keluar** kini membuka dialog "Keluar dari Tabungly?" dengan tombol aksi bernama "Keluar" (gaya primary, bukan merah — keluar bukan aksi hapus). `confirmDialog` diperluas opsi `danger`; semua dialog hapus yang ada tidak berubah. Logout otomatis karena sesi kedaluwarsa tetap tanpa dialog.
- **Discoverability (E2)** — keterangan "Ketuk foto profil untuk mengubah atau menghapus foto." di bawah info akun (gesture klik/tekan-lama avatar sebelumnya tanpa petunjuk).

### Transaksi
- **Constraints (E1)** — input tanggal form transaksi (mobile + modal web) diberi `max` = hari ini; transaksi masa depan tidak bisa dibuat tanpa sengaja. Berulang dan Target tidak dibatasi (tenggat memang masa depan).

### Target
- **Conceptual Model (D1)** — judul diseragamkan menjadi **"Target"** di semua tempat (judul layar mobile, breadcrumb web, aria-label daftar). Sebelumnya web memakai "Target Tabungan" sementara sidebar/mobile memakai "Target".

### Dompet
- **Conceptual Model (D2)** — teks bantu tombol tambah dompet: "Rekening bank, e-wallet, atau tunai" → "**Bank, e-wallet, atau tunai**", selaras nama tipe dompet resmi.

## Verifikasi (terukur)

| Pemeriksaan | Hasil |
|---|---|
| Ukuran sentuh mobile (9 layar, `pointer: coarse`) | **0 elemen interaktif < 48px** (sebelumnya 34) |
| Dialog Keluar | Muncul dengan scrim, tombol "Keluar" non-danger; Batal mempertahankan sesi |
| Anti dobel-kirim | Tombol nonaktif + "Memproses…" selama proses, pulih setelah selesai |
| Tanggal transaksi | `max` == hari ini |
| axe-core (Beranda/Transaksi/Profil) | **0 pelanggaran serius/kritis** (kontras + ARIA) |
| Regresi responsif (matriks Chromium 152 sel) | **140/152 — identik dengan baseline fluid**; 12 sisa adalah label mikro mobile bawaan desain (di luar cakupan kedua tugas) |
| Selisih piksel 1920×900 sebelum/sesudah | Beranda 0,001% (jitter antialiasing teks), Transaksi 0,000%, Profil 0,000% |
| Console | Bersih di semua tangkapan |

## Rekomendasi yang butuh backend (tidak dikerjakan)

1. **Undo untuk hapus dompet/kategori/target** — butuh soft-delete + endpoint restore di API. Saat ini hanya transaksi yang dapat di-urungkan (pembuatan ulang dari payload yang sama aman); dompet/kategori yang terhubung transaksi tidak bisa dibuat ulang dengan ID sama.
2. **Badge angka notifikasi real-time** pada lonceng — butuh endpoint hitung ringan; saat ini indikator titik statis.

## Commit

`9a10571` Fitts · `98c56e5` + `416ca21` Feedback · `ec3f63b` Konfirmasi Keluar · `2444cb7` Konsistensi istilah + constraints + petunjuk · `e526ab5` ARIA.
