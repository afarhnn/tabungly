<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\GoalDeposit;
use App\Models\SavingsGoal;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class GoalController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $goals = $request->user()->savingsGoals()
            ->with(['deposits' => fn ($q) => $q->orderByDesc('date')->orderByDesc('id')])
            ->orderBy('id')
            ->get();

        return response()->json($goals);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'target_amount' => ['required', 'integer', 'min:1'],
            'deadline' => ['nullable', 'date'],
        ]);

        $goal = $request->user()->savingsGoals()->create($data);

        return response()->json($goal->load('deposits'), 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $goal = $this->owned($request, $id);

        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:100'],
            'target_amount' => ['sometimes', 'integer', 'min:1'],
            'deadline' => ['nullable', 'date'],
        ]);

        $goal->update($data);

        return response()->json($goal->load('deposits'));
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $this->owned($request, $id)->delete();

        return response()->json(['message' => 'Target tabungan dihapus.']);
    }

    public function restore(Request $request, int $id): JsonResponse
    {
        $goal = $request->user()->savingsGoals()->withTrashed()->findOrFail($id);
        $goal->restore();

        return response()->json(['message' => 'Target tabungan dipulihkan.']);
    }

    public function storeDeposit(Request $request, int $id): JsonResponse
    {
        $goal = $this->owned($request, $id);

        // Target yang sudah ditutup (selesai/dibatalkan) tidak menerima
        // setoran lagi — dananya sudah dilepas dari dana tersisih.
        if ($goal->status !== 'aktif') {
            return response()->json(['message' => 'Target ini sudah ditutup dan tidak bisa disetor lagi.'], 422);
        }

        $data = $request->validate([
            'amount' => ['required', 'integer', 'min:1'],
            'date' => ['sometimes', 'date'],
            'note' => ['nullable', 'string', 'max:255'],
            'wallet_id' => ['nullable', 'integer', \Illuminate\Validation\Rule::exists('wallets', 'id')->where('user_id', $request->user()->id)],
        ]);
        // Setoran tidak boleh berlabel dompet terarsip (FR-WALLET-06).
        if (! empty($data['wallet_id'])) {
            $depositWallet = $request->user()->wallets()->find($data['wallet_id']);
            if ($depositWallet && $depositWallet->isArchived()) {
                return response()->json(['message' => 'Dompet ini sudah diarsipkan.'], 422);
            }
        }
        $data['date'] = $data['date'] ?? now()->toDateString();

        $goal->deposits()->create($data);

        // Target baru saja tercapai? Tinggalkan entri di Perlu dicek
        // (FR-NAV-02) supaya dana yang terkumpul punya ujung: dipakai.
        \App\Services\InboxService::goalReached($goal->fresh());

        return response()->json($goal->fresh()->load('deposits'), 201);
    }

    public function destroyDeposit(Request $request, int $id, int $depositId): JsonResponse
    {
        $goal = $this->owned($request, $id);
        $deposit = $goal->deposits()->findOrFail($depositId);
        $deposit->delete();

        return response()->json($goal->fresh()->load('deposits'));
    }

    public function restoreDeposit(Request $request, int $id, int $depositId): JsonResponse
    {
        $goal = $this->owned($request, $id);
        $deposit = $goal->deposits()->withTrashed()->findOrFail($depositId);
        $deposit->restore();

        return response()->json($goal->fresh()->load('deposits'));
    }

    /**
     * Pakai dana target (FR-GOAL-04): buat SATU transaksi pengeluaran
     * sungguhan dari dompet yang dipilih, lalu tutup target sebagai
     * selesai. Pengeluaran menggerakkan saldo dan masuk laporan;
     * status selesai melepaskan seluruh setoran dari dana_target —
     * jadi uangnya tidak terpotong dua kali.
     */
    public function useFunds(Request $request, int $id): JsonResponse
    {
        $goal = $this->owned($request, $id);

        if ($goal->status !== 'aktif') {
            return response()->json(['message' => 'Target ini sudah ditutup.'], 422);
        }
        if ($goal->saved <= 0) {
            return response()->json(['message' => 'Belum ada dana terkumpul di target ini.'], 422);
        }

        $user = $request->user();
        $data = $request->validate([
            'amount' => ['required', 'integer', 'min:1'],
            'wallet_id' => ['required', 'integer', \Illuminate\Validation\Rule::exists('wallets', 'id')->where('user_id', $user->id)],
            'category_id' => ['required', 'integer'],
            'date' => ['sometimes', 'date'],
            'note' => ['nullable', 'string', 'max:255'],
        ]);

        $category = \App\Models\Category::where('id', $data['category_id'])
            ->where('type', 'expense')
            ->where(fn ($q) => $q->whereNull('user_id')->orWhere('user_id', $user->id))
            ->first();
        if (! $category) {
            return response()->json(['message' => 'Kategori pengeluaran tidak ditemukan.'], 422);
        }

        $transaction = \Illuminate\Support\Facades\DB::transaction(function () use ($user, $goal, $data, $category) {
            $tx = $user->transactions()->create([
                'wallet_id' => $data['wallet_id'],
                'category_id' => $category->id,
                'type' => 'expense',
                'amount' => $data['amount'],
                'date' => $data['date'] ?? now()->toDateString(),
                'note' => $data['note'] ?? ('Pakai dana target: ' . $goal->name),
            ]);
            $goal->update([
                'status' => 'selesai',
                'selesai_pada' => now(),
                'used_transaction_id' => $tx->id,
            ]);

            return $tx;
        });

        return response()->json([
            'goal' => $goal->fresh()->load('deposits'),
            'transaction' => $transaction->load(['wallet:id,name', 'category:id,name,type']),
        ], 201);
    }

    /**
     * Batalkan target (FR-GOAL-04): tutup tanpa transaksi apa pun.
     * Dana tersisih terlepas kembali ke saldo tersedia karena
     * dana_target hanya menjumlah target berstatus aktif.
     */
    public function cancel(Request $request, int $id): JsonResponse
    {
        $goal = $this->owned($request, $id);

        if ($goal->status !== 'aktif') {
            return response()->json(['message' => 'Target ini sudah ditutup.'], 422);
        }

        $goal->update(['status' => 'dibatalkan', 'selesai_pada' => now()]);

        return response()->json(['goal' => $goal->fresh()->load('deposits')]);
    }

    private function owned(Request $request, int $id): SavingsGoal
    {
        return $request->user()->savingsGoals()->findOrFail($id);
    }
}
