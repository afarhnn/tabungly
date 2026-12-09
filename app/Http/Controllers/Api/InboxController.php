<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\InboxItem;
use App\Models\RecurringPending;
use App\Services\InboxService;
use App\Services\TransactionParser;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * "Perlu dicek" di server (FR-NAV-02): satu daftar untuk semua hal
 * yang menunggu keputusan pengguna — draf offline ragu, tagihan
 * Berulang "Tanya dulu", utang jatuh tempo, target tercapai — plus
 * kabar pencatatan otomatis. Lonceng dan kartu Beranda di HP & web
 * membaca daftar yang sama persis.
 */
class InboxController extends Controller
{
    public function __construct(private TransactionParser $parser) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        // Pembangkitan malas: sumber yang berbasis waktu (utang jatuh
        // tempo, target tercapai) disegarkan saat daftar dibuka, dan
        // entri yang sumbernya sudah selesai dibersihkan.
        InboxService::generateDebtDue($user);
        InboxService::generateGoalReached($user);
        InboxService::generateOnboardingOffer($user);
        InboxService::pruneResolved($user);

        $items = $user->inboxItems()
            ->open()
            ->orderByRaw("CASE WHEN type IN ('auto_logged', 'budget_warning') THEN 1 ELSE 0 END")
            ->orderByRaw('due_on IS NULL')
            ->orderBy('due_on')
            ->orderBy('created_at')
            ->get()
            ->reject(fn (InboxItem $i) => $i->isSnoozedToday())
            ->values();

        // Kabar otomatis hilang setelah dilihat: daftar ini sudah
        // menampilkannya sekali, jadi tandai selesai di server.
        // Peringatan anggaran (Fase 5) diperlakukan sama.
        $autoIds = $items->whereIn('type', ['auto_logged', 'budget_warning'])->pluck('id');
        if ($autoIds->isNotEmpty()) {
            $user->inboxItems()->whereIn('id', $autoIds)->update(['status' => 'dismissed']);
        }

