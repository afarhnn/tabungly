<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Fase 1 Cetak Biru Rombak (K6): satu kolom `kind` menjadi
     * satu-satunya penentu apakah sebuah transaksi dihitung sebagai
     * pemasukan/pengeluaran. Sebelumnya aturan itu tersebar di tiga
     * penanda (transfer_group, debt_id, boolean adjustment).
     *
     * Backfill mengikuti prioritas: adjustment > transfer > debt.
     * Ketiganya saling lepas pada data nyata, jadi urutan ini hanya
     * pengaman. Baris terhapus-lunak ikut terisi (query builder tabel
     * tidak mengenal SoftDeletes). Kolom tautan transfer_group,
     * debt_id, dan client_ref tetap ada — hanya bukan lagi aturan
     * hitung.
     */
    public function up(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->string('kind', 20)->default('normal')->after('client_ref');
            $table->index(['user_id', 'kind']);
        });

        DB::table('transactions')->where('adjustment', true)
            ->update(['kind' => 'adjustment']);
        DB::table('transactions')->whereNotNull('transfer_group')->where('kind', 'normal')
            ->update(['kind' => 'transfer']);
        DB::table('transactions')->whereNotNull('debt_id')->where('kind', 'normal')
            ->update(['kind' => 'debt']);
    }

    public function down(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->dropIndex(['user_id', 'kind']);
            $table->dropColumn('kind');
        });
    }
};
