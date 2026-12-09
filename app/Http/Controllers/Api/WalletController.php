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

    /**
     * Arsipkan dompet (FR-WALLET-06): jalan keluar untuk dompet yang
     * sudah punya transaksi sehingga tidak bisa dihapus. Dompet
     * terarsip hilang dari daftar utama & semua pemilih dan saldonya
     * keluar dari total — riwayat transaksinya tidak berubah.
     */
    public function archive(Request $request, int $id): JsonResponse
    {
        $wallet = $this->ownedWallet($request, $id);
        $balance = (int) $wallet->balance;
        if ($balance !== 0) {
            $label = ($balance < 0 ? '−Rp' : 'Rp') . number_format(abs($balance), 0, ',', '.');

            return response()->json(['message' => "Dompet hanya bisa diarsipkan bila saldonya Rp0 — saat ini {$label}. Pindahkan saldonya ke dompet lain lewat Pindah saldo, atau nolkan lewat Sesuaikan saldo, lalu arsipkan."], 422);
        }
        $wallet->update(['archived_at' => now()]);

        return response()->json($wallet->fresh());
    }

    /** Keluarkan dompet dari arsip; kembali tampil seperti semula. */
    public function unarchive(Request $request, int $id): JsonResponse
    {
        $wallet = $this->ownedWallet($request, $id);
        $wallet->update(['archived_at' => null]);

        return response()->json($wallet->fresh());
    }

    /**
     * Sesuaikan saldo (FR-WALLET-05): samakan saldo hitungan aplikasi
     * dengan saldo asli lewat satu transaksi "Penyesuaian saldo".
     * Transaksi penanda ini menggerakkan saldo (saldo memang dihitung
     * dari transaksi) tetapi dikecualikan dari agregat
     * pemasukan/pengeluaran — ia bukan pemasukan/pengeluaran sungguhan.
     */
    public function adjust(Request $request, int $id): JsonResponse
    {
        $wallet = $this->ownedWallet($request, $id);

        $data = $request->validate([
            'balance' => ['required', 'integer'],
        ]);

        $current = $wallet->balance;
        $diff = (int) $data['balance'] - $current;

        if ($diff === 0) {
            return response()->json([
                'message' => 'Saldo dompet sudah sesuai — tidak ada yang perlu disesuaikan.',
            ], 422);
        }

        $type = $diff > 0 ? 'income' : 'expense';
        $category = $request->user()->categories()
            ->where('type', $type)->where('name', 'Lainnya')->first()
            ?? \App\Models\Category::whereNull('user_id')->where('type', $type)->where('name', 'Lainnya')->first()
            ?? $request->user()->categories()->where('type', $type)->first();

        if (! $category) {
            return response()->json(['message' => 'Kategori penyesuaian tidak ditemukan.'], 422);
        }

        $transaction = $request->user()->transactions()->create([
            'wallet_id' => $wallet->id,
            'category_id' => $category->id,
            'type' => $type,
            'amount' => abs($diff),
            'date' => now()->toDateString(),
            'note' => 'Penyesuaian saldo',
            'kind' => 'adjustment',
        ]);

        return response()->json([
            'wallet' => $wallet->fresh(),
            'transaction' => $transaction->load(['wallet:id,name', 'category:id,name,type']),
            'selisih' => $diff,
        ], 201);
    }

    private function ownedWallet(Request $request, int $id): Wallet
    {
        $wallet = Wallet::find($id);
        abort_if(! $wallet, 404, 'Dompet tidak ditemukan.');
        abort_if($wallet->user_id !== $request->user()->id, 403, 'Dompet ini bukan milik Anda.');

        return $wallet;
    }
}
