<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

class RecurringTransaction extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'user_id', 'wallet_id', 'category_id', 'type', 'amount', 'note',
        'frequency', 'day_of_month', 'next_run', 'remind_days_before', 'is_active', 'mode',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'integer',
            'day_of_month' => 'integer',
            'remind_days_before' => 'integer',
            'next_run' => 'date:Y-m-d',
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

    public function pendings(): \Illuminate\Database\Eloquent\Relations\HasMany
    {
        return $this->hasMany(RecurringPending::class);
    }

    /** Tanggal jalan berikutnya setelah $from, mengikuti pola berulangnya. */
    public function advanceFrom(Carbon $from): Carbon
    {
        if ($this->frequency === 'daily') {
            return $from->copy()->addDay();
        }

        if ($this->frequency === 'weekly') {
            return $from->copy()->addWeek();
        }

        if ($this->frequency === 'yearly') {
            $year = $from->year + 1;
            $day = $from->day;
            // 29 Februari jatuh ke 28 Februari di tahun non-kabisat.
            if ($from->month === 2 && $day === 29 && !checkdate(2, 29, $year)) {
                $day = 28;
            }

            return $from->copy()->setDate($year, $from->month, $day);
        }

        $day = min($this->day_of_month ?? $from->day, 28);
        $next = $from->copy()->addMonth()->startOfMonth()->addDays($day - 1);

        return $next;
    }
}
