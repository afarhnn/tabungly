<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Transaksi berulang dibuat otomatis tiap dini hari.
Schedule::command('recurring:run')->dailyAt('00:10');

// Perlu dicek (FR-NAV-02): bangkitkan entri utang jatuh tempo dan
// target tercapai tiap pagi.
Schedule::command('inbox:generate')->dailyAt('07:00');

// Retensi Baru dihapus (FR-TX-12): bersihkan permanen transaksi
// terhapus-lunak yang berumur lebih dari 30 hari.
Schedule::command('transactions:purge-trashed')->dailyAt('03:30');

// Retensi jejak keamanan (NFR-09): peristiwa berumur > 90 hari dihapus.
Schedule::command('security:purge-events')->dailyAt('03:45');
