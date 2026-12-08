<?php

namespace Tests\Feature;

use App\Models\User;
use Database\Seeders\CategorySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Idempotensi pencatatan (revisi 8 Des 2026): pengiriman ulang
 * dengan client_ref yang sama tidak membuat transaksi ganda —
 * baik lewat Catat Cepat maupun formulir.
 */
class IdempotencyTest extends TestCase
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

    public function test_catat_cepat_dua_kali_dengan_ref_sama(): void
    {
        $payload = ['text' => 'nasi padang 25rb', 'client_ref' => 'ref-cepat-1'];

        $first = $this->postJson('/api/transactions/quick', $payload)->assertCreated();
        $second = $this->postJson('/api/transactions/quick', $payload)->assertOk();

        $this->assertSame(
            $first->json('transaction.id'),
            $second->json('transaction.id')
        );
        $this->assertSame(1, $this->user->transactions()->count());
    }

    public function test_formulir_dua_kali_dengan_ref_sama(): void
    {
        $wallet = $this->user->wallets()->firstOrFail();
        $cat = \App\Models\Category::whereNull('user_id')->where('type', 'expense')->where('name', 'Belanja')->firstOrFail();
        $payload = [
            'wallet_id' => $wallet->id,
            'category_id' => $cat->id,
            'type' => 'expense',
            'amount' => 30000,
            'date' => now()->toDateString(),
            'note' => 'Buku',
            'client_ref' => 'ref-form-1',
        ];

        $this->postJson('/api/transactions', $payload)->assertCreated();
        $this->postJson('/api/transactions', $payload)->assertOk();

        $this->assertSame(1, $this->user->transactions()->count());
    }
}
