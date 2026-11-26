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
        ]);

        $draft = $this->parser->parse($request->user(), $data['text']);

        if ($draft === null) {
            return response()->json([
                'message' => 'Nominal tidak ditemukan di teks. Coba sertakan angka, mis. "kopi 18rb".',
            ], 422);
        }

        if ($draft['confidence'] < 0.8) {
            return response()->json(['saved' => false, 'draft' => $draft]);
        }

        // Dompet dari pengguna hanya dipakai bila benar-benar miliknya.
        $walletId = $draft['wallet_id'];
        if (isset($data['wallet_id'])) {
            $wallet = Wallet::find($data['wallet_id']);
            if ($wallet && $wallet->user_id === $request->user()->id) {
                $walletId = $wallet->id;
            }
        }

        $transaction = $request->user()->transactions()->create([
            'wallet_id' => $walletId,
            'category_id' => $draft['category_id'],
            'type' => $draft['type'],
            'amount' => $draft['amount'],
            'date' => now()->toDateString(),
            'note' => $draft['text'],
            'raw_text' => $draft['text'],
        ]);

        return response()->json([
            'saved' => true,
            'transaction' => $transaction->load(['wallet:id,name', 'category:id,name,type']),
        ], 201);
    }
}
