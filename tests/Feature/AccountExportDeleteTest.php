<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\User;
use App\Models\Wallet;
use Database\Seeders\CategorySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * v108: Ekspor data akun & hapus akun permanen (FR-PROF-11).
 * Sandi salah -> 422 dan akun utuh; sandi benar + ketik "HAPUS" ->
 * pengguna beserta seluruh datanya hilang dan token lamanya mati.
 */
class AccountExportDeleteTest extends TestCase
{
    use RefreshDatabase;

    private User $user;
    private string $token;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(CategorySeeder::class);
        $this->user = User::factory()->create(['password' => 'sandi-benar-1']);
        $this->token = $this->user->createToken('uji')->plainTextToken;
    }

    private function auth(): static
    {
        return $this->withHeader('Authorization', 'Bearer ' . $this->token);
    }

    private function seedData(): void
    {
        $wallet = $this->user->wallets()->create(['name' => 'Tunai', 'type' => 'tunai', 'initial_balance' => 1000]);
        $cat = Category::whereNull('user_id')->where('type', 'expense')->firstOrFail();
        $this->user->transactions()->create([
            'wallet_id' => $wallet->id, 'category_id' => $cat->id,
            'type' => 'expense', 'amount' => 5000, 'date' => now()->toDateString(),
            'note' => 'kopi pagi',
        ]);
        $goal = $this->user->savingsGoals()->create(['name' => 'Laptop', 'target_amount' => 1000000, 'status' => 'aktif']);
        $goal->deposits()->create(['amount' => 100000, 'date' => now()->toDateString()]);
        $this->user->debts()->create(['direction' => 'piutang', 'person_name' => 'Budi', 'amount' => 50000]);
        $this->user->recurringTransactions()->create([
            'wallet_id' => $wallet->id, 'category_id' => $cat->id, 'type' => 'expense',
            'amount' => 20000, 'frequency' => 'monthly', 'next_run' => now()->addWeek(),
        ]);
        $this->user->preference()->create([]);
        $this->user->passkeys()->create([
            'credential_id' => 'cred-uji', 'public_key' => 'kunci-uji', 'sign_count' => 0,
        ]);
    }

    public function test_ekspor_mengembalikan_data_pengguna_itu_saja(): void
    {
        $this->seedData();
        $other = User::factory()->create();
        $otherWallet = $other->wallets()->create(['name' => 'Dompet Orang', 'type' => 'tunai', 'initial_balance' => 0]);
        $cat = Category::whereNull('user_id')->where('type', 'expense')->firstOrFail();
        $other->transactions()->create([
            'wallet_id' => $otherWallet->id, 'category_id' => $cat->id,
            'type' => 'expense', 'amount' => 999, 'date' => now()->toDateString(), 'note' => 'bukan milikku',
        ]);

        $res = $this->auth()->getJson('/api/profile/export')->assertOk();
        $res->assertJsonPath('profil.email', $this->user->email);
        $this->assertStringContainsString('kopi pagi', $res->getContent());
        $this->assertStringNotContainsString('bukan milikku', $res->getContent());
        $this->assertStringNotContainsString('Dompet Orang', $res->getContent());
        $res->assertHeader('Content-Disposition');
    }

    public function test_hapus_akun_sandi_salah_ditolak_dan_akun_utuh(): void
    {
        $this->seedData();

        $this->auth()->deleteJson('/api/profile', [
            'password' => 'sandi-salah', 'confirmation' => 'HAPUS',
        ])->assertStatus(422);

        $this->assertDatabaseHas('users', ['id' => $this->user->id]);
        $this->assertSame(1, $this->user->transactions()->count());
    }

    public function test_hapus_akun_memusnahkan_seluruh_data_dan_token(): void
    {
        $this->seedData();

        $this->auth()->deleteJson('/api/profile', [
            'password' => 'sandi-benar-1', 'confirmation' => 'HAPUS',
        ])->assertOk();

        $uid = $this->user->id;
        $this->assertDatabaseMissing('users', ['id' => $uid]);
        $this->assertSame(0, \App\Models\Transaction::withTrashed()->where('user_id', $uid)->count());
        $this->assertSame(0, Wallet::withTrashed()->where('user_id', $uid)->count());
        $this->assertSame(0, \App\Models\SavingsGoal::withTrashed()->where('user_id', $uid)->count());
        $this->assertSame(0, \App\Models\GoalDeposit::withTrashed()->count());
        $this->assertSame(0, \App\Models\Debt::withTrashed()->where('user_id', $uid)->count());
        $this->assertSame(0, \App\Models\RecurringTransaction::withTrashed()->where('user_id', $uid)->count());
        $this->assertSame(0, \App\Models\UserPreference::where('user_id', $uid)->count());
        $this->assertSame(0, \App\Models\UserPasskey::where('user_id', $uid)->count());
        $this->assertSame(0, $this->user->tokens()->count());

        // Token lama tidak bisa dipakai lagi: baris tokennya sudah
        // tidak ditemukan penjaga Sanctum (di produksi setiap
        // permintaan adalah proses baru, jadi token ini langsung
        // ditolak 401 — di sini diperiksa di tingkat basis data
        // karena penjaga menyimpan cache pengguna selama satu
        // proses uji).
        $this->assertNull(\Laravel\Sanctum\PersonalAccessToken::findToken($this->token));
    }
}
