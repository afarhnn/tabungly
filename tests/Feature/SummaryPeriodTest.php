<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\User;
use App\Models\UserPreference;
use Database\Seeders\CategorySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Periode ringkasan mengikuti tanggal siklus pengguna (PRD
 * FR-REP-01). Konvensi label yang dipakai server + aplikasi: label
 * bulan adalah bulan yang memuat TANGGAL MULAI periode — dengan
 * tanggal siklus 25, label 2026-11 berarti 25 Nov s.d. 24 Des
 * (aplikasi meminta label bulan sebelumnya bila tanggal hari ini
 * belum mencapai tanggal siklus).
 */
class SummaryPeriodTest extends TestCase
{
    use RefreshDatabase;

    public function test_periode_mengikuti_tanggal_siklus(): void
    {
        $this->seed(CategorySeeder::class);
        $user = User::factory()->create();
        Sanctum::actingAs($user);
        UserPreference::forUser($user)->update(['cycle_day' => 25]);

        $wallet = $user->wallets()->create(['name' => 'Tunai', 'type' => 'tunai', 'initial_balance' => 0]);
        $gaji = Category::whereNull('user_id')->where('type', 'income')->where('name', 'Gaji')->firstOrFail();

        $add = fn (string $date, int $amount) => $user->transactions()->create([
            'wallet_id' => $wallet->id, 'category_id' => $gaji->id,
            'type' => 'income', 'amount' => $amount, 'date' => $date,
        ]);
        $add('2026-11-24', 100000); // sebelum periode
        $add('2026-11-25', 200000); // hari pertama periode
        $add('2026-12-24', 50000);  // hari terakhir periode
        $add('2026-12-25', 999999); // periode berikutnya

        $res = $this->getJson('/api/summary?month=2026-11')->assertOk();
        $res->assertJsonPath('periode.dari', '2026-11-25');
        $res->assertJsonPath('periode.sampai', '2026-12-24');
        $res->assertJsonPath('total_masuk', 250000);
    }
}
