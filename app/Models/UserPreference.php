<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class UserPreference extends Model
{
    protected $fillable = [
        'user_id', 'cycle_day',
        'ai_enabled', 'ai_frequency',
        'notify_bills', 'notify_reports', 'notify_goals', 'notify_ai',
        'hidden_categories',
    ];

    protected function casts(): array
    {
        return [
            'cycle_day' => 'integer',
            'ai_enabled' => 'boolean',
            'notify_bills' => 'boolean',
            'notify_reports' => 'boolean',
            'notify_goals' => 'boolean',
            'notify_ai' => 'boolean',
            'hidden_categories' => 'array',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** Ambil preferensi pengguna; buat dengan nilai bawaan bila belum ada. */
    public static function forUser(User $user): self
    {
        // refresh() supaya kolom ber-nilai bawaan basis data ikut terbaca
        // (firstOrCreate mengembalikan model tanpa nilai bawaan tersebut).
        return self::firstOrCreate(['user_id' => $user->id])->refresh();
    }
}
