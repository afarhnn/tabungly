<?php

namespace App\Notifications;

use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * Pemberitahuan ke PEMILIK aplikasi (env MAIL_OWNER) bahwa seorang
 * pengguna meminta pemulihan 2FA (FR-AUTH-16). Pemilik memprosesnya
 * manual dengan perintah `tabungly:reset-2fa <email>`.
 */
class TwoFactorRecoveryRequestedId extends Notification
{
    use Queueable;

    public function __construct(private User $account, private ?string $ip = null) {}

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject('[Tabungly] Permintaan pemulihan 2FA: ' . $this->account->email)
            ->line('Seorang pengguna meminta pemulihan verifikasi 2 langkah (kehilangan authenticator & kode cadangan).')
            ->line('Nama: ' . $this->account->name)
            ->line('Email: ' . $this->account->email)
            ->line('ID pengguna: ' . $this->account->id)
            ->line('IP permintaan: ' . ($this->ip ?: '—'))
            ->line('Waktu: ' . now()->translatedFormat('d F Y, H.i') . ' WIB.')
            ->line('Verifikasi dulu identitasnya lewat email terdaftar itu. Bila sah, jalankan di server: php artisan tabungly:reset-2fa ' . $this->account->email);
    }
}
