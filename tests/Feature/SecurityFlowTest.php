<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Perilaku keamanan sesi & masuk (revisi 8 Des 2026): ganti kata
 * sandi mencabut sesi lain, token sliding (v108: gugur hanya bila
 * 90 hari tanpa pemakaian, bukan 90 hari sejak dibuat), dan batas
 * percobaan masuk per akun (bukan hanya per IP).
 */
class SecurityFlowTest extends TestCase
{
    use RefreshDatabase;

    public function test_ganti_sandi_mencabut_sesi_lain_tapi_bukan_sesi_ini(): void
    {
        $user = User::factory()->create(['password' => 'password-lama-1']);
        $tokenA = $user->createToken('perangkat-a')->plainTextToken;
        $tokenB = $user->createToken('perangkat-b')->plainTextToken;

        $this->withHeader('Authorization', 'Bearer ' . $tokenA)
            ->putJson('/api/profile/password', [
                'current_password' => 'password-lama-1',
                'password' => 'password-baru-1',
                'password_confirmation' => 'password-baru-1',
            ])
            ->assertOk();

        // Sesi B tercabut dari basis data; sesi A (yang dipakai
        // mengganti) tetap ada. (Diperiksa di tingkat basis data:
        // penjaga Sanctum menyimpan cache pengguna selama satu
        // proses uji, jadi status HTTP permintaan kedua dalam proses
        // yang sama tidak mencerminkan pencabutan. Di produksi setiap
        // permintaan adalah proses baru dan token B langsung ditolak.)
        $this->assertSame(1, $user->tokens()->count());
        $this->assertSame('perangkat-a', $user->tokens()->first()->name);
    }

    public function test_token_tua_tapi_aktif_kemarin_tetap_sah(): void
    {
        // Token sliding (FR-AUTH-14): umur token dihitung dari
        // pemakaian terakhir, bukan dari tanggal dibuat. Token
        // berumur 100 hari yang dipakai kemarin tidak boleh gugur.
        $user = User::factory()->create();
        $access = $user->createToken('perangkat-setia');
        $access->accessToken->forceFill([
            'created_at' => now()->subDays(100),
            'last_used_at' => now()->subDay(),
            'last_active_at' => now()->subDay(),
        ])->save();

        $this->withHeader('Authorization', 'Bearer ' . $access->plainTextToken)
            ->getJson('/api/me')->assertOk();
    }

    public function test_token_91_hari_tanpa_pemakaian_gugur(): void
    {
        $user = User::factory()->create();
        $access = $user->createToken('perangkat-lama');
        $access->accessToken->forceFill([
            'created_at' => now()->subDays(120),
            'last_used_at' => now()->subDays(91),
            'last_active_at' => now()->subDays(91),
        ])->save();

        $this->withHeader('Authorization', 'Bearer ' . $access->plainTextToken)
            ->getJson('/api/me')->assertUnauthorized();

        // Tokennya benar-benar dihapus, bukan sekadar ditolak.
        $this->assertSame(0, $user->tokens()->count());
    }

    public function test_login_dibatasi_per_akun_setelah_5_kegagalan(): void
    {
        User::factory()->create([
            'email' => 'target@example.com',
            'password' => 'sandi-yang-benar-1',
        ]);

        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/login', [
                'email' => 'target@example.com',
                'password' => 'sandi-salah-' . $i,
            ])->assertUnauthorized();
        }

        // Percobaan ke-6 ditolak 429 walau kata sandinya benar.
        $this->postJson('/api/login', [
            'email' => 'target@example.com',
            'password' => 'sandi-yang-benar-1',
        ])->assertStatus(429);
    }
}
