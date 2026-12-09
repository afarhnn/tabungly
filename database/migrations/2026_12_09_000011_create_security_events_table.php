<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Jejak keamanan akun (NFR-09): masuk berhasil/gagal, perubahan kata
 * sandi & email, 2FA, passkey, pemulihan 2FA, hapus akun. Dipakai
 * untuk email pemberitahuan keamanan dan audit pemilik. Baris berumur
 * lebih dari 90 hari dibersihkan perintah terjadwal harian.
 * user_id sengaja TANPA foreign key: jejak harus tetap ada sesudah
 * akunnya dihapus (peristiwa hapus akun itu sendiri tercatat).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('security_events', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('user_id')->nullable()->index();
            $table->string('email')->nullable();
            $table->string('type', 48)->index();
            $table->string('ip', 45)->nullable();
            $table->string('user_agent')->nullable();
            $table->timestamp('created_at')->nullable()->index();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('security_events');
    }
};
