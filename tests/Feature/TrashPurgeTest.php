<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Transaction;
use App\Models\User;
use App\Models\Wallet;
use Database\Seeders\CategorySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * v108: Baru dihapus (FR-TX-12) — daftar transaksi terhapus-lunak
 * 30 hari terakhir + pembersihan permanen terjadwal. Pasangan
 * transfer dibersihkan bersamaan; transaksi utang hanya ikut bila
 * catatan utangnya juga terhapus lunak & sama-sama lewat 30 hari.
 */
class TrashPurgeTest extends TestCase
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
            'name' => 'Tunai', 'type' => 'tunai', 'initial_balance' => 0,
        ]);
    }

    private function cat(string $type): Category
    {
        return Category::whereNull('user_id')->where('type', $type)->where('name', 'Lainnya')->firstOrFail();
    }

    private function makeTx(array $attrs = []): Transaction
    {
        return $this->user->transactions()->create(array_merge([
            'wallet_id' => $this->wallet->id,
            'category_id' => $this->cat('expense')->id,
            'type' => 'expense', 'amount' => 10000, 'date' => now()->toDateString(),
        ], $attrs));
    }

    public function test_hapus_lalu_muncul_di_baru_dihapus_lalu_pulihkan(): void
    {
        $tx = $this->makeTx();

        $this->deleteJson("/api/transactions/{$tx->id}")->assertOk();

        $this->getJson('/api/transactions/trash')
            ->assertOk()
            ->assertJsonFragment(['id' => $tx->id]);

        $this->postJson("/api/transactions/{$tx->id}/restore")->assertOk();
        $this->assertFalse($tx->fresh()->trashed());
        $this->getJson('/api/transactions/trash')
            ->assertOk()
            ->assertJsonMissing(['id' => $tx->id]);
    }

    public function test_baru_dihapus_hanya_30_hari_terakhir(): void
    {
        $old = $this->makeTx();
        $old->delete();
        $old->forceFill(['deleted_at' => now()->subDays(31)])->save();

        $fresh = $this->makeTx();
        $fresh->delete();

        $ids = collect($this->getJson('/api/transactions/trash')->json('data'))->pluck('id');
        $this->assertTrue($ids->contains($fresh->id));
        $this->assertFalse($ids->contains($old->id));
    }

    public function test_purge_menghapus_yang_lewat_30_hari_dan_mempertahankan_yang_baru(): void
    {
        $old = $this->makeTx();
        $old->delete();
        $old->forceFill(['deleted_at' => now()->subDays(31)])->save();

        $fresh = $this->makeTx();
        $fresh->delete();
        $fresh->forceFill(['deleted_at' => now()->subDays(29)])->save();

        Artisan::call('transactions:purge-trashed');

        $this->assertNull(Transaction::withTrashed()->find($old->id));
        $this->assertNotNull(Transaction::withTrashed()->find($fresh->id));
    }

    public function test_purge_pasangan_transfer_bersamaan(): void
    {
        $group = (string) Str::uuid();
        $a = $this->makeTx(['transfer_group' => $group, 'type' => 'expense']);
        $b = $this->makeTx(['transfer_group' => $group, 'type' => 'income', 'category_id' => $this->cat('income')->id]);
        foreach ([$a, $b] as $leg) {
            $leg->delete();
            $leg->forceFill(['deleted_at' => now()->subDays(40)])->save();
        }

        Artisan::call('transactions:purge-trashed');

        $this->assertNull(Transaction::withTrashed()->find($a->id));
        $this->assertNull(Transaction::withTrashed()->find($b->id));
    }

    public function test_purge_melewati_transaksi_utang_yang_catatan_utangnya_masih_hidup(): void
    {
        $debt = $this->user->debts()->create([
            'direction' => 'piutang', 'person_name' => 'Budi', 'amount' => 50000,
        ]);
        $tx = $this->makeTx(['debt_id' => $debt->id]);
        $tx->delete();
        $tx->forceFill(['deleted_at' => now()->subDays(40)])->save();

        Artisan::call('transactions:purge-trashed');
        // Catatan utang masih hidup -> transaksi tidak dibersihkan.
        $this->assertNotNull(Transaction::withTrashed()->find($tx->id));

        // Catatan utang ikut terhapus lunak & sama-sama lewat 30 hari.
        $debt->delete();
        $debt->forceFill(['deleted_at' => now()->subDays(40)])->save();

        Artisan::call('transactions:purge-trashed');
        $this->assertNull(Transaction::withTrashed()->find($tx->id));
    }
}
