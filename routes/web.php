<?php

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

// Halaman depan publik Tabungly (aplikasi PWA tetap di /app/).
Route::view('/', 'landing')->name('home');
Route::view('/privasi', 'privasi')->name('privasi');
Route::view('/syarat', 'syarat')->name('syarat');
Route::view('/bantuan', 'bantuan')->name('bantuan');

// Verifikasi email dari tautan di email (URL bertanda tangan, berlaku 60 menit).
Route::get('/email/verify/{id}/{hash}', function (Request $request, int $id, string $hash) {
    $user = User::findOrFail($id);

    if (! hash_equals($hash, sha1($user->getEmailForVerification()))) {
        abort(403, 'Tautan verifikasi tidak valid.');
    }

    if (! $user->hasVerifiedEmail()) {
        $user->markEmailAsVerified();
    }

    return view('email-terverifikasi');
})->middleware('signed')->name('verification.verify');

// Konfirmasi email BARU pada alur ganti email aman (FR-PROF-10):
// hash dihitung dari pending_email. Email akun hanya berpindah di
// sini — setelah tautan yang dikirim ke alamat baru diklik.
Route::get('/email/verify-pending/{id}/{hash}', function (Request $request, int $id, string $hash) {
    $user = User::findOrFail($id);

    if (! $user->pending_email || ! hash_equals($hash, sha1($user->pending_email))) {
        abort(403, 'Tautan konfirmasi tidak valid atau sudah tidak berlaku.');
    }

    // Alamat bisa saja sudah didaftarkan akun lain selagi menunggu.
    if (User::where('email', $user->pending_email)->where('id', '!=', $user->id)->exists()) {
        abort(403, 'Alamat email itu sudah dipakai akun lain. Penggantian dibatalkan.');
    }

    $user->forceFill([
        'email' => $user->pending_email,
        'pending_email' => null,
        'email_verified_at' => now(),
    ])->save();

    \App\Models\SecurityEvent::record($user, 'email_changed', $request);
    \App\Support\SecurityNotify::alert($user, 'email_changed');

    return view('email-terverifikasi');
})->middleware('signed')->name('verification.verify-pending');
