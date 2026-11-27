<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Stage 16: setoran target mencatat dompet asalnya (sesuai desain
     * "Dari Dompet" di modal setor). Hanya label asal — setoran tidak
     * mengubah saldo dompet.
     */
    public function up(): void
    {
        Schema::table('goal_deposits', function (Blueprint $table) {
            $table->foreignId('wallet_id')->nullable()->constrained()->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('goal_deposits', function (Blueprint $table) {
            $table->dropConstrainedForeignId('wallet_id');
        });
    }
};
