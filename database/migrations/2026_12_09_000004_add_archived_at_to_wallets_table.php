<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Arsip dompet (FR-WALLET-06, v108): dompet yang sudah punya
     * transaksi tidak bisa dihapus, tetapi bisa diarsipkan — hilang
     * dari daftar utama & pemilih, saldonya keluar dari total,
     * riwayat transaksinya tetap utuh.
     */
    public function up(): void
    {
        Schema::table('wallets', function (Blueprint $table) {
            $table->timestamp('archived_at')->nullable()->after('initial_balance');
        });
    }

    public function down(): void
    {
        Schema::table('wallets', function (Blueprint $table) {
            $table->dropColumn('archived_at');
        });
    }
};
