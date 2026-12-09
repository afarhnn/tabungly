<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Transaksi berulang dibuat otomatis tiap dini hari.
Schedule::command('recurring:run')->dailyAt('00:10');

// Retensi Baru dihapus (FR-TX-12): bersihkan permanen transaksi
// terhapus-lunak yang berumur lebih dari 30 hari.
Schedule::command('transactions:purge-trashed')->dailyAt('03:30');
