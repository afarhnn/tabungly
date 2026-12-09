<?php

namespace App\Support;

use App\Models\User;
use App\Notifications\SecurityAlertId;

/**
 * Kirim email pemberitahuan keamanan (NFR-09). Kegagalan kirim
 * (SMTP putus, dsb.) TIDAK boleh menggagalkan aksi utama pengguna —
 * cukup dicatat ke log.
 */
class SecurityNotify
{
    public static function alert(User $user, string $kind): void
    {
        try {
            $user->notify(new SecurityAlertId($kind));
        } catch (\Throwable $e) {
            report($e);
        }
    }
}
