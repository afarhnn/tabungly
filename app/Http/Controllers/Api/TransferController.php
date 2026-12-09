<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\Transaction;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class TransferController extends Controller
{
    /**
     * Pindah saldo antar dompet: sepasang transaksi (keluar dari sumber,
     * masuk ke tujuan) yang berbagi transfer_group. Saldo kedua dompet
     * bergerak, tetapi ringkasan pemasukan/pengeluaran tidak terpengaruh.
     */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'from_wallet_id' => ['required', 'integer'],
            'to_wallet_id' => ['required', 'integer', 'different:from_wallet_id'],
            'amount' => ['required', 'integer', 'min:1'],
            'date' => ['sometimes', 'date'],
            'note' => ['nullable', 'string', 'max:255'],
        ]);

        $user = $request->user();
        $from = $user->wallets()->find($data['from_wallet_id']);
        $to = $user->wallets()->find($data['to_wallet_id']);
        if (! $from || ! $to) {
            return response()->json(['message' => 'Dompet tidak ditemukan.'], 404);
        }
        // Dompet terarsip tidak ikut pindah saldo (FR-WALLET-06).
        if ($from->isArchived() || $to->isArchived()) {
            return response()->json(['message' => 'Dompet terarsip tidak dapat dipakai untuk pindah saldo. Keluarkan dari arsip dulu.'], 422);
        }

        $catOut = Category::whereNull('user_id')->where('type', 'expense')->where('name', 'Lainnya')->first();
        $catIn = Category::whereNull('user_id')->where('type', 'income')->where('name', 'Lainnya')->first();

        $group = (string) Str::uuid();
        $date = $data['date'] ?? now()->toDateString();
        $noteOut = ($data['note'] ?? null) ?: 'Pindah saldo ke ' . $to->name;
        $noteIn = ($data['note'] ?? null) ?: 'Pindah saldo dari ' . $from->name;

        $pair = DB::transaction(function () use ($user, $from, $to, $data, $catOut, $catIn, $group, $date, $noteOut, $noteIn) {
            $out = Transaction::create([
                'user_id' => $user->id, 'wallet_id' => $from->id, 'category_id' => $catOut->id,
                'type' => 'expense', 'amount' => $data['amount'], 'date' => $date,
                'note' => $noteOut, 'transfer_group' => $group, 'kind' => 'transfer',
            ]);
            $in = Transaction::create([
                'user_id' => $user->id, 'wallet_id' => $to->id, 'category_id' => $catIn->id,
                'type' => 'income', 'amount' => $data['amount'], 'date' => $date,
                'note' => $noteIn, 'transfer_group' => $group, 'kind' => 'transfer',
            ]);

            return [$out, $in];
        });

        return response()->json([
            'transfer_group' => $group,
            'transactions' => $pair,
        ], 201);
    }
}
