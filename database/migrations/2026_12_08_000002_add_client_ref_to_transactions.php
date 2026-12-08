<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Kunci idempotensi sisi klien: setiap niat mencatat membawa
     * client_ref unik. Bila pengiriman terputus lalu dikirim ulang
     * (atau tombol tertekan dua kali), server mengembalikan transaksi
     * yang sudah ada alih-alih membuat ganda.
     */
    public function up(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->string('client_ref', 64)->nullable();
            $table->unique(['user_id', 'client_ref']);
        });
    }

    public function down(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->dropUnique(['user_id', 'client_ref']);
            $table->dropColumn('client_ref');
        });
    }
};
