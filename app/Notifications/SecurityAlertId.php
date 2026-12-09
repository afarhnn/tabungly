<?php

namespace App\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * Email pemberitahuan keamanan (NFR-09) ke alamat terdaftar pengguna
 * setiap kali pengaman akunnya berubah: kata sandi, email, 2FA, atau
 * passkey. Isinya pengingat + langkah bila bukan pengguna yang melakukannya.
 */
class SecurityAlertId extends Notification
{
    use Queueable;

    /** @var array<string, array{0: string, 1: string}> subjek & kalimat pembuka per jenis */
    private const TEXTS = [
        'password_changed' => ['Kata sandi Tabungly Anda berubah', 'Kata sandi akun Tabungly Anda baru saja diubah.'],
        'password_reset' => ['Kata sandi Tabungly Anda diatur ulang', 'Kata sandi akun Tabungly Anda baru saja diatur ulang lewat tautan email.'],
        'email_changed' => ['Email akun Tabungly Anda berubah', 'Alamat email akun Tabungly Anda baru saja diganti menjadi alamat ini.'],
        'two_factor_enabled' => ['Verifikasi 2 langkah Tabungly diaktifkan', 'Verifikasi 2 langkah (2FA) baru saja diaktifkan pada akun Tabungly Anda.'],
        'two_factor_disabled' => ['Verifikasi 2 langkah Tabungly dinonaktifkan', 'Verifikasi 2 langkah (2FA) baru saja dinonaktifkan pada akun Tabungly Anda. Akun Anda kini hanya dilindungi kata sandi.'],
        'two_factor_reset' => ['Verifikasi 2 langkah Tabungly diatur ulang pemilik', 'Verifikasi 2 langkah (2FA) pada akun Anda telah dinonaktifkan oleh pemilik Tabungly sesuai permintaan pemulihan Anda. Anda kini bisa masuk dengan kata sandi dan menyalakan lagi 2FA dari Profil > Keamanan.'],
        'passkey_added' => ['Kunci sidik jari baru ditambahkan', 'Kunci sidik jari (passkey) baru baru saja ditambahkan ke akun Tabungly Anda.'],
        'passkey_removed' => ['Kunci sidik jari dihapus', 'Satu kunci sidik jari (passkey) baru saja dihapus dari akun Tabungly Anda.'],
    ];

    public function __construct(private string $kind) {}

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        [$subject, $opening] = self::TEXTS[$this->kind] ?? ['Pemberitahuan keamanan Tabungly', 'Ada perubahan keamanan pada akun Tabungly Anda.'];

        return (new MailMessage)
            ->subject($subject)
            ->greeting('Halo, ' . ($notifiable->name ?? '') . '!')
            ->line($opening)
            ->line('Waktu: ' . now()->translatedFormat('d F Y, H.i') . ' WIB.')
            ->line('Bila ini memang Anda, abaikan email ini. Bila BUKAN Anda, segera masuk ke Tabungly, ubah kata sandi, dan periksa sesi aktif di Profil > Keamanan.');
    }
}
