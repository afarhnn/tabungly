<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

class RecurringTransaction extends Model
{
    protected $fillable = [
        'user_id', 'wallet_id', 'category_id', 'type', 'amount', 'note',
        'frequency', 'day_of_month', 'next_run', 'remind_days_before', 'is_active',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'integer',
            'day_of_month' => 'integer',
            'remind_days_before' => 'integer',
            'next_run' => 'date',
            'is_active' => 'boolean',
        ];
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

    /** Tanggal jalan berikutnya setelah $from, mengikuti pola berulangnya. */
    public function advanceFrom(Carbon $from): Carbon
    {
        if ($this->frequency === 'weekly') {
            return $from->copy()->addWeek();
        }

        $day = min($this->day_of_month ?? $from->day, 28);
        $next = $from->copy()->addMonth()->startOfMonth()->addDays($day - 1);

        return $next;
    }
}
