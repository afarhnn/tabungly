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
 * v108: Arsip dompet (FR-WALLET-06) dan Sesuaikan saldo
 * (FR-WALLET-05). Dompet terarsip tidak menerima catatan/pindahan
 * baru; transaksi penyesuaian menggerakkan saldo tetapi di luar
 * agregat pemasukan/pengeluaran.
 */
class WalletArchiveAdjustTest extends TestCase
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
            'name' => 'Tunai', 'type' => 'tunai', 'initial_balance' => 100000,
        ]);
        $this->wallet2 = $this->user->wallets()->create([
            'name' => 'Bank', 'type' => 'bank', 'initial_balance' => 0,
        ]);
    }

    private function cat(string $type): Category
    {
        return Category::whereNull('user_id')->where('type', $type)->where('name', 'Lainnya')->firstOrFail();
    }

    public function test_arsip_dan_keluarkan_dari_arsip(): void
    {
        // Keputusan pemilik: arsip hanya bila saldo Rp0 — saldo 100.000 ditolak.
        $this->postJson("/api/wallets/{$this->wallet->id}/archive")
            ->assertStatus(422);
        $this->assertNull($this->wallet->fresh()->archived_at);

        // Nolkan lewat Sesuaikan saldo, lalu arsip berhasil.
        $this->postJson("/api/wallets/{$this->wallet->id}/adjust", ['balance' => 0])
            ->assertCreated();
        $this->postJson("/api/wallets/{$this->wallet->id}/archive")
            ->assertOk()
            ->assertJsonPath('archived_at', fn ($v) => $v !== null);

        // Tetap muncul di daftar (klien memisahkannya ke bagian arsip).
        $this->getJson('/api/wallets')
            ->assertOk()
            ->assertJsonFragment(['id' => $this->wallet->id]);

        $this->postJson("/api/wallets/{$this->wallet->id}/unarchive")
            ->assertOk()
            ->assertJsonPath('archived_at', null);
    }

    public function test_dompet_terarsip_menolak_transaksi_dan_transfer_baru(): void
    {
        $this->wallet->update(['archived_at' => now()]);

        $this->postJson('/api/transactions', [
            'wallet_id' => $this->wallet->id,
            'category_id' => $this->cat('expense')->id,
            'type' => 'expense', 'amount' => 1000, 'date' => now()->toDateString(),
        ])->assertStatus(422);

        $this->postJson('/api/transfers', [
            'from_wallet_id' => $this->wallet2->id,
            'to_wallet_id' => $this->wallet->id,
            'amount' => 1000,
        ])->assertStatus(422);
    }

    public function test_sesuaikan_saldo_naik_dan_turun_persis_target(): void
    {
        // Naik: 100.000 -> 250.000 (selisih +150.000, tipe income).
        $res = $this->postJson("/api/wallets/{$this->wallet->id}/adjust", ['balance' => 250000])
            ->assertCreated()
            ->assertJsonPath('selisih', 150000)
            ->assertJsonPath('transaction.type', 'income')
            ->assertJsonPath('transaction.kind', 'adjustment');
        $this->assertSame(250000, $this->wallet->fresh()->balance);

        // Turun: 250.000 -> 80.000 (selisih -170.000, tipe expense).
        $this->postJson("/api/wallets/{$this->wallet->id}/adjust", ['balance' => 80000])
            ->assertCreated()
            ->assertJsonPath('selisih', -170000)
            ->assertJsonPath('transaction.type', 'expense');
        $this->assertSame(80000, $this->wallet->fresh()->balance);

        // Sudah sesuai -> 422, tidak ada transaksi baru.
        $count = $this->user->transactions()->count();
        $this->postJson("/api/wallets/{$this->wallet->id}/adjust", ['balance' => 80000])
            ->assertStatus(422);
        $this->assertSame($count, $this->user->transactions()->count());
    }

    public function test_penyesuaian_di_luar_agregat_laporan(): void
    {
        $month = now()->format('Y-m');
        $before = $this->getJson("/api/summary?month={$month}")->json();

        $this->postJson("/api/wallets/{$this->wallet->id}/adjust", ['balance' => 500000])->assertCreated();

        $after = $this->getJson("/api/summary?month={$month}")->json();
        $this->assertSame($before['total_masuk'], $after['total_masuk']);
        $this->assertSame($before['total_keluar'], $after['total_keluar']);
        // Saldo dompet sendiri tetap bergerak.
        $this->assertSame(500000, $this->wallet->fresh()->balance);
    }

    public function test_transaksi_penyesuaian_tidak_bisa_diubah_atau_dihapus(): void
    {
        $txId = $this->postJson("/api/wallets/{$this->wallet->id}/adjust", ['balance' => 500000])
            ->json('transaction.id');

        $this->putJson("/api/transactions/{$txId}", ['amount' => 1])->assertStatus(422);
        $this->deleteJson("/api/transactions/{$txId}")->assertStatus(422);
        $this->assertDatabaseHas('transactions', ['id' => $txId, 'deleted_at' => null]);
    }
}
