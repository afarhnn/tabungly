<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

class ProfileController extends Controller
{
    // Ubah nama dan email pengguna yang sedang login.
    public function update(Request $request): JsonResponse
    {
        $user = $request->user();

        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', Rule::unique('users', 'email')->ignore($user->id)],
        ]);

        // Email yang diganti dianggap belum terverifikasi lagi,
        // dan tautan verifikasi baru dikirim ke alamat yang baru.
        $emailChanged = $data['email'] !== $user->email;
        if ($emailChanged) {
            $data['email_verified_at'] = null;
        }

        $user->update($data);

        if ($emailChanged) {
            $user->notify(new \App\Notifications\VerifyEmailId());
        }

        return response()->json(['user' => $user]);
    }

    // Ubah kata sandi: wajib memasukkan kata sandi lama yang benar.
    public function updatePassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'current_password' => ['required', 'current_password'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        // Kolom password otomatis di-hash oleh casts pada model User.
        $request->user()->update(['password' => $data['password']]);

        // Kata sandi berganti: cabut semua sesi LAIN (konsisten dengan
        // atur ulang via email); sesi yang sedang dipakai tetap hidup.
        $current = $request->user()->currentAccessToken();
        $tokens = $request->user()->tokens();
        if ($current && isset($current->id)) {
            $tokens->where('id', '!=', $current->id);
        }
        $tokens->delete();

        return response()->json(['message' => 'Kata sandi berhasil diubah.']);
    }

    // Unggah foto profil baru (gambar, maksimal 2 MB).
    public function updateAvatar(Request $request): JsonResponse
    {
        $request->validate([
            'avatar' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
        ]);

        $user = $request->user();

        // Foto lama dihapus supaya penyimpanan tidak menumpuk.
        if ($user->avatar) {
            Storage::disk('public')->delete($user->avatar);
        }

        $path = $request->file('avatar')->store('avatars', 'public');
        $user->update(['avatar' => $path]);

        return response()->json(['user' => $user]);
    }

    // Hapus foto profil (avatar kembali ke inisial nama).
    public function deleteAvatar(Request $request): JsonResponse
    {
        $user = $request->user();

        if ($user->avatar) {
            Storage::disk('public')->delete($user->avatar);
            $user->update(['avatar' => null]);
        }

        return response()->json(['user' => $user]);
    }

    // Hapus akun beserta seluruh datanya. Wajib konfirmasi kata sandi
    // dan mengetik "HAPUS" (sesuai desain zona bahaya).
    public function destroy(Request $request): JsonResponse
    {
        $request->validate([
            'password' => ['required', 'current_password'],
            'confirmation' => ['required', 'in:HAPUS'],
        ]);

        $user = $request->user();

        if ($user->avatar) {
            Storage::disk('public')->delete($user->avatar);
        }

        // Hapus data milik pengguna satu per satu, lalu akunnya.
        $user->transactions()->delete();
        $user->categories()->delete();
        $user->keywords()->delete();
        $user->aiInsights()->delete();
        $user->wallets()->delete();
        $user->tokens()->delete();
        $user->delete();

        return response()->json(['message' => 'Akun berhasil dihapus.']);
    }
}
