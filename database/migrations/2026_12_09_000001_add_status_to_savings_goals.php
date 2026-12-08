<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Status target (FR-GOAL-04): aktif | selesai | dibatalkan.
     * Hanya target aktif yang setorannya dihitung sebagai dana
     * tersisih (dana_target). "Pakai dana" menutup target sebagai
     * selesai; "Batalkan target" sebagai dibatalkan — keduanya
     * melepaskan dana tersisih kembali ke saldo tersedia.
     */
    public function up(): void
    {
        Schema::table('savings_goals', function (Blueprint $table) {
            $table->string('status', 20)->default('aktif');
            $table->timestamp('selesai_pada')->nullable();
            $table->unsignedBigInteger('used_transaction_id')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('savings_goals', function (Blueprint $table) {
            $table->dropColumn(['status', 'selesai_pada', 'used_transaction_id']);
        });
    }
};
