<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

class ProfileController extends Controller
{
    // Ubah nama dan (dengan pengaman) email pengguna yang sedang login.
    public function update(Request $request): JsonResponse
    {
        $user = $request->user();

        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', Rule::unique('users', 'email')->ignore($user->id), Rule::unique('users', 'pending_email')->ignore($user->id)],
            'current_password' => ['sometimes', 'nullable', 'string'],
        ]);

        $emailChanged = $data['email'] !== $user->email;

        // Nama selalu boleh diubah langsung.
        $user->update(['name' => $data['name']]);

        if (! $emailChanged) {
            // Mengirim email yang sama = membatalkan permintaan ganti
            // email yang sedang menunggu, bila ada.
            if ($user->pending_email) {
                $user->update(['pending_email' => null]);
            }

            return response()->json(['user' => $user->fresh()]);
        }

        // Ganti email aman (FR-PROF-10): wajib kata sandi saat ini.
        // Tanpa kata sandi yang benar, permintaan ditolak — sesi yang
        // tertinggal terbuka tidak bisa mengambil alih akun.
        if (empty($data['current_password']) || ! \Illuminate\Support\Facades\Hash::check($data['current_password'], $user->password)) {
            return response()->json([
                'message' => 'Untuk mengganti email, masukkan kata sandi Anda saat ini dengan benar.',
            ], 422);
        }

        // Email TIDAK langsung berpindah: simpan sebagai email
        // tertunda dan kirim tautan konfirmasi ke alamat BARU.
        // Email lama tetap berlaku penuh sampai tautan diklik.
        $user->update(['pending_email' => $data['email']]);
        \Illuminate\Support\Facades\Notification::route('mail', $data['email'])
            ->notify(new \App\Notifications\VerifyPendingEmailId($user->fresh()));

        return response()->json([
            'user' => $user->fresh(),
            'email_pending' => true,
            'message' => 'Tautan konfirmasi sudah dikirim ke ' . $data['email'] . '. Email Anda baru berpindah setelah tautan itu diklik; sampai saat itu email lama tetap berlaku.',
        ]);
    }

    /** Kirim ulang tautan konfirmasi ke email tertunda. */
    public function resendPendingEmail(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user->pending_email) {
            return response()->json(['message' => 'Tidak ada penggantian email yang menunggu.'], 422);
        }

        \Illuminate\Support\Facades\Notification::route('mail', $user->pending_email)
            ->notify(new \App\Notifications\VerifyPendingEmailId($user));

        return response()->json(['message' => 'Tautan konfirmasi dikirim ulang ke ' . $user->pending_email . '.']);
    }

    /** Batalkan penggantian email yang menunggu; email lama tetap dipakai. */
    public function cancelPendingEmail(Request $request): JsonResponse
    {
        $user = $request->user();
        $user->update(['pending_email' => null]);

        return response()->json(['user' => $user->fresh(), 'message' => 'Penggantian email dibatalkan.']);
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
