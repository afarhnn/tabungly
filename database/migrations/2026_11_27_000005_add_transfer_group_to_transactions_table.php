<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            // Pasangan transaksi pindah saldo berbagi satu UUID di kolom ini.
            // Pindah saldo tetap menggerakkan saldo dompet, tetapi TIDAK dihitung
            // sebagai pemasukan/pengeluaran pada ringkasan & laporan.
            $table->string('transfer_group')->nullable()->index();
        });
    }

    public function down(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->dropColumn('transfer_group');
        });
    }
};
