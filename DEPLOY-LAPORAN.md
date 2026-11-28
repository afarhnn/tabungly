# Laporan Deploy — Rilis QA MoneyLog

Tanggal deploy: **Sabtu, 28 Nov 2026, ±14.26–14.35 WIB** · Commit dideploy: `8ecf798` (merge `polish/ui-qa`) · Tag: **`v-qa-2026-11-28`** · Titik rollback: `96abbe1` (stage 19).
Status: **LIVE terverifikasi HTTP**. Smoke test fungsional produksi **DITUNDA atas keputusan Sir (28 Nov 2026 14.53 WIB: "deploy saja sudah cukup")** — bukan karena gagal; dua percobaan terputus timeout jaringan di jalur VM Luis dan tidak ada data uji yang tertinggal (basis data produksi dicek bersih). Seluruh perilaku yang akan di-smoke sudah terbukti di server dev berkode identik lewat gerbang tes di bawah.

## 1. Ringkasan
Branch `polish/ui-qa` (13 perbaikan frontend hasil audit QA) ditambah 4 perbaikan backend sisa temuan (QA-01, QA-16, QA-17, QA-18) digabung ke main dan dideploy. Service worker naik v22 → **v23**. Satu migrasi berjalan: pelebaran CHECK frekuensi berulang. Locale aplikasi produksi diset `id` (dari `en`) agar pesan validasi Indonesia aktif — satu-satunya perubahan `.env`, sesuai perintah tugas [D]; tidak ada kunci/SMTP yang disentuh.

