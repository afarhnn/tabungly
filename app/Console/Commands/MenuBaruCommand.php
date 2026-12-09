<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Models\UserPreference;
use Illuminate\Console\Command;

/**
 * Penanda fitur struktur baru (Fase 3, keputusan pemilik K2).
 * Sejak peluncuran umum 9 Des 2026 penanda ini AKTIF untuk semua
 * pengguna (bawaan kolom basis data) dan menjadi standar pendaftar
 * baru; perintah ini tinggal berperan sebagai pengecualian per akun
 * dan alat periksa.
 *
 *   php artisan tabungly:menu-baru 15            → aktif untuk user 15
 *   php artisan tabungly:menu-baru user@mail.id  → aktif via email
 *   php artisan tabungly:menu-baru 15 --off      → matikan (pengecualian)
 *   php artisan tabungly:menu-baru --list        → daftar akun ber-flag
 */
class MenuBaruCommand extends Command
{
    protected $signature = 'tabungly:menu-baru {akun? : ID pengguna atau email} {--off : Matikan penanda} {--list : Tampilkan akun yang penandanya aktif}';

    protected $description = 'Periksa/nyalakan/matikan penanda menu baru per akun (sejak peluncuran umum 9 Des 2026 bawaan aktif untuk semua)';

    public function handle(): int
    {
        if ($this->option('list')) {
            $rows = UserPreference::where('menu_baru', true)
                ->with('user:id,name,email')
                ->get();
            if ($rows->isEmpty()) {
                $this->info('Belum ada akun dengan menu baru aktif.');

                return self::SUCCESS;
            }
            foreach ($rows as $pref) {
                $this->line("user_id {$pref->user_id} — {$pref->user?->name} <{$pref->user?->email}>");
            }

            return self::SUCCESS;
        }

        $akun = $this->argument('akun');
        if (! $akun) {
            $this->error('Sebutkan ID pengguna atau email, atau pakai --list.');

            return self::FAILURE;
        }

        $user = is_numeric($akun)
            ? User::find((int) $akun)
            : User::where('email', $akun)->first();
        if (! $user) {
            $this->error("Pengguna '{$akun}' tidak ditemukan.");

            return self::FAILURE;
        }

        $pref = UserPreference::forUser($user);
        $pref->update(['menu_baru' => ! $this->option('off')]);

        $this->info(sprintf(
            'Menu baru %s untuk user_id %d (%s <%s>).',
            $pref->menu_baru ? 'AKTIF' : 'NONAKTIF',
            $user->id,
            $user->name,
            $user->email
        ));

        return self::SUCCESS;
    }
}
