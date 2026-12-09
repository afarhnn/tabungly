<?php

namespace App\Services;

use App\Models\Debt;
use App\Models\InboxItem;
use App\Models\SavingsGoal;
use App\Models\User;
use Illuminate\Support\Carbon;

/**
 * Pabrik entri "Perlu dicek" (FR-NAV-02). Semua sumber menulis lewat
 * sini supaya aturan dedupe-nya satu: satu kejadian hanya boleh
 * punya SATU entri terbuka.
 */
class InboxService
{
    /**
     * Buat entri recurring_due untuk satu kejadian pola "Tanya dulu".
     * Dedupe: (pengguna, pola, tanggal jatuh tempo) yang masih open.
     */
    public static function recurringDue(User $user, array $data, string $dueDate): InboxItem
    {
        $existing = $user->inboxItems()
            ->open()
            ->where('type', 'recurring_due')
            ->where('due_on', $dueDate)
            ->where('payload->recurring_id', $data['recurring_id'])
            ->first();
        if ($existing) {
            return $existing;
        }

        $item = $user->inboxItems()->create([
            'type' => 'recurring_due',
            'ref_type' => 'recurring',
            'ref_id' => $data['recurring_id'],
            'payload' => $data + ['due_date' => $dueDate],
            'status' => 'open',
            'due_on' => $dueDate,
        ]);

        // Fase 5: entri tagihan baru juga didorong ke perangkat.
        app(PushService::class)->notifyInboxItem($item);

        return $item;
    }

    /** Kabar pencatatan otomatis — selalu entri baru, tidak didedupe. */
    public static function autoLogged(User $user, array $data): InboxItem
    {
        return $user->inboxItems()->create([
            'type' => 'auto_logged',
            'ref_type' => 'recurring',
            'ref_id' => $data['recurring_id'] ?? null,
            'payload' => $data,
            'status' => 'open',
            'due_on' => $data['date'] ?? now()->toDateString(),
        ]);
    }

    /** Target tercapai: satu entri terbuka per target. */
    public static function goalReached(SavingsGoal $goal): ?InboxItem
    {
        if ($goal->status !== 'aktif' || $goal->saved < (int) $goal->target_amount) {
            return null;
        }
        $existing = $goal->user->inboxItems()
            ->open()
            ->where('type', 'goal_reached')
            ->where('ref_id', $goal->id)
            ->first();
        if ($existing) {
            return $existing;
        }

        return $goal->user->inboxItems()->create([
            'type' => 'goal_reached',
            'ref_type' => 'goal',
            'ref_id' => $goal->id,
            'payload' => [
                'goal_id' => $goal->id,
                'name' => $goal->name,
                'target_amount' => (int) $goal->target_amount,
                'saved' => (int) $goal->saved,
            ],
            'status' => 'open',
            'due_on' => now()->toDateString(),
        ]);
    }

    /**
     * Hasilkan entri debt_due untuk utang/piutang yang belum lunas dan
     * jatuh temponya masuk jendela H-3 s.d. hari H. Yang sudah LEWAT
     * jatuh tempo juga tetap ditampilkan (kalau tidak, entri hilang
     * sehari sesudah jatuh tempo padahal utangnya belum dibayar).
     * Dedupe per (utang, tanggal jatuh tempo) yang masih open.
     */
    public static function generateDebtDue(User $user): void
    {
        $today = now()->startOfDay();
        $until = $today->copy()->addDays(3);

        $debts = $user->debts()
            ->whereNotNull('due_date')
            ->whereDate('due_date', '<=', $until)
            ->withSum('payments as paid_amount', 'amount')
            ->get();

        foreach ($debts as $debt) {
            /** @var Debt $debt */
            if ($debt->remaining <= 0) {
                continue;
            }
            $due = Carbon::parse($debt->due_date)->toDateString();
            $existing = $user->inboxItems()
                ->open()
                ->where('type', 'debt_due')
                ->where('ref_id', $debt->id)
                ->where('due_on', $due)
                ->first();
            if ($existing) {
                // Segarkan angka sisa pada entri yang sudah ada.
                $payload = $existing->payload ?? [];
                $payload['remaining'] = (int) $debt->remaining;
                $existing->update(['payload' => $payload]);
                continue;
            }
            $item = $user->inboxItems()->create([
                'type' => 'debt_due',
                'ref_type' => 'debt',
                'ref_id' => $debt->id,
                'payload' => [
                    'debt_id' => $debt->id,
                    'person_name' => $debt->person_name,
                    'direction' => $debt->direction,
                    'amount' => (int) $debt->amount,
                    'remaining' => (int) $debt->remaining,
                    'due_date' => $due,
                ],
                'status' => 'open',
                'due_on' => $due,
            ]);

            // Fase 5: utang yang baru masuk jendela jatuh tempo
            // didorong ke perangkat (entri lama yang disegarkan tidak).
            app(PushService::class)->notifyInboxItem($item);
        }
    }

