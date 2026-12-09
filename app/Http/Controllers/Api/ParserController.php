<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Wallet;
use App\Services\TransactionParser;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ParserController extends Controller
{
    public function __construct(private TransactionParser $parser) {}

    /** Urai teks menjadi draf; tidak menyimpan apa pun. */
    public function parse(Request $request): JsonResponse
    {
        $request->validate(['text' => ['required', 'string', 'max:255']]);

        $draft = $this->parser->parse($request->user(), $request->string('text'));

        if ($draft === null) {
            return response()->json([
                'message' => 'Nominal tidak ditemukan di teks. Coba sertakan angka, mis. "kopi 18rb".',
            ], 422);
        }

        return response()->json($draft);
    }

    /**
     * Urai lalu simpan langsung bila keyakinan parser tinggi;
     * kalau rendah, kembalikan draf untuk dikonfirmasi pengguna.
     */
    public function quick(Request $request): JsonResponse
    {
        $data = $request->validate([
            'text' => ['required', 'string', 'max:255'],
            'wallet_id' => ['sometimes', 'integer'],
            'client_ref' => ['sometimes', 'nullable', 'string', 'max:64'],
            // Tanggal eksplisit hanya untuk jalur antrean offline (S6):
            // catatan yang diketik saat offline memakai tanggal ketik,
            // bukan tanggal terkirim. Tidak boleh di masa depan.
            'date' => ['sometimes', 'nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
        ]);

        // Idempotensi: client_ref yang sama = niat yang sama. Bila
        // transaksi untuk ref ini sudah ada (pengiriman sebelumnya
        // sebenarnya berhasil), kembalikan yang itu.
        if (! empty($data['client_ref'])) {
            $existing = $request->user()->transactions()
                ->where('client_ref', $data['client_ref'])
                ->first();
            if ($existing) {
                return response()->json([
                    'saved' => true,
                    'transaction' => $existing->load(['wallet:id,name', 'category:id,name,type']),
                ]);
            }
        }

        $draft = $this->parser->parse($request->user(), $data['text']);

        if ($draft === null) {
            return response()->json([
                'message' => 'Nominal tidak ditemukan di teks. Coba sertakan angka, mis. "kopi 18rb".',
            ], 422);
        }

        if ($draft['confidence'] < 0.8) {
            return response()->json(['saved' => false, 'draft' => $draft]);
        }

        // Dompet dari pengguna hanya dipakai bila benar-benar miliknya
        // dan tidak sedang diarsipkan (FR-WALLET-06).
        $walletId = $draft['wallet_id'];
        if (isset($data['wallet_id'])) {
            $wallet = Wallet::find($data['wallet_id']);
            if ($wallet && $wallet->user_id === $request->user()->id && ! $wallet->isArchived()) {
                $walletId = $wallet->id;
            }
        }

        $transaction = $request->user()->transactions()->create([
            'wallet_id' => $walletId,
            'category_id' => $draft['category_id'],
            'type' => $draft['type'],
            'amount' => $draft['amount'],
            'date' => $data['date'] ?? now()->toDateString(),
            'note' => $draft['text'],
            'raw_text' => $draft['text'],
            'client_ref' => $data['client_ref'] ?? null,
        ]);

        return response()->json([
            'saved' => true,
            'transaction' => $transaction->load(['wallet:id,name', 'category:id,name,type']),
        ], 201);
    }
}
