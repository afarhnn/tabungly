<?php

namespace App\Services;

use App\Models\Category;
use App\Models\User;
use App\Models\UserKeyword;

class TransactionParser
{
    private const INCOME_WORDS = [
        'gaji', 'gajian', 'ditransfer', 'diterima', 'masuk', 'dapat', 'dapet',
        'penghasilan', 'uang saku', 'penjualan', 'dijual', 'refund', 'transfer masuk',
    ];

    private const EXPENSE_WORDS = [
        'beli', 'bayar', 'jajan', 'makan', 'keluar', 'ongkir', 'bensin',
        'topup', 'top up', 'langganan', 'pulsa', 'kuota', 'parkir', 'tol',
        'cicil', 'sewa', 'donasi', 'sedekah',
    ];

    /** kata kunci bawaan => nama kategori */
    private const CATEGORY_MAP = [
        'ojol' => 'Transportasi', 'grab' => 'Transportasi', 'gojek' => 'Transportasi',
        'gocar' => 'Transportasi', 'maxim' => 'Transportasi', 'angkot' => 'Transportasi',
        'bensin' => 'Transportasi', 'parkir' => 'Transportasi', 'tol' => 'Transportasi',
        'kereta' => 'Transportasi', 'busway' => 'Transportasi',
        'warteg' => 'Makan & Minum', 'nasi' => 'Makan & Minum', 'kopi' => 'Makan & Minum',
        'makan' => 'Makan & Minum', 'jajan' => 'Makan & Minum', 'boba' => 'Makan & Minum',
        'teh' => 'Makan & Minum', 'ayam' => 'Makan & Minum', 'bakso' => 'Makan & Minum',
        'mie' => 'Makan & Minum', 'martabak' => 'Makan & Minum', 'sate' => 'Makan & Minum',
        'gorengan' => 'Makan & Minum', 'roti' => 'Makan & Minum', 'es' => 'Makan & Minum',
        'pulsa' => 'Pulsa & Data', 'kuota' => 'Pulsa & Data', 'data' => 'Pulsa & Data',
        'internet' => 'Pulsa & Data', 'wifi' => 'Pulsa & Data',
        'kos' => 'Kos & Kontrakan', 'kontrakan' => 'Kos & Kontrakan', 'sewa' => 'Kos & Kontrakan',
        'gaji' => 'Gaji', 'gajian' => 'Gaji', 'uang saku' => 'Uang Saku', 'penjualan' => 'Penjualan',
        'belanja' => 'Belanja', 'shopee' => 'Belanja', 'tokopedia' => 'Belanja',
        'lazada' => 'Belanja', 'indomaret' => 'Belanja', 'alfamart' => 'Belanja',
        'nonton' => 'Hiburan', 'bioskop' => 'Hiburan', 'game' => 'Hiburan',
        'spotify' => 'Hiburan', 'netflix' => 'Hiburan',
        'obat' => 'Kesehatan', 'dokter' => 'Kesehatan', 'vitamin' => 'Kesehatan',
        'buku' => 'Pendidikan', 'kursus' => 'Pendidikan', 'les' => 'Pendidikan',
    ];

    private const STOPWORDS = [
        'di', 'ke', 'dari', 'untuk', 'dan', 'yang', 'saya', 'aku', 'beli', 'bayar',
        'jajan', 'makan', 'keluar', 'masuk', 'transfer', 'rb', 'ribu', 'jt', 'juta',
        'k', 'm', 'rp', 'rupiah', 'hari', 'ini', 'tadi', 'kemarin', 'barusan',
    ];

    /**
     * Urai teks bebas menjadi draf transaksi.
     * Mengembalikan null bila tidak ada nominal yang bisa dibaca.
     */
    public function parse(User $user, string $text): ?array
    {
        $lower = mb_strtolower(trim($text));

        $amount = $this->extractAmount($lower);
        if ($amount === null) {
            return null;
        }

        $type = $this->detectType($lower);
        $directionFound = $this->hasDirectionWord($lower);
        $unitFound = (bool) preg_match('/\d\s*(rb|ribu|jt|juta|k|m)\b/', $lower);

        [$category, $source, $keyword] = $this->detectCategory($user, $lower, $type);

        // Rumus skor keyakinan (PRD FR-TX-05, revisi 9 Des 2026):
        // dasar 0,5; kata kunci PRIBADI pengguna +0,35 — kamus pribadi
        // didahulukan dari kamus bawaan (lihat detectCategory), jadi
        // kecocokan pribadi tidak pernah diturunkan oleh konflik kata
        // bawaan; 0,5 + 0,35 = 0,85 sudah melewati ambang simpan 0,8
        // untuk koreksi yang dipelajari dari pengguna sendiri.
        // Kategori bawaan tunggal +0,30 (ambigu +0,05); jatuh ke
        // "Lainnya" −0,25; kata arah +0,10; satuan nominal +0,05;
        // hasil dibatasi 0,30–0,95.
        $confidence = 0.5;
        if ($source === 'user_keyword') $confidence += 0.35;
        elseif ($source === 'builtin') {
            // Kata kunci bawaan yang cocok persis = kategori pasti, kecuali
            // bila dua kategori bawaan berbeda sama-sama cocok (ambigu).
            $confidence += count($this->builtinCategoryNames($lower, $type)) > 1 ? 0.05 : 0.30;
        }
        else $confidence -= 0.25; // tebakan kategori "Lainnya"
        if ($directionFound) $confidence += 0.1;
        if ($unitFound) $confidence += 0.05;
        $confidence = max(0.3, min(0.95, $confidence));

        $wallet = $user->wallets()->whereNull('archived_at')->orderBy('id')->first();

        return [
            'amount' => $amount,
            'type' => $type,
            'category_id' => $category?->id,
            'category_name' => $category?->name,
            'wallet_id' => $wallet?->id,
            'wallet_name' => $wallet?->name,
            'confidence' => round($confidence, 2),
            'source' => $source,
            'matched_keyword' => $keyword,
            'text' => $text,
        ];
    }

