<?php

namespace App\Services;

use App\Models\Category;
use App\Models\Transaction;
use App\Models\User;
use App\Models\UserPreference;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Log;

/**
 * Anggaran per kategori (FR-BUD-01, Fase 5 Cetak Biru Rombak).
 *
 * - Periode anggaran = periode berjalan pengguna: mulai tanggal
 *   gajian (cycle_day) bulan itu sampai sehari sebelum tanggal
 *   gajian bulan berikutnya — logika yang sama dengan Ringkasan.
 * - Pemakaian = total transaksi pengeluaran TERHITUNG (kind normal
 *   dan fee, aturan K6) berkategori itu di dalam periode.
 * - Melewati 80% dan 100% anggaran → satu entri budget_warning di
 *   Perlu dicek per (kategori, periode, ambang). Entri ini kabar,
 *   bukan tugas: tidak dihitung lencana dan gugur setelah daftar
 *   dibuka (perlakuan yang sama dengan auto_logged).
 * - Peringatan 100% juga memicu Web Push bila pengguna punya
 *   langganan aktif.
 */
class BudgetService
{
    /** Ambang peringatan, persen. */
    public const THRESHOLDS = [80, 100];

    /**
     * Rentang periode yang memuat tanggal $date menurut tanggal
     * gajian pengguna. Mengembalikan [dari, sampai] format Y-m-d.
     */
    public static function periodFor(User $user, Carbon $date): array
    {
        $day = min(28, max(1, (int) (UserPreference::forUser($user)->cycle_day ?? 1)));

        $start = $date->copy()->startOfMonth()->day($day);
        if ($date->day < $day) {
            $start->subMonth();
        }
        $end = $start->copy()->addMonth()->subDay();

        return [$start->toDateString(), $end->toDateString()];
    }

    /** Total pemakaian satu kategori pada rentang periode. */
    public static function usage(User $user, int $categoryId, string $from, string $to): int
    {
        return (int) $user->transactions()
            ->counted()
            ->where('type', 'expense')
            ->where('category_id', $categoryId)
            ->whereBetween('date', [$from, $to])
            ->sum('amount');
    }

    /**
     * Periksa anggaran untuk kategori transaksi yang baru dibuat /
     * diubah. Dipanggil dari pengamat model Transaction; kegagalan
     * di sini tidak boleh menggagalkan pencatatan.
     */
    public static function checkAfterChange(Transaction $tx): void
    {
        try {
            if ($tx->type !== 'expense' || ! $tx->isCounted()) {
                return;
            }
            $user = $tx->user;
            if (! $user) {
                return;
            }
            $budget = $user->categoryBudgets()->where('category_id', $tx->category_id)->first();
            if (! $budget || (int) $budget->monthly_amount <= 0) {
                return;
            }

            [$from, $to] = self::periodFor($user, Carbon::parse($tx->date));
            $spent = self::usage($user, (int) $tx->category_id, $from, $to);
            $limit = (int) $budget->monthly_amount;
            $percent = (int) floor($spent / $limit * 100);

            foreach (self::THRESHOLDS as $threshold) {
                if ($percent < $threshold) {
                    continue;
                }
                // Dedupe per (kategori, periode, ambang) menatap SEMUA
                // status: peringatan tidak diulang walau entri pertama
                // sudah ditutup/dilihat.
                $exists = $user->inboxItems()
                    ->where('type', 'budget_warning')
                    ->where('ref_id', $tx->category_id)
                    ->where('payload->threshold', $threshold)
                    ->where('payload->period_from', $from)
                    ->exists();
                if ($exists) {
                    continue;
                }

                $category = Category::find($tx->category_id);
                $item = $user->inboxItems()->create([
                    'type' => 'budget_warning',
                    'ref_type' => 'category',
                    'ref_id' => $tx->category_id,
                    'payload' => [
                        'category_id' => (int) $tx->category_id,
                        'category_name' => $category?->name,
                        'threshold' => $threshold,
                        'percent' => $percent,
                        'spent' => $spent,
                        'limit' => $limit,
                        'period_from' => $from,
                        'period_to' => $to,
                    ],
                    'status' => 'open',
                    'due_on' => now()->toDateString(),
                ]);

                if ($threshold === 100) {
                    app(PushService::class)->sendToUser(
                        $user,
                        'Anggaran terlampaui',
                        sprintf(
                            'Pengeluaran %s sudah %d%% dari anggaran periode ini (Rp%s dari Rp%s).',
                            $category?->name ?? 'kategori',
                            $percent,
                            number_format($spent, 0, ',', '.'),
                            number_format($limit, 0, ',', '.')
                        ),
                        respectReminderSwitch: false
                    );
                }
            }
        } catch (\Throwable $e) {
            Log::warning('Pemeriksaan anggaran gagal', ['error' => $e->getMessage()]);
        }
    }
}
