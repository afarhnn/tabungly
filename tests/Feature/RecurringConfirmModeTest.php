<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\RecurringTransaction;
use App\Models\User;
use Database\Seeders\CategorySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Mode Berulang (FR-REC-04, revisi 9 Des 2026): pola 'confirm' yang
 * jatuh tempo TIDAK membuat transaksi — hanya catatan "perlu dicek".
 * Transaksi baru lahir saat pengguna menekan "Sudah bayar".
 */
class RecurringConfirmModeTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(CategorySeeder::class);
        $this->user = User::factory()->create();
        Sanctum::actingAs($this->user);
    }

    private function makePattern(string $mode): RecurringTransaction
    {
        $wallet = $this->user->wallets()->create(['name' => 'Tunai', 'type' => 'tunai', 'initial_balance' => 0]);
        $cat = Category::whereNull('user_id')->where('type', 'expense')->where('name', 'Pulsa & Data')->firstOrFail();

        return RecurringTransaction::create([
            'user_id' => $this->user->id,
            'wallet_id' => $wallet->id,
            'category_id' => $cat->id,
            'type' => 'expense',
            'amount' => 50000,
            'note' => 'Paket data',
            'frequency' => 'monthly',
            'next_run' => now()->toDateString(),
            'remind_days_before' => 3,
            'is_active' => true,
            'mode' => $mode,
        ]);
    }

    public function test_mode_confirm_jatuh_tempo_hanya_membuat_perlu_dicek(): void
    {
        $item = $this->makePattern('confirm');

        Artisan::call('recurring:run');

        $this->assertSame(0, $this->user->transactions()->count());
        $pending = $this->user->recurringPendings()->where('status', 'pending')->get();
        $this->assertCount(1, $pending);
        $this->assertSame(50000, $pending[0]->amount);
        $this->assertSame(now()->toDateString(), $pending[0]->due_date->toDateString());
        // Jadwal berikutnya tetap terjadwal.
        $this->assertTrue($item->fresh()->next_run->startOfDay()->gt(now()->startOfDay()));

        // Mesin jalan lagi: tidak ada duplikat catatan.
        Artisan::call('recurring:run');
        $this->assertSame(1, $this->user->recurringPendings()->count());
    }

    public function test_konfirmasi_membuat_transaksi_bertanggal_jatuh_tempo(): void
    {
        $this->makePattern('confirm');
        Artisan::call('recurring:run');
        $pending = $this->user->recurringPendings()->firstOrFail();

        $res = $this->postJson('/api/recurrings/pending/' . $pending->id . '/confirm', [
            'amount' => 55000,
        ])->assertCreated();

        $tx = $this->user->transactions()->firstOrFail();
        $this->assertSame(55000, $tx->amount);
        $this->assertSame(now()->toDateString(), $tx->date->toDateString());
        $this->assertSame('done', $pending->fresh()->status);
        $this->assertSame($tx->id, $pending->fresh()->transaction_id);

        // Daftar "perlu dicek" kosong lagi.
        $this->getJson('/api/recurrings/pending')->assertOk()->assertJsonCount(0);
    }

    public function test_lewati_tanpa_transaksi(): void
    {
        $this->makePattern('confirm');
        Artisan::call('recurring:run');
        $pending = $this->user->recurringPendings()->firstOrFail();

        $this->postJson('/api/recurrings/pending/' . $pending->id . '/skip')->assertOk();

        $this->assertSame('skipped', $pending->fresh()->status);
        $this->assertSame(0, $this->user->transactions()->count());
    }

    public function test_mode_auto_tidak_berubah(): void
    {
        $this->makePattern('auto');

        Artisan::call('recurring:run');

        $this->assertSame(1, $this->user->transactions()->count());
        $this->assertSame(0, $this->user->recurringPendings()->count());
    }
}
