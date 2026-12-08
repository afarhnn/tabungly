<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\GoalDeposit;
use App\Models\RecurringTransaction;
use App\Models\SavingsGoal;
use App\Models\User;
use Database\Seeders\CategorySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Kolom ringkasan baru (revisi 8 Des 2026): berulang_mendatang untuk
 * Sisa aman yang jujur, dan dana_target untuk Saldo tersedia.
 */
class SummaryFieldsTest extends TestCase
{
    use RefreshDatabase;

    public function test_berulang_mendatang_dan_dana_target(): void
    {
        $this->seed(CategorySeeder::class);
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $wallet = $user->wallets()->create(['name' => 'Tunai', 'type' => 'tunai', 'initial_balance' => 0]);
        $cat = Category::whereNull('user_id')->where('type', 'expense')->where('name', 'Pulsa & Data')->firstOrFail();

        // Satu kejadian 5 hari lagi (masih dalam periode bulan ini),
        // kejadian berikutnya bulan depan (di luar periode).
        RecurringTransaction::create([
            'user_id' => $user->id,
            'wallet_id' => $wallet->id,
            'category_id' => $cat->id,
            'type' => 'expense',
            'amount' => 100000,
            'note' => 'Paket data',
            'frequency' => 'monthly',
            'next_run' => now()->addDays(5)->toDateString(),
            'remind_days_before' => 3,
            'is_active' => true,
        ]);

        $goal = SavingsGoal::create([
            'user_id' => $user->id, 'name' => 'Laptop', 'target_amount' => 5000000,
        ]);
        GoalDeposit::create([
            'savings_goal_id' => $goal->id, 'amount' => 75000, 'date' => now()->toDateString(),
        ]);

        $res = $this->getJson('/api/summary?month=' . now()->format('Y-m'))->assertOk();
        $res->assertJsonPath('berulang_mendatang', 100000);
        $res->assertJsonPath('dana_target', 75000);
    }
}
