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
        $query = $this->filteredQuery($request);

        return response()->json($query->paginate(20));
    }

    /**
     * Bangun query transaksi dari filter daftar (dompet, kategori,
     * jenis, rentang tanggal, pencarian) — dipakai daftar, strip
     * hasil, dan ekspor terfilter supaya ketiganya selalu sepakat.
     */
    private function filteredQuery(Request $request)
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

        return $query;
    }

    /** Apakah permintaan membawa filter selain bulan (ekspor terfilter)? */
    private function hasListFilters(Request $request): bool
    {
        return $request->filled('wallet_id') || $request->filled('category_id')
            || $request->filled('type') || $request->filled('from')
            || $request->filled('to') || $request->filled('search');
    }

    /**
     * Strip hasil daftar Transaksi (FR-TX-13): jumlah baris pada
     * filter aktif + total masuk/keluar mengikuti aturan hitung
     * tunggal Fase 1 (scope counted: kind normal/fee saja — transfer,
     * utang, dan penyesuaian tidak ikut total, sama seperti Ringkasan
     * dan ekspor PDF).
     */
    public function totals(Request $request): JsonResponse
    {
        $base = $this->filteredQuery($request);
        $counted = (clone $base)->counted();

        return response()->json([
            'count' => (clone $base)->count(),
            'total_in' => (int) (clone $counted)->where('type', 'income')->sum('amount'),
            'total_out' => (int) (clone $counted)->where('type', 'expense')->sum('amount'),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validatedTransaction($request);

        // Idempotensi: pengiriman ulang dengan client_ref yang sama
        // mengembalikan transaksi yang sudah ada, bukan ganda.
        if (! empty($data['client_ref'])) {
            $existing = $request->user()->transactions()
                ->where('client_ref', $data['client_ref'])
                ->first();
            if ($existing) {
                return response()->json(
                    $existing->load(['wallet:id,name', 'category:id,name,type'])
                );
            }
        }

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

        // Transaksi penyesuaian saldo adalah penanda hitungan, bukan
        // catatan biasa: mengubahnya akan mengacaukan penyesuaian.
        if ($transaction->kind === 'adjustment') {
            return response()->json([
                'message' => 'Transaksi penyesuaian saldo tidak dapat diubah.',
            ], 422);
        }
        // Baris yang merupakan bagian dari pasangan/struktural tidak
        // boleh diubah sepihak: mengubah satu kaki transfer membuat
        // kedua saldo miring, dan transaksi utang diatur dari
        // halaman Utang agar catatan & saldo tetap selaras.
        if ($transaction->transfer_group) {
            return response()->json([
                'message' => 'Transaksi pindah saldo tidak dapat diubah. Hapus lalu buat ulang bila perlu.',
            ], 422);
        }
        if ($transaction->debt_id) {
            return response()->json([
                'message' => 'Transaksi ini bagian dari catatan Utang & Piutang. Ubah dari halaman Utang.',
            ], 422);
        }

        $data = $this->validatedTransaction($request, partial: true);

        $transaction->update($data);

        return response()->json($transaction->load(['wallet:id,name', 'category:id,name,type']));
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $transaction = $this->ownedTransaction($request, $id);

        if ($transaction->kind === 'adjustment') {
            return response()->json([
                'message' => 'Transaksi penyesuaian saldo tidak dapat dihapus.',
            ], 422);
        }

        if ($transaction->debt_id) {
            return response()->json([
                'message' => 'Transaksi ini bagian dari catatan Utang & Piutang. Hapus dari halaman Utang.',
            ], 422);
        }

        // Pindah saldo selalu sepasang: hapus kedua kakinya sekaligus
        // agar tidak ada dompet yang saldonya tertinggal sebelah.
        if ($transaction->transfer_group) {
            $request->user()->transactions()
                ->where('transfer_group', $transaction->transfer_group)
                ->delete();
        } else {
            $transaction->delete();
        }

        return response()->json(['message' => 'Transaksi dihapus.']);
    }

    public function restore(Request $request, int $id): JsonResponse
    {
        $transaction = Transaction::withTrashed()->find($id);
        abort_if(! $transaction, 404, 'Transaksi tidak ditemukan.');
        abort_if($transaction->user_id !== $request->user()->id, 403, 'Transaksi ini bukan milik Anda.');

        if ($transaction->debt_id) {
            return response()->json([
                'message' => 'Transaksi ini bagian dari catatan Utang & Piutang. Pulihkan dari halaman Utang.',
            ], 422);
        }

        if ($transaction->kind === 'adjustment') {
            return response()->json([
                'message' => 'Transaksi penyesuaian saldo tidak dapat dihapus.',
            ], 422);
        }

        if ($transaction->transfer_group) {
            Transaction::withTrashed()
                ->where('user_id', $request->user()->id)
                ->where('transfer_group', $transaction->transfer_group)
                ->restore();
        } else {
            $transaction->restore();
        }

        return response()->json(['message' => 'Transaksi dipulihkan.']);
    }

    /**
     * Baru dihapus (FR-TX-12): transaksi yang dihapus lunak dalam
     * 30 hari terakhir — jendela pemulihan sebelum pembersihan
     * permanen terjadwal menghapusnya selamanya.
     */
    public function trash(Request $request): JsonResponse
    {
        $items = $request->user()->transactions()->onlyTrashed()
            ->with(['wallet:id,name', 'category:id,name,type'])
            ->where('deleted_at', '>=', now()->subDays(30))
            ->orderByDesc('deleted_at')
            ->orderByDesc('id')
            ->paginate(20);

        return response()->json($items);
    }

    public function export(Request $request): StreamedResponse
    {
        // Ekspor untuk hasil filter aktif (menu Transaksi struktur
        // baru): bila ada filter daftar, ekspor persis baris-baris itu;
        // tanpa filter, perilaku lama per bulan tetap berlaku.
        if ($this->hasListFilters($request)) {
            $transactions = $this->filteredQuery($request)
                ->reorder()
                ->orderBy('date')
                ->orderBy('id')
                ->get();
            $filename = 'tabungly-transaksi-terfilter.csv';
        } else {
            $month = $request->query('month', now()->format('Y-m'));
            [$year, $mon] = array_map('intval', explode('-', $month));

            $transactions = $request->user()->transactions()
                ->with(['wallet:id,name', 'category:id,name'])
                ->whereYear('date', $year)
                ->whereMonth('date', $mon)
                ->orderBy('date')
                ->get();

            $filename = 'tabungly-' . $month . '.csv';
        }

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
        // Sama seperti ekspor CSV: filter daftar aktif menang atas
        // parameter bulan; total mengikuti aturan hitung tunggal.
        $filtered = $this->hasListFilters($request);
        $month = $request->query('month', now()->format('Y-m'));

        if ($filtered) {
            $transactions = $this->filteredQuery($request)
                ->reorder()
                ->orderBy('date')
                ->orderBy('id')
                ->get();
        } else {
            [$year, $mon] = array_map('intval', explode('-', $month));

            $transactions = $request->user()->transactions()
                ->with(['wallet:id,name', 'category:id,name'])
                ->whereYear('date', $year)
                ->whereMonth('date', $mon)
                ->orderBy('date')
                ->get();
        }

        $pdf = Pdf::loadView('pdf.transactions', [
            'user' => $request->user(),
            'month' => $filtered ? 'Hasil filter' : $month,
            'transactions' => $transactions,
            // Aturan hitung tunggal (K6): total laporan hanya dari
            // kind 'normal'/'fee' — transfer, utang, dan penyesuaian
            // tidak lagi ikut total PDF (menyamakan dengan Ringkasan).
            'totalIn' => (int) $transactions->filter(fn ($t) => $t->isCounted())->where('type', 'income')->sum('amount'),
            'totalOut' => (int) $transactions->filter(fn ($t) => $t->isCounted())->where('type', 'expense')->sum('amount'),
        ]);

        return $pdf->download($filtered ? 'tabungly-transaksi-terfilter.pdf' : 'tabungly-' . $month . '.pdf');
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
            'client_ref' => ['sometimes', 'nullable', 'string', 'max:64'],
        ]);

        $user = $request->user();

        if (isset($data['wallet_id'])) {
            $wallet = Wallet::find($data['wallet_id']);
            abort_if(! $wallet || $wallet->user_id !== $user->id, 422, 'Dompet tidak valid.');
            // Dompet terarsip tidak menerima catatan baru (FR-WALLET-06).
            abort_if($wallet->isArchived(), 422, 'Dompet ini sudah diarsipkan. Keluarkan dari arsip dulu untuk mencatat di dompet ini.');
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
