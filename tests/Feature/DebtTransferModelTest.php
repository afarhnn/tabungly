<?php

namespace Tests\Feature;

use App\Models\User;
use App\Models\Wallet;
use Database\Seeders\CategorySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Utang & piutang model transfer (revisi 8 Des 2026): pokok dan
 * pembayaran yang tertaut dompet menggerakkan saldo, tetapi tidak
 * dihitung sebagai pemasukan/pengeluaran pada ringkasan.
 */
class DebtTransferModelTest extends TestCase
{
    use RefreshDatabase;

    private User $user;
    private Wallet $wallet;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(CategorySeeder::class);
        $this->user = User::factory()->create();
        Sanctum::actingAs($this->user);
        $this->wallet = $this->user->wallets()->create([
            'name' => 'Tunai', 'type' => 'tunai', 'initial_balance' => 1000000,
        ]);
    }

    private function summary(): array
    {
        return $this->getJson('/api/summary?month=' . now()->format('Y-m'))->json();
    }

    public function test_piutang_dengan_dompet_mengurangi_saldo_tanpa_masuk_laporan(): void
    {
        $res = $this->postJson('/api/debts', [
            'direction' => 'piutang',
            'person_name' => 'Budi',
            'amount' => 500000,
            'wallet_id' => $this->wallet->id,
        ])->assertCreated();

        $this->assertNotNull($res->json('transaction_id'));
        $this->assertSame(500000, $this->wallet->fresh()->balance);

        $s = $this->summary();
        $this->assertSame(0, $s['total_masuk']);
        $this->assertSame(0, $s['total_keluar']);
    }

    public function test_pembayaran_piutang_mengembalikan_saldo_tanpa_jadi_pemasukan(): void
    {
        $debt = $this->postJson('/api/debts', [
            'direction' => 'piutang', 'person_name' => 'Budi',
            'amount' => 500000, 'wallet_id' => $this->wallet->id,
        ])->json();

        $this->postJson('/api/debts/' . $debt['id'] . '/payments', [
            'amount' => 200000, 'wallet_id' => $this->wallet->id,
        ])->assertCreated();

        $this->assertSame(700000, $this->wallet->fresh()->balance);
        $s = $this->summary();
        $this->assertSame(0, $s['total_masuk']);
        $this->assertSame(0, $s['total_keluar']);

        // Bayar lunas: saldo kembali utuh, status lunas.
        $done = $this->postJson('/api/debts/' . $debt['id'] . '/payments', [
            'amount' => 300000, 'wallet_id' => $this->wallet->id,
        ])->json();
        $this->assertSame(1000000, $this->wallet->fresh()->balance);
        $this->assertSame('lunas', $done['status']);
    }

    public function test_utang_dengan_dompet_menambah_saldo_dan_pembayarannya_mengurangi(): void
    {
        $debt = $this->postJson('/api/debts', [
            'direction' => 'utang', 'person_name' => 'Sari',
            'amount' => 300000, 'wallet_id' => $this->wallet->id,
        ])->json();

        $this->assertSame(1300000, $this->wallet->fresh()->balance);

        $this->postJson('/api/debts/' . $debt['id'] . '/payments', [
            'amount' => 300000, 'wallet_id' => $this->wallet->id,
        ])->assertCreated();

        $this->assertSame(1000000, $this->wallet->fresh()->balance);
        $s = $this->summary();
        $this->assertSame(0, $s['total_masuk']);
        $this->assertSame(0, $s['total_keluar']);
    }

    public function test_tanpa_dompet_tidak_ada_transaksi(): void
    {
        $res = $this->postJson('/api/debts', [
            'direction' => 'piutang', 'person_name' => 'Budi', 'amount' => 100000,
        ])->assertCreated();

        $this->assertNull($res->json('transaction_id'));
        $this->assertSame(1000000, $this->wallet->fresh()->balance);
        $this->assertSame(0, $this->user->transactions()->count());
    }

    public function test_hapus_dan_pulihkan_catatan_menyelaraskan_saldo(): void
    {
        $debt = $this->postJson('/api/debts', [
            'direction' => 'piutang', 'person_name' => 'Budi',
            'amount' => 400000, 'wallet_id' => $this->wallet->id,
        ])->json();
        $this->assertSame(600000, $this->wallet->fresh()->balance);

        $this->deleteJson('/api/debts/' . $debt['id'])->assertOk();
        $this->assertSame(1000000, $this->wallet->fresh()->balance);

        $this->postJson('/api/debts/' . $debt['id'] . '/restore')->assertOk();
        $this->assertSame(600000, $this->wallet->fresh()->balance);
    }

    public function test_transaksi_utang_tidak_bisa_dihapus_dari_daftar_transaksi(): void
    {
        $debt = $this->postJson('/api/debts', [
            'direction' => 'piutang', 'person_name' => 'Budi',
            'amount' => 100000, 'wallet_id' => $this->wallet->id,
        ])->json();

        $this->deleteJson('/api/transactions/' . $debt['transaction_id'])
            ->assertStatus(422);
        $this->assertSame(900000, $this->wallet->fresh()->balance);
    }

    public function test_ubah_nominal_pokok_menselaraskan_transaksi(): void
    {
        $debt = $this->postJson('/api/debts', [
            'direction' => 'utang', 'person_name' => 'Sari',
            'amount' => 100000, 'wallet_id' => $this->wallet->id,
        ])->json();
        $this->assertSame(1100000, $this->wallet->fresh()->balance);

        $this->putJson('/api/debts/' . $debt['id'], ['amount' => 150000])->assertOk();
        $this->assertSame(1150000, $this->wallet->fresh()->balance);
    }
}
