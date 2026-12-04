<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\Debt;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Catatan utang & piutang per orang, dengan pembayaran parsial.
 * Pembayaran dapat ditautkan ke dompet: saat ditautkan, transaksi
 * sungguhan dibuat (pemasukan untuk piutang yang dibayar ke saya,
 * pengeluaran untuk utang yang saya bayar) pada kategori "Lainnya".
 */
class DebtController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $debts = $request->user()->debts()
            ->withSum('payments as paid_amount', 'amount')
            ->orderByRaw("CASE WHEN due_date IS NULL THEN 1 ELSE 0 END")
            ->orderBy('due_date')
            ->orderByDesc('id')
            ->get();

        return response()->json($debts);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'direction' => ['required', Rule::in(['piutang', 'utang'])],
            'person_name' => ['required', 'string', 'max:100'],
            'amount' => ['required', 'integer', 'min:1'],
            'note' => ['nullable', 'string', 'max:255'],
            'due_date' => ['nullable', 'date'],
        ]);

        $debt = $request->user()->debts()->create($data);

        return response()->json($debt->load('payments'), 201);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        $debt = $this->owned($request, $id)
            ->loadSum('payments as paid_amount', 'amount')
            ->load(['payments' => fn ($q) => $q->orderByDesc('date')->orderByDesc('id')]);

        return response()->json($debt);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $debt = $this->owned($request, $id);

        $data = $request->validate([
            'person_name' => ['sometimes', 'string', 'max:100'],
            'amount' => ['sometimes', 'integer', 'min:1'],
            'note' => ['nullable', 'string', 'max:255'],
            'due_date' => ['nullable', 'date'],
        ]);
        if (isset($data['amount']) && $data['amount'] < $debt->paid_amount) {
            return response()->json([
                'message' => 'Jumlah utang tidak boleh lebih kecil dari yang sudah terbayar.',
            ], 422);
        }

        $debt->update($data);

        return response()->json($debt->loadSum('payments as paid_amount', 'amount'));
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $this->owned($request, $id)->delete();

        return response()->json(['message' => 'Catatan utang dihapus.']);
    }

    public function restore(Request $request, int $id): JsonResponse
    {
        $debt = $request->user()->debts()->withTrashed()->findOrFail($id);
        $debt->restore();

        return response()->json($debt->loadSum('payments as paid_amount', 'amount'));
    }

    /** Catat pembayaran (boleh sebagian/cicilan). */
    public function storePayment(Request $request, int $id): JsonResponse
    {
        $debt = $this->owned($request, $id)->loadSum('payments as paid_amount', 'amount');

        $data = $request->validate([
            'amount' => ['required', 'integer', 'min:1'],
            'date' => ['sometimes', 'date'],
            'note' => ['nullable', 'string', 'max:255'],
            'wallet_id' => ['nullable', 'integer', Rule::exists('wallets', 'id')->where('user_id', $request->user()->id)],
        ]);
        if ($data['amount'] > $debt->remaining) {
            return response()->json([
                'message' => 'Jumlah pembayaran melebihi sisa utang.',
            ], 422);
        }
        $data['date'] = $data['date'] ?? now()->toDateString();
        $data['user_id'] = $request->user()->id;

        // Tautkan ke dompet: buat transaksi sungguhan yang searah.
        if (!empty($data['wallet_id'])) {
            $isPiutang = $debt->direction === 'piutang';
            $category = Category::where('type', $isPiutang ? 'income' : 'expense')
                ->where('name', 'Lainnya')
                ->where(fn ($q) => $q->whereNull('user_id')->orWhere('user_id', $request->user()->id))
                ->orderByDesc('user_id')
                ->first();
            $tx = $category ? $request->user()->transactions()->create([
                'wallet_id' => $data['wallet_id'],
                'category_id' => $category?->id,
                'type' => $isPiutang ? 'income' : 'expense',
                'amount' => $data['amount'],
                'date' => $data['date'],
                'note' => $data['note'] ?? ($isPiutang
                    ? 'Pelunasan utang — ' . $debt->person_name
                    : 'Bayar utang — ' . $debt->person_name),
            ]) : null;
            if ($tx) $data['transaction_id'] = $tx->id;
        }

        $debt->payments()->create($data);

        return response()->json(
            $debt->fresh()->loadSum('payments as paid_amount', 'amount')
                ->load(['payments' => fn ($q) => $q->orderByDesc('date')->orderByDesc('id')]),
            201
        );
    }

    public function destroyPayment(Request $request, int $id, int $paymentId): JsonResponse
    {
        $debt = $this->owned($request, $id);
        $payment = $debt->payments()->findOrFail($paymentId);
        // Transaksi tertaut ikut dihapus agar saldo tetap selaras.
        if ($payment->transaction_id) {
            $request->user()->transactions()->find($payment->transaction_id)?->delete();
        }
        $payment->delete();

        return response()->json(
            $debt->fresh()->loadSum('payments as paid_amount', 'amount')
                ->load(['payments' => fn ($q) => $q->orderByDesc('date')->orderByDesc('id')])
        );
    }

    public function restorePayment(Request $request, int $id, int $paymentId): JsonResponse
    {
        $debt = $this->owned($request, $id);
        $payment = $debt->payments()->withTrashed()->findOrFail($paymentId);
        $payment->restore();
        if ($payment->transaction_id) {
            $request->user()->transactions()->withTrashed()->find($payment->transaction_id)?->restore();
        }

        return response()->json(
            $debt->fresh()->loadSum('payments as paid_amount', 'amount')
                ->load(['payments' => fn ($q) => $q->orderByDesc('date')->orderByDesc('id')])
        );
    }

    private function owned(Request $request, int $id): Debt
    {
        return $request->user()->debts()->findOrFail($id);
    }
}
