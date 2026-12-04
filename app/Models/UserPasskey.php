<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class UserPasskey extends Model
{
    protected $fillable = [
        'user_id', 'credential_id', 'public_key', 'sign_count', 'label',
    ];

    /** Kunci publik tidak ikut terserialisasi ke respons API. */
    protected $hidden = ['public_key'];

    protected function casts(): array
    {
        return ['sign_count' => 'integer'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
