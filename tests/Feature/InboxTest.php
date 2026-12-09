<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\RecurringPending;
use App\Models\User;
use Database\Seeders\CategorySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Perlu dicek di server (FR-NAV-02, Fase 2): entri debt_due,
 * goal_reached, dan offline_draft beserta aksi-aksinya, serta
 * pelipatan entri warisan recurring_pendings v107.
 */
class InboxTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(CategorySeeder::class);
        $this->user = User::factory()->create();
        Sanctum::actingAs($this->user);
        $this->user->wallets()->create(['name' => 'Tunai', 'type' => 'tunai', 'initial_balance' => 0]);
    }

    private function wallet()
    {
        return $this->user->wallets()->first();
    }

    public function test_debt_due_muncul_h_3_dan_hilang_saat_lunas(): void
    {
        $debt = $this->user->debts()->create([
            'direction' => 'piutang',
            'person_name' => 'Budi',
            'amount' => 200000,
            'due_date' => now()->addDays(2)->toDateString(),
        ]);
        // Utang yang jatuh temponya masih jauh tidak muncul.
        $this->user->debts()->create([
            'direction' => 'utang',
            'person_name' => 'Ani',
            'amount' => 50000,
            'due_date' => now()->addDays(20)->toDateString(),
        ]);

        $items = $this->getJson('/api/inbox')->assertOk()->json();
        $due = collect($items)->where('type', 'debt_due');
        $this->assertCount(1, $due);
        $this->assertSame($debt->id, $due->first()['ref_id']);
        $this->assertSame(200000, (int) $due->first()['payload']['remaining']);
        $this->getJson('/api/inbox/count')->assertJsonPath('count', 1);

        // Aksi pay mengembalikan catatan utangnya untuk lembar bayar.
        $entryId = $due->first()['id'];
        $this->postJson('/api/inbox/' . $entryId . '/resolve', ['action' => 'pay'])
            ->assertOk()
            ->assertJsonPath('debt.id', $debt->id);

        // Lunas → entri dibersihkan pada pembacaan berikutnya.
        $this->postJson('/api/debts/' . $debt->id . '/payments', [
            'amount' => 200000,
            'date' => now()->toDateString(),
        ])->assertCreated();
        $items = $this->getJson('/api/inbox')->assertOk()->json();
        $this->assertCount(0, collect($items)->where('type', 'debt_due'));
    }

    public function test_goal_reached_dari_setoran_dan_dedupe(): void
    {
        $goal = $this->user->savingsGoals()->create([
            'name' => 'Buku',
            'target_amount' => 100000,
            'status' => 'aktif',
        ]);

        $this->postJson('/api/goals/' . $goal->id . '/deposits', ['amount' => 60000])->assertCreated();
        $this->assertSame(0, $this->user->inboxItems()->where('type', 'goal_reached')->count());

        $this->postJson('/api/goals/' . $goal->id . '/deposits', ['amount' => 40000])->assertCreated();
        $this->assertSame(1, $this->user->inboxItems()->where('type', 'goal_reached')->count());

        // Setoran lagi tidak menggandakan entri.
        $this->postJson('/api/goals/' . $goal->id . '/deposits', ['amount' => 10000])->assertCreated();
        $this->assertSame(1, $this->user->inboxItems()->where('type', 'goal_reached')->count());

        // [Tetap simpan] menutup entri; target tetap aktif & tercapai.
        $entry = $this->user->inboxItems()->where('type', 'goal_reached')->firstOrFail();
        $this->postJson('/api/inbox/' . $entry->id . '/resolve', ['action' => 'dismiss'])->assertOk();
        $this->assertSame('dismissed', $entry->fresh()->status);
        $this->assertSame('aktif', $goal->fresh()->status);
    }

    public function test_offline_draft_naik_ke_server_dedupe_dan_simpan(): void
    {
        $payload = ['text' => 'kopi 18rb', 'client_ref' => 'ref-uji-1', 'date' => now()->subDay()->toDateString()];

        $res = $this->postJson('/api/inbox/offline-drafts', $payload)->assertCreated();
        $itemId = $res->json('id');
        $this->assertSame('offline_draft', $res->json('type'));
        $this->assertSame(18000, (int) $res->json('payload.amount'));
        $this->assertSame($payload['date'], $res->json('payload.date'));

        // client_ref sama → entri yang sama, bukan ganda.
        $this->postJson('/api/inbox/offline-drafts', $payload)
            ->assertOk()
            ->assertJsonPath('id', $itemId);
        $this->assertSame(1, $this->user->inboxItems()->count());

        // [Simpan] membuat transaksi bertanggal asal dengan client_ref itu.
        $this->postJson('/api/inbox/' . $itemId . '/resolve', ['action' => 'save'])
            ->assertCreated()
            ->assertJsonPath('transaction.amount', 18000);
        $tx = $this->user->transactions()->firstOrFail();
        $this->assertSame($payload['date'], $tx->date->toDateString());
        $this->assertSame('ref-uji-1', $tx->client_ref);
        $this->assertSame('done', $this->user->inboxItems()->firstOrFail()->status);

        // Entri selesai tidak bisa ditindak lagi.
        $this->postJson('/api/inbox/' . $itemId . '/resolve', ['action' => 'save'])->assertNotFound();
    }

    public function test_offline_draft_buang_dan_tandai_selesai_lewat_panel(): void
    {
        $this->postJson('/api/inbox/offline-drafts', [
            'text' => 'kopi 18rb', 'client_ref' => 'ref-uji-2',
        ])->assertCreated();
        $item = $this->user->inboxItems()->firstOrFail();

        // [Buang] → dismissed, tanpa transaksi.
        $this->postJson('/api/inbox/' . $item->id . '/resolve', ['action' => 'discard'])->assertOk();
        $this->assertSame('dismissed', $item->fresh()->status);
        $this->assertSame(0, $this->user->transactions()->count());

        // Jalur [Ubah]: transaksi dibuat klien lewat panel, server
        // hanya menandai selesai.
        $this->postJson('/api/inbox/offline-drafts', [
            'text' => 'kopi 18rb', 'client_ref' => 'ref-uji-3',
        ])->assertCreated();
        $item2 = $this->user->inboxItems()->where('client_ref', 'ref-uji-3')->firstOrFail();
        $cat = Category::whereNull('user_id')->where('type', 'expense')->firstOrFail();
        $tx = $this->user->transactions()->create([
            'wallet_id' => $this->wallet()->id,
            'category_id' => $cat->id,
            'type' => 'expense',
            'amount' => 18000,
            'date' => now()->toDateString(),
            'note' => 'kopi 18rb',
            'client_ref' => 'ref-uji-3',
        ]);
        $this->postJson('/api/inbox/' . $item2->id . '/resolve', [
            'action' => 'save',
            'overrides' => ['transaction_id' => $tx->id],
        ])->assertOk();
        $this->assertSame('done', $item2->fresh()->status);
        $this->assertSame(1, $this->user->transactions()->count());
    }

    public function test_entri_warisan_pending_terselaras_saat_ditindak(): void
    {
        $wallet = $this->wallet();
        $pattern = $this->user->recurringTransactions()->create([
            'wallet_id' => $wallet->id,
            'type' => 'expense',
            'amount' => 75000,
            'note' => 'Listrik',
            'frequency' => 'monthly',
            'next_run' => now()->toDateString(),
            'is_active' => true,
            'mode' => 'confirm',
        ]);
        $pending = RecurringPending::create([
            'user_id' => $this->user->id,
            'recurring_transaction_id' => $pattern->id,
            'due_date' => now()->toDateString(),
            'type' => 'expense',
            'amount' => 75000,
            'note' => 'Listrik',
            'wallet_id' => $wallet->id,
            'status' => 'pending',
        ]);
        $item = $this->user->inboxItems()->create([
            'type' => 'recurring_due',
            'ref_type' => 'recurring_pending',
            'ref_id' => $pending->id,
            'payload' => [
                'type' => 'expense', 'amount' => 75000, 'note' => 'Listrik',
                'wallet_id' => $wallet->id, 'due_date' => now()->toDateString(),
            ],
            'status' => 'open',
            'due_on' => now()->toDateString(),
        ]);

        $this->postJson('/api/inbox/' . $item->id . '/resolve', ['action' => 'skip'])->assertOk();

        $this->assertSame('dismissed', $item->fresh()->status);
        $this->assertSame('skipped', $pending->fresh()->status);
    }
}
