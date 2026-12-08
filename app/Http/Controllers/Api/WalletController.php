<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Wallet;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class WalletController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        return response()->json($request->user()->wallets()->orderBy('id')->get());
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'type' => ['required', Rule::in(['tunai', 'ewallet', 'bank', 'lainnya'])],
            'initial_balance' => ['sometimes', 'integer', 'min:0'],
        ]);

        $wallet = $request->user()->wallets()->create($data);

        return response()->json($wallet, 201);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        return response()->json($this->ownedWallet($request, $id));
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $wallet = $this->ownedWallet($request, $id);

        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:100'],
            'type' => ['sometimes', Rule::in(['tunai', 'ewallet', 'bank', 'lainnya'])],
            'initial_balance' => ['sometimes', 'integer', 'min:0'],
        ]);

        $wallet->update($data);

        return response()->json($wallet);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $wallet = $this->ownedWallet($request, $id);

        // Transaksi terhapus-lunak ikut dihitung: dompet tidak boleh
        // hilang selagi masih ada transaksi yang bisa dipulihkan
        // (Urungkan), karena pemulihan akan menunjuk dompet hantu.
        if ($wallet->transactions()->withTrashed()->exists()) {
            return response()->json([
                'message' => 'Dompet yang sudah memiliki transaksi tidak dapat dihapus. Riwayat keuangan harus tetap utuh.',
            ], 422);
        }

        $wallet->delete();

        return response()->json(['message' => 'Dompet dihapus.']);
    }

    public function restore(Request $request, int $id): JsonResponse
    {
        $wallet = Wallet::withTrashed()->find($id);
        abort_if(! $wallet, 404, 'Dompet tidak ditemukan.');
        abort_if($wallet->user_id !== $request->user()->id, 403, 'Dompet ini bukan milik Anda.');
        $wallet->restore();

        return response()->json(['message' => 'Dompet dipulihkan.']);
    }

    private function ownedWallet(Request $request, int $id): Wallet
    {
        $wallet = Wallet::find($id);
        abort_if(! $wallet, 404, 'Dompet tidak ditemukan.');
        abort_if($wallet->user_id !== $request->user()->id, 403, 'Dompet ini bukan milik Anda.');

        return $wallet;
    }
}
