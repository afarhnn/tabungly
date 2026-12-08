<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\User;
use App\Models\Wallet;
use Database\Seeders\CategorySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Pakai dana & batalkan target (FR-GOAL-04, revisi 9 Des 2026):
 * pakai dana membuat pengeluaran sungguhan dan menutup target;
 * batalkan menutup tanpa transaksi. Keduanya melepaskan dana
 * tersisih — dana_target hanya menjumlah target aktif.
 */
class GoalUseFundsTest extends TestCase
{
    use RefreshDatabase;

    private User $user;
    private Wallet $wallet;
    private int $goalId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(CategorySeeder::class);
        $this->user = User::factory()->create();
        Sanctum::actingAs($this->user);
        $this->wallet = $this->user->wallets()->create([
            'name' => 'Bank', 'type' => 'bank', 'initial_balance' => 1000000,
        ]);
        $goal = $this->postJson('/api/goals', [
            'name' => 'Laptop', 'target_amount' => 500000,
        ])->json();
        $this->goalId = $goal['id'];
        $this->postJson('/api/goals/' . $this->goalId . '/deposits', [
            'amount' => 500000, 'wallet_id' => $this->wallet->id,
        ])->assertCreated();
    }

    private function summary(): array
    {
        return $this->getJson('/api/summary?month=' . now()->format('Y-m'))->json();
    }

    public function test_pakai_dana_membuat_pengeluaran_dan_menutup_target(): void
    {
        $this->assertSame(500000, $this->summary()['dana_target']);

        $cat = Category::whereNull('user_id')->where('type', 'expense')->where('name', 'Belanja')->firstOrFail();
        $res = $this->postJson('/api/goals/' . $this->goalId . '/use', [
            'amount' => 500000,
            'wallet_id' => $this->wallet->id,
            'category_id' => $cat->id,
        ])->assertCreated();

        $this->assertSame('selesai', $res->json('goal.status'));
        $this->assertSame('expense', $res->json('transaction.type'));
        $this->assertSame(500000, $res->json('transaction.amount'));

        // Saldo turun sejumlah pengeluaran; dana tersisih terlepas
        // penuh; laporan pengeluaran naik (bukan dobel potong).
        $this->assertSame(500000, $this->wallet->fresh()->balance);
        $s = $this->summary();
        $this->assertSame(0, $s['dana_target']);
        $this->assertSame(500000, $s['total_keluar']);
    }

    public function test_batalkan_target_tanpa_transaksi_dan_dana_terlepas(): void
    {
        $this->postJson('/api/goals/' . $this->goalId . '/cancel')->assertOk()
            ->assertJsonPath('goal.status', 'dibatalkan');

        $this->assertSame(0, $this->user->transactions()->count());
        $this->assertSame(1000000, $this->wallet->fresh()->balance);
        $s = $this->summary();
        $this->assertSame(0, $s['dana_target']);
        $this->assertSame(0, $s['total_keluar']);
    }

    public function test_target_tutup_tidak_bisa_disetor_atau_dipakai_lagi(): void
    {
        $this->postJson('/api/goals/' . $this->goalId . '/cancel')->assertOk();

        $this->postJson('/api/goals/' . $this->goalId . '/deposits', [
            'amount' => 10000, 'wallet_id' => $this->wallet->id,
        ])->assertStatus(422);

        $cat = Category::whereNull('user_id')->where('type', 'expense')->where('name', 'Belanja')->firstOrFail();
        $this->postJson('/api/goals/' . $this->goalId . '/use', [
            'amount' => 10000, 'wallet_id' => $this->wallet->id, 'category_id' => $cat->id,
        ])->assertStatus(422);
    }
}
