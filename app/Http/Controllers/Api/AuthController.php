<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SecurityEvent;
use App\Models\User;
use App\Models\Wallet;
use App\Notifications\VerifyEmailId;
use App\Support\SecurityNotify;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;

class AuthController extends Controller
{
    public function register(Request $request): JsonResponse
    {
        // Honeypot anti-bot: kolom "website" disembunyikan dari manusia.
        // Bila terisi, pura-pura berhasil tanpa membuat akun apa pun.
        if ($request->filled('website')) {
            return response()->json([
                'message' => 'Pendaftaran diterima.',
                'verification_required' => true,
                'email' => $request->input('email'),
            ], 201);
        }

        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        $user = User::create($data);

        // Dompet awal supaya pengguna bisa langsung mencatat tanpa menyiapkan apa pun.
        foreach ([['Tunai', 'tunai'], ['E-Wallet', 'ewallet'], ['Bank', 'bank']] as [$name, $type]) {
            Wallet::create(['user_id' => $user->id, 'name' => $name, 'type' => $type]);
        }

        // Verifikasi ketat: kirim tautan verifikasi, token TIDAK diterbitkan.
        // Akun baru bisa masuk setelah emailnya terverifikasi.
        $user->notify(new VerifyEmailId);

        return response()->json([
            'message' => 'Pendaftaran berhasil. Kami sudah mengirim tautan verifikasi ke email Anda — klik tautan itu untuk mengaktifkan akun, lalu masuk.',
            'verification_required' => true,
            'email' => $user->email,
        ], 201);
    }

    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        // Batas per akun: 5 kegagalan per menit untuk satu email, dari
        // IP mana pun — menahan tebak kata sandi terdistribusi tanpa
        // menghukum pengguna lain yang berbagi IP yang sama.
        $akunKey = 'login-akun:' . \Illuminate\Support\Str::lower($data['email']);
        if (\Illuminate\Support\Facades\RateLimiter::tooManyAttempts($akunKey, 5)) {
            $detik = \Illuminate\Support\Facades\RateLimiter::availableIn($akunKey);
            return response()->json([
                'message' => "Terlalu banyak percobaan masuk untuk akun ini. Coba lagi dalam {$detik} detik.",
            ], 429);
        }

        if (! Auth::attempt($data)) {
            \Illuminate\Support\Facades\RateLimiter::hit($akunKey, 60);
            // Jejak keamanan (NFR-09): percobaan masuk yang gagal.
            SecurityEvent::record(User::where('email', $data['email'])->first(), 'login_failed', $request, $data['email']);
            return response()->json(['message' => 'Email atau kata sandi salah.'], 401);
        }
        \Illuminate\Support\Facades\RateLimiter::clear($akunKey);

        $user = User::where('email', $data['email'])->first();

        // Verifikasi ketat: email yang belum terverifikasi belum boleh masuk.
        if (! $user->hasVerifiedEmail()) {
            return response()->json([
                'message' => 'Email Anda belum terverifikasi. Klik tautan verifikasi yang kami kirim ke email Anda, lalu masuk lagi.',
                'code' => 'email_unverified',
                'email' => $user->email,
            ], 403);
        }

        // Bila 2FA aktif: jangan terbitkan token dulu — minta kode langkah kedua.
        if ($user->hasTwoFactorEnabled()) {
            $challenge = Str::random(40);
            \Illuminate\Support\Facades\Cache::put('2fa-challenge:' . $challenge, $user->id, now()->addMinutes(5));

            return response()->json([
                'two_factor_required' => true,
                'challenge' => $challenge,
            ]);
        }

        $token = $user->createToken($request->input('device_name') ?: 'moneylog')->plainTextToken;

        SecurityEvent::record($user, 'login_success', $request);

