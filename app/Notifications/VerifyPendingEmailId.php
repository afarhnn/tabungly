<?php

namespace App\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\URL;

/**
 * Verifikasi alamat email BARU pada alur ganti email aman
 * (FR-PROF-10). Tautan bertanda tangan berisi hash dari
 * pending_email; email akun hanya berpindah setelah tautan ini
 * diklik, jadi salah ketik tidak bisa mengunci akun.
 */
class VerifyPendingEmailId extends Notification
{
    use Queueable;

    public function __construct(private \App\Models\User $account) {}

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function verificationUrl(): string
    {
        return URL::temporarySignedRoute(
            'verification.verify-pending',
            Carbon::now()->addMinutes(Config::get('auth.verification.expire', 60)),
            [
                'id' => $this->account->getKey(),
                'hash' => sha1($this->account->pending_email),
            ]
        );
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject('Konfirmasi email baru Tabungly Anda')
            ->greeting('Halo, '.$this->account->name.'!')
            ->line('Anda meminta penggantian alamat email akun Tabungly menjadi alamat ini. Klik tombol di bawah untuk mengonfirmasi — email lama Anda tetap berlaku sampai Anda mengkliknya.')
            ->action('Konfirmasi Email Baru', $this->verificationUrl())
            ->line('Tautan berlaku 60 menit. Jika Anda tidak meminta penggantian ini, abaikan email ini; tidak ada perubahan apa pun pada akun Anda.');
    }
}
