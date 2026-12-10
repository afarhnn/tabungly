<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Penarikan tampilan menu baru (10 Des 2026, keputusan pemilik):
     * UI struktur baru dinilai pemilik masih berantakan, sedangkan
     * logika hasil rombak Cetak Biru sudah sesuai — maka tampilan
     * ditarik kembali ke struktur lama untuk semua pengguna TANPA
     * menyentuh logika apa pun (aturan kind, Perlu dicek server,
     * panel Catat tunggal, biaya admin, Bagi tagihan, ekspor ZIP,
     * security_events, Web Push, anggaran kategori tetap berjalan;
     * fitur Fase 4–5 memang dibangun untuk kedua struktur):
     *  - bawaan kolom `menu_baru` kembali NONAKTIF, jadi pendaftar
     *    baru dan pengguna yang baris preferensinya baru dibuat
     *    belakangan (UserPreference::forUser memakai bawaan basis
     *    data) kembali ke struktur lama — satu sumber kebenaran
     *    tetap di kolom ini, membalikkan migrasi 000013;
     *  - semua baris preferensi yang sudah ada dimatikan.
     * Struktur baru tetap ada di kode; perintah
     * `tabungly:menu-baru` tetap bisa menyalakannya lagi per akun
     * kapan pun.
     */
    public function up(): void
    {
        Schema::table('user_preferences', function (Blueprint $table) {
            $table->boolean('menu_baru')->default(false)->change();
        });

        DB::table('user_preferences')->update(['menu_baru' => false]);
    }

    public function down(): void
    {
        Schema::table('user_preferences', function (Blueprint $table) {
            $table->boolean('menu_baru')->default(true)->change();
        });
    }
};
