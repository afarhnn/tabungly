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
