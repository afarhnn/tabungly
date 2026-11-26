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

                    // Bila scheduler sempat terlewat beberapa periode, kejar semuanya.
                    while ($item->next_run->startOfDay()->lte($today)) {
                        Transaction::create([
                            'user_id' => $item->user_id,
                            'wallet_id' => $item->wallet_id,
                            'category_id' => $categoryId,
                            'type' => $item->type,
                            'amount' => $item->amount,
                            'note' => $item->note,
                            'date' => $item->next_run->toDateString(),
                        ]);
                        $made++;
                        $item->next_run = $item->advanceFrom($item->next_run);
                    }
                    $item->save();
                }
            });

        $this->info("Transaksi berulang dibuat: {$made}");

        return self::SUCCESS;
    }
}
