<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Peluncuran umum menu baru (9 Des 2026, perintah pemilik —
     * menggantikan gerbang masa coba 3 penguji dari Fase 3):
     *  - bawaan kolom `menu_baru` menjadi AKTIF, jadi pendaftar baru
     *    dan pengguna yang baris preferensinya baru dibuat belakangan
     *    (UserPreference::forUser memakai bawaan basis data) langsung
     *    memakai struktur baru — satu sumber kebenaran di kolom ini;
     *  - semua baris preferensi yang sudah ada dinyalakan.
     * Struktur lama tetap ada di kode; perintah
     * `tabungly:menu-baru --off` tetap bisa mematikan per akun
     * sebagai pengecualian.
     */
    public function up(): void
    {
        Schema::table('user_preferences', function (Blueprint $table) {
            $table->boolean('menu_baru')->default(true)->change();
        });

        DB::table('user_preferences')->update(['menu_baru' => true]);
    }

    public function down(): void
    {
        Schema::table('user_preferences', function (Blueprint $table) {
            $table->boolean('menu_baru')->default(false)->change();
        });
    }
};
