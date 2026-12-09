<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Fase 3 Cetak Biru Rombak (K2): struktur menu baru hidup di balik
     * penanda per pengguna `menu_baru` — aktif hanya untuk akun
     * pemilik & akun uji sampai pemilik memerintahkan peluncuran umum.
     * `onboarding_step` melacak kemajuan onboarding 2 langkah
     * (FR-PROF-08): 0 = belum mulai, 1 = saldo awal selesai,
     * 2 = selesai (atau dilewati tuntas).
     */
    public function up(): void
    {
        Schema::table('user_preferences', function (Blueprint $table) {
            $table->boolean('menu_baru')->default(false)->after('notif_seen');
            $table->unsignedTinyInteger('onboarding_step')->default(0)->after('menu_baru');
        });
    }

    public function down(): void
    {
        Schema::table('user_preferences', function (Blueprint $table) {
            $table->dropColumn(['menu_baru', 'onboarding_step']);
        });
    }
};
