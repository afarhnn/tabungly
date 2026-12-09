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
 * Mode Berulang (FR-REC-04): pola 'confirm' yang jatuh tempo TIDAK
 * membuat transaksi — hanya entri "Perlu dicek". Sejak Fase 2
 * (FR-NAV-02) entri itu tinggal di inbox_items (bukan lagi
 * recurring_pendings v107); transaksi baru lahir saat pengguna
 * menekan "Sudah bayar" lewat POST /inbox/{id}/resolve.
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
        $inbox = $this->user->inboxItems()->where('type', 'recurring_due')->get();
        $this->assertCount(1, $inbox);
        $this->assertSame(50000, (int) $inbox[0]->payload['amount']);
        $this->assertSame(now()->toDateString(), $inbox[0]->due_on->toDateString());
        // Tabel warisan v107 tidak lagi ditulis mesin.
        $this->assertSame(0, $this->user->recurringPendings()->count());
        // Jadwal berikutnya tetap terjadwal.
        $this->assertTrue($item->fresh()->next_run->startOfDay()->gt(now()->startOfDay()));

        // Mesin jalan lagi: tidak ada duplikat entri.
        Artisan::call('recurring:run');
        $this->assertSame(1, $this->user->inboxItems()->where('type', 'recurring_due')->count());
    }

    public function test_konfirmasi_membuat_transaksi_bertanggal_jatuh_tempo(): void
    {
        $this->makePattern('confirm');
        Artisan::call('recurring:run');
        $entry = $this->user->inboxItems()->where('type', 'recurring_due')->firstOrFail();

        $this->postJson('/api/inbox/' . $entry->id . '/resolve', [
            'action' => 'confirm',
            'overrides' => ['amount' => 55000],
        ])->assertCreated();

        $tx = $this->user->transactions()->firstOrFail();
        $this->assertSame(55000, $tx->amount);
        $this->assertSame(now()->toDateString(), $tx->date->toDateString());
        $this->assertSame('done', $entry->fresh()->status);

        // Daftar Perlu dicek kosong lagi.
        $this->getJson('/api/inbox')->assertOk()->assertJsonCount(0);
        $this->getJson('/api/inbox/count')->assertOk()->assertJsonPath('count', 0);
    }

    public function test_lewati_tanpa_transaksi(): void
    {
        $this->makePattern('confirm');
        Artisan::call('recurring:run');
        $entry = $this->user->inboxItems()->where('type', 'recurring_due')->firstOrFail();

        $this->postJson('/api/inbox/' . $entry->id . '/resolve', ['action' => 'skip'])->assertOk();

        $this->assertSame('dismissed', $entry->fresh()->status);
        $this->assertSame(0, $this->user->transactions()->count());
    }

    public function test_nanti_menyembunyikan_sampai_besok(): void
    {
        $this->makePattern('confirm');
        Artisan::call('recurring:run');
        $entry = $this->user->inboxItems()->where('type', 'recurring_due')->firstOrFail();

        $this->postJson('/api/inbox/' . $entry->id . '/resolve', ['action' => 'snooze'])->assertOk();

        // Masih open di server, tetapi tidak tampil di daftar hari ini.
        $this->assertSame('open', $entry->fresh()->status);
        $this->getJson('/api/inbox')->assertOk()->assertJsonCount(0);
        $this->getJson('/api/inbox/count')->assertOk()->assertJsonPath('count', 0);
    }

    public function test_mode_auto_membuat_transaksi_dan_kabar(): void
    {
        $this->makePattern('auto');

        Artisan::call('recurring:run');

        $this->assertSame(1, $this->user->transactions()->count());
        $this->assertSame(0, $this->user->recurringPendings()->count());
        // Kabar otomatis tercatat, tetapi tidak dihitung lencana.
        $this->assertSame(1, $this->user->inboxItems()->where('type', 'auto_logged')->count());
        $this->getJson('/api/inbox/count')->assertOk()->assertJsonPath('count', 0);
        // Sekali daftar dibuka, kabar hilang (sudah dilihat).
        $this->getJson('/api/inbox')->assertOk()->assertJsonCount(1);
        $this->assertSame('dismissed', $this->user->inboxItems()->where('type', 'auto_logged')->firstOrFail()->status);
        $this->getJson('/api/inbox')->assertOk()->assertJsonCount(0);
    }
}
