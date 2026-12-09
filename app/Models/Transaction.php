<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Transaction extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'user_id', 'wallet_id', 'category_id', 'type',
        'amount', 'date', 'note', 'raw_text', 'transfer_group', 'debt_id', 'client_ref', 'kind',
    ];

    protected $attributes = [
        'kind' => 'normal',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'integer',
            'date' => 'date:Y-m-d',
        ];
    }

    /**
     * Jenis baris menurut Cetak Biru Rombak (K6): 'normal' dan 'fee'
     * adalah satu-satunya yang dihitung sebagai pemasukan/pengeluaran.
     * 'transfer', 'debt', dan 'adjustment' hanya memindahkan atau
     * mengoreksi uang — tetap menggerakkan saldo, tidak masuk agregat.
     */
    public function isCounted(): bool
    {
        return in_array($this->kind, ['normal', 'fee'], true);
    }

    public function scopeCounted($query)
    {
        return $query->whereIn('kind', ['normal', 'fee']);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function wallet(): BelongsTo
    {
        return $this->belongsTo(Wallet::class);
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    public function debt(): BelongsTo
    {
        return $this->belongsTo(Debt::class);
    }
}
