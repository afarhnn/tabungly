<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Wallet extends Model
{
    use SoftDeletes;

    protected $fillable = ['user_id', 'name', 'type', 'initial_balance', 'archived_at'];

    protected $appends = ['balance'];

    protected function casts(): array
    {
        return [
            'initial_balance' => 'integer',
            'archived_at' => 'datetime',
        ];
    }

    /** Dompet terarsip: tersembunyi dari daftar utama & pemilih. */
    public function isArchived(): bool
    {
        return $this->archived_at !== null;
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function transactions(): HasMany
    {
        return $this->hasMany(Transaction::class);
    }

    /** Saldo dihitung dari riwayat transaksi, tidak disimpan sebagai angka jadi. */
    public function getBalanceAttribute(): int
    {
        $in = (int) $this->transactions()->where('type', 'income')->sum('amount');
        $out = (int) $this->transactions()->where('type', 'expense')->sum('amount');

        return (int) $this->initial_balance + $in - $out;
    }
}
