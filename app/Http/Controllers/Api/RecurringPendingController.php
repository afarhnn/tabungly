<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\RecurringPending;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * "Perlu dicek" (FR-TX-11): kejadian Berulang bermode confirm yang
 * sudah jatuh tempo dan menunggu keputusan pengguna di Beranda.
 */
class RecurringPendingController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $items = $request->user()->recurringPendings()
            ->where('status', 'pending')
            ->with(['wallet:id,name', 'category:id,name', 'recurring:id,note,frequency'])
            ->orderBy('due_date')
            ->get();

        return response()->json($items);
    }

    /**
     * "Sudah bayar": buat transaksi sungguhan bertanggal due_date
     * (nominal boleh diubah dari usulannya), lalu tandai selesai.
     */
    public function confirm(Request $request, int $id): JsonResponse
    {
        $pending = $this->ownedPending($request, $id);

        $data = $request->validate([
            'amount' => ['sometimes', 'integer', 'min:1'],
        ]);

        $transaction = DB::transaction(function () use ($request, $pending, $data) {
            $categoryId = $pending->category_id ?? \App\Models\Category::whereNull('user_id')
                ->where('type', $pending->type)
                ->where('name', 'Lainnya')
                ->value('id');

            $tx = $request->user()->transactions()->create([
                'wallet_id' => $pending->wallet_id,
                'category_id' => $categoryId,
                'type' => $pending->type,
                'amount' => $data['amount'] ?? $pending->amount,
                'date' => $pending->due_date->toDateString(),
                'note' => $pending->note,
            ]);
            $pending->update(['status' => 'done', 'transaction_id' => $tx->id]);

            return $tx;
        });

        return response()->json([
            'pending' => $pending->fresh(),
            'transaction' => $transaction->load(['wallet:id,name', 'category:id,name,type']),
        ], 201);
    }

    /** "Lewati": kejadian ini tidak dicatat; jadwal berikutnya tetap berjalan. */
    public function skip(Request $request, int $id): JsonResponse
    {
        $pending = $this->ownedPending($request, $id);
        $pending->update(['status' => 'skipped']);

        return response()->json(['pending' => $pending->fresh()]);
    }

    private function ownedPending(Request $request, int $id): RecurringPending
    {
        $pending = $request->user()->recurringPendings()
            ->where('status', 'pending')
            ->findOrFail($id);

        return $pending;
    }
}