        return response()->json($items);
    }

    /** Jumlah yang BUTUH tindakan — kabar otomatis tidak dihitung. */
    public function count(Request $request): JsonResponse
    {
        $user = $request->user();
        InboxService::generateDebtDue($user);
        InboxService::generateGoalReached($user);
        InboxService::generateOnboardingOffer($user);
        InboxService::pruneResolved($user);

        $count = $user->inboxItems()
            ->open()
            ->actionable()
            ->get()
            ->reject(fn (InboxItem $i) => $i->isSnoozedToday())
            ->count();

        return response()->json(['count' => $count]);
    }

    /**
     * Draf offline yang ragu NAIK ke server (keputusan pemilik Fase 2):
     * teks antrean perangkat yang keyakinan parsernya rendah disimpan
     * sebagai entri offline_draft supaya Perlu dicek sama di semua
     * perangkat. client_ref yang sama tidak membuat entri ganda.
     */
    public function storeOfflineDraft(Request $request): JsonResponse
    {
        $data = $request->validate([
            'text' => ['required', 'string', 'max:255'],
            'client_ref' => ['required', 'string', 'max:64'],
            'date' => ['sometimes', 'nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
        ]);
        $user = $request->user();

        $existing = $user->inboxItems()->where('client_ref', $data['client_ref'])->first();
        if ($existing) {
            return response()->json($existing);
        }

        $draft = $this->parser->parse($user, $data['text']);
        if ($draft === null) {
            return response()->json([
                'message' => 'Nominal tidak ditemukan di teks. Coba sertakan angka, mis. "kopi 18rb".',
            ], 422);
        }

        $item = $user->inboxItems()->create([
            'type' => 'offline_draft',
            'ref_type' => 'offline_queue',
            'ref_id' => null,
            'payload' => [
                'text' => $draft['text'],
                'type' => $draft['type'],
                'amount' => $draft['amount'],
                'category_id' => $draft['category_id'],
                'wallet_id' => $draft['wallet_id'],
                'confidence' => $draft['confidence'],
                'date' => $data['date'] ?? now()->toDateString(),
            ],
            'status' => 'open',
            'due_on' => $data['date'] ?? now()->toDateString(),
            'client_ref' => $data['client_ref'],
        ]);

        return response()->json($item, 201);
    }

    /**
     * Tindak satu entri. action: save | discard | confirm | skip |
     * snooze | dismiss | pay. Semantik per jenis mengikuti v107 untuk
     * recurring_due (confirm membuat transaksi bertanggal due_date).
     */
    public function resolve(Request $request, int $id): JsonResponse
    {
        $item = $request->user()->inboxItems()->open()->findOrFail($id);

        $data = $request->validate([
            'action' => ['required', 'string', 'in:save,discard,confirm,skip,snooze,dismiss,pay'],
            'overrides' => ['sometimes', 'array'],
            'overrides.amount' => ['sometimes', 'integer', 'min:1'],
            'overrides.transaction_id' => ['sometimes', 'integer'],
        ]);
        $action = $data['action'];
        $overrides = $data['overrides'] ?? [];

        return match ($item->type) {
            'recurring_due' => $this->resolveRecurringDue($request, $item, $action, $overrides),
            'offline_draft' => $this->resolveOfflineDraft($request, $item, $action, $overrides),
            'debt_due' => $this->resolveDebtDue($request, $item, $action),
            'goal_reached' => $this->resolveSimple($item, $action),
            'onboarding_offer' => $this->resolveSimple($item, $action),
            'auto_logged' => $this->resolveSimple($item, $action),
            'budget_warning' => $this->resolveSimple($item, $action),
            default => response()->json(['message' => 'Jenis entri tidak dikenal.'], 422),
        };
    }

    private function resolveRecurringDue(Request $request, InboxItem $item, string $action, array $overrides): JsonResponse
    {
        $p = $item->payload ?? [];

        if ($action === 'snooze') {
            // [Nanti]: entri tetap terbuka, sembunyi sampai besok.
            $p['snoozed_until'] = now()->addDay()->toDateString();
            $item->update(['payload' => $p]);

            return response()->json(['item' => $item->fresh()]);
        }
        if ($action === 'skip') {
            $item->update(['status' => 'dismissed']);
            $this->syncLegacyPending($item, 'skipped');

            return response()->json(['item' => $item->fresh()]);
        }
        if ($action !== 'confirm') {
            return response()->json(['message' => 'Aksi tidak berlaku untuk entri ini.'], 422);
        }

        $transaction = DB::transaction(function () use ($request, $item, $p, $overrides) {
            $categoryId = $p['category_id'] ?? Category::whereNull('user_id')
                ->where('type', $p['type'] ?? 'expense')
                ->where('name', 'Lainnya')
                ->value('id');

            $tx = $request->user()->transactions()->create([
                'wallet_id' => $p['wallet_id'],
                'category_id' => $categoryId,
                'type' => $p['type'] ?? 'expense',
                'amount' => $overrides['amount'] ?? (int) ($p['amount'] ?? 0),
                'date' => $item->due_on?->toDateString() ?? ($p['due_date'] ?? now()->toDateString()),
                'note' => $p['note'] ?? null,
            ]);
            $p['transaction_id'] = $tx->id;
            $item->update(['status' => 'done', 'payload' => $p]);

            return $tx;
        });
        $this->syncLegacyPending($item, 'done', $transaction->id);

        return response()->json([
            'item' => $item->fresh(),
            'transaction' => $transaction->load(['wallet:id,name', 'category:id,name,type']),
        ], 201);
    }

    private function resolveOfflineDraft(Request $request, InboxItem $item, string $action, array $overrides): JsonResponse
    {
        $p = $item->payload ?? [];

        if ($action === 'discard') {
            $item->update(['status' => 'dismissed']);

            return response()->json(['item' => $item->fresh()]);
        }
        if ($action !== 'save') {
            return response()->json(['message' => 'Aksi tidak berlaku untuk entri ini.'], 422);
        }

        // Jalur [Ubah]: pengguna sudah menyimpan lewat panel Catat —
        // server hanya menandai selesai, tidak membuat transaksi lagi.
        if (! empty($overrides['transaction_id'])) {
            $tx = $request->user()->transactions()->findOrFail($overrides['transaction_id']);
            $p['transaction_id'] = $tx->id;
            $item->update(['status' => 'done', 'payload' => $p]);

            return response()->json([
                'item' => $item->fresh(),
                'transaction' => $tx->load(['wallet:id,name', 'category:id,name,type']),
            ]);
        }

        $transaction = DB::transaction(function () use ($request, $item, $p, $overrides) {
            // Idempoten pada client_ref antrean: pengiriman ulang
            // mengembalikan transaksi yang sudah ada.
            if ($item->client_ref) {
                $existing = $request->user()->transactions()
                    ->where('client_ref', $item->client_ref)
                    ->first();
                if ($existing) {
                    $p['transaction_id'] = $existing->id;
                    $item->update(['status' => 'done', 'payload' => $p]);

                    return $existing;
                }
            }

            $categoryId = $p['category_id'] ?? null;
            $categoryOk = $categoryId && Category::where('id', $categoryId)
                ->where(fn ($q) => $q->whereNull('user_id')->orWhere('user_id', $request->user()->id))
                ->exists();
            if (! $categoryOk) {
                $categoryId = Category::whereNull('user_id')
                    ->where('type', $p['type'] ?? 'expense')
                    ->where('name', 'Lainnya')
                    ->value('id');
            }

            $walletId = $p['wallet_id'] ?? null;
            $wallet = $walletId ? $request->user()->wallets()->find($walletId) : null;
            if (! $wallet || $wallet->isArchived()) {
                $wallet = $request->user()->wallets()->whereNull('archived_at')->first();
            }

            $tx = $request->user()->transactions()->create([
                'wallet_id' => $wallet?->id,
                'category_id' => $categoryId,
                'type' => $p['type'] ?? 'expense',
                'amount' => $overrides['amount'] ?? (int) ($p['amount'] ?? 0),
                'date' => $p['date'] ?? now()->toDateString(),
                'note' => $p['text'] ?? null,
                'raw_text' => $p['text'] ?? null,
                'client_ref' => $item->client_ref,
            ]);
            $p['transaction_id'] = $tx->id;
            $item->update(['status' => 'done', 'payload' => $p]);

            return $tx;
        });

        return response()->json([
            'item' => $item->fresh(),
            'transaction' => $transaction->load(['wallet:id,name', 'category:id,name,type']),
        ], 201);
    }

    private function resolveDebtDue(Request $request, InboxItem $item, string $action): JsonResponse
    {
        if ($action === 'pay') {
            // Klien membuka lembar pembayaran utang ini; entri tetap
            // terbuka dan akan dibersihkan otomatis saat lunas.
            $debt = $request->user()->debts()
                ->withSum('payments as paid_amount', 'amount')
                ->findOrFail($item->ref_id);

            return response()->json(['item' => $item, 'debt' => $debt]);
        }
        if ($action === 'snooze') {
            $p = $item->payload ?? [];
            $p['snoozed_until'] = now()->addDay()->toDateString();
            $item->update(['payload' => $p]);

            return response()->json(['item' => $item->fresh()]);
        }
        if ($action === 'dismiss') {
            $item->update(['status' => 'dismissed']);

            return response()->json(['item' => $item->fresh()]);
        }

        return response()->json(['message' => 'Aksi tidak berlaku untuk entri ini.'], 422);
    }

    private function resolveSimple(InboxItem $item, string $action): JsonResponse
    {
        if ($action === 'snooze') {
            $p = $item->payload ?? [];
            $p['snoozed_until'] = now()->addDay()->toDateString();
            $item->update(['payload' => $p]);

            return response()->json(['item' => $item->fresh()]);
        }
        if (in_array($action, ['dismiss', 'discard'], true)) {
            $item->update(['status' => 'dismissed']);

            return response()->json(['item' => $item->fresh()]);
        }

        return response()->json(['message' => 'Aksi tidak berlaku untuk entri ini.'], 422);
    }

    /** Entri warisan v107: selaraskan baris recurring_pendings-nya. */
    private function syncLegacyPending(InboxItem $item, string $status, ?int $transactionId = null): void
    {
        if ($item->ref_type !== 'recurring_pending' || ! $item->ref_id) {
            return;
        }
        $pending = RecurringPending::find($item->ref_id);
        if ($pending && $pending->status === 'pending') {
            $pending->update(array_filter([
                'status' => $status,
                'transaction_id' => $transactionId,
            ], fn ($v) => $v !== null));
        }
    }
}
