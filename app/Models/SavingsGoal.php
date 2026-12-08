<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class SavingsGoal extends Model
{
    use SoftDeletes;

    protected $fillable = ['user_id', 'name', 'target_amount', 'deadline', 'status', 'selesai_pada', 'used_transaction_id'];

    protected $appends = ['saved', 'percent'];

    protected function casts(): array
    {
        return [
            'target_amount' => 'integer',
            'deadline' => 'date:Y-m-d',
            'selesai_pada' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function deposits(): HasMany
    {
        return $this->hasMany(GoalDeposit::class);
    }

    /** Total terkumpul dihitung dari setoran, tidak disimpan sebagai angka jadi. */
    public function getSavedAttribute(): int
    {
        return (int) $this->deposits()->sum('amount');
    }

    public function getPercentAttribute(): int
    {
        if ($this->target_amount <= 0) {
            return 0;
        }

        return min(100, (int) floor($this->saved * 100 / $this->target_amount));
    }
}
