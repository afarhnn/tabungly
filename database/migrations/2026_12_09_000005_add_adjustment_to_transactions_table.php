<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Penanda transaksi penyesuaian saldo (FR-WALLET-05, v108):
     * transaksi "Penyesuaian saldo" menggerakkan saldo dompet tetapi
     * dikecualikan dari agregat pemasukan/pengeluaran (Summary,
     * Laporan, AI), sama seperti transfer & arus utang.
     */
    public function up(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->boolean('adjustment')->default(false)->after('debt_id');
        });
    }

    public function down(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->dropColumn('adjustment');
        });
    }
};