## 2. Per temuan
| ID | Perubahan | Berkas | Bukti tes |
|----|-----------|--------|-----------|
| QA-01 | Cast tanggal kalender → `date:Y-m-d` (Transaction.date, SavingsGoal.deadline, RecurringTransaction.next_run, GoalDeposit.date). Audit frontend lebih dulu: semua konsumen memakai `slice(0,10)`/parse tanggal-saja sehingga tidak ada kompensasi ganda; data lama tidak dimigrasi (nilai DB sudah tanggal yang benar, hanya serialisasinya yang bergeser) | 4 model | qa_fix_tests [A] 6/6: pulang-pergi persis `2026-11-28` untuk transaksi/tenggat/setoran/next_run + CSV; uji zona waktu (Jakarta, America/Los_Angeles, Pacific/Auckland): label hari "Sabtu, 28 Nov" identik di ketiganya |
| QA-18 | Validasi menerima `daily`/`yearly`; `advanceFrom()`: daily +1 hari, yearly +1 tahun (29 Feb → 28 Feb tahun non-kabisat); migrasi `2026_11_28_000001` membangun ulang tabel untuk melepas CHECK lama (data utuh, rollback diuji) | RecurringController, RecurringTransaction, migrasi baru | qa_fix_tests [B] 10/10: 4 frekuensi diterima; mesin mengejar 3 periode terlewat (harian 4 termasuk hari ini); rantai tahunan 2024-02-29 → 2025-02-28 → 2026-02-28; next_run maju benar. qa_gap2 8/8 |
| QA-16 | Skor parser: kata kunci bawaan pasti (nominal valid + kategori tunggal) +0,30 (dari +0,15); bila ≥2 kategori bawaan berbeda cocok → hanya +0,05 (tetap draf). Ambang 0,8 dan pembelajaran dari koreksi tidak diubah | `app/Services/TransactionParser.php` | qa_fix_tests [C] 12/12: "ojol 12rb", "kopi 18rb", "pulsa 50rb", "nasi padang 25rb", "gajian 3jt" tersimpan otomatis; "kopi bensin 20rb" (konflik), "sesuatu 30rb", "150k" tetap draf; nominal 150k/1,5jt/25.000 terbaca benar; tanpa nominal 422 |
| QA-17 | `lang/id/validation.php` (pesan + atribut ramah) dan `lang/id/auth.php` dibuat; default locale config → `id`, fallback `en`; `.env` dev & produksi `APP_LOCALE=id` | lang/id/*, config/app.php, .env | qa_fix_tests [D] 3/3: pesan 422 daftar/transaksi/berulang berbahasa Indonesia, tidak ada sisa pesan bawaan Inggris pada endpoint yang diuji |
| QA-15 | Tetap tidak diubah (kontrol tanggal native mengikuti locale perangkat) — keputusan sesuai brief | — | Dicatat |

## 3. Gerbang & hasil tes (kode final, server dev)
- apitest **45/45** · apitest16b **8/8** · e2e11 **28/28** · e2e12 **11/11** · e2e15 **21/21** · e2e14 **36/36** · e2e16 **31/31** · qa_gap **31/31** · qa_gap2 **8/8** · qa_fix_tests **34/34** — semua 100%.
- `php artisan test`: 2/2 lulus. Migrasi: naik/turun bersih, integrity ok, 51 pola dev utuh.
- Audit visual akhir (kode final): 43 layar, **0 galat JS, 0 overflow horizontal**.
- Uji tanggal lintas zona waktu: **lulus 3/3 zona**.
- Perapian tes [F]: jeda throttle ditambahkan di sisi suite (apitest tidur 62 dtk sebelum blok 2FA; qa_gap 45 dtk di awal) — limiter produksi tidak diubah. Tiga pemeriksaan usang di qa_gap diperbaiki ekspektasinya (catatan maks 255 huruf, ID setoran dari respons, payload `next_run`). Catatan insiden: satu run apitest yang terputus di tengah meninggalkan 2FA fixture qa1 aktif di DB dev; dimatikan langsung di DB dev (hanya data uji) dan run berikutnya bersih 45/45.

## 4. Cadangan & rollback
- Cadangan pra-deploy: **`/home/farhan/backups/db-20261128-1426.sqlite.gz`** (17.190 bita) — dibuat manual sebelum deploy, `PRAGMA integrity_check` pada salinannya: **ok** (4 pengguna, 1 pola).
- Titik rollback kode: `96abbe1`. Prosedur rollback: reset server ke commit itu + `config:cache`/`route:cache` + reload FPM; basis data hanya dipulihkan bila migrasi terbukti merusak (migrasi bersifat pelebaran CHECK dan sudah diuji turun-naik).

## 5. Smoke test produksi
- Bagian pasif **SELESAI**: `/`, `/privasi`, `/syarat`, `/bantuan`, `/app/`, `/up` → **200**; `/app/sw.js` menyajikan **moneylog-v23**; locale terbaca `id`; migrasi tercatat DONE di produksi; jumlah pengguna produksi tetap 4 (tidak ada akun uji tertinggal).
- Bagian fungsional (daftar → verifikasi → masuk → Catat Cepat → tanggal → pola harian/tahunan → pesan 422 → hapus akun QA): **DITUNDA atas keputusan Sir**. Risiko dinilai rendah: seluruh alur yang sama lulus di dev berkode identik (gerbang di atas), dan produksi sudah menyajikan aset + API dari commit yang sama.

## 6. Keputusan & asumsi yang diambil
- Frontend tidak diubah untuk QA-01: audit membuktikan pola parse-nya memang tanggal-saja; mengubah backend saja menghilangkan pergeseran tanpa risiko geser ganda.
- Nominal telanjang tanpa kata kunci ("150k") tetap menjadi draf (kategori tebakan "Lainnya") — yang dinaikkan hanya kata kunci bawaan yang pasti, sesuai bunyi tugas [C].
- `composer install` tidak dijalankan: tidak ada perubahan dependensi pada rilis ini (composer.lock sama); langkah cache mengikuti prosedur aman yang terbukti (config/route cache + view:clear + kepemilikan views) alih-alih `optimize` penuh yang pernah gagal soal izin berkas.
- Migrasi pelebaran CHECK memakai bangun-ulang tabel (satu-satunya cara di SQLite) dengan skema identik; diuji di salinan + DB dev termasuk rollback sebelum menyentuh produksi.

## 7. Risiko tersisa & pantauan 24 jam
- Smoke fungsional produksi belum dijalankan (keputusan Sir) — bila ada keluhan pengguna soal daftar/catat, itu pemeriksaan pertama yang dijalankan.
- Pengguna lama dengan service worker v21/v22 akan menerima v23 pada kunjungan berikutnya (mekanisme pembaruan standar PWA).
- Pola berulang produksi (1 pola) kini mendukung 4 frekuensi; mesin 00.10 tidak berubah jalurnya.
- Pemantau uptime 6 jam (cron Luis) tetap berjalan dan diam selama sehat.

## 8. Langkah berikutnya
1. Smoke test produksi fungsional — kapan pun Sir berkenan (skrip siap: `smoke_prod.py`, akun sekali pakai yang menghapus dirinya sendiri).
2. Lighthouse dari Chrome di laptop Sir (target Performance ≥85, Accessibility ≥95).
3. Port sisa layar Stitch (antrean stage 18b) sebagai pekerjaan terpisah.
4. Klaim domain **moneylog.me** ≥ 30 Nov 2026 ±07.38 WIB (pengingat sudah terpasang), lalu Luis mengerjakan DNS + sertifikat + ganti alamat aplikasi.
