@extends('layouts.public')

@section('title', 'Kebijakan Privasi — Tabungly')

@section('content')
<div class="prose">
  <h1>Kebijakan Privasi</h1>
  <p style="color:var(--muted)">Terakhir diperbarui: 27 November 2026</p>

  <p>Tabungly adalah aplikasi pencatat keuangan pribadi. Halaman ini menjelaskan data apa yang kami simpan, untuk apa, dan kendali apa yang Anda punya atas data tersebut.</p>

  <h2>Data yang kami simpan</h2>
  <ul>
    <li><strong>Akun</strong>: nama, alamat email, kata sandi (tersimpan sebagai hash satu arah — kami tidak bisa membacanya), dan foto profil bila Anda mengunggahnya.</li>
    <li><strong>Catatan keuangan</strong>: dompet, kategori, dan transaksi yang Anda buat sendiri di aplikasi.</li>
    <li><strong>Masukan</strong>: pesan yang Anda kirim lewat formulir masukan.</li>
  </ul>

  <h2>Yang TIDAK kami lakukan</h2>
  <ul>
    <li>Kami <strong>tidak terhubung ke rekening bank, e-wallet, atau kartu Anda</strong>. Semua catatan berasal dari yang Anda ketik.</li>
    <li>Kami tidak menjual atau membagikan data Anda ke pihak ketiga untuk iklan.</li>
    <li>Tidak ada iklan dan tidak ada pelacak iklan di aplikasi.</li>
  </ul>

  <h2>Analisis AI</h2>
  <p>Fitur Analisis AI hanya mengirim <strong>data agregat</strong> ke penyedia model AI (OpenRouter): total pemasukan/pengeluaran, total per kategori, dan perbandingan dengan bulan sebelumnya. Catatan transaksi mentah, nama dompet, nama, dan email Anda <strong>tidak pernah dikirim</strong>. Nama kategori yang Anda buat sendiri disamarkan menjadi label generik ("Kategori kustom") sebelum dikirim, dan arus pindah saldo serta utang/piutang tidak ikut dihitung. Fitur ini hanya berjalan saat Anda menekan tombolnya.</p>
  <p>Model yang dipakai adalah model gratis pihak ketiga yang dirutekan lewat OpenRouter. Penyedia model dapat memproses — dan sesuai kebijakannya mungkin menyimpan — data masukan yang diterimanya; karena itu yang dikirim memang dibatasi hanya angka agregat tanpa identitas. Bila Anda tidak nyaman, cukup jangan jalankan Analisis AI: seluruh fitur lain tidak mengirim apa pun ke penyedia AI.</p>

  <h2>Email</h2>
  <p>Email hanya dipakai untuk verifikasi akun, pengaturan ulang kata sandi, dan balasan masukan bila Anda meminta. Kami tidak mengirim email pemasaran.</p>

  <h2>Keamanan</h2>
  <p>Koneksi ke Tabungly selalu terenkripsi (HTTPS). Kata sandi disimpan sebagai hash. Akses ke server dibatasi dan database dicadangkan secara berkala.</p>

  <h2>Kendali Anda</h2>
  <ul>
    <li>Anda bisa mengunduh seluruh transaksi Anda kapan saja (CSV/PDF) dari dalam aplikasi.</li>
    <li>Anda bisa <strong>menghapus akun beserta seluruh datanya secara permanen</strong> dari halaman Profil. Penghapusan tidak bisa dibatalkan.</li>
  </ul>

  <h2>Kontak</h2>
  <p>Pertanyaan soal privasi bisa disampaikan lewat formulir masukan di <a href="/">halaman depan</a> atau dari menu Profil di dalam aplikasi.</p>
</div>
@endsection
