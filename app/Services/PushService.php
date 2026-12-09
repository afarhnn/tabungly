<?php

namespace App\Services;

use App\Models\InboxItem;
use App\Models\PushSubscription;
use App\Models\User;
use App\Models\UserPreference;
use Illuminate\Support\Facades\Log;
use Minishlink\WebPush\Subscription;
use Minishlink\WebPush\WebPush;

/**
 * Pengiriman Web Push (Fase 5 Cetak Biru Rombak): pengingat Perlu
 * dicek sampai ke perangkat, bukan hanya lonceng di dalam aplikasi.
 *
 * Aturan main:
 * - Kegagalan kirim TIDAK PERNAH menggagalkan pekerjaan utama
 *   (pembuatan entri Perlu dicek, pencatatan transaksi) — semua
 *   dibungkus try/catch dan cukup dicatat ke log.
 * - Langganan yang dijawab 404/410 oleh layanan push sudah mati
 *   (peramban/perangkat membatalkannya) → barisnya dihapus.
 * - Saklar "Pengingat tagihan rutin" di Preferensi adalah saklar
 *   pengingat Perlu dicek (peleburan Fase 3): bila pengguna
 *   mematikannya (notify_bills = false), pengingat tagihan & utang
 *   tidak dikirim. Peringatan anggaran 100% bukan tagihan, jadi
 *   tidak digerbang saklar itu — cukup butuh langganan aktif.
 */
class PushService
{
    /**
     * Transport kirim yang bisa diganti saat pengujian.
     * Bentuk: fn(PushSubscription $sub, array $payload): array{success: bool, status: ?int}
     *
     * @var null|callable
     */
    private $transport;

    public function setTransport(?callable $transport): void
    {
        $this->transport = $transport;
    }

    /** Apakah server punya kunci VAPID untuk mengirim? */
    public function configured(): bool
    {
        return ! empty(config('webpush.vapid.public_key'))
            && ! empty(config('webpush.vapid.private_key'));
    }

    /**
     * Kirim satu notifikasi ke semua langganan pengguna.
     * Mengembalikan jumlah langganan yang berhasil dikirimi.
     */
    public function sendToUser(User $user, string $title, string $body, bool $respectReminderSwitch = true): int
    {
        try {
            if ($respectReminderSwitch) {
                $pref = UserPreference::forUser($user);
                if ($pref->notify_bills === false) {
                    return 0;
                }
            }

            $subs = $user->pushSubscriptions()->get();
            if ($subs->isEmpty()) {
                return 0;
            }
            if (! $this->transport && ! $this->configured()) {
                return 0;
            }

            $payload = ['title' => $title, 'body' => $body, 'url' => '/app/'];
            $sent = 0;
            foreach ($subs as $sub) {
                $result = $this->transport
                    ? ($this->transport)($sub, $payload)
                    : $this->deliver($sub, $payload);
                if (! empty($result['success'])) {
                    $sent++;
                } elseif (in_array($result['status'] ?? null, [404, 410], true)) {
                    // Langganan mati: bersihkan supaya tidak dicoba lagi.
                    $sub->delete();
                }
            }

            return $sent;
        } catch (\Throwable $e) {
            Log::warning('Web Push gagal dikirim', ['user_id' => $user->id, 'error' => $e->getMessage()]);

            return 0;
        }
    }

    /** Picu push untuk entri Perlu dicek yang BARU dibuat. */
    public function notifyInboxItem(InboxItem $item): void
    {
        $p = $item->payload ?? [];
        if ($item->type === 'recurring_due') {
            $note = $p['note'] ?? 'Tagihan rutin';
            $amount = isset($p['amount']) ? ' Rp' . number_format((int) $p['amount'], 0, ',', '.') : '';
            $this->sendToUser($item->user, 'Tagihan menunggu dicek', "{$note}{$amount} — ketuk untuk memeriksa.");
        } elseif ($item->type === 'debt_due') {
            $siapa = $p['person_name'] ?? 'Utang';
            $sisa = isset($p['remaining']) ? 'sisa Rp' . number_format((int) $p['remaining'], 0, ',', '.') : '';
            $judul = ($p['direction'] ?? 'utang') === 'piutang' ? 'Piutang jatuh tempo dekat' : 'Utang jatuh tempo dekat';
            $this->sendToUser($item->user, $judul, trim("{$siapa} — {$sisa}. Ketuk untuk memeriksa."));
        }
    }

    /** Kirim nyata lewat pustaka Web Push (VAPID). */
    private function deliver(PushSubscription $sub, array $payload): array
    {
        try {
            $webPush = new WebPush([
                'VAPID' => [
                    'subject' => config('webpush.vapid.subject') ?: config('app.url'),
                    'publicKey' => config('webpush.vapid.public_key'),
                    'privateKey' => config('webpush.vapid.private_key'),
                ],
            ]);
            $subscription = Subscription::create([
                'endpoint' => $sub->endpoint,
                'publicKey' => $sub->p256dh,
                'authToken' => $sub->auth,
            ]);
            $report = $webPush->sendOneNotification($subscription, json_encode($payload));

            return [
                'success' => $report->isSuccess(),
                'status' => $report->getResponse()?->getStatusCode(),
            ];
        } catch (\Throwable $e) {
            Log::warning('Web Push: kirim ke satu langganan gagal', ['error' => $e->getMessage()]);

            return ['success' => false, 'status' => null];
        }
    }
}
