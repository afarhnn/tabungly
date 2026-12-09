<?php

namespace App\Providers;

use App\Models\Transaction;
use App\Models\User;
use App\Services\BudgetService;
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

        // Anggaran per kategori (FR-BUD-01, Fase 5): setiap transaksi
        // pengeluaran terhitung yang dibuat/diubah memicu pemeriksaan
        // ambang 80%/100% untuk kategorinya — dari jalur mana pun
        // transaksi itu lahir (formulir, Catat, Berulang, Perlu dicek).
        // Kategori asal ikut diperiksa saat transaksi berpindah kategori.
        Transaction::created(fn (Transaction $tx) => BudgetService::checkAfterChange($tx));
        Transaction::updated(function (Transaction $tx) {
            BudgetService::checkAfterChange($tx);
            $asal = $tx->getOriginal('category_id');
            if ($asal && (int) $asal !== (int) $tx->category_id) {
                $salinan = $tx->replicate();
                $salinan->category_id = $asal;
                BudgetService::checkAfterChange($salinan);
            }
        });
    }
}
