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
 * Saldo dompet selalu dihitung (PRD 1.4.4): saldo awal + masuk −
 * keluar, termasuk kedua kaki transfer; dan penjaga hapus dompet
 * menghitung transaksi terhapus-lunak.
 */
class WalletBalanceTest extends TestCase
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
            'name' => 'Tunai', 'type' => 'tunai', 'initial_balance' => 100000,
        ]);
    }

    private function catExpense(): Category
    {
        return Category::whereNull('user_id')->where('type', 'expense')->where('name', 'Makan & Minum')->firstOrFail();
    }

    private function catIncome(): Category
    {
        return Category::whereNull('user_id')->where('type', 'income')->where('name', 'Gaji')->firstOrFail();
    }

    private function addTx(string $type, int $amount, Category $cat, ?Wallet $wallet = null): void
    {
        $this->user->transactions()->create([
            'wallet_id' => ($wallet ?? $this->wallet)->id,
            'category_id' => $cat->id,
            'type' => $type,
            'amount' => $amount,
            'date' => now()->toDateString(),
        ]);
    }

    public function test_saldo_dihitung_dari_transaksi(): void
    {
        $this->addTx('income', 500000, $this->catIncome());
        $this->addTx('expense', 75000, $this->catExpense());

        $this->assertSame(525000, $this->wallet->fresh()->balance);
    }

    public function test_transfer_menggerakkan_kedua_saldo_tanpa_mengubah_total(): void
    {
        $lain = $this->user->wallets()->create(['name' => 'Bank', 'type' => 'bank', 'initial_balance' => 0]);
        $this->addTx('income', 200000, $this->catIncome());

        $this->postJson('/api/transfers', [
            'from_wallet_id' => $this->wallet->id,
            'to_wallet_id' => $lain->id,
            'amount' => 50000,
        ])->assertCreated();

        $this->assertSame(250000, $this->wallet->fresh()->balance);
        $this->assertSame(50000, $lain->fresh()->balance);
    }

    public function test_dompet_dengan_transaksi_terhapus_lunak_tidak_bisa_dihapus(): void
    {
        $this->addTx('expense', 10000, $this->catExpense());
        $tx = $this->user->transactions()->firstOrFail();
        $tx->delete(); // soft-delete, masih bisa di-Urungkan

        $this->deleteJson('/api/wallets/' . $this->wallet->id)
            ->assertStatus(422);

        // Setelah dipulihkan pun tetap tidak bisa (aturan lama).
        $tx->restore();
        $this->deleteJson('/api/wallets/' . $this->wallet->id)
            ->assertStatus(422);
    }
}
