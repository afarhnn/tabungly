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
        'monthly_income', 'reminder_time', 'quiet_start', 'quiet_end',
        'notify_reminder', 'ai_scope_categories', 'ai_scope_wallets',
        'theme', 'number_format', 'onboarded_at', 'notif_seen',
        'menu_baru', 'onboarding_step',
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
            'monthly_income' => 'integer',
            'notify_reminder' => 'boolean',
            'ai_scope_categories' => 'array',
            'ai_scope_wallets' => 'array',
            'onboarded_at' => 'datetime',
            'notif_seen' => 'array',
            'menu_baru' => 'boolean',
            'onboarding_step' => 'integer',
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
