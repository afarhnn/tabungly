<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Anggaran bulanan satu kategori pengeluaran (FR-BUD-01, Fase 5).
 * "Bulanan" mengikuti periode berjalan pengguna (tanggal gajian /
 * Periode gajian yang sama dengan Ringkasan), bukan bulan kalender.
 */
class CategoryBudget extends Model
{
    protected $fillable = ['user_id', 'category_id', 'monthly_amount'];

    protected function casts(): array
    {
        return ['monthly_amount' => 'integer'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }
}
