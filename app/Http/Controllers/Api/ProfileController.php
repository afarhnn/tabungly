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

    /**
     * Ekspor semua data akun sebagai JSON (FR-PROF-11): profil,
     * dompet, transaksi, target + setoran, utang + pembayaran,
     * berulang, dan kategori milik pengguna ini saja. Ditawarkan
     * sebelum penghapusan akun dan berguna kapan pun sebagai salinan
     * data pribadi.
     */
    public function export(Request $request): \Illuminate\Http\JsonResponse
    {
        $user = $request->user();

        $data = [
            'diekspor_pada' => now()->toIso8601String(),
            'profil' => [
                'nama' => $user->name,
                'email' => $user->email,
                'terdaftar_sejak' => $user->created_at?->toIso8601String(),
            ],
            'dompet' => $user->wallets()->withTrashed()->get()
                ->map(fn ($w) => [
                    'nama' => $w->name, 'tipe' => $w->type,
                    'saldo_awal' => (int) $w->initial_balance,
                    'saldo' => $w->trashed() ? null : $w->balance,
                    'diarsipkan_pada' => $w->archived_at?->toIso8601String(),
                    'dihapus_pada' => $w->deleted_at?->toIso8601String(),
                ])->all(),
            'kategori' => $user->categories()->get(['id', 'name', 'type', 'icon'])
                ->map(fn ($c) => ['nama' => $c->name, 'tipe' => $c->type, 'ikon' => $c->icon])->all(),
            'transaksi' => $user->transactions()->withTrashed()
                ->with(['wallet:id,name', 'category:id,name'])
                ->orderBy('date')->orderBy('id')->get()
                ->map(fn ($t) => [
                    'tanggal' => $t->date->format('Y-m-d'),
                    'tipe' => $t->type, 'nominal' => (int) $t->amount,
                    'catatan' => $t->note,
                    'dompet' => $t->wallet?->name, 'kategori' => $t->category?->name,
                    'pindah_saldo' => $t->transfer_group !== null,
                    'arus_utang' => $t->debt_id !== null,
                    'penyesuaian_saldo' => $t->kind === 'adjustment',
                    'dihapus_pada' => $t->deleted_at?->toIso8601String(),
                ])->all(),
            'target' => $user->savingsGoals()->withTrashed()->with('deposits')->get()
                ->map(fn ($g) => [
                    'nama' => $g->name, 'target_nominal' => (int) $g->target_amount,
                    'status' => $g->status,
                    'setoran' => $g->deposits->map(fn ($d) => [
                        'tanggal' => $d->date ? \Illuminate\Support\Carbon::parse($d->date)->format('Y-m-d') : null,
                        'nominal' => (int) $d->amount, 'catatan' => $d->note,
                    ])->all(),
                ])->all(),
            'utang_piutang' => $user->debts()->withTrashed()->with('payments')->get()
                ->map(fn ($d) => [
                    'nama' => $d->person_name, 'arah' => $d->direction,
                    'nominal' => (int) $d->amount,
                    'jatuh_tempo' => $d->due_date ? \Illuminate\Support\Carbon::parse($d->due_date)->format('Y-m-d') : null,
                    'pembayaran' => $d->payments->map(fn ($p) => [
                        'tanggal' => $p->date ? \Illuminate\Support\Carbon::parse($p->date)->format('Y-m-d') : null,
                        'nominal' => (int) $p->amount,
                    ])->all(),
                ])->all(),
            'berulang' => $user->recurringTransactions()->withTrashed()->get()
                ->map(fn ($r) => [
                    'catatan' => $r->note, 'tipe' => $r->type, 'nominal' => (int) $r->amount,
                    'frekuensi' => $r->frequency, 'mode' => $r->mode ?? 'auto',
                    'aktif' => (bool) $r->is_active,
                    'jalan_berikutnya' => $r->next_run ? \Illuminate\Support\Carbon::parse($r->next_run)->format('Y-m-d') : null,
                ])->all(),
        ];

        $filename = 'tabungly-data-' . now()->format('Ymd') . '.json';

        return response()->json($data)->withHeaders([
            'Content-Disposition' => 'attachment; filename="' . $filename . '"',
        ]);
    }

    // Hapus akun beserta seluruh datanya secara permanen (FR-PROF-11).
    // Wajib kata sandi yang benar dan mengetik "HAPUS". Semua baris
    // milik pengguna — termasuk yang terhapus lunak — dihapus
    // permanen dalam satu transaksi basis data; token yang sedang
    // dipakai ikut mati bersama akunnya.
    public function destroy(Request $request): JsonResponse
    {
        $request->validate([
            'password' => ['required', 'current_password'],
            'confirmation' => ['required', 'in:HAPUS'],
        ]);

        $user = $request->user();

        \Illuminate\Support\Facades\DB::transaction(function () use ($user) {
            if ($user->avatar) {
                Storage::disk('public')->delete($user->avatar);
            }

            $uid = $user->id;

            \App\Models\Transaction::withTrashed()->where('user_id', $uid)->forceDelete();
            \App\Models\GoalDeposit::withTrashed()
                ->whereIn('savings_goal_id', \App\Models\SavingsGoal::withTrashed()->where('user_id', $uid)->pluck('id'))
                ->forceDelete();
            \App\Models\SavingsGoal::withTrashed()->where('user_id', $uid)->forceDelete();
            \App\Models\DebtPayment::withTrashed()
                ->whereIn('debt_id', \App\Models\Debt::withTrashed()->where('user_id', $uid)->pluck('id'))
                ->forceDelete();
            \App\Models\Debt::withTrashed()->where('user_id', $uid)->forceDelete();
            \App\Models\RecurringPending::where('user_id', $uid)->delete();
            \App\Models\RecurringTransaction::withTrashed()->where('user_id', $uid)->forceDelete();
            \App\Models\Wallet::withTrashed()->where('user_id', $uid)->forceDelete();
            \App\Models\Category::where('user_id', $uid)->delete();
            $user->keywords()->delete();
            $user->aiInsights()->delete();
            $user->preference()->delete();
            $user->passkeys()->delete();
            $user->feedbacks()->delete();
            $user->tokens()->delete();
            $user->delete();
        });

        return response()->json(['message' => 'Akun berhasil dihapus.']);
    }
}
