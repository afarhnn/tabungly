<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Perilaku keamanan sesi & masuk (revisi 8 Des 2026): ganti kata
 * sandi mencabut sesi lain, token kedaluwarsa 90 hari, dan batas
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

    public function test_token_lebih_dari_90_hari_kedaluwarsa(): void
    {
        $user = User::factory()->create();
        $access = $user->createToken('perangkat-lama');
        $access->accessToken->forceFill(['created_at' => now()->subDays(91)])->save();

        $this->withHeader('Authorization', 'Bearer ' . $access->plainTextToken)
            ->getJson('/api/me')->assertUnauthorized();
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
