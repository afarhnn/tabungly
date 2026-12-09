<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\Debt;
use App\Models\Transaction;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/**
 * Catatan utang & piutang per orang, dengan pembayaran parsial.
 *
 * Model transfer (revisi 8 Des 2026): pokok pinjaman dan pembayaran
 * yang ditautkan ke dompet membuat transaksi sungguhan yang
 * menggerakkan saldo, tetapi bertanda debt_id sehingga TIDAK
 * dihitung sebagai pemasukan/pengeluaran pada laporan & AI —
 * sama seperti pindah saldo (transfer_group).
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
            'date' => ['sometimes', 'date'],
            'wallet_id' => ['nullable', 'integer', Rule::exists('wallets', 'id')->where('user_id', $request->user()->id)],
        ]);
        $date = $data['date'] ?? now()->toDateString();
        unset($data['date']);

        $debt = DB::transaction(function () use ($request, $data, $date) {
            $debt = $request->user()->debts()->create($data);

            // Dompet dipilih: uang pokok benar-benar berpindah, jadi
            // buat transaksi pokoknya (keluar untuk piutang yang saya
            // pinjamkan, masuk untuk utang yang saya terima).
            if (! empty($data['wallet_id'])) {
                $tx = $this->makeDebtTransaction($request, $debt, (int) $data['wallet_id'], (int) $data['amount'], $date, null);
                if ($tx) {
                    $debt->update(['transaction_id' => $tx->id]);
                }
            }

            return $debt;
        });

        return response()->json($debt->load('payments'), 201);
    }

    /**
     * Bagi tagihan menjadi beberapa piutang sekaligus (FR-DEBT-09):
     * hasil lembar "Bagi tagihan" di halaman Utang — tiap orang yang
     * dipilih menjadi satu catatan piutang sebesar bagiannya. Dompet
     * opsional: bila dipilih, pokok tiap piutang benar-benar keluar
     * dari dompet itu (model transfer utang seperti biasa).
     */
    public function split(Request $request): JsonResponse
    {
        $data = $request->validate([
            'date' => ['sometimes', 'date'],
            'due_date' => ['nullable', 'date'],
            'note' => ['nullable', 'string', 'max:255'],
            'wallet_id' => ['nullable', 'integer', Rule::exists('wallets', 'id')->where('user_id', $request->user()->id)],
            'items' => ['required', 'array', 'min:1', 'max:50'],
            'items.*.person_name' => ['required', 'string', 'max:100'],
            'items.*.amount' => ['required', 'integer', 'min:1'],
        ]);
        $date = $data['date'] ?? now()->toDateString();

        $created = DB::transaction(function () use ($request, $data, $date) {
            $out = [];
            foreach ($data['items'] as $item) {
                $debt = $request->user()->debts()->create([
                    'direction' => 'piutang',
                    'person_name' => $item['person_name'],
                    'amount' => (int) $item['amount'],
                    'note' => $data['note'] ?? null,
                    'due_date' => $data['due_date'] ?? null,
                ]);
                if (! empty($data['wallet_id'])) {
                    $tx = $this->makeDebtTransaction($request, $debt, (int) $data['wallet_id'], (int) $item['amount'], $date, null);
                    if ($tx) {
                        $debt->update(['transaction_id' => $tx->id]);
                    }
                }
                $out[] = $debt;
            }

            return $out;
        });

        return response()->json($created, 201);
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

        DB::transaction(function () use ($debt, $data) {
            $debt->update($data);

            // Nominal pokok berubah: transaksi pokok ikut diselaraskan.
            if (isset($data['amount']) && $debt->transaction_id) {
                Transaction::where('id', $debt->transaction_id)
                    ->where('user_id', $debt->user_id)
                    ->update(['amount' => (int) $data['amount']]);
            }
        });

        return response()->json($debt->loadSum('payments as paid_amount', 'amount'));
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $debt = $this->owned($request, $id);

        DB::transaction(function () use ($request, $debt) {
            // Transaksi pokok & pembayaran ikut dihapus-lunak agar
            // saldo kembali seperti sebelum catatan ini ada; restore
            // mengembalikan semuanya.
            if ($debt->transaction_id) {
                $request->user()->transactions()->find($debt->transaction_id)?->delete();
            }
            foreach ($debt->payments()->get() as $payment) {
                if ($payment->transaction_id) {
                    $request->user()->transactions()->find($payment->transaction_id)?->delete();
                }
                $payment->delete();
            }
            $debt->delete();
        });

        return response()->json(['message' => 'Catatan utang dihapus.']);
    }

    public function restore(Request $request, int $id): JsonResponse
    {
        $debt = $request->user()->debts()->withTrashed()->findOrFail($id);

        DB::transaction(function () use ($request, $debt) {
            $debt->restore();
            if ($debt->transaction_id) {
                $request->user()->transactions()->withTrashed()->find($debt->transaction_id)?->restore();
            }
            foreach ($debt->payments()->withTrashed()->get() as $payment) {
                $payment->restore();
                if ($payment->transaction_id) {
                    $request->user()->transactions()->withTrashed()->find($payment->transaction_id)?->restore();
                }
            }
        });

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

        // Tautkan ke dompet: buat transaksi sungguhan yang searah,
        // bertanda debt_id agar tidak terbaca sebagai penghasilan/
        // pengeluaran pada laporan.
        if (!empty($data['wallet_id'])) {
            $tx = $this->makeDebtTransaction(
                $request, $debt, (int) $data['wallet_id'], (int) $data['amount'], $data['date'],
                $data['note'] ?? null, payment: true
            );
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

    /**
     * Buat transaksi penanda utang pada kategori "Lainnya".
     * Piutang: pokok keluar dari dompet, pembayaran masuk kembali.
     * Utang: pokok masuk ke dompet, pembayaran keluar.
     */
    private function makeDebtTransaction(Request $request, Debt $debt, int $walletId, int $amount, string $date, ?string $note, bool $payment = false): ?Transaction
    {
        $isPiutang = $debt->direction === 'piutang';
        // Pokok piutang = uang keluar; pembayarannya = uang masuk.
        // Pokok utang = uang masuk; pembayarannya = uang keluar.
        $type = ($isPiutang xor $payment) ? 'expense' : 'income';

        $category = Category::where('type', $type)
            ->where('name', 'Lainnya')
            ->where(fn ($q) => $q->whereNull('user_id')->orWhere('user_id', $request->user()->id))
            ->orderByDesc('user_id')
            ->first();
        if (! $category) {
            return null;
        }

        $defaultNote = $payment
            ? ($isPiutang ? 'Pelunasan utang — ' . $debt->person_name : 'Bayar utang — ' . $debt->person_name)
            : ($isPiutang ? 'Pinjaman ke ' . $debt->person_name : 'Utang dari ' . $debt->person_name);

        return $request->user()->transactions()->create([
            'wallet_id' => $walletId,
            'category_id' => $category->id,
            'type' => $type,
            'amount' => $amount,
            'date' => $date,
            'note' => $note ?: $defaultNote,
            'debt_id' => $debt->id,
            'kind' => 'debt',
        ]);
    }

    private function owned(Request $request, int $id): Debt
    {
        return $request->user()->debts()->findOrFail($id);
    }
}
