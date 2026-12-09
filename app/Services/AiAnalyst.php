<?php

namespace App\Services;

use App\Models\AiInsight;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use InvalidArgumentException;
use RuntimeException;
use Throwable;

/**
 * Analisis AI bulanan. Yang dikirim ke penyedia AI HANYA data agregat
 * (total, per kategori, perbandingan bulan lalu) — tidak pernah catatan
 * transaksi mentah, nama dompet, atau data pribadi lain.
 *
 * Model dicoba berurutan dari daftar "models" di config/services.php:
 * bila satu model kena batas (429) atau gagal, model berikutnya dicoba,
 * supaya analisis tetap jalan di paket gratis yang kadang sesak.
 */
class AiAnalyst
{
    public function analyze(User $user, string $month): array
    {
        $key = config('services.openrouter.key');
        if (! $key) {
            throw new RuntimeException('Kunci API AI belum dipasang di server.');
        }

        $data = $this->aggregates($user, $month);

        if ($data['jumlah_transaksi'] === 0) {
            throw new InvalidArgumentException('Belum ada transaksi pada bulan ini, jadi belum ada yang bisa dianalisis.');
        }

        $insight = null;
        $lastError = null;

        foreach ($this->models() as $model) {
            try {
                $insight = $this->askModel($key, $model, $data, $month);
                break;
            } catch (Throwable $e) {
                $lastError = $e;
            }
        }

        if ($insight === null) {
            throw new RuntimeException(
                'Layanan AI sedang penuh. Coba lagi dalam beberapa menit.'.
                ($lastError ? ' ('.$lastError->getMessage().')' : '')
            );
        }

        $record = AiInsight::updateOrCreate(
            ['user_id' => $user->id, 'month' => $month],
            ['content' => json_encode($insight, JSON_UNESCAPED_UNICODE)]
        );

        return [
            'month' => $month,
            'insight' => $insight,
            'generated_at' => $record->updated_at->toIso8601String(),
            'cached' => false,
        ];
    }

    /** Daftar model yang dicoba berurutan; model utama selalu paling depan. */
    private function models(): array
    {
        $models = config('services.openrouter.models', []);
        $primary = config('services.openrouter.model');

        if ($primary) {
            array_unshift($models, $primary);
        }

        return array_values(array_unique(array_filter($models)));
    }

    /** Tanya satu model; melempar RuntimeException bila jawaban gagal/tidak layak. */
    private function askModel(string $key, string $model, array $data, string $month): array
    {
        $response = Http::withToken($key)
            ->timeout(90)
            ->withHeaders([
                'HTTP-Referer' => config('app.url'),
                'X-Title' => 'Tabungly',
            ])
            ->post('https://openrouter.ai/api/v1/chat/completions', [
                'model' => $model,
                'temperature' => 0.4,
                'messages' => [
                    ['role' => 'system', 'content' => 'Kamu adalah analis keuangan pribadi untuk aplikasi Tabungly (Indonesia). Tugasmu membaca data agregat keuangan satu bulan dan menulis analisis yang spesifik, jujur, dan bisa ditindaklanjuti. Gunakan Bahasa Indonesia yang natural. Sebut angka konkret dari data dalam format Rupiah (mis. Rp1.250.000). Jangan mengarang data yang tidak ada.'],
                    ['role' => 'user', 'content' => "Data keuangan bulan {$month} (JSON):\n".json_encode($data, JSON_PRETTY_PRINT)."\n\nBalas HANYA dengan JSON valid tanpa teks lain, format persis: {\"ringkasan\": \"2-3 kalimat ringkasan kondisi keuangan bulan ini\", \"pola\": [\"pola pengeluaran\", \"...\"], \"anomali\": [\"hal tidak biasa atau pengeluaran menonjol\", \"...\"], \"saran\": [\"saran konkret\", \"...\"]}. Masing-masing daftar berisi 2-4 butir singkat."],
                ],
            ]);

        if ($response->failed()) {
            throw new RuntimeException("model {$model} menjawab ".$response->status());
        }

        $text = (string) ($response->json('choices.0.message.content') ?? '');
        if (trim($text) === '') {
            throw new RuntimeException("model {$model} menjawab kosong");
        }

        return $this->parseInsight($text);
    }

