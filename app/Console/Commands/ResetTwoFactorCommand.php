<?php

namespace App\Console\Commands;

use App\Models\SecurityEvent;
use App\Models\User;
use App\Support\SecurityNotify;
use Illuminate\Console\Command;

/**
 * Pemulihan 2FA manual oleh pemilik (FR-AUTH-16): pengguna yang
 * kehilangan authenticator DAN kode cadangan meminta pemulihan dari
 * email terdaftar; pemilik memverifikasi identitasnya, lalu menjalankan
 * perintah ini untuk menonaktifkan 2FA akun itu. Tercatat sebagai
 * security_event dan pengguna menerima email pemberitahuan.
 *
 *   php artisan tabungly:reset-2fa user@mail.id
 */
class ResetTwoFactorCommand extends Command
{
    protected $signature = 'tabungly:reset-2fa {email : Email akun yang 2FA-nya direset}';

    protected $description = 'Nonaktifkan 2FA seorang pengguna (pemulihan manual pemilik, FR-AUTH-16)';

    public function handle(): int
    {
        $email = (string) $this->argument('email');
        $user = User::where('email', $email)->first();

        if (! $user) {
            $this->error("Akun dengan email {$email} tidak ditemukan.");

            return self::FAILURE;
        }
        if (! $user->hasTwoFactorEnabled() && ! $user->two_factor_secret) {
            $this->warn("Akun {$email} tidak memiliki 2FA aktif; tidak ada yang direset.");

            return self::SUCCESS;
        }

        $user->forceFill([
            'two_factor_secret' => null,
            'two_factor_recovery_codes' => null,
            'two_factor_confirmed_at' => null,
        ])->save();

        SecurityEvent::record($user, 'two_factor_reset_by_owner');
        SecurityNotify::alert($user, 'two_factor_reset');

        $this->info("2FA akun {$email} (ID {$user->id}) telah dinonaktifkan dan tercatat di security_events.");

        return self::SUCCESS;
    }
}
