<?php

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

// Halaman depan publik MoneyLog (aplikasi PWA tetap di /app/).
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
