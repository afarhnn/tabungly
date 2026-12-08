<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Kejadian Berulang bermode "confirm" yang menunggu keputusan
 * pengguna di bagian "Perlu dicek" Beranda (FR-REC-04/FR-TX-11).
 * Dibuat oleh mesin berulang saat jatuh tempo; transaksi sungguhan
 * baru dibuat bila pengguna menekan "Sudah bayar".
 */
class RecurringPending extends Model
{
    protected $fillable = [
        'user_id', 'recurring_transaction_id', 'due_date', 'type', 'amount',
        'note', 'category_id', 'wallet_id', 'status', 'transaction_id',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'integer',
            'due_date' => 'date:Y-m-d',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function recurring(): BelongsTo
    {
        return $this->belongsTo(RecurringTransaction::class, 'recurring_transaction_id');
    }

    public function wallet(): BelongsTo
    {
        return $this->belongsTo(Wallet::class);
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    public function transaction(): BelongsTo
    {
        return $this->belongsTo(Transaction::class);
    }
}