        return response()->json([
            'user' => $user,
            'token' => $token,
        ]);
    }

    /** Langkah kedua masuk: kode TOTP 6 digit atau satu kode cadangan. */
    public function verifyTwoFactor(Request $request): JsonResponse
    {
        $data = $request->validate([
            'challenge' => ['required', 'string'],
            'code' => ['required', 'string'],
        ]);

        $userId = \Illuminate\Support\Facades\Cache::get('2fa-challenge:' . $data['challenge']);
        $user = $userId ? User::find($userId) : null;
        if (! $user || ! $user->hasTwoFactorEnabled()) {
            return response()->json(['message' => 'Sesi verifikasi kedaluwarsa. Silakan masuk lagi.'], 422);
        }

        $code = strtoupper(trim($data['code']));
        $ok = \App\Services\Totp::verify($user->two_factor_secret, $code);

        if (! $ok && $user->two_factor_recovery_codes) {
            // Kode cadangan: cocokkan hash, lalu hanguskan kode yang dipakai.
            $hashes = json_decode($user->two_factor_recovery_codes, true) ?: [];
            foreach ($hashes as $i => $hash) {
                if (Hash::check($code, $hash)) {
                    unset($hashes[$i]);
                    $user->forceFill(['two_factor_recovery_codes' => json_encode(array_values($hashes))])->save();
                    $ok = true;
                    break;
                }
            }
        }

        if (! $ok) {
            return response()->json(['message' => 'Kode tidak cocok.'], 422);
        }

        \Illuminate\Support\Facades\Cache::forget('2fa-challenge:' . $data['challenge']);
        $token = $user->createToken($request->input('device_name') ?: 'moneylog')->plainTextToken;

        SecurityEvent::record($user, 'login_success', $request);

        return response()->json([
            'user' => $user,
            'token' => $token,
        ]);
    }

    /**
     * Minta pemulihan 2FA (FR-AUTH-16): pengguna yang kehilangan
     * authenticator DAN kode cadangan memintanya dari layar tantangan
     * (memakai challenge yang masih hidup) atau saat masih masuk dari
     * perangkat lain. Permintaan tercatat sebagai security_event dan
     * diteruskan ke email pemilik aplikasi (env MAIL_OWNER) untuk
     * diproses manual dengan `tabungly:reset-2fa`.
     */
    public function requestTwoFactorRecovery(Request $request): JsonResponse
    {
        $user = $request->user('sanctum');
        if (! $user && $request->filled('challenge')) {
            $userId = \Illuminate\Support\Facades\Cache::get('2fa-challenge:' . $request->input('challenge'));
            $user = $userId ? User::find($userId) : null;
        }

        if (! $user || ! $user->hasTwoFactorEnabled()) {
            return response()->json([
                'message' => 'Permintaan tidak dapat diproses. Pastikan Anda meminta dari layar verifikasi 2 langkah sesudah masuk, atau hubungi pemilik lewat email terdaftar Anda.',
            ], 422);
        }

        SecurityEvent::record($user, 'two_factor_recovery_requested', $request);

        $owner = (string) config('mail.owner');
        if ($owner !== '') {
            try {
                \Illuminate\Support\Facades\Notification::route('mail', $owner)
                    ->notify(new \App\Notifications\TwoFactorRecoveryRequestedId($user, $request->ip()));
            } catch (\Throwable $e) {
                report($e);
            }
        }

        return response()->json([
            'message' => 'Permintaan pemulihan terkirim ke pemilik Tabungly. Identitas Anda akan diverifikasi lewat email terdaftar sebelum 2FA dinonaktifkan; periksa kotak masuk Anda.',
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()->delete();

        return response()->json(['message' => 'Berhasil keluar.']);
    }

    public function me(Request $request): JsonResponse
    {
        return response()->json($request->user());
    }

    public function resendVerification(Request $request): JsonResponse
    {
        $user = $request->user();

        if ($user->hasVerifiedEmail()) {
            return response()->json(['message' => 'Email Anda sudah terverifikasi.']);
        }

        $user->notify(new VerifyEmailId);

        return response()->json(['message' => 'Tautan verifikasi baru sudah dikirim ke email Anda.']);
    }

    /** Kirim ulang tautan verifikasi tanpa login (dari layar masuk / cek email). */
    public function resendVerificationPublic(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email']]);

        $user = User::where('email', $data['email'])->first();

        if ($user && ! $user->hasVerifiedEmail()) {
            $user->notify(new VerifyEmailId);
        }

        // Pesan yang sama walau email tidak terdaftar / sudah terverifikasi.
        return response()->json([
            'message' => 'Jika email terdaftar dan belum terverifikasi, tautan verifikasi baru sudah dikirim.',
        ]);
    }

    public function forgotPassword(Request $request): JsonResponse
    {
        $request->validate(['email' => ['required', 'email']]);

        Password::sendResetLink($request->only('email'));

        // Pesan yang sama walau email tidak terdaftar: jangan bocorkan keberadaan akun.
        return response()->json([
            'message' => 'Jika email terdaftar, tautan reset kata sandi sudah dikirim.',
        ]);
    }

    public function resetPassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'token' => ['required', 'string'],
            'email' => ['required', 'email'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        $status = Password::reset($data, function (User $user, string $password) {
            $user->forceFill([
                'password' => Hash::make($password),
                'remember_token' => Str::random(60),
            ])->save();

            // Kata sandi berganti: cabut semua token lama.
            $user->tokens()->delete();

            SecurityEvent::record($user, 'password_reset');
            SecurityNotify::alert($user, 'password_reset');

            event(new PasswordReset($user));
        });

        if ($status !== Password::PASSWORD_RESET) {
            return response()->json([
                'message' => 'Tautan reset tidak valid atau sudah kedaluwarsa.',
                'errors' => ['email' => [__($status)]],
            ], 422);
        }

        return response()->json(['message' => 'Kata sandi berhasil diatur ulang. Silakan masuk kembali.']);
    }
}
