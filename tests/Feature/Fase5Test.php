<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\User;
use App\Services\InboxService;
use App\Services\PushService;
use Database\Seeders\CategorySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Fase 5 Cetak Biru Rombak: Web Push (langganan, pemicu Perlu
 * dicek, gerbang saklar pengingat, pembersihan langganan mati)
 * dan anggaran per kategori FR-BUD-01 (ambang 80%/100%, dedupe,
 * isolasi pengguna, endpoint).
 */
class Fase5Test extends TestCase
{
    use RefreshDatabase;

    private User $user;

    /** @var array<int, array{sub: mixed, payload: array}> */
    private array $pushCalls = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(CategorySeeder::class);
        $this->user = User::factory()->create();
        Sanctum::actingAs($this->user);
        $this->user->wallets()->create(['name' => 'Tunai', 'type' => 'tunai', 'initial_balance' => 0]);
    }

    private function expenseCategory(): Category
    {
        return Category::whereNull('user_id')->where('type', 'expense')->firstOrFail();
    }

    private function catat(int $amount, ?Category $cat = null): void
    {
        $this->postJson('/api/transactions', [
            'wallet_id' => $this->user->wallets()->first()->id,
            'category_id' => ($cat ?? $this->expenseCategory())->id,
            'type' => 'expense',
            'amount' => $amount,
            'date' => now()->toDateString(),
        ])->assertCreated();
    }

    /** Pasang PushService dengan transport perekam; kembalikan layanannya. */
    private function fakePush(bool $deadSubscription = false): PushService
    {
        $svc = new PushService;
        $svc->setTransport(function ($sub, $payload) use ($deadSubscription) {
            $this->pushCalls[] = ['sub' => $sub, 'payload' => $payload];

            return $deadSubscription
                ? ['success' => false, 'status' => 410]
                : ['success' => true, 'status' => 201];
        });
        $this->app->instance(PushService::class, $svc);

        return $svc;
    }

    private function subscribeRow(User $user): void
    {
        $user->pushSubscriptions()->create([
            'endpoint' => 'https://push.example.test/' . $user->id . '/abc',
            'p256dh' => 'kunci-publik-palsu',
            'auth' => 'auth-palsu',
        ]);
    }

    /* ---------------- Anggaran (FR-BUD-01) ---------------- */

    public function test_anggaran_79_persen_tanpa_peringatan(): void
    {
        $cat = $this->expenseCategory();
        $this->putJson('/api/budgets/' . $cat->id, ['monthly_amount' => 1000000])->assertOk();

        $this->catat(790000, $cat);

        $this->assertSame(0, $this->user->inboxItems()->where('type', 'budget_warning')->count());
        $row = collect($this->getJson('/api/budgets')->assertOk()->json('budgets'))->first();
        $this->assertSame(790000, $row['spent']);
        $this->assertSame(79, $row['percent']);
    }

    public function test_anggaran_85_persen_peringatan_80_dan_tidak_dihitung_lencana(): void
    {
        $cat = $this->expenseCategory();
        $this->putJson('/api/budgets/' . $cat->id, ['monthly_amount' => 1000000])->assertOk();

        $this->catat(850000, $cat);

        $warnings = $this->user->inboxItems()->where('type', 'budget_warning')->get();
        $this->assertCount(1, $warnings);
        $this->assertSame(80, $warnings->first()->payload['threshold']);
        $this->assertSame(85, $warnings->first()->payload['percent']);
        // Kabar, bukan tugas: lencana Perlu dicek tetap 0.
        $this->getJson('/api/inbox/count')->assertJsonPath('count', 0);
        // Tampil sekali di daftar, lalu gugur setelah dilihat.
        $items = collect($this->getJson('/api/inbox')->assertOk()->json())->where('type', 'budget_warning');
        $this->assertCount(1, $items);
        $items2 = collect($this->getJson('/api/inbox')->assertOk()->json())->where('type', 'budget_warning');
        $this->assertCount(0, $items2);
    }

    public function test_anggaran_105_persen_kedua_ambang_dan_dedupe(): void
    {
        $cat = $this->expenseCategory();
        $this->putJson('/api/budgets/' . $cat->id, ['monthly_amount' => 1000000])->assertOk();

        $this->catat(1050000, $cat);
        $thresholds = $this->user->inboxItems()->where('type', 'budget_warning')
            ->get()->map(fn ($i) => $i->payload['threshold'])->sort()->values()->all();
        $this->assertSame([80, 100], $thresholds);

        // Transaksi berikutnya di atas ambang tidak menggandakan peringatan.
        $this->catat(50000, $cat);
        $this->assertSame(2, $this->user->inboxItems()->where('type', 'budget_warning')->count());
    }

    public function test_anggaran_terpicu_juga_saat_transaksi_diubah(): void
    {
        $cat = $this->expenseCategory();
        $this->putJson('/api/budgets/' . $cat->id, ['monthly_amount' => 1000000])->assertOk();
        $this->catat(500000, $cat);
        $this->assertSame(0, $this->user->inboxItems()->where('type', 'budget_warning')->count());

        $tx = $this->user->transactions()->first();
        $this->putJson('/api/transactions/' . $tx->id, [
            'wallet_id' => $tx->wallet_id,
            'category_id' => $cat->id,
            'type' => 'expense',
            'amount' => 900000,
            'date' => now()->toDateString(),
        ])->assertOk();

        $this->assertSame(1, $this->user->inboxItems()->where('type', 'budget_warning')->count());
    }

    public function test_anggaran_isolasi_pengguna_dan_validasi_kategori(): void
    {
        $cat = $this->expenseCategory();
        $income = Category::whereNull('user_id')->where('type', 'income')->firstOrFail();
        // Anggaran hanya untuk kategori pengeluaran.
        $this->putJson('/api/budgets/' . $income->id, ['monthly_amount' => 1000])->assertNotFound();

        $this->putJson('/api/budgets/' . $cat->id, ['monthly_amount' => 100000])->assertOk();
        $this->catat(100000, $cat);
        $this->assertSame(2, $this->user->inboxItems()->where('type', 'budget_warning')->count());

        // Pengguna lain: tidak punya anggaran, tidak kena peringatan.
        $lain = User::factory()->create();
        Sanctum::actingAs($lain);
        $this->assertCount(0, $this->getJson('/api/budgets')->assertOk()->json('budgets'));
        $this->assertSame(0, $lain->inboxItems()->where('type', 'budget_warning')->count());

        // Hapus anggaran milik pengguna pertama.
        Sanctum::actingAs($this->user);
        $this->deleteJson('/api/budgets/' . $cat->id)->assertOk();
        $this->assertCount(0, $this->getJson('/api/budgets')->assertOk()->json('budgets'));
    }

    /* ---------------- Web Push ---------------- */

    public function test_push_subscribe_unsubscribe_dan_kunci(): void
    {
        config(['webpush.vapid.public_key' => 'KUNCI-PUBLIK-UJI']);
        $this->getJson('/api/push/key')->assertOk()->assertJsonPath('public_key', 'KUNCI-PUBLIK-UJI');

        $this->postJson('/api/push/subscribe', [
            'endpoint' => 'https://push.example.test/satu',
            'keys' => ['p256dh' => 'pk', 'auth' => 'au'],
        ])->assertCreated();
        $this->assertSame(1, $this->user->pushSubscriptions()->count());

        $this->postJson('/api/push/unsubscribe', ['endpoint' => 'https://push.example.test/satu'])->assertOk();
        $this->assertSame(0, $this->user->pushSubscriptions()->count());
    }

    public function test_push_terpicu_saat_recurring_due_dibuat(): void
    {
        $this->fakePush();
        $this->subscribeRow($this->user);

        InboxService::recurringDue($this->user, [
            'recurring_id' => 99, 'note' => 'Kos', 'amount' => 800000, 'type' => 'expense',
        ], now()->toDateString());
        $this->assertCount(1, $this->pushCalls);
        $this->assertSame('Tagihan menunggu dicek', $this->pushCalls[0]['payload']['title']);

        // Dedupe entri = tidak ada push kedua.
        InboxService::recurringDue($this->user, [
            'recurring_id' => 99, 'note' => 'Kos', 'amount' => 800000, 'type' => 'expense',
        ], now()->toDateString());
        $this->assertCount(1, $this->pushCalls);
    }

    public function test_push_terpicu_saat_debt_due_dibuat(): void
    {
        $this->fakePush();
        $this->subscribeRow($this->user);
        $this->user->debts()->create([
            'direction' => 'piutang', 'person_name' => 'Budi',
            'amount' => 150000, 'due_date' => now()->addDays(2)->toDateString(),
        ]);

        $this->getJson('/api/inbox')->assertOk();
        $this->assertCount(1, $this->pushCalls);
        $this->assertSame('Piutang jatuh tempo dekat', $this->pushCalls[0]['payload']['title']);
    }

    public function test_push_digagalkan_saklar_pengingat_mati(): void
    {
        $this->fakePush();
        $this->subscribeRow($this->user);
        $this->putJson('/api/preferences', ['notify_bills' => false])->assertOk();

        InboxService::recurringDue($this->user, [
            'recurring_id' => 7, 'note' => 'Internet', 'amount' => 200000, 'type' => 'expense',
        ], now()->toDateString());

        $this->assertCount(0, $this->pushCalls);
    }

    public function test_push_langganan_mati_dibersihkan(): void
    {
        $this->fakePush(deadSubscription: true);
        $this->subscribeRow($this->user);

        InboxService::recurringDue($this->user, [
            'recurring_id' => 5, 'note' => 'Listrik', 'amount' => 300000, 'type' => 'expense',
        ], now()->toDateString());

        $this->assertCount(1, $this->pushCalls);
        $this->assertSame(0, $this->user->pushSubscriptions()->count());
    }

    public function test_push_peringatan_anggaran_100_persen(): void
    {
        $this->fakePush();
        $this->subscribeRow($this->user);
        $cat = $this->expenseCategory();
        $this->putJson('/api/budgets/' . $cat->id, ['monthly_amount' => 100000])->assertOk();

        $this->catat(100000, $cat);

        $titles = array_map(fn ($c) => $c['payload']['title'], $this->pushCalls);
        $this->assertContains('Anggaran terlampaui', $titles);
    }
}
