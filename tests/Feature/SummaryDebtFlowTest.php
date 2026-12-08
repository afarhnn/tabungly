<?php

namespace Tests\Feature;

use App\Models\User;
use App\Models\Wallet;
use Database\Seeders\CategorySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Sisa aman & arus utang (T3, revisi 9 Des 2026): uang yang sedang
 * dipinjamkan mengurangi sisa aman periode berjalan, tetapi arus
 * utang tetap di luar total pemasukan/pengeluaran laporan.
 */
class SummaryDebtFlowTest extends TestCase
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

    public function test_pinjaman_keluar_mengurangi_sisa_aman_tanpa_masuk_laporan(): void
    {
        $this->postJson('/api/debts', [
            'direction' => 'piutang', 'person_name' => 'Budi',
            'amount' => 300000, 'wallet_id' => $this->wallet->id,
        ])->assertCreated();

        $s = $this->summary();
        $this->assertSame(0, $s['total_masuk']);
        $this->assertSame(0, $s['total_keluar']);
        $this->assertSame(300000, $s['arus_utang_net']);
        $this->assertSame(-300000, $s['sisa']);
    }

    public function test_pembayaran_piutang_mengurangi_beban_bersih(): void
    {
        $debt = $this->postJson('/api/debts', [
            'direction' => 'piutang', 'person_name' => 'Budi',
            'amount' => 300000, 'wallet_id' => $this->wallet->id,
        ])->json();

        $this->postJson('/api/debts/' . $debt['id'] . '/payments', [
            'amount' => 100000, 'wallet_id' => $this->wallet->id,
        ])->assertCreated();

        $s = $this->summary();
        $this->assertSame(200000, $s['arus_utang_net']);
        $this->assertSame(-200000, $s['sisa']);
        $this->assertSame(0, $s['total_keluar']);
    }

    public function test_pokok_utang_saya_tidak_mengurangi_sisa_aman(): void
    {
        // Meminjam (pokok income bertanda debt_id) bukan beban:
        // sisa aman tidak berubah karenanya.
        $this->postJson('/api/debts', [
            'direction' => 'utang', 'person_name' => 'Sari',
            'amount' => 300000, 'wallet_id' => $this->wallet->id,
        ])->assertCreated();

        $s = $this->summary();
        $this->assertSame(0, $s['arus_utang_net']);
        $this->assertSame(0, $s['sisa']);
    }

    public function test_tanpa_utang_tidak_berubah(): void
    {
        $s = $this->summary();
        $this->assertSame(0, $s['arus_utang_net']);
        $this->assertSame(0, $s['sisa']);
    }
}
