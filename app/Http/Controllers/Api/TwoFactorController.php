<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SecurityEvent;
use App\Services\Totp;
use App\Support\SecurityNotify;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class TwoFactorController extends Controller
{
    public function status(Request $request): JsonResponse
    {
        return response()->json([
            'enabled' => $request->user()->two_factor_confirmed_at !== null,
            'pending' => $request->user()->two_factor_secret !== null
                && $request->user()->two_factor_confirmed_at === null,
        ]);
    }

    /** Mulai penyiapan: buat rahasia baru (belum aktif sampai dikonfirmasi kode). */
    public function setup(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user->two_factor_confirmed_at) {
            return response()->json(['message' => 'Autentikasi dua langkah sudah aktif. Nonaktifkan dulu untuk menyiapkan ulang.'], 422);
        }

        $secret = Totp::generateSecret();
        $user->forceFill(['two_factor_secret' => $secret])->save();

        return response()->json([
            'secret' => $secret,
            'otpauth_url' => Totp::otpauthUrl($secret, $user->email),
        ]);
    }

    /** Konfirmasi dengan kode 6 digit dari aplikasi authenticator → 2FA aktif + kode cadangan. */
    public function confirm(Request $request): JsonResponse
    {
        $data = $request->validate(['code' => ['required', 'string']]);
        $user = $request->user();

        if (! $user->two_factor_secret) {
            return response()->json(['message' => 'Penyiapan belum dimulai.'], 422);
        }
        if (! Totp::verify($user->two_factor_secret, $data['code'])) {
            return response()->json(['message' => 'Kode tidak cocok. Periksa jam di HP Anda lalu coba lagi.'], 422);
        }

        $codes = [];
        for ($i = 0; $i < 8; $i++) {
            $codes[] = Str::upper(Str::random(5)) . '-' . Str::upper(Str::random(5));
        }

        $user->forceFill([
            'two_factor_confirmed_at' => now(),
            'two_factor_recovery_codes' => json_encode(array_map(
                fn ($code) => Hash::make($code),
                $codes
            )),
        ])->save();

        SecurityEvent::record($user, 'two_factor_enabled', $request);
        SecurityNotify::alert($user, 'two_factor_enabled');

        // Kode cadangan ditampilkan SEKALI ini saja; yang tersimpan hanya hash-nya.
        return response()->json([
            'message' => 'Autentikasi dua langkah aktif.',
            'recovery_codes' => $codes,
        ]);
    }

    /** Nonaktifkan 2FA (wajib kata sandi saat ini). */
    public function disable(Request $request): JsonResponse
    {
        $data = $request->validate(['password' => ['required', 'string']]);
        $user = $request->user();

        if (! Hash::check($data['password'], $user->password)) {
            return response()->json(['message' => 'Kata sandi salah.'], 422);
        }

        $user->forceFill([
            'two_factor_secret' => null,
            'two_factor_recovery_codes' => null,
            'two_factor_confirmed_at' => null,
        ])->save();

        SecurityEvent::record($user, 'two_factor_disabled', $request);
        SecurityNotify::alert($user, 'two_factor_disabled');

        return response()->json(['message' => 'Autentikasi dua langkah dinonaktifkan.']);
    }
}
