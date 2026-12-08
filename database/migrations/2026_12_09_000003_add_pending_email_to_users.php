<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Ganti email aman (FR-PROF-10): alamat baru disimpan dulu di
     * pending_email dan BARU menjadi email akun setelah tautan
     * verifikasi yang dikirim ke alamat baru diklik. Email lama
     * tetap berlaku penuh selama proses ini berjalan.
     */
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('pending_email')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('pending_email');
        });
    }
};
