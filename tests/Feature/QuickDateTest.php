<?php

namespace Tests\Feature;

use App\Models\User;
use App\Models\Wallet;
use Database\Seeders\CategorySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * v108 S6: Catat Cepat jalur antrean offline menerima tanggal
 * eksplisit (tanggal ketik) — tanggal lampau yang sah dipakai apa
 * adanya; tanggal masa depan ditolak validasi.
 */
class QuickDateTest extends TestCase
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

    public function test_quick_dengan_tanggal_lampau_tersimpan_pada_tanggal_itu(): void
    {
        $past = now()->subDays(3)->toDateString();

        $res = $this->postJson('/api/transactions/quick', [
            'text' => 'nasi padang 25rb',
            'date' => $past,
            'client_ref' => 'uji-antrean-1',
        ]);

        $res->assertCreated()->assertJsonPath('saved', true);
        $this->assertSame($past, $res->json('transaction.date'));
        $this->assertDatabaseHas('transactions', [
            'user_id' => $this->user->id, 'date' => $past, 'client_ref' => 'uji-antrean-1',
        ]);
    }

    public function test_quick_dengan_tanggal_masa_depan_ditolak(): void
    {
        $this->postJson('/api/transactions/quick', [
            'text' => 'nasi padang 25rb',
            'date' => now()->addDay()->toDateString(),
            'client_ref' => 'uji-antrean-2',
        ])->assertStatus(422);

        $this->assertSame(0, $this->user->transactions()->count());
    }
}
