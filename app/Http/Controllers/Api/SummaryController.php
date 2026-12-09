<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SummaryController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        $month = $request->query('month', now()->format('Y-m'));

        return response()->json($this->monthSummary($request, $month) + [
            'month' => $month,
            'streak' => $this->streak($request),
        ]);
    }

    /**
     * Rentetan catat: jumlah hari berturut-turut (sampai hari ini, atau
     * kemarin bila hari ini belum ada catatan) yang punya minimal
     * satu transaksi.
     */
    private function streak(Request $request): int
    {
        $dates = $request->user()->transactions()
            ->selectRaw('DISTINCT date(date) as d')
            ->orderByDesc('d')
            ->pluck('d')
            ->map(fn ($d) => (string) $d)
            ->all();

        if (! $dates) {
            return 0;
        }

        $set = array_flip($dates);
        $cursor = now()->startOfDay();
        if (! isset($set[$cursor->toDateString()])) {
            $cursor->subDay();
            if (! isset($set[$cursor->toDateString()])) {
                return 0;
            }
        }

        $count = 0;
        while (isset($set[$cursor->toDateString()])) {
            $count++;
            $cursor->subDay();
        }

        return $count;
    }

    /**
     * Rentang periode satu label bulan mengikuti tanggal siklus pengguna:
     * mulai tanggal siklus bulan itu sampai sehari sebelum tanggal siklus
     * bulan berikutnya. Tanggal siklus 1 = bulan kalender biasa.
     */
    private function period(Request $request, string $month): array
    {
        $day = (int) (\App\Models\UserPreference::forUser($request->user())->cycle_day ?? 1);
        [$year, $mon] = array_map('intval', explode('-', $month));

        $start = \Illuminate\Support\Carbon::create($year, $mon, 1)->day(min($day, 28));
        $end = $start->copy()->addMonth()->subDay();

        return [$start->toDateString(), $end->toDateString()];
    }

    public function compare(Request $request): JsonResponse
    {
        $month = $request->query('month', now()->format('Y-m'));
        [$year, $mon] = array_map('intval', explode('-', $month));

        $prev = \DateTimeImmutable::createFromFormat('Y-m-d', sprintf('%04d-%02d-01', $year, $mon))
            ->modify('-1 month')
            ->format('Y-m');

        $current = $this->monthSummary($request, $month);
        $previous = $this->monthSummary($request, $prev);

        $delta = fn (int $a, int $b) => [
            'selisih' => $a - $b,
            'persen' => $b === 0 ? null : round((($a - $b) / abs($b)) * 100, 1),
        ];

        return response()->json([
            'month' => $month,
            'current' => $current,
            'previous_month' => $prev,
            'previous' => $previous,
            'perbandingan' => [
                'total_masuk' => $delta($current['total_masuk'], $previous['total_masuk']),
                'total_keluar' => $delta($current['total_keluar'], $previous['total_keluar']),
                'sisa' => $delta($current['sisa'], $previous['sisa']),
            ],
        ]);
    }

    private function monthSummary(Request $request, string $month): array
    {
        $user = $request->user();
        [$from, $to] = $this->period($request, $month);

        // Aturan hitung tunggal (Fase 1 Cetak Biru Rombak, K6): hanya
        // transaksi kind 'normal' dan 'fee' yang dihitung sebagai
        // pemasukan/pengeluaran. Pindah saldo (transfer), arus
        // utang/piutang (debt), dan penyesuaian saldo (adjustment)
        // hanya memindahkan/mengoreksi uang — tetap menggerakkan
        // saldo, tetapi tidak masuk total laporan.
        $base = $user->transactions()->whereBetween('date', [$from, $to])
            ->counted();

        $totalIn = (int) (clone $base)->where('type', 'income')->sum('amount');
        $totalOut = (int) (clone $base)->where('type', 'expense')->sum('amount');

        // Arus utang bersih (T3): uang yang sedang berada di tangan
        // orang lain periode ini mengurangi sisa aman — meminjamkan
        // Rp300rb membuat jatah harian turun, walau arus utang tetap
        // di LUAR total pemasukan/pengeluaran laporan. Yang dihitung:
        // semua transaksi kind 'debt' bertipe expense (pokok
        // piutang keluar + pembayaran utang saya) dikurangi pembayaran
        // piutang yang masuk kembali. Pokok "utang saya" (income)
        // tidak ikut — meminjam tidak membuat sisa terasa lebih aman.
        $debtExpense = (int) $user->transactions()->whereBetween('date', [$from, $to])
            ->where('kind', 'debt')->where('type', 'expense')->sum('amount');
        $piutangPaymentTxIds = \App\Models\DebtPayment::query()
            ->join('debts', 'debts.id', '=', 'debt_payments.debt_id')
            ->where('debts.user_id', $user->id)
            ->where('debts.direction', 'piutang')
            ->whereNotNull('debt_payments.transaction_id')
            ->pluck('debt_payments.transaction_id');
        $piutangPaidBack = (int) $user->transactions()->whereBetween('date', [$from, $to])
            ->where('type', 'income')->whereIn('id', $piutangPaymentTxIds)->sum('amount');
        $arusUtangNet = max(0, $debtExpense - $piutangPaidBack);

        $perCategory = (clone $base)
            ->where('transactions.type', 'expense')
            ->join('categories', 'categories.id', '=', 'transactions.category_id')
            ->groupBy('categories.id', 'categories.name')
            ->selectRaw('categories.id as kategori_id, categories.name as kategori, SUM(transactions.amount) as total')
            ->orderByDesc('total')
            ->get()
            ->map(fn ($row) => ['kategori_id' => (int) $row->kategori_id, 'kategori' => $row->kategori, 'total' => (int) $row->total]);

        return [
            'total_masuk' => $totalIn,
            'total_keluar' => $totalOut,
            'sisa' => $totalIn - $totalOut - $arusUtangNet,
            'arus_utang_net' => $arusUtangNet,
            'periode' => ['dari' => $from, 'sampai' => $to],
            'dompet' => $user->wallets()->orderBy('id')->get(['id', 'name', 'type', 'initial_balance']),
            'pengeluaran_per_kategori' => $perCategory,
            // Pengeluaran Berulang yang masih akan jatuh tempo dari
            // hari ini sampai akhir periode — dipakai untuk Sisa aman
            // per hari yang jujur (bukan hanya yang sudah keluar).
            'berulang_mendatang' => $this->upcomingRecurringExpense($request, $from, $to),
            // Total dana yang sudah disisihkan ke target yang MASIH
            // aktif: saldo dompet dikurangi angka ini = saldo yang
            // benar-benar bebas dipakai ("saldo tersedia"). Target
            // selesai/dibatalkan sudah melepaskan dananya (FR-GOAL-04).
            'dana_target' => (int) $user->savingsGoals()
                ->where('status', 'aktif')
                ->withSum('deposits as saved_total', 'amount')
                ->get()
                ->sum('saved_total'),
        ];
    }

    /**
     * Jumlahkan kejadian pola Berulang bertipe pengeluaran dari hari
     * ini (atau awal periode, bila periodenya di masa depan) sampai
     * akhir periode. Kejadian yang sudah lewat dianggap sudah menjadi
     * transaksi dan sudah terhitung di total_keluar.
     */
    private function upcomingRecurringExpense(Request $request, string $from, string $to): int
    {
        $start = now()->startOfDay();
        $fromDate = \Illuminate\Support\Carbon::parse($from)->startOfDay();
        if ($fromDate->gt($start)) {
            $start = $fromDate;
        }
        $end = \Illuminate\Support\Carbon::parse($to)->endOfDay();
        if ($start->gt($end)) {
            return 0;
        }

        $total = 0;
        $items = $request->user()->recurringTransactions()
            ->where('is_active', true)
            ->where('type', 'expense')
            ->get();
        foreach ($items as $item) {
            $cursor = $item->next_run->copy()->startOfDay();
            $guard = 0;
            while ($cursor->lt($start) && $guard++ < 600) {
                $cursor = $item->advanceFrom($cursor);
            }
            $guard = 0;
            while ($cursor->lte($end) && $guard++ < 600) {
                $total += (int) $item->amount;
                $cursor = $item->advanceFrom($cursor);
            }
        }

        return $total;
    }
}
