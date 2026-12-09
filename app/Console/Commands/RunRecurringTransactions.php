<?php

namespace App\Console\Commands;

use App\Models\Category;
use App\Models\RecurringTransaction;
use App\Models\Transaction;
use Illuminate\Console\Command;

class RunRecurringTransactions extends Command
{
    protected $signature = 'recurring:run';

    protected $description = 'Buat transaksi dari pola berulang yang sudah jatuh tempo';

    public function handle(): int
    {
        // Kunci proses: dua penjadwal yang tumpang tindih tidak boleh
        // membuat transaksi yang sama dua kali.
        $lock = \Illuminate\Support\Facades\Cache::lock('recurring:run', 600);
        if (! $lock->acquire()) {
            $this->warn('Mesin berulang sedang berjalan di proses lain; lewati.');
            return self::SUCCESS;
        }

        try {
            return $this->runDue();
        } finally {
            $lock->release();
        }
    }

    private function runDue(): int
    {
        $today = now()->startOfDay();
        $made = 0;

        RecurringTransaction::where('is_active', true)
            ->whereDate('next_run', '<=', $today)
            ->chunkById(100, function ($items) use ($today, &$made) {
                foreach ($items as $item) {
                    // Transaksi wajib berkategori: pola tanpa kategori memakai "Lainnya".
                    $categoryId = $item->category_id ?? Category::whereNull('user_id')
                        ->where('type', $item->type)
                        ->where('name', 'Lainnya')
                        ->value('id');

                    // Pembuatan transaksi + pemajuan next_run dibungkus
                    // satu transaksi basis data: bila proses mati di
                    // tengah, keduanya batal bersama — tidak ada
                    // transaksi yatim yang akan dibuat ulang esoknya.
                    \Illuminate\Support\Facades\DB::transaction(function () use ($item, $today, $categoryId, &$made) {
                        while ($item->next_run->startOfDay()->lte($today)) {
                            $dueDate = $item->next_run->toDateString();
                            if ($item->mode === 'confirm') {
                                // Mode "Tanya dulu" (FR-REC-04): JANGAN buat
                                // transaksi — buat entri Perlu dicek di
                                // inbox_items (FR-NAV-02; menggantikan
                                // recurring_pendings v107), lalu jadwal
                                // maju seperti biasa.
                                \App\Services\InboxService::recurringDue($item->user, [
                                    'recurring_id' => $item->id,
                                    'type' => $item->type,
                                    'amount' => $item->amount,
                                    'note' => $item->note,
                                    'category_id' => $categoryId,
                                    'wallet_id' => $item->wallet_id,
                                ], $dueDate);
                            } else {
                                $tx = Transaction::create([
                                    'user_id' => $item->user_id,
                                    'wallet_id' => $item->wallet_id,
                                    'category_id' => $categoryId,
                                    'type' => $item->type,
                                    'amount' => $item->amount,
                                    'note' => $item->note,
                                    'date' => $dueDate,
                                ]);
                                $made++;
                                // Kabar untuk pemilik: pencatatan otomatis
                                // meninggalkan satu baris info di Perlu
                                // dicek (hilang setelah dilihat).
                                \App\Services\InboxService::autoLogged($item->user, [
                                    'recurring_id' => $item->id,
                                    'transaction_id' => $tx->id,
                                    'type' => $item->type,
                                    'amount' => $item->amount,
                                    'note' => $item->note,
                                    'date' => $dueDate,
                                ]);
                            }
                            $item->next_run = $item->advanceFrom($item->next_run);
                        }
                        $item->save();
                    });
                }
            });

        $this->info("Transaksi berulang dibuat: {$made}");

        return self::SUCCESS;
    }
}
