<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Debt extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'user_id', 'direction', 'person_name', 'amount', 'note', 'due_date',
    ];

    protected $appends = ['paid_amount', 'remaining', 'status'];

    protected function casts(): array
    {
        return [
            'amount' => 'integer',
            'due_date' => 'date',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function payments(): HasMany
    {
        return $this->hasMany(DebtPayment::class);
    }

    /** Total terbayar: dari withSum bila tersedia, kalau tidak dihitung. */
    public function getPaidAmountAttribute(): int
    {
        if (isset($this->attributes['paid_amount'])) {
            return (int) $this->attributes['paid_amount'];
        }
        return (int) $this->payments()->sum('amount');
    }

    public function getRemainingAttribute(): int
    {
        return max(0, (int) $this->amount - $this->paid_amount);
    }

    /** belum | sebagian | lunas */
    public function getStatusAttribute(): string
    {
        if ($this->paid_amount <= 0) return 'belum';
        if ($this->paid_amount >= (int) $this->amount) return 'lunas';
        return 'sebagian';
    }
}
