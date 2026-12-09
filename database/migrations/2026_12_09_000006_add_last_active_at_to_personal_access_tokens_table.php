<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Token sliding (FR-AUTH-14, v108): token tidak lagi mati mutlak
     * 90 hari sejak dibuat, melainkan gugur bila TIDAK dipakai 90
     * hari. Kolom last_active_at dirawat oleh middleware
     * EnsureTokenActive (terpisah dari last_used_at Sanctum supaya
     * pemeriksaannya tidak berlomba dengan penjaga Sanctum).
     * Baris lama diisi dari aktivitas terakhir yang diketahui supaya
     * tidak ada pengguna yang terlempar saat fitur ini menyala.
     */
    public function up(): void
    {
        Schema::table('personal_access_tokens', function (Blueprint $table) {
            $table->timestamp('last_active_at')->nullable()->after('last_used_at');
        });

        DB::table('personal_access_tokens')->update([
            'last_active_at' => DB::raw('COALESCE(last_used_at, created_at)'),
        ]);
    }

    public function down(): void
    {
        Schema::table('personal_access_tokens', function (Blueprint $table) {
            $table->dropColumn('last_active_at');
        });
    }
};