    /** Sapuan target tercapai (pendamping kait di setoran). */
    public static function generateGoalReached(User $user): void
    {
        $user->savingsGoals()
            ->where('status', 'aktif')
            ->get()
            ->each(fn (SavingsGoal $g) => self::goalReached($g));
    }

    /**
     * Tawaran melengkapi profil untuk pengguna LAMA (FR-PROF-08):
     * onboarding 2 langkah hanya untuk pendaftar baru, jadi pengguna
     * lama yang pemasukan bulanannya masih kosong ditawari sekali
     * lewat Perlu dicek — bisa ditutup, tidak pernah dibuat dua kali
     * (dedupe menatap SEMUA status, termasuk yang sudah ditutup).
     *
     * Syarat "pengguna lama" dijaga ketat: akun berumur > 1 hari
     * (pendaftar baru diarahkan ke alur onboarding, bukan tawaran)
     * dan belum pernah menuntaskan onboarding (onboarded_at kosong).
     * Catatan interpretasi: cycle_day punya nilai bawaan basis data 1,
     * jadi "tanggal gajian kosong" tidak bisa dibedakan dari pilihan
     * tanggal 1 — pemicu praktisnya adalah pemasukan bulanan kosong.
     */
    public static function generateOnboardingOffer(User $user): void
    {
        if ($user->created_at === null || $user->created_at->gt(now()->subDay())) {
            return;
        }
        $pref = $user->preference;
        if ($pref && $pref->onboarded_at !== null) {
            return;
        }
        if ($pref && (int) ($pref->monthly_income ?? 0) > 0) {
            return;
        }
        $pernahDitawari = $user->inboxItems()
            ->where('type', 'onboarding_offer')
            ->exists();
        if ($pernahDitawari) {
            return;
        }

        $user->inboxItems()->create([
            'type' => 'onboarding_offer',
            'ref_type' => 'preference',
            'ref_id' => null,
            'payload' => [
                'message' => 'Lengkapi pemasukan bulanan & tanggal gajian supaya Sisa aman per hari tampil akurat.',
            ],
            'status' => 'open',
            'due_on' => now()->toDateString(),
        ]);
    }

    /**
     * Bersihkan entri yang sumbernya sudah selesai: utang yang lunas /
     * terhapus dan target yang sudah ditutup tidak perlu dicek lagi.
     */
    public static function pruneResolved(User $user): void
    {
        $open = $user->inboxItems()->open()
            ->whereIn('type', ['debt_due', 'goal_reached'])
            ->get();
        foreach ($open as $item) {
            if ($item->type === 'debt_due') {
                $debt = $user->debts()->withSum('payments as paid_amount', 'amount')->find($item->ref_id);
                if (! $debt || $debt->remaining <= 0) {
                    $item->update(['status' => 'dismissed']);
                }
            } else {
                $goal = $user->savingsGoals()->find($item->ref_id);
                if (! $goal || $goal->status !== 'aktif') {
                    $item->update(['status' => 'dismissed']);
                }
            }
        }
    }
}
