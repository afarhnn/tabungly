<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;

/**
 * Satu baris jejak keamanan (NFR-09). Lihat migrasi
 * 2026_12_09_000011 untuk daftar jenis peristiwa.
 */
class SecurityEvent extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = ['user_id', 'email', 'type', 'ip', 'user_agent'];

    /** Catat peristiwa; kegagalan mencatat tidak boleh menggagalkan aksi utama. */
    public static function record(?User $user, string $type, ?Request $request = null, ?string $email = null): void
    {
        try {
            static::create([
                'user_id' => $user?->id,
                'email' => $email ?? $user?->email,
                'type' => $type,
                'ip' => $request?->ip(),
                'user_agent' => $request ? substr((string) $request->userAgent(), 0, 255) : null,
            ]);
        } catch (\Throwable $e) {
            report($e);
        }
    }
}