    /** Susun data agregat satu bulan + perbandingan bulan sebelumnya. */
    private function aggregates(User $user, string $month): array
    {
        $start = Carbon::createFromFormat('Y-m', $month)->startOfMonth();
        $end = $start->copy()->endOfMonth();
        $prevStart = $start->copy()->subMonth()->startOfMonth();
        $prevEnd = $start->copy()->subMonth()->endOfMonth();

        // Cakupan AI (Pengaturan AI): bila pengguna membatasi kategori/dompet
        // yang boleh dibaca, agregat hanya menyertakan yang dipilih.
        $pref = \App\Models\UserPreference::forUser($user);
        $scopeCats = $pref->ai_scope_categories ?: [];
        $scopeWallets = $pref->ai_scope_wallets ?: [];

        $base = function ($from, $to) use ($user, $scopeCats, $scopeWallets) {
            // Pindah saldo & arus utang/piutang bukan pemasukan/
            // pengeluaran — keduanya dikecualikan dari agregat AI.
            // Transaksi penyesuaian saldo (FR-WALLET-05) juga penanda
            // koreksi hitungan, ikut dikecualikan.
            $q = $user->transactions()->whereBetween('date', [$from->toDateString(), $to->toDateString()])
                ->whereNull('transfer_group')
                ->whereNull('debt_id')
                ->where('adjustment', false);
            if ($scopeCats) {
                $q->whereIn('category_id', $scopeCats);
            }
            if ($scopeWallets) {
                $q->whereIn('wallet_id', $scopeWallets);
            }

            return $q;
        };

        $totalIn = (int) $base($start, $end)->where('type', 'income')->sum('amount');
        $totalOut = (int) $base($start, $end)->where('type', 'expense')->sum('amount');
        $count = (int) $base($start, $end)->count();

        // Nama kategori kustom milik pengguna disamarkan sebelum
        // dikirim ke model pihak ketiga: diganti label generik
        // "Kategori kustom N" yang konsisten antar kategori.
        $customNames = $user->categories()->pluck('name')->all();
        $maskMap = [];
        foreach ($customNames as $i => $name) {
            $maskMap[$name] = 'Kategori kustom ' . ($i + 1);
        }
        $mask = function (array $map) use ($maskMap): array {
            $out = [];
            foreach ($map as $name => $total) {
                $key = $maskMap[$name] ?? $name;
                $out[$key] = ($out[$key] ?? 0) + $total;
            }
            return $out;
        };

        $perCategory = function (string $type) use ($base, $start, $end, $mask) {
            $rows = $base($start, $end)
                ->where('transactions.type', $type)
                ->join('categories', 'categories.id', '=', 'transactions.category_id')
                ->selectRaw('categories.name as kategori, SUM(transactions.amount) as total')
                ->groupBy('categories.name')
                ->orderByDesc('total')
                ->pluck('total', 'kategori')
                ->map(fn ($v) => (int) $v)
                ->all();

            return $mask($rows);
        };

        $biggest = $base($start, $end)
            ->where('transactions.type', 'expense')
            ->join('categories', 'categories.id', '=', 'transactions.category_id')
            ->selectRaw('categories.name as kategori, transactions.amount as nominal')
            ->orderByDesc('transactions.amount')
            ->first();

        return [
            'bulan' => $month,
            'total_pemasukan' => $totalIn,
            'total_pengeluaran' => $totalOut,
            'sisa' => $totalIn - $totalOut,
            'jumlah_transaksi' => $count,
            'pengeluaran_per_kategori' => $perCategory('expense'),
            'pemasukan_per_kategori' => $perCategory('income'),
            'pengeluaran_terbesar' => $biggest ? ['kategori' => ($maskMap[$biggest->kategori] ?? $biggest->kategori), 'nominal' => (int) $biggest->nominal] : null,
            'rata_rata_pengeluaran_harian' => $totalOut > 0 ? (int) round($totalOut / $start->daysInMonth) : 0,
            'bulan_lalu' => [
                'pemasukan' => (int) $base($prevStart, $prevEnd)->where('type', 'income')->sum('amount'),
                'pengeluaran' => (int) $base($prevStart, $prevEnd)->where('type', 'expense')->sum('amount'),
            ],
        ];
    }

    /** Urai jawaban model menjadi struktur; jatuh kembali ke teks mentah bila bukan JSON. */
    private function parseInsight(string $text): array
    {
        $clean = trim($text);
        $clean = preg_replace('/^```(?:json)?\s*|\s*```$/m', '', $clean) ?? $clean;
        $decoded = json_decode(trim($clean), true);

        if (! is_array($decoded)) {
            return ['ringkasan' => $text, 'pola' => [], 'anomali' => [], 'saran' => []];
        }

        $list = fn ($key) => collect($decoded[$key] ?? [])->filter(fn ($v) => is_string($v) && trim($v) !== '')->values()->all();

        return [
            'ringkasan' => is_string($decoded['ringkasan'] ?? null) ? $decoded['ringkasan'] : '',
            'pola' => $list('pola'),
            'anomali' => $list('anomali'),
            'saran' => $list('saran'),
        ];
    }
}
