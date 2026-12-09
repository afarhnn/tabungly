@extends('layouts.public')

@section('title', 'Bantuan — Tabungly')

@section('content')
<h1>Bantuan</h1>
<p style="color:var(--muted)">Pertanyaan yang paling sering diajukan. Masih buntu? Kirim masukan dari formulir di <a href="/">halaman depan</a> atau menu Profil di aplikasi.</p>

<details>
  <summary>Bagaimana cara mencatat transaksi paling cepat?</summary>
  <p>Di Beranda ada kolom <strong>Catat cepat</strong>. Ketik seperti mengirim pesan, misalnya “nasi padang 25rb”, “ojol 12rb”, atau “gajian 3jt”, lalu tekan <em>Urai &amp; simpan</em>. Nominal, jenis, dan kategori ditebak otomatis; bila kurang yakin, aplikasi menampilkan draf untuk Anda periksa dulu.</p>
</details>

<details>
  <summary>Saya lupa kata sandi. Bagaimana cara masuk lagi?</summary>
  <p>Di halaman masuk, klik <strong>Lupa kata sandi?</strong>, masukkan email Anda, dan ikuti tautan yang kami kirim ke email. Tautan berlaku terbatas, jadi segera dipakai. Bila email tidak sampai, periksa folder spam, lalu coba lagi setelah beberapa menit.</p>
</details>

<details>
  <summary>Untuk apa verifikasi email?</summary>
  <p>Verifikasi membuktikan email itu benar milik Anda, supaya pengaturan ulang kata sandi aman. Aplikasi tetap bisa dipakai sebelum verifikasi; status dan tombol kirim ulang ada di halaman <strong>Profil</strong>.</p>
</details>

<details>
  <summary>Apa itu dompet, dan bisakah menambah dompet baru?</summary>
  <p>Dompet adalah tempat uang Anda: Tunai, E-Wallet, dan Bank dibuatkan otomatis saat mendaftar. Anda bisa menambah, mengubah nama, dan menghapus dompet dari menu <strong>Dompet</strong>. Saldo dompet dihitung dari seluruh transaksinya ditambah saldo awal yang Anda tetapkan.</p>
</details>

<details>
  <summary>Bagaimana mengatur kos atau langganan agar tercatat sendiri?</summary>
  <p>Buka menu <strong>Transaksi Berulang</strong>, buat pola baru (nominal, dompet, kategori, mingguan/bulanan, dan tanggal berikutnya). Setelah itu transaksi dibuat otomatis tiap periode, dan Beranda mengingatkan Anda beberapa hari sebelum jatuh tempo.</p>
</details>

<details>
  <summary>Apakah data saya dibaca AI?</summary>
  <p>Tidak dalam bentuk mentah. Analisis AI hanya menerima total dan ringkasan per kategori — tanpa catatan, tanpa nama dompet, tanpa identitas Anda. Penjelasan lengkap ada di <a href="/privasi">Kebijakan Privasi</a>.</p>
</details>

<details>
  <summary>Bagaimana mengunduh data saya?</summary>
  <p>Di menu <strong>Transaksi</strong> atau <strong>Laporan</strong> ada tombol unduh CSV dan PDF per bulan. Berkas itu milik Anda sepenuhnya.</p>
</details>

<details>
  <summary>Bagaimana memasang Tabungly di HP?</summary>
  <p>Buka Tabungly di browser HP, lalu pilih menu <strong>“Instal aplikasi”</strong> atau <strong>“Tambahkan ke Layar utama”</strong>. Tabungly akan tampil seperti aplikasi biasa dengan ikonnya sendiri.</p>
</details>

<details>
  <summary>Saya kehilangan aplikasi authenticator dan kode cadangan 2FA. Bagaimana memulihkan akun?</summary>
  <p>Pemulihan 2FA diproses <strong>manual oleh pemilik Tabungly</strong> agar tidak bisa disalahgunakan orang lain:</p>
  <ol>
    <li>Di layar verifikasi 2 langkah (sesudah memasukkan kata sandi), ketuk <strong>“Minta pemulihan 2FA”</strong>. Permintaan Anda tercatat dan diteruskan ke pemilik. Anda juga bisa mengirim permintaan dari <strong>email yang terdaftar</strong> di akun Anda.</li>
    <li>Pemilik memverifikasi bahwa permintaan benar datang dari pemilik email terdaftar itu.</li>
    <li>Bila sah, pemilik menonaktifkan 2FA akun Anda dan prosesnya tercatat di jejak keamanan akun. Anda menerima email pemberitahuan bahwa 2FA telah diatur ulang.</li>
    <li>Masuk kembali dengan kata sandi, lalu aktifkan lagi verifikasi 2 langkah dari <strong>Profil &gt; Keamanan</strong> dan simpan kode cadangan yang baru di tempat aman.</li>
  </ol>
  <p>Selama 2FA masih aktif dan Anda tidak bisa melewati verifikasi, akun tidak dapat dibuka dengan cara lain — ini disengaja demi keamanan data keuangan Anda.</p>
</details>

<details>
  <summary>Bagaimana menghapus akun saya?</summary>
  <p>Di halaman <strong>Profil</strong> ada zona <strong>Hapus akun</strong>. Penghapusan bersifat permanen: akun, dompet, transaksi, dan foto Anda hilang dan tidak bisa dikembalikan.</p>
</details>
@endsection
