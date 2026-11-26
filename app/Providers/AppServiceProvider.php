<?php

namespace App\Providers;

use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        //
    }

    public function boot(): void
    {
        // Tautan reset kata sandi menunjuk ke frontend PWA, bukan ke backend.
        // Token + email dibawa sebagai query di alamat utama aplikasi;
        // app.js yang membaca query itu dan membuka layar reset.
        ResetPassword::createUrlUsing(function (User $user, string $token) {
            $frontend = env('FRONTEND_URL', config('app.url') . '/app');

            return $frontend . '/?token=' . $token . '&email=' . urlencode($user->email);
        });
    }
}
