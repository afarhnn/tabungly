<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpFoundation\Response;

/**
 * Token sliding (FR-AUTH-14, v108): token Sanctum gugur hanya bila
 * TIDAK dipakai selama 90 hari; setiap pemakaian memperpanjang
 * umurnya, jadi pengguna harian tidak pernah terlempar.
 *
 * Kedaluwarsa mutlak Sanctum dimatikan (config/sanctum expiration
 * = null) dan penegakannya pindah ke sini, berbasis kolom
 * last_active_at milik kita sendiri — bukan last_used_at Sanctum —
 * supaya pemeriksaan tidak berlomba dengan pembaruan yang dilakukan
 * penjaga Sanctum pada permintaan yang sama.
 *
 * Token dibaca ulang dari basis data lewat token pembawa pada
 * permintaan (bukan dari currentAccessToken) supaya baris yang
 * diperiksa selalu baris sungguhan.
 */
class EnsureTokenActive
{
    public function handle(Request $request, Closure $next): Response
    {
        $bearer = $request->bearerToken();
        $token = $bearer ? PersonalAccessToken::findToken($bearer) : null;

        if ($token) {
            $lastActive = $token->last_active_at
                ?? $token->last_used_at
                ?? $token->created_at;
            $lastActive = $lastActive ? Carbon::parse($lastActive) : null;

            if ($lastActive && $lastActive->lt(now()->subDays(90))) {
                $token->delete();

                return response()->json([
                    'message' => 'Sesi Anda telah berakhir karena tidak digunakan selama 90 hari. Silakan masuk kembali.',
                ], 401);
            }

            // Sentuh penanda aktivitas maksimal sekali per jam supaya
            // tabel tidak ditulis pada setiap permintaan.
            if (! $token->last_active_at || Carbon::parse($token->last_active_at)->lt(now()->subHour())) {
                $token->forceFill(['last_active_at' => now()])->save();
            }
        }

        return $next($request);
    }
}
