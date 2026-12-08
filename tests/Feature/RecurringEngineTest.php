<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\RecurringTransaction;
use App\Models\User;
use Database\Seeders\CategorySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Tests\TestCase;

/**
 * Mesin Berulang: menjalankan perintah dua kali pada hari yang sama
 * tidak boleh menggandakan transaksi; periode yang terlewat dikejar
 * tepat sejumlah periode yang terlewat.
 */
class RecurringEngineTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(CategorySeeder::class);
        $this->user = User::factory()->create();
    }

    private function makeRecurring(string $nextRun, string $frequency = 'monthly'): RecurringTransaction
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
            'frequency' => $frequency,
            'next_run' => $nextRun,
            'remind_days_before' => 3,
            'is_active' => true,
        ]);
    }

    public function test_jalan_dua_kali_tidak_menggandakan(): void
    {
        $item = $this->makeRecurring(now()->toDateString());

        Artisan::call('recurring:run');
        Artisan::call('recurring:run');

        $this->assertSame(1, $this->user->transactions()->count());
        $this->assertTrue($item->fresh()->next_run->startOfDay()->gt(now()->startOfDay()));
    }

    public function test_periode_terlewat_dikejar_secukupnya(): void
    {
        // next_run 2 bulan lalu, frekuensi bulanan → 3 transaksi
        // (2 bulan lalu, bulan lalu, hari ini) lalu next_run bulan depan.
        $item = $this->makeRecurring(now()->subMonths(2)->toDateString());

        Artisan::call('recurring:run');

        $this->assertSame(3, $this->user->transactions()->count());
        $this->assertTrue($item->fresh()->next_run->startOfDay()->gt(now()->startOfDay()));
    }

    public function test_pola_nonaktif_dilewati(): void
    {
        $item = $this->makeRecurring(now()->toDateString());
        $item->update(['is_active' => false]);

        Artisan::call('recurring:run');

        $this->assertSame(0, $this->user->transactions()->count());
    }
}
