@extends('layouts.public')

@section('title', 'Email Terverifikasi — MoneyLog')

@section('content')
<div class="card" style="max-width:480px; margin:3rem auto; text-align:center">
  <div style="font-size:2.4rem">✅</div>
  <h1>Email terverifikasi</h1>
  <p style="color:var(--muted)">Terima kasih — alamat email Anda sudah terverifikasi. Akun MoneyLog Anda kini terlindungi penuh, termasuk fitur atur ulang kata sandi lewat email.</p>
  <a class="btn orange" href="/app/">Buka MoneyLog</a>
</div>
@endsection
