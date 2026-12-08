<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Model transfer untuk utang & piutang (revisi analisis pemilik,
     * 8 Des 2026): pokok pinjaman dan pembayaran menggerakkan saldo
     * dompet, tetapi TIDAK dihitung sebagai pemasukan/pengeluaran
     * pada laporan. Penanda hubungan itu adalah transactions.debt_id —
     * agregat laporan mengecualikan baris yang debt_id-nya terisi,
     * persis seperti transfer_group untuk pindah saldo.
     *
     * debts.wallet_id + debts.transaction_id menyimpan dompet dan
     * transaksi pokok yang dibuat saat catatan utang dibuat dengan
     * pilihan dompet.
     */
    public function up(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->unsignedBigInteger('debt_id')->nullable()->index();
        });

        Schema::table('debts', function (Blueprint $table) {
            $table->unsignedBigInteger('wallet_id')->nullable();
            $table->unsignedBigInteger('transaction_id')->nullable();
        });

        // Migrasi data lama: transaksi pembayaran yang dibuat sebelum
        // revisi ini (tertaut lewat debt_payments.transaction_id) diberi
        // penanda debt_id agar tidak lagi terbaca sebagai pemasukan/
        // pengeluaran pada laporan. Saldo dompet tidak berubah — baris
        // transaksinya sudah ada dan tetap dihitung pada saldo.
        $links = DB::table('debt_payments')
            ->whereNotNull('transaction_id')
            ->get(['debt_id', 'transaction_id']);
        foreach ($links as $link) {
            DB::table('transactions')
                ->where('id', $link->transaction_id)
                ->update(['debt_id' => $link->debt_id]);
        }
    }

    public function down(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->dropColumn('debt_id');
        });

        Schema::table('debts', function (Blueprint $table) {
            $table->dropColumn(['wallet_id', 'transaction_id']);
        });
    }
};
