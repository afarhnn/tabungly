<?php

namespace Tests\Feature;

use App\Models\User;
use App\Models\UserPreference;
use Database\Seeders\CategorySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Fase 3 Cetak Biru Rombak: penanda fitur menu_baru (K2; diluncurkan
 * umum 9 Des 2026, lalu DITARIK KEMBALI 10 Des 2026 atas keputusan
 * pemilik — UI struktur baru dinilai masih berantakan, logika
 * dipertahankan: bawaan kembali NONAKTIF untuk semua, perintah
 * artisan berperan menyalakan per akun), tawaran onboarding
 * pengguna lama (FR-PROF-08), strip hasil Transaksi (FR-TX-13),
 * dan ekspor mengikuti filter aktif.
 */
class Fase3Test extends TestCase
{
    use RefreshDatabase;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(CategorySeeder::class);
        $this->user = User::factory()->create();
        Sanctum::actingAs($this->user);
        $this->user->wallets()->create(['name' => 'Tunai', 'type' => 'tunai', 'initial_balance' => 0]);
    }

    private function wallet()
    {
        return $this->user->wallets()->first();
    }

    private function cat(string $type)
    {
        return \App\Models\Category::whereNull('user_id')->where('type', $type)->firstOrFail();
    }

    public function test_penanda_menu_baru_bawaan_nonaktif_dan_bisa_diubah(): void
    {
        // Sejak penarikan tampilan 10 Des 2026, bawaan kolom = nonaktif
        // (struktur lama); penanda tetap bisa diubah per akun.
        $this->getJson('/api/preferences')
            ->assertOk()
            ->assertJsonPath('menu_baru', false)
            ->assertJsonPath('onboarding_step', 0);

        $this->putJson('/api/preferences', ['menu_baru' => true, 'onboarding_step' => 1])
            ->assertOk()
            ->assertJsonPath('menu_baru', true)
            ->assertJsonPath('onboarding_step', 1);

        // Langkah di luar rentang ditolak.
        $this->putJson('/api/preferences', ['onboarding_step' => 3])->assertUnprocessable();
    }

    public function test_pendaftar_baru_langsung_struktur_lama(): void
    {
        // Pengguna baru tanpa baris preferensi sama sekali: baris yang
        // dibuat malas oleh forUser() mewarisi bawaan kolom = nonaktif
        // (struktur lama, sejak penarikan 10 Des 2026).
        $baru = User::factory()->create();
        $this->assertSame(0, $baru->preference()->count());

        Sanctum::actingAs($baru);
        $this->getJson('/api/preferences')
            ->assertOk()
            ->assertJsonPath('menu_baru', false);
        $this->assertFalse(UserPreference::forUser($baru)->menu_baru);
    }

    public function test_perintah_artisan_menu_baru(): void
    {
        // Bawaan sejak penarikan 10 Des 2026 = nonaktif; perintah
        // berperan menyalakan per akun (dan mematikannya lagi).
        $this->assertFalse(UserPreference::forUser($this->user)->menu_baru);

        $this->assertSame(0, Artisan::call('tabungly:menu-baru', ['akun' => (string) $this->user->id]));
        $this->assertTrue(UserPreference::forUser($this->user)->fresh()->menu_baru);

        $this->assertSame(0, Artisan::call('tabungly:menu-baru', ['akun' => $this->user->email, '--off' => true]));
        $this->assertFalse(UserPreference::forUser($this->user)->fresh()->menu_baru);

        $this->assertSame(1, Artisan::call('tabungly:menu-baru', ['akun' => 'tidakada@mail.id']));
    }

    public function test_tawaran_onboarding_hanya_untuk_pengguna_lama_tanpa_pemasukan(): void
    {
        // Pendaftar baru (akun < 1 hari): tidak ditawari — mereka
        // melewati alur onboarding 2 langkah.
        $this->getJson('/api/inbox')->assertOk();
        $this->assertSame(0, $this->user->inboxItems()->where('type', 'onboarding_offer')->count());

        // Pengguna lama tanpa pemasukan bulanan: ditawari sekali.
        $this->user->forceFill(['created_at' => now()->subDays(3)])->save();
        $items = $this->getJson('/api/inbox')->assertOk()->json();
        $this->assertCount(1, collect($items)->where('type', 'onboarding_offer'));
        $this->getJson('/api/inbox/count')->assertJsonPath('count', 1);

        // Dibaca berkali-kali tetap satu entri.
        $this->getJson('/api/inbox')->assertOk();
        $this->assertSame(1, $this->user->inboxItems()->where('type', 'onboarding_offer')->count());

        // Ditutup → tidak pernah ditawarkan lagi.
        $entry = $this->user->inboxItems()->where('type', 'onboarding_offer')->firstOrFail();
        $this->postJson('/api/inbox/' . $entry->id . '/resolve', ['action' => 'dismiss'])->assertOk();
        $this->assertSame('dismissed', $entry->fresh()->status);
        $this->getJson('/api/inbox')->assertOk();
        $this->assertSame(1, $this->user->inboxItems()->where('type', 'onboarding_offer')->count());
        $this->assertSame('dismissed', $entry->fresh()->status);
    }

    public function test_tawaran_onboarding_tidak_untuk_yang_sudah_lengkap(): void
    {
        $this->user->forceFill(['created_at' => now()->subDays(10)])->save();

        // Pemasukan sudah terisi → tidak ditawari.
        UserPreference::forUser($this->user)->update(['monthly_income' => 3000000]);
        $this->getJson('/api/inbox')->assertOk();
        $this->assertSame(0, $this->user->inboxItems()->where('type', 'onboarding_offer')->count());

        // Sudah menuntaskan onboarding → tidak ditawari walau pemasukan kosong.
        UserPreference::forUser($this->user)->update(['monthly_income' => null, 'onboarded_at' => now()]);
        $this->getJson('/api/inbox')->assertOk();
        $this->assertSame(0, $this->user->inboxItems()->where('type', 'onboarding_offer')->count());
    }

    public function test_total_strip_mengikuti_filter_dan_aturan_kind(): void
    {
        $w = $this->wallet();
        $w2 = $this->user->wallets()->create(['name' => 'Bank', 'type' => 'bank', 'initial_balance' => 0]);
        $today = now()->toDateString();
        $mk = fn (array $attrs) => $this->user->transactions()->create(array_merge([
            'wallet_id' => $w->id, 'category_id' => $this->cat('expense')->id,
            'type' => 'expense', 'amount' => 1000, 'date' => $today, 'kind' => 'normal',
        ], $attrs));

        $mk(['type' => 'income', 'category_id' => $this->cat('income')->id, 'amount' => 500000, 'note' => 'gaji']);
        $mk(['amount' => 200000, 'note' => 'belanja']);
        // Pasangan transfer: menggerakkan saldo, tidak masuk total.
        $mk(['amount' => 100000, 'kind' => 'transfer', 'transfer_group' => 'g1', 'note' => 'pindah']);
        $mk(['type' => 'income', 'category_id' => $this->cat('income')->id, 'amount' => 100000,
            'kind' => 'transfer', 'transfer_group' => 'g1', 'wallet_id' => $w2->id, 'note' => 'pindah']);
        // Arus utang & penyesuaian juga tidak masuk total.
        $mk(['amount' => 50000, 'kind' => 'debt', 'note' => 'utang']);
        $mk(['amount' => 75000, 'kind' => 'adjustment', 'note' => 'sesuaikan']);
        // Baris di dompet lain untuk uji filter dompet.
        $mk(['amount' => 30000, 'wallet_id' => $w2->id, 'note' => 'bank saja']);

        $this->getJson('/api/transactions/totals')
            ->assertOk()
            ->assertJsonPath('count', 7)
            ->assertJsonPath('total_in', 500000)
            ->assertJsonPath('total_out', 230000);

        $this->getJson('/api/transactions/totals?wallet_id=' . $w2->id)
            ->assertOk()
            ->assertJsonPath('count', 2)
            ->assertJsonPath('total_in', 0)
            ->assertJsonPath('total_out', 30000);
    }

    public function test_ekspor_csv_mengikuti_filter_dompet(): void
    {
        $w = $this->wallet();
        $w2 = $this->user->wallets()->create(['name' => 'BankKu', 'type' => 'bank', 'initial_balance' => 0]);
        $today = now()->toDateString();
        $this->user->transactions()->create([
            'wallet_id' => $w->id, 'category_id' => $this->cat('expense')->id,
            'type' => 'expense', 'amount' => 11000, 'date' => $today, 'note' => 'di tunai',
        ]);
        $this->user->transactions()->create([
            'wallet_id' => $w2->id, 'category_id' => $this->cat('expense')->id,
            'type' => 'expense', 'amount' => 22000, 'date' => $today, 'note' => 'di bank',
        ]);

        $res = $this->get('/api/transactions/export?wallet_id=' . $w2->id);
        $res->assertOk();
        $csv = $res->streamedContent();
        $this->assertStringContainsString('di bank', $csv);
        $this->assertStringNotContainsString('di tunai', $csv);

        // Tanpa filter: perilaku lama per bulan tetap jalan.
        $res2 = $this->get('/api/transactions/export?month=' . now()->format('Y-m'));
        $res2->assertOk();
        $csv2 = $res2->streamedContent();
        $this->assertStringContainsString('di tunai', $csv2);
        $this->assertStringContainsString('di bank', $csv2);
    }
}
