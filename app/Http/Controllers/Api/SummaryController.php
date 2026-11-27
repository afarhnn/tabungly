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

        return response()->json($this->monthSummary($request, $month) + ['month' => $month]);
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
        [$year, $mon] = array_map('intval', explode('-', $month));
        $user = $request->user();

        // Pindah saldo tidak dihitung sebagai pemasukan/pengeluaran.
        $base = $user->transactions()->whereYear('date', $year)->whereMonth('date', $mon)
            ->whereNull('transfer_group');

        $totalIn = (int) (clone $base)->where('type', 'income')->sum('amount');
        $totalOut = (int) (clone $base)->where('type', 'expense')->sum('amount');

        $perCategory = (clone $base)
            ->where('transactions.type', 'expense')
            ->join('categories', 'categories.id', '=', 'transactions.category_id')
            ->groupBy('categories.id', 'categories.name')
            ->selectRaw('categories.name as kategori, SUM(transactions.amount) as total')
            ->orderByDesc('total')
            ->get()
            ->map(fn ($row) => ['kategori' => $row->kategori, 'total' => (int) $row->total]);

        return [
            'total_masuk' => $totalIn,
            'total_keluar' => $totalOut,
            'sisa' => $totalIn - $totalOut,
            'dompet' => $user->wallets()->orderBy('id')->get(['id', 'name', 'type', 'initial_balance']),
            'pengeluaran_per_kategori' => $perCategory,
        ];
    }
}
