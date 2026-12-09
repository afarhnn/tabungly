<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\SecurityEvent;
use App\Models\Transaction;
use App\Models\User;
use App\Models\Wallet;
use App\Notifications\SecurityAlertId;
use App\Notifications\TwoFactorRecoveryRequestedId;
use App\Services\Totp;
use Database\Seeders\CategorySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;
use ZipArchive;

/**
 * Fase 4 Cetak Biru (v112): biaya admin transfer (FR-TX-11), bagi
 * tagihan jadi piutang (FR-DEBT-09), ekspor semua data ZIP
 * (FR-EXP-01), pemulihan 2FA manual (FR-AUTH-16), dan jejak
 * keamanan + email keamanan (NFR-09).
 */
class Fase4Test extends TestCase
{
    use RefreshDatabase;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(CategorySeeder::class);
        $this->user = User::factory()->create(['password' => 'sandi-benar-1']);
        Sanctum::actingAs($this->user);
    }

    /* ---------- A. Biaya admin transfer (FR-TX-11) ---------- */

    public function test_transfer_dengan_biaya_admin(): void
    {
        $a = $this->user->wallets()->create(['name' => 'A', 'type' => 'tunai', 'initial_balance' => 1500000]);
        $b = $this->user->wallets()->create(['name' => 'B', 'type' => 'bank', 'initial_balance' => 0]);

        $res = $this->postJson('/api/transfers', [
            'from_wallet_id' => $a->id,
            'to_wallet_id' => $b->id,
            'amount' => 1000000,
            'fee' => 2500,
        ])->assertCreated();

        $this->assertSame(497500, $a->fresh()->balance);
        $this->assertSame(1000000, $b->fresh()->balance);

        $fee = $res->json('fee_transaction');
        $this->assertNotNull($fee);
        $feeTx = Transaction::find($fee['id']);
        $this->assertSame('fee', $feeTx->kind);
        $this->assertSame('expense', $feeTx->type);
        $this->assertSame(2500, (int) $feeTx->amount);
        $this->assertSame('Biaya admin', $feeTx->category->name);
        $this->assertNull($feeTx->transfer_group);
        $this->assertTrue($feeTx->isCounted());

        // Biaya TERHITUNG sebagai pengeluaran pada ringkasan bulan ini.
        $sum = $this->getJson('/api/summary?month=' . now()->format('Y-m'))->assertOk();
        $this->assertSame(2500, (int) $sum->json('total_keluar'));
    }

    public function test_transfer_tanpa_biaya_seperti_lama(): void
    {
        $a = $this->user->wallets()->create(['name' => 'A', 'type' => 'tunai', 'initial_balance' => 100000]);
        $b = $this->user->wallets()->create(['name' => 'B', 'type' => 'bank', 'initial_balance' => 0]);

        $res = $this->postJson('/api/transfers', [
            'from_wallet_id' => $a->id,
            'to_wallet_id' => $b->id,
            'amount' => 40000,
        ])->assertCreated();

        $this->assertNull($res->json('fee_transaction'));
        $this->assertSame(2, $this->user->transactions()->count());
        $this->assertSame(0, $this->user->transactions()->where('kind', 'fee')->count());
    }

    public function test_hapus_pasangan_transfer_tidak_menghapus_biaya(): void
    {
        $a = $this->user->wallets()->create(['name' => 'A', 'type' => 'tunai', 'initial_balance' => 500000]);
        $b = $this->user->wallets()->create(['name' => 'B', 'type' => 'bank', 'initial_balance' => 0]);

        $res = $this->postJson('/api/transfers', [
            'from_wallet_id' => $a->id,
            'to_wallet_id' => $b->id,
            'amount' => 100000,
            'fee' => 2500,
        ])->assertCreated();
        $pairId = $res->json('transactions.0.id');
        $feeId = $res->json('fee_transaction.id');

        $this->deleteJson('/api/transactions/' . $pairId)->assertOk();

        $this->assertSoftDeleted('transactions', ['id' => $pairId]);
        $this->assertNotNull(Transaction::find($feeId), 'Biaya admin tidak boleh ikut terhapus bersama pasangan transfer.');
        // Saldo asal: 500.000 − 2.500 biaya (pokok 100.000 kembali
        // karena pasangan transfer dihapus).
        $this->assertSame(497500, $a->fresh()->balance);

        // Biaya adalah ongkos nyata: dapat dihapus sendiri.
        $this->deleteJson('/api/transactions/' . $feeId)->assertOk();
        $this->assertSoftDeleted('transactions', ['id' => $feeId]);
    }

    /* ---------- B. Bagi tagihan jadi piutang (FR-DEBT-09) ---------- */

    public function test_split_sama_rata_tiga_orang(): void
    {
        $res = $this->postJson('/api/debts/split', [
            'items' => [
                ['person_name' => 'Budi', 'amount' => 100000],
                ['person_name' => 'Citra', 'amount' => 100000],
                ['person_name' => 'Dinda', 'amount' => 100000],
            ],
            'note' => 'Makan malam',
        ])->assertCreated();

        $this->assertCount(3, $res->json());
        $debts = $this->user->debts()->orderBy('person_name')->get();
        $this->assertSame(['Budi', 'Citra', 'Dinda'], $debts->pluck('person_name')->all());
        foreach ($debts as $d) {
            $this->assertSame('piutang', $d->direction);
            $this->assertSame(100000, (int) $d->amount);
        }
    }

    public function test_split_nominal_manual_tersimpan_persis(): void
    {
        $this->postJson('/api/debts/split', [
            'items' => [
                ['person_name' => 'Budi', 'amount' => 50000],
                ['person_name' => 'Citra', 'amount' => 75000],
            ],
        ])->assertCreated();

        $this->assertSame(50000, (int) $this->user->debts()->where('person_name', 'Budi')->value('amount'));
        $this->assertSame(75000, (int) $this->user->debts()->where('person_name', 'Citra')->value('amount'));
    }

    public function test_split_dengan_dompet_menggerakkan_saldo(): void
    {
        $w = $this->user->wallets()->create(['name' => 'Tunai', 'type' => 'tunai', 'initial_balance' => 500000]);

        $this->postJson('/api/debts/split', [
            'items' => [
                ['person_name' => 'Budi', 'amount' => 100000],
                ['person_name' => 'Citra', 'amount' => 100000],
            ],
            'wallet_id' => $w->id,
        ])->assertCreated();

        $this->assertSame(300000, $w->fresh()->balance);
        $this->assertSame(2, $this->user->transactions()->where('kind', 'debt')->count());
    }

    public function test_split_tidak_menyentuh_pengguna_lain(): void
    {
        $other = User::factory()->create();

        $this->postJson('/api/debts/split', [
            'items' => [['person_name' => 'Budi', 'amount' => 100000]],
        ])->assertCreated();

        $this->assertSame(0, $other->debts()->count());
    }

    /* ---------- C. Ekspor semua data ZIP (FR-EXP-01) ---------- */

    public function test_export_all_zip_lengkap_dan_hanya_data_sendiri(): void
    {
        $wallet = $this->user->wallets()->create(['name' => 'Tunai', 'type' => 'tunai', 'initial_balance' => 1000]);
        $cat = Category::whereNull('user_id')->where('type', 'expense')->firstOrFail();
        $this->user->transactions()->create([
            'wallet_id' => $wallet->id, 'category_id' => $cat->id,
            'type' => 'expense', 'amount' => 5000, 'date' => now()->toDateString(),
            'note' => 'kopi pagi sendiri',
        ]);
        $this->user->debts()->create(['direction' => 'piutang', 'person_name' => 'Budi', 'amount' => 50000]);
        $goal = $this->user->savingsGoals()->create(['name' => 'Laptop', 'target_amount' => 1000000, 'status' => 'aktif']);
        $goal->deposits()->create(['amount' => 100000, 'date' => now()->toDateString()]);

        $other = User::factory()->create();
        $ow = $other->wallets()->create(['name' => 'Dompet Lain', 'type' => 'tunai', 'initial_balance' => 0]);
        $other->transactions()->create([
            'wallet_id' => $ow->id, 'category_id' => $cat->id,
            'type' => 'expense', 'amount' => 9999, 'date' => now()->toDateString(),
            'note' => 'MARKER-ORANG-LAIN',
        ]);

        $response = $this->get('/api/export/all');
        $response->assertOk();
        $path = $response->baseResponse->getFile()->getPathname();

        $zip = new ZipArchive();
        $this->assertTrue($zip->open($path) === true);
        $names = [];
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $names[] = $zip->getNameIndex($i);
        }
        foreach (['profil.csv', 'dompet.csv', 'kategori.csv', 'transaksi.csv', 'target.csv', 'setoran_target.csv', 'utang.csv', 'pembayaran_utang.csv', 'berulang.csv'] as $expected) {
            $this->assertContains($expected, $names);
        }
        $txCsv = $zip->getFromName('transaksi.csv');
        $this->assertStringContainsString('kopi pagi sendiri', $txCsv);
        $this->assertStringNotContainsString('MARKER-ORANG-LAIN', $txCsv);
        $utangCsv = $zip->getFromName('utang.csv');
        $this->assertStringContainsString('Budi', $utangCsv);
        $zip->close();
    }

    /* ---------- D+E. Jejak keamanan, email keamanan, pemulihan 2FA ---------- */

    public function test_ganti_sandi_mencatat_event_dan_mengirim_email(): void
    {
        Notification::fake();

        $this->putJson('/api/profile/password', [
            'current_password' => 'sandi-benar-1',
            'password' => 'sandi-baru-99',
            'password_confirmation' => 'sandi-baru-99',
        ])->assertOk();

        $this->assertTrue(SecurityEvent::where('user_id', $this->user->id)->where('type', 'password_changed')->exists());
        Notification::assertSentTo($this->user, SecurityAlertId::class);
    }

    public function test_login_gagal_tercatat(): void
    {
        // Kembalikan guard bawaan: Sanctum::actingAs di setUp membuat
        // Auth::attempt memakai RequestGuard yang tidak punya attempt().
        auth()->shouldUse('web');

        $this->postJson('/api/login', [
            'email' => $this->user->email,
            'password' => 'sandi-salah-total',
        ])->assertStatus(401);

        $event = SecurityEvent::where('type', 'login_failed')->first();
        $this->assertNotNull($event);
        $this->assertSame($this->user->id, $event->user_id);
    }

    public function test_2fa_nyala_mati_tercatat_dan_beremail(): void
    {
        Notification::fake();

        $setup = $this->postJson('/api/two-factor/setup')->assertOk();
        $code = Totp::codeAt($setup->json('secret'), time());
        $this->postJson('/api/two-factor/confirm', ['code' => $code])->assertOk();
        $this->assertTrue(SecurityEvent::where('user_id', $this->user->id)->where('type', 'two_factor_enabled')->exists());

        $this->postJson('/api/two-factor/disable', ['password' => 'sandi-benar-1'])->assertOk();
        $this->assertTrue(SecurityEvent::where('user_id', $this->user->id)->where('type', 'two_factor_disabled')->exists());
        Notification::assertSentTo($this->user, SecurityAlertId::class);
    }

    public function test_minta_pemulihan_2fa_dan_reset_oleh_pemilik(): void
    {
        Notification::fake();
        config(['mail.owner' => 'pemilik@contoh.id']);
        $this->user->forceFill([
            'two_factor_secret' => Totp::generateSecret(),
            'two_factor_confirmed_at' => now(),
        ])->save();

        $this->postJson('/api/two-factor/recovery-request', [])
            ->assertOk()
            ->assertJsonPath('message', fn ($m) => str_contains($m, 'pemilik Tabungly'));

        $this->assertTrue(SecurityEvent::where('user_id', $this->user->id)->where('type', 'two_factor_recovery_requested')->exists());
        Notification::assertSentOnDemand(TwoFactorRecoveryRequestedId::class);

        $this->artisan('tabungly:reset-2fa', ['email' => $this->user->email])->assertSuccessful();
        $fresh = $this->user->fresh();
        $this->assertNull($fresh->two_factor_secret);
        $this->assertNull($fresh->two_factor_confirmed_at);
        $this->assertTrue(SecurityEvent::where('user_id', $this->user->id)->where('type', 'two_factor_reset_by_owner')->exists());
    }

    public function test_minta_pemulihan_tanpa_2fa_ditolak(): void
    {
        $this->postJson('/api/two-factor/recovery-request', [])->assertStatus(422);
    }

    public function test_purge_event_lebih_dari_90_hari(): void
    {
        $lama = SecurityEvent::create(['user_id' => $this->user->id, 'type' => 'login_success']);
        $lama->forceFill(['created_at' => now()->subDays(91)])->save();
        SecurityEvent::create(['user_id' => $this->user->id, 'type' => 'login_success']);

        $this->artisan('security:purge-events')->assertSuccessful();

        $this->assertSame(1, SecurityEvent::count());
        $this->assertDatabaseMissing('security_events', ['id' => $lama->id]);
    }
}
