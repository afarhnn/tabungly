<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Satu entri "Perlu dicek" (FR-NAV-02): hal yang menunggu keputusan
 * atau sekadar kabar untuk pengguna. Sumbernya bermacam-macam
 * (Berulang, Utang, Target, draf offline), rumahnya satu — tabel ini,
 * supaya HP dan web selalu melihat daftar yang sama.
 *
 * status: open (menunggu) | done (sudah ditindak) | dismissed (ditutup).
 * Item auto_logged bersifat kabar: tidak dihitung lencana dan hilang
 * setelah daftarnya dibuka.
 */
class InboxItem extends Model
{
    protected $fillable = [
        'user_id', 'type', 'ref_type', 'ref_id', 'payload', 'status', 'due_on', 'client_ref',
    ];

    protected function casts(): array
    {
        return [
            'payload' => 'array',
            'due_on' => 'date:Y-m-d',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function scopeOpen($query)
    {
        return $query->where('status', 'open');
    }

    /** Item yang butuh tindakan pengguna (bukan kabar otomatis). */
    public function scopeActionable($query)
    {
        // auto_logged dan budget_warning sama-sama kabar: tampil di
        // daftar, tidak dihitung lencana, gugur setelah dilihat.
        return $query->whereNotIn('type', ['auto_logged', 'budget_warning']);
    }

    /** Ditunda sampai besok: sembunyi hari ini, muncul lagi besok. */
    public function isSnoozedToday(): bool
    {
        $until = $this->payload['snoozed_until'] ?? null;

        return $until && $until > now()->toDateString();
    }
}