    /** Kata-kata penjelas dari teks, dipakai untuk belajar dari koreksi pengguna. */
    public static function descriptorWords(string $text): array
    {
        $lower = mb_strtolower(trim($text));
        $words = preg_split('/[^a-z0-9]+/u', $lower, -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $out = [];
        foreach ($words as $w) {
            if (mb_strlen($w) < 3) continue;
            if (in_array($w, self::STOPWORDS, true)) continue;
            if (preg_match('/^\d/', $w)) continue; // angka dan satuan nominal
            $out[] = $w;
        }
        return array_values(array_unique($out));
    }

    private function extractAmount(string $text): ?int
    {
        // 1) Nominal dengan satuan eksplisit — prioritas tertinggi.
        //    Angka yang menempel pada huruf (makan2, e2e) tidak dihitung.
        if (preg_match('/(?<![a-z0-9])(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)\s*(rb|ribu|jt|juta|k|m)\b/u', $text, $m)) {
            $unit = $m[2];
            $raw = $m[1];
            if (in_array($unit, ['jt', 'juta', 'm'], true) && preg_match('/^\d+[.,]\d{1,2}$/', $raw)) {
                // Desimal juta: 1.5jt / 1,5jt = 1.500.000
                $value = (int) round(((float) str_replace(',', '.', $raw)) * 1000000);
            } else {
                $value = (int) str_replace(['.', ','], '', $raw);
                if (in_array($unit, ['rb', 'ribu', 'k'], true)) $value *= 1000;
                elseif (in_array($unit, ['jt', 'juta', 'm'], true)) $value *= 1000000;
            }
            return $value > 0 ? $value : null;
        }

        // 2) Nominal berformat ribuan: 45.500, 1.250.000.
        if (preg_match('/(?<![a-z0-9])(\d{1,3}(?:[.,]\d{3})+)(?![a-z0-9])/u', $text, $m)) {
            $value = (int) str_replace(['.', ','], '', $m[1]);
            return $value > 0 ? $value : null;
        }

        // 3) Angka bulat yang berdiri sendiri: 50000.
        if (preg_match('/(?<![a-z0-9])(\d+)(?![a-z0-9])/u', $text, $m)) {
            $value = (int) $m[1];
            return $value > 0 ? $value : null;
        }

        return null;
    }

    private function detectType(string $text): string
    {
        foreach (self::INCOME_WORDS as $word) {
            if (str_contains($text, $word)) return 'income';
        }
        return 'expense';
    }

    private function hasDirectionWord(string $text): bool
    {
        foreach (array_merge(self::INCOME_WORDS, self::EXPENSE_WORDS) as $word) {
            if (str_contains($text, $word)) return true;
        }
        return false;
    }

    /** @return array{0: ?Category, 1: string, 2: ?string} */
    private function detectCategory(User $user, string $text, string $type): array
    {
        $words = self::descriptorWords($text);

        // 1) Kamus pribadi pengguna didahulukan.
        foreach ($words as $word) {
            $hit = UserKeyword::where('user_id', $user->id)
                ->where('keyword', $word)
                ->where('type', $type)
                ->with('category')
                ->first();
            if ($hit && $hit->category) {
                return [$hit->category, 'user_keyword', $word];
            }
        }

        // 2) Kamus bawaan (kata, frasa dua kata, batang kata berangka ekor).
        $candidates = array_merge($words, $this->phrases($text));
        foreach (preg_split('/[^a-z0-9]+/u', $text, -1, PREG_SPLIT_NO_EMPTY) ?: [] as $rawWord) {
            $stem = preg_replace('/\d+$/', '', $rawWord);
            if ($stem !== $rawWord && mb_strlen($stem) >= 3) {
                $candidates[] = $stem;
            }
        }
        foreach ($candidates as $word) {
            $name = self::CATEGORY_MAP[$word] ?? null;
            if (! $name) continue;
            $category = Category::whereNull('user_id')
                ->where('name', $name)
                ->where('type', $type)
                ->first();
            if ($category) {
                return [$category, 'builtin', $word];
            }
        }

        // 3) Jatuh ke "Lainnya" sesuai arah.
        $fallback = Category::whereNull('user_id')
            ->where('name', 'Lainnya')
            ->where('type', $type)
            ->first();

        return [$fallback, 'fallback', null];
    }

    /** Semua nama kategori bawaan yang cocok dengan teks (untuk deteksi konflik). */
    private function builtinCategoryNames(string $text, string $type): array
    {
        $candidates = array_merge(self::descriptorWords($text), $this->phrases($text));
        foreach (preg_split('/[^a-z0-9]+/u', $text, -1, PREG_SPLIT_NO_EMPTY) ?: [] as $rawWord) {
            $stem = preg_replace('/\d+$/', '', $rawWord);
            if ($stem !== $rawWord && mb_strlen($stem) >= 3) {
                $candidates[] = $stem;
            }
        }
        $names = [];
        foreach ($candidates as $word) {
            $name = self::CATEGORY_MAP[$word] ?? null;
            if ($name) $names[$name] = true;
        }

        return array_keys($names);
    }

    private function phrases(string $text): array
    {
        $words = preg_split('/[^a-z0-9]+/u', $text, -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $out = [];
        for ($i = 0; $i < count($words) - 1; $i++) {
            $out[] = $words[$i] . ' ' . $words[$i + 1];
        }
        return $out;
    }
}
