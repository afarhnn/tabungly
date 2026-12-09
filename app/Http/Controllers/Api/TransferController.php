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
            // Biaya admin opsional (FR-TX-11): ongkos nyata perpindahan,
            // dicatat sebagai pengeluaran terpisah berkategori Biaya admin.
            'fee' => ['sometimes', 'nullable', 'integer', 'min:1'],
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
        $fee = (int) ($data['fee'] ?? 0);

        $result = DB::transaction(function () use ($user, $from, $to, $data, $catOut, $catIn, $group, $date, $noteOut, $noteIn, $fee) {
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

            // Biaya admin: transaksi TERPISAH kind 'fee' (terhitung di
            // laporan sebagai pengeluaran, sesuai aturan counted()).
            // Sengaja TIDAK satu transfer_group dengan pasangan pindahan:
            // menghapus pasangan tidak menghapus ongkos yang sudah nyata
            // terbayar; biaya dapat dihapus sendiri dari daftar transaksi.
            $feeTx = null;
            if ($fee > 0) {
                $feeCat = Category::where('type', 'expense')
                    ->where('name', 'Biaya admin')
                    ->where(fn ($q) => $q->where('user_id', $user->id)->orWhereNull('user_id'))
                    ->orderByRaw('user_id IS NULL')
                    ->first();
                if (! $feeCat) {
                    $feeCat = Category::create([
                        'user_id' => $user->id, 'name' => 'Biaya admin', 'type' => 'expense', 'icon' => 'receipt_long',
                    ]);
                }
                $feeTx = Transaction::create([
                    'user_id' => $user->id, 'wallet_id' => $from->id, 'category_id' => $feeCat->id,
                    'type' => 'expense', 'amount' => $fee, 'date' => $date,
                    'note' => 'Biaya admin pindah saldo ke ' . $to->name,
                    'kind' => 'fee',
                ]);
            }

            return [[$out, $in], $feeTx];
        });
        [$pair, $feeTx] = $result;

        return response()->json([
            'transfer_group' => $group,
            'transactions' => $pair,
            'fee_transaction' => $feeTx,
        ], 201);
    }
}
