<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Models\Wallet;
use App\Notifications\VerifyEmailId;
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
            return response()->json(['message' => 'Pendaftaran diterima.'], 201);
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

        // Kirim email verifikasi (tidak menghalangi pemakaian aplikasi).
        $user->notify(new VerifyEmailId);

        $token = $user->createToken('moneylog')->plainTextToken;

        return response()->json([
            'user' => $user,
            'token' => $token,
        ], 201);
    }

    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        if (! Auth::attempt($data)) {
            return response()->json(['message' => 'Email atau kata sandi salah.'], 401);
        }

        $user = User::where('email', $data['email'])->first();
        $token = $user->createToken('moneylog')->plainTextToken;

        return response()->json([
            'user' => $user,
            'token' => $token,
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
