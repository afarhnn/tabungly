# MoneyLog — Sistem Desain

Dokumen ini mencatat keputusan desain MoneyLog agar tampilan konsisten dan tidak
bergeser ke pola generik. Identitas berasal dari papan merek pemilik (26 Nov 2026):
logo orbit dua busur + huruf M pita berpanah, digambar ulang sebagai SVG vektor.

## Warna

| Token | Nilai | Peran |
|---|---|---|
| `--bg` | `#FFF3E0` | Latar krem aplikasi |
| `--ink` | `#1F1F1F` | Teks utama & permukaan gelap (hero dompet, sidebar aktif, tombol utama) |
| `--olive`* | `#FF6B00` | Oranye utama — aksen, hanya di momen kunci |
| `--khaki`* | `#FF9F1C` | Oranye aksen sekunder (tag, penanda di permukaan gelap) |
| `--muted` | `#7D6C57` | Teks sekunder — kontras ±4,6:1 di atas krem |
| `--line` | `#F5DFC4` | Garis tepi kartu & pemisah |
| `--soft` | `#FFEDD6` | Isian isian formulir & permukaan lembut |
| `--green` | `#2F7D4F` | Semantik pemasukan |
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
