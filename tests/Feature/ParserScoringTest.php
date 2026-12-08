<?php

namespace Tests\Feature;

use App\Models\User;
use App\Models\UserKeyword;
use App\Models\Category;
use App\Services\TransactionParser;
use Database\Seeders\CategorySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Rumus skor parser (PRD FR-TX-05): dasar 0,5; kata kunci pengguna
 * +0,35 (revisi 9 Des 2026 — kamus pribadi didahulukan dan bobotnya
 * cukup untuk melewati ambang sendiri); kategori bawaan tunggal
 * +0,30 (ambigu +0,05); jatuh ke "Lainnya" −0,25; kata arah +0,10;
 * satuan nominal +0,05; hasil dibatasi 0,30–0,95. Simpan otomatis
 * hanya bila skor ≥ 0,8.
 */
class ParserScoringTest extends TestCase
{
    use RefreshDatabase;

    private User $user;
    private TransactionParser $parser;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(CategorySeeder::class);
        $this->user = User::factory()->create();
        $this->user->wallets()->create(['name' => 'Tunai', 'type' => 'tunai', 'initial_balance' => 0]);
        $this->parser = app(TransactionParser::class);
    }

    public function test_nominal_dan_kategori_bawaan_tunggal(): void
    {
        $draft = $this->parser->parse($this->user, 'nasi padang 25rb');

        $this->assertNotNull($draft);
        $this->assertSame(25000, $draft['amount']);
        $this->assertSame('expense', $draft['type']);
        $this->assertSame('Makan & Minum', $draft['category_name']);
        // 0,5 dasar + 0,30 bawaan tunggal + 0,05 satuan = 0,85 → simpan otomatis.
        $this->assertGreaterThanOrEqual(0.8, $draft['confidence']);
    }

    public function test_pemasukan_dengan_kata_arah(): void
    {
        $draft = $this->parser->parse($this->user, 'gajian 3jt');

        $this->assertNotNull($draft);
        $this->assertSame(3000000, $draft['amount']);
        $this->assertSame('income', $draft['type']);
        $this->assertSame('Gaji', $draft['category_name']);
        $this->assertGreaterThanOrEqual(0.9, $draft['confidence']);
    }

    public function test_tanpa_sinyal_kategori_jatuh_ke_lainnya_dan_jadi_draf(): void
    {
        $draft = $this->parser->parse($this->user, 'zxqw 10rb');

        $this->assertNotNull($draft);
        $this->assertSame('Lainnya', $draft['category_name']);
        // 0,5 − 0,25 + 0,05 = 0,30 → di bawah ambang, wajib konfirmasi.
        $this->assertSame(0.3, $draft['confidence']);
    }

    public function test_kata_kunci_pengguna_didahulukan(): void
    {
        $belanja = Category::whereNull('user_id')->where('name', 'Belanja')->where('type', 'expense')->firstOrFail();
        UserKeyword::create([
            'user_id' => $this->user->id,
            'keyword' => 'kopi',
            'category_id' => $belanja->id,
            'type' => 'expense',
        ]);

        $draft = $this->parser->parse($this->user, 'kopi 15rb');

        $this->assertSame('Belanja', $draft['category_name']);
        // 0,5 + 0,35 kata kunci pengguna + 0,05 satuan = 0,90.
        $this->assertSame(0.9, $draft['confidence']);
    }

    public function test_format_nominal(): void
    {
        $this->assertSame(1500000, $this->parser->parse($this->user, 'transfer 1,5jt')['amount']);
        $this->assertSame(45500, $this->parser->parse($this->user, 'pulsa 45.500')['amount']);
        $this->assertSame(50000, $this->parser->parse($this->user, 'parkir 50000')['amount']);
        $this->assertNull($this->parser->parse($this->user, 'tanpa angka sama sekali'));
    }
}
