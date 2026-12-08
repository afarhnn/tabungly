<?php

namespace Tests\Feature;

use App\Models\User;
use App\Notifications\VerifyPendingEmailId;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Ganti email aman (FR-PROF-10, revisi 9 Des 2026): wajib kata
 * sandi saat ini; email lama tetap berlaku sampai tautan yang
 * dikirim ke alamat BARU diklik; ada kirim ulang & batalkan.
 */
class ProfileEmailChangeTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->user = User::factory()->create([
            'email' => 'lama@example.com',
            'password' => 'rahasia123',
        ]);
        Sanctum::actingAs($this->user);
    }

    public function test_ganti_email_tanpa_kata_sandi_ditolak(): void
    {
        $this->putJson('/api/profile', [
            'name' => 'Aan', 'email' => 'baru@example.com',
        ])->assertStatus(422);

        $this->assertSame('lama@example.com', $this->user->fresh()->email);
        $this->assertNull($this->user->fresh()->pending_email);
    }

    public function test_ganti_email_kata_sandi_salah_ditolak(): void
    {
        $this->putJson('/api/profile', [
            'name' => 'Aan', 'email' => 'baru@example.com',
            'current_password' => 'bukan-sandi',
        ])->assertStatus(422);

        $this->assertSame('lama@example.com', $this->user->fresh()->email);
    }

    public function test_email_baru_menunggu_verifikasi_dan_email_lama_tetap_berlaku(): void
    {
        $this->putJson('/api/profile', [
            'name' => 'Aan', 'email' => 'baru@example.com',
            'current_password' => 'rahasia123',
        ])->assertOk()->assertJsonPath('email_pending', true);

        $fresh = $this->user->fresh();
        $this->assertSame('lama@example.com', $fresh->email);
        $this->assertSame('baru@example.com', $fresh->pending_email);
        Notification::assertSentOnDemand(VerifyPendingEmailId::class);

        // Klik tautan konfirmasi → email berpindah & terverifikasi.
        $url = (new VerifyPendingEmailId($fresh))->verificationUrl();
        $this->get($url)->assertOk();

        $fresh = $this->user->fresh();
        $this->assertSame('baru@example.com', $fresh->email);
        $this->assertNull($fresh->pending_email);
        $this->assertNotNull($fresh->email_verified_at);
    }

    public function test_batalkan_email_tertunda(): void
    {
        $this->user->update(['pending_email' => 'baru@example.com']);

        $this->postJson('/api/profile/email/cancel')->assertOk();

        $fresh = $this->user->fresh();
        $this->assertNull($fresh->pending_email);
        $this->assertSame('lama@example.com', $fresh->email);
    }

    public function test_ubah_nama_saja_tidak_perlu_kata_sandi(): void
    {
        $this->putJson('/api/profile', [
            'name' => 'Nama Baru', 'email' => 'lama@example.com',
        ])->assertOk();

        $this->assertSame('Nama Baru', $this->user->fresh()->name);
    }
}
