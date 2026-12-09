<?php

namespace Tests\Feature;

use App\Models\Transaction;
use App\Models\User;
use App\Models\Wallet;
use Database\Seeders\CategorySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Fase 1 Cetak Biru Rombak (K6): kolom `kind` adalah satu-satunya
 * penentu "dihitung atau tidak". Uji ini membangun data campuran
 * (normal, transfer, utang, penyesuaian) lewat jalur API nyata, lalu
 * membuktikan agregat Ringkasan sama persis dengan total yang
 * dihitung memakai ATURAN LAMA (kecualikan baris bertanda
 * transfer_group, debt_id, atau penyesuaian) pada data yang sama.
 */
class KindMigrationTest extends TestCase
{
    use RefreshDatabase;

    private User $user;
    private Wallet $wallet;
    private Wallet $wallet2;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(CategorySeeder::class);
        $this->user = User::factory()->create();
        Sanctum::actingAs($this->user);
        $this->wallet = $this->user->wallets()->create([
            'name' => 'Tunai', 'type' => 'tunai', 'initial_balance' => 1000000,
        ]);
        $this->wallet2 = $this->user->wallets()->create([
            'name' => 'Bank', 'type' => 'bank', 'initial_balance' => 0,
        ]);
    }

    /** Total aturan lama, dihitung dari penanda tautan pada data uji. */
    private function oldRuleTotals(): array
    {
        $txs = Transaction::where('user_id', $this->user->id)
            ->whereBetween('date', [now()->startOfMonth()->toDateString(), now()->endOfMonth()->toDateString()])
            ->get()
            ->filter(fn (Transaction $t) => $t->transfer_group === null
                && $t->debt_id === null
                && $t->kind !== 'adjustment');

        return [
            'masuk' => (int) $txs->where('type', 'income')->sum('amount'),
            'keluar' => (int) $txs->where('type', 'expense')->sum('amount'),
        ];
    }

    public function test_agregat_kind_sama_dengan_aturan_lama(): void
    {
        $catOut = \App\Models\Category::whereNull('user_id')->where('type', 'expense')->first();
        $catIn = \App\Models\Category::whereNull('user_id')->where('type', 'income')->first();
        $today = now()->toDateString();

        // 1) Transaksi normal: masuk 500rb, keluar 120rb.
        $this->postJson('/api/transactions', [
            'wallet_id' => $this->wallet->id, 'category_id' => $catIn->id,
            'type' => 'income', 'amount' => 500000, 'date' => $today, 'note' => 'Gaji',
        ])->assertCreated();
        $this->postJson('/api/transactions', [
            'wallet_id' => $this->wallet->id, 'category_id' => $catOut->id,
            'type' => 'expense', 'amount' => 120000, 'date' => $today, 'note' => 'Belanja',
        ])->assertCreated();

        // 2) Transfer 200rb Tunai -> Bank (sepasang, kind transfer).
        $this->postJson('/api/transfers', [
            'from_wallet_id' => $this->wallet->id, 'to_wallet_id' => $this->wallet2->id,
            'amount' => 200000, 'date' => $today,
        ])->assertCreated();

        // 3) Piutang 300rb tertaut dompet (pokok kind debt).
        $this->postJson('/api/debts', [
            'direction' => 'piutang', 'person_name' => 'Budi',
            'amount' => 300000, 'wallet_id' => $this->wallet->id, 'date' => $today,
        ])->assertCreated();

        // 4) Penyesuaian saldo: naikkan Bank +50rb (kind adjustment).
        $this->postJson("/api/wallets/{$this->wallet2->id}/adjust", ['balance' => 250000])
            ->assertCreated();

        // Klasifikasi kind terisi benar di setiap jalur pembuatan.
        $this->assertSame(2, Transaction::where('kind', 'normal')->count());
        $this->assertSame(2, Transaction::where('kind', 'transfer')->count());
        $this->assertSame(1, Transaction::where('kind', 'debt')->count());
        $this->assertSame(1, Transaction::where('kind', 'adjustment')->count());

        // Agregat API (aturan kind) == total aturan lama pada data sama.
        $expected = $this->oldRuleTotals();
        $s = $this->getJson('/api/summary?month=' . now()->format('Y-m'))->json();
        $this->assertSame($expected['masuk'], $s['total_masuk']);
        $this->assertSame($expected['keluar'], $s['total_keluar']);
        $this->assertSame(500000, $s['total_masuk']);
        $this->assertSame(120000, $s['total_keluar']);

        // Arus utang tetap terbaca dari kind debt (definisi T3/v107).
        $this->assertSame(300000, $s['arus_utang_net']);

        // Saldo dompet tetap digerakkan SEMUA kind:
        // Tunai = 1.000.000 + 500.000 - 120.000 - 200.000 - 300.000.
        $this->assertSame(880000, $this->wallet->fresh()->balance);
        // Bank = 0 + 200.000 + penyesuaian ke 250.000.
        $this->assertSame(250000, $this->wallet2->fresh()->balance);
    }

    public function test_pola_berulang_baru_berstandar_confirm(): void
    {
        $catOut = \App\Models\Category::whereNull('user_id')->where('type', 'expense')->first();

        // Tanpa menyebut mode sama sekali -> standar baru 'confirm'.
        $res = $this->postJson('/api/recurrings', [
            'wallet_id' => $this->wallet->id, 'category_id' => $catOut->id,
            'type' => 'expense', 'amount' => 50000, 'note' => 'Kos',
            'frequency' => 'monthly', 'day_of_month' => 1,
            'next_run' => now()->addMonth()->startOfMonth()->toDateString(),
        ])->assertCreated();
        $this->assertSame('confirm', $res->json('mode'));

        // Mode eksplisit tetap dihormati.
        $res2 = $this->postJson('/api/recurrings', [
            'wallet_id' => $this->wallet->id, 'category_id' => $catOut->id,
            'type' => 'expense', 'amount' => 75000, 'note' => 'Langganan',
            'frequency' => 'monthly', 'day_of_month' => 1, 'mode' => 'auto',
            'next_run' => now()->addMonth()->startOfMonth()->toDateString(),
        ])->assertCreated();
        $this->assertSame('auto', $res2->json('mode'));
    }
}
