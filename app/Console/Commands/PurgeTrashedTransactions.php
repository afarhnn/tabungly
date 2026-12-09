<?php

namespace App\Console\Commands;

use App\Models\Debt;
use App\Models\Transaction;
use Illuminate\Console\Command;

/**
 * Retensi Baru dihapus (FR-TX-12): transaksi yang dihapus lunak
 * lebih dari 30 hari dihapus permanen. Pasangan transfer dibersihkan
 * bersamaan (tidak pernah sebelah). Transaksi arus utang hanya ikut
 * bila catatan utangnya juga sudah terhapus lunak dan sama-sama
 * lewat 30 hari — selama catatan utangnya masih hidup/baru dihapus,
 * transaksinya masih bisa dipulihkan lewat halaman Utang.
 */
class PurgeTrashedTransactions extends Command
{
    protected $signature = 'transactions:purge-trashed';

    protected $description = 'Hapus permanen transaksi terhapus-lunak yang berumur lebih dari 30 hari';

    public function handle(): int
    {
        $cutoff = now()->subDays(30);

        $candidates = Transaction::onlyTrashed()
            ->where('deleted_at', '<', $cutoff)
            ->get();

        $purged = 0;
        $handledGroups = [];

        foreach ($candidates as $tx) {
            // Pasangan transfer: nilai satu kali per grup, dan hanya
            // dibersihkan bila SEMUA kakinya terhapus lunak & lewat
            // batas — pasangan tidak pernah dibersihkan sebelah.
            if ($tx->transfer_group) {
                if (isset($handledGroups[$tx->transfer_group])) {
                    continue;
                }
                $handledGroups[$tx->transfer_group] = true;

                $legs = Transaction::withTrashed()
                    ->where('user_id', $tx->user_id)
                    ->where('transfer_group', $tx->transfer_group)
                    ->get();

                $allOldTrashed = $legs->every(fn ($leg) => $leg->trashed() && $leg->deleted_at->lt($cutoff));
                if (! $allOldTrashed) {
                    continue;
                }

                foreach ($legs as $leg) {
                    $leg->forceDelete();
                    $purged++;
                }

                continue;
            }

            // Arus utang: hanya bila catatan utangnya juga terhapus
            // lunak dan sudah lewat 30 hari.
            if ($tx->debt_id) {
                $debt = Debt::withTrashed()->find($tx->debt_id);
                if (! $debt || ! $debt->trashed() || ! $debt->deleted_at->lt($cutoff)) {
                    continue;
                }
            }

            $tx->forceDelete();
            $purged++;
        }

        $this->info("Pembersihan Baru dihapus: {$purged} transaksi dihapus permanen.");

        return self::SUCCESS;
    }
}
