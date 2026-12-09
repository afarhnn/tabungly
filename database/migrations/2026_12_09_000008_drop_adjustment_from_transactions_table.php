<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Fase 1 Cetak Biru Rombak (K6), lanjutan 000007: setelah semua
     * kode membaca kolom `kind`, boolean `adjustment` (v108) tidak
     * lagi dipakai dan dihapus agar tidak ada dua penanda untuk hal
     * yang sama.
     */
    public function up(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->dropColumn('adjustment');
        });
    }

    public function down(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->boolean('adjustment')->default(false)->after('debt_id');
        });
    }
};
