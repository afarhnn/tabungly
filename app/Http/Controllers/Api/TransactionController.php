<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\Transaction;
use App\Models\UserKeyword;
use App\Models\Wallet;
use App\Services\TransactionParser;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Barryvdh\DomPDF\Facade\Pdf;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class TransactionController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = $request->user()->transactions()
            ->with(['wallet:id,name', 'category:id,name,type'])
            ->orderByDesc('date')
            ->orderByDesc('id');

        if ($request->filled('wallet_id')) {
            $query->where('wallet_id', $request->integer('wallet_id'));
        }
        if ($request->filled('category_id')) {
            $query->where('category_id', $request->integer('category_id'));
        }
        if ($request->filled('type')) {
            $query->where('type', $request->query('type'));
        }
        if ($request->filled('from')) {
            $query->whereDate('date', '>=', $request->query('from'));
        }
        if ($request->filled('to')) {
            $query->whereDate('date', '<=', $request->query('to'));
        }
        if ($request->filled('search')) {
            $query->where('note', 'like', '%' . $request->query('search') . '%');
        }

        return response()->json($query->paginate(20));
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validatedTransaction($request);

        $transaction = $request->user()->transactions()->create($data);

        // Koreksi kategori dari teks bebas disimpan sebagai kamus pribadi,
        // supaya parser makin pintar soal kebiasaan pengguna ini.
        if (! empty($data['raw_text'])) {
            $this->learnKeywords($request->user(), $transaction);
        }

        return response()->json($transaction->load(['wallet:id,name', 'category:id,name,type']), 201);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        return response()->json(
            $this->ownedTransaction($request, $id)->load(['wallet:id,name', 'category:id,name,type'])
        );
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $transaction = $this->ownedTransaction($request, $id);
        $data = $this->validatedTransaction($request, partial: true);

        $transaction->update($data);

        return response()->json($transaction->load(['wallet:id,name', 'category:id,name,type']));
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $this->ownedTransaction($request, $id)->delete();

        return response()->json(['message' => 'Transaksi dihapus.']);
    }

    public function restore(Request $request, int $id): JsonResponse
    {
        $transaction = Transaction::withTrashed()->find($id);
        abort_if(! $transaction, 404, 'Transaksi tidak ditemukan.');
        abort_if($transaction->user_id !== $request->user()->id, 403, 'Transaksi ini bukan milik Anda.');
        $transaction->restore();

        return response()->json(['message' => 'Transaksi dipulihkan.']);
    }

    public function export(Request $request): StreamedResponse
    {
        $month = $request->query('month', now()->format('Y-m'));
        [$year, $mon] = array_map('intval', explode('-', $month));

        $transactions = $request->user()->transactions()
            ->with(['wallet:id,name', 'category:id,name'])
            ->whereYear('date', $year)
            ->whereMonth('date', $mon)
            ->orderBy('date')
            ->get();

        $filename = 'tabungly-' . $month . '.csv';

        return response()->streamDownload(function () use ($transactions) {
            $out = fopen('php://output', 'w');
            fputcsv($out, ['tanggal', 'dompet', 'kategori', 'tipe', 'nominal', 'catatan']);
            foreach ($transactions as $t) {
                fputcsv($out, [
                    $t->date->format('Y-m-d'),
                    $t->wallet?->name,
                    $t->category?->name,
                    $t->type,
                    $t->amount,
                    $t->note,
                ]);
            }
            fclose($out);
        }, $filename, ['Content-Type' => 'text/csv']);
    }

    /** Laporan satu bulan sebagai PDF untuk dicetak/disimpan. */
    public function exportPdf(Request $request): Response
    {
        $month = $request->query('month', now()->format('Y-m'));
        [$year, $mon] = array_map('intval', explode('-', $month));

        $transactions = $request->user()->transactions()
            ->with(['wallet:id,name', 'category:id,name'])
            ->whereYear('date', $year)
            ->whereMonth('date', $mon)
            ->orderBy('date')
            ->get();

        $pdf = Pdf::loadView('pdf.transactions', [
            'user' => $request->user(),
            'month' => $month,
            'transactions' => $transactions,
            'totalIn' => (int) $transactions->where('type', 'income')->sum('amount'),
            'totalOut' => (int) $transactions->where('type', 'expense')->sum('amount'),
        ]);

        return $pdf->download('tabungly-' . $month . '.pdf');
    }

    private function validatedTransaction(Request $request, bool $partial = false): array
    {
        $req = $partial ? 'sometimes' : 'required';

        $data = $request->validate([
            'wallet_id' => [$req, 'integer'],
            'category_id' => [$req, 'integer'],
            'type' => [$req, Rule::in(['income', 'expense'])],
            'amount' => [$req, 'integer', 'min:1'],
            'date' => [$req, 'date'],
            'note' => ['sometimes', 'nullable', 'string', 'max:255'],
            'raw_text' => ['sometimes', 'nullable', 'string', 'max:255'],
        ]);

        $user = $request->user();

        if (isset($data['wallet_id'])) {
            $wallet = Wallet::find($data['wallet_id']);
            abort_if(! $wallet || $wallet->user_id !== $user->id, 422, 'Dompet tidak valid.');
        }

        if (isset($data['category_id'])) {
            $category = Category::find($data['category_id']);
            abort_if(
                ! $category || ($category->user_id !== null && $category->user_id !== $user->id),
                422,
                'Kategori tidak valid.'
            );

            $type = $data['type'] ?? $request->input('type');
            if ($type && $category->type !== $type) {
                abort(422, 'Jenis kategori tidak cocok dengan jenis transaksi.');
            }
        }

        return $data;
    }

    private function ownedTransaction(Request $request, int $id): Transaction
    {
        $transaction = Transaction::find($id);
        abort_if(! $transaction, 404, 'Transaksi tidak ditemukan.');
        abort_if($transaction->user_id !== $request->user()->id, 403, 'Transaksi ini bukan milik Anda.');

        return $transaction;
    }

    private function learnKeywords($user, Transaction $transaction): void
    {
        $words = array_slice(TransactionParser::descriptorWords($transaction->raw_text), 0, 3);
        foreach ($words as $word) {
            UserKeyword::updateOrCreate(
                ['user_id' => $user->id, 'keyword' => $word],
                ['category_id' => $transaction->category_id, 'type' => $transaction->type]
            );
        }
    }
}
