<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Services\InboxService;
use Illuminate\Console\Command;

/**
 * Pembangkit harian Perlu dicek (FR-NAV-02): entri utang jatuh tempo
 * dan target tercapai untuk semua pengguna. Daftar juga membangkitkan
 * secara malas saat dibuka, jadi perintah ini hanya memastikan entri
 * sudah ada bahkan sebelum aplikasi dibuka hari itu.
 */
class GenerateInboxItems extends Command
{
    protected $signature = 'inbox:generate';

    protected $description = 'Buat entri Perlu dicek (utang jatuh tempo, target tercapai) untuk semua pengguna';

    public function handle(): int
    {
        User::query()->chunkById(100, function ($users) {
            foreach ($users as $user) {
                InboxService::generateDebtDue($user);
                InboxService::generateGoalReached($user);
                InboxService::pruneResolved($user);
            }
        });

        $this->info('Entri Perlu dicek dibangkitkan.');

        return self::SUCCESS;
    }
}
