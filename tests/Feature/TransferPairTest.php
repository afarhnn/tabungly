<?php

namespace Tests\Feature;

use App\Models\User;
use App\Models\Wallet;
use Database\Seeders\CategorySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Pindah saldo selalu sepasang (revisi 8 Des 2026): hapus dan
 * pulihkan berlaku untuk kedua kaki sekaligus; mengubah satu kaki
 * ditolak agar saldo tidak miring.
 */
class TransferPairTest extends TestCase
{
    use RefreshDatabase;

    private User $user;
    private Wallet $a;
    private Wallet $b;
    private array $pair;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(CategorySeeder::class);
        $this->user = User::factory()->create();
        Sanctum::actingAs($this->user);
        $this->a = $this->user->wallets()->create(['name' => 'A', 'type' => 'tunai', 'initial_balance' => 100000]);
        $this->b = $this->user->wallets()->create(['name' => 'B', 'type' => 'bank', 'initial_balance' => 0]);

        $res = $this->postJson('/api/transfers', [
            'from_wallet_id' => $this->a->id,
            'to_wallet_id' => $this->b->id,
            'amount' => 40000,
        ])->assertCreated();
        $this->pair = $res->json('transactions');
    }

    public function test_hapus_satu_kaki_menghapus_keduanya(): void
    {
        $this->assertSame(60000, $this->a->fresh()->balance);
        $this->assertSame(40000, $this->b->fresh()->balance);

        $this->deleteJson('/api/transactions/' . $this->pair[0]['id'])->assertOk();

        $this->assertSame(100000, $this->a->fresh()->balance);
        $this->assertSame(0, $this->b->fresh()->balance);
        $this->assertSame(0, $this->user->transactions()->count());
        $this->assertSame(2, $this->user->transactions()->withTrashed()->count());
    }

    public function test_pulihkan_dari_satu_kaki_memulihkan_keduanya(): void
    {
        $this->deleteJson('/api/transactions/' . $this->pair[1]['id'])->assertOk();
        $this->assertSame(0, $this->user->transactions()->count());

        $this->postJson('/api/transactions/' . $this->pair[1]['id'] . '/restore')->assertOk();

        $this->assertSame(2, $this->user->transactions()->count());
        $this->assertSame(60000, $this->a->fresh()->balance);
        $this->assertSame(40000, $this->b->fresh()->balance);
    }

    public function test_ubah_satu_kaki_ditolak(): void
    {
        $this->putJson('/api/transactions/' . $this->pair[0]['id'], [
            'amount' => 99999,
        ])->assertStatus(422);

        $this->assertSame(60000, $this->a->fresh()->balance);
        $this->assertSame(40000, $this->b->fresh()->balance);
    }
}
