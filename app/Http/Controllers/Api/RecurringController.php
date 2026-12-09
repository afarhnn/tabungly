<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\RecurringTransaction;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class RecurringController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $items = $request->user()->recurringTransactions()
            ->with(['wallet:id,name', 'category:id,name'])
            ->orderBy('next_run')
            ->get();

        return response()->json($items);
    }

    /** Tagihan/pemasukan yang jatuh tempo dalam jendela pengingatnya. */
    public function upcoming(Request $request): JsonResponse
    {
        $items = $request->user()->recurringTransactions()
            ->with(['wallet:id,name', 'category:id,name'])
            ->where('is_active', true)
            ->orderBy('next_run')
            ->get()
            ->filter(function (RecurringTransaction $r) {
                $limit = now()->startOfDay()->addDays($r->remind_days_before);

                return $r->next_run->startOfDay()->lte($limit);
            })
            ->values();

        return response()->json($items);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request);

        // Standar pola BARU (K4 Cetak Biru Rombak): "Tanya dulu"
        // (confirm). Pola lama tidak diubah — migrasi v107 memberi
        // mereka 'auto' dan nilai tersimpan tidak disentuh di sini.
        $data['mode'] = $data['mode'] ?? 'confirm';

        $item = $request->user()->recurringTransactions()->create($data);

        return response()->json($item->load(['wallet:id,name', 'category:id,name']), 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $item = $this->owned($request, $id);

        $data = $this->validated($request, partial: true);
        $item->update($data);

        return response()->json($item->load(['wallet:id,name', 'category:id,name']));
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $this->owned($request, $id)->delete();

        return response()->json(['message' => 'Transaksi berulang dihapus.']);
    }

    public function restore(Request $request, int $id): JsonResponse
    {
        $recurring = $request->user()->recurringTransactions()->withTrashed()->findOrFail($id);
        $recurring->restore();

        return response()->json(['message' => 'Transaksi berulang dipulihkan.']);
    }

    private function validated(Request $request, bool $partial = false): array
    {
        $user = $request->user();
        $sometimes = $partial ? 'sometimes' : 'required';

        $data = $request->validate([
            'wallet_id' => [$sometimes, Rule::exists('wallets', 'id')->where('user_id', $user->id)],
            'category_id' => ['nullable', Rule::exists('categories', 'id')],
            'type' => [$sometimes, Rule::in(['income', 'expense'])],
            'amount' => [$sometimes, 'integer', 'min:1'],
            'note' => ['nullable', 'string', 'max:255'],
            'frequency' => [$sometimes, Rule::in(['daily', 'weekly', 'monthly', 'yearly'])],
            'day_of_month' => ['nullable', 'integer', 'min:1', 'max:28'],
            'next_run' => [$sometimes, 'date'],
            'remind_days_before' => ['sometimes', 'integer', 'min:0', 'max:30'],
            'is_active' => ['sometimes', 'boolean'],
            'mode' => ['sometimes', Rule::in(['auto', 'confirm'])],
        ]);

        // Dompet/kategori harus milik pengguna (kategori global ber-user_id null juga sah).
        if (isset($data['category_id']) && $data['category_id'] !== null) {
            $ok = $user->categories()->where('id', $data['category_id'])->exists()
                || \App\Models\Category::where('id', $data['category_id'])->whereNull('user_id')->exists();
            abort_unless($ok, 422, 'Kategori tidak ditemukan.');
        }

        // Pola baru tidak boleh menunjuk dompet terarsip (FR-WALLET-06).
        if (isset($data['wallet_id'])) {
            $wallet = $user->wallets()->find($data['wallet_id']);
            abort_if($wallet && $wallet->isArchived(), 422, 'Dompet ini sudah diarsipkan.');
        }

        return $data;
    }

    private function owned(Request $request, int $id): RecurringTransaction
    {
        return $request->user()->recurringTransactions()->findOrFail($id);
    }
}
