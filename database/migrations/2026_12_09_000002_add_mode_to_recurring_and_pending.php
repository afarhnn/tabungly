<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Mode Berulang (FR-REC-04): 'auto' mencatat transaksi sendiri
     * saat jatuh tempo (perilaku lama — semua pola lama bermigrasi
     * ke sini); 'confirm' hanya membuat catatan "perlu dicek" di
     * recurring_pendings dan menunggu keputusan pengguna.
     */
    public function up(): void
    {
        Schema::table('recurring_transactions', function (Blueprint $table) {
            $table->string('mode', 10)->default('auto');
        });

        Schema::create('recurring_pendings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('recurring_transaction_id')->constrained()->cascadeOnDelete();
            $table->date('due_date');
            $table->string('type', 10);
            $table->unsignedBigInteger('amount');
            $table->string('note')->nullable();
            $table->unsignedBigInteger('category_id')->nullable();
            $table->unsignedBigInteger('wallet_id')->nullable();
            $table->string('status', 10)->default('pending'); // pending | done | skipped
            $table->unsignedBigInteger('transaction_id')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('recurring_pendings');
        Schema::table('recurring_transactions', function (Blueprint $table) {
            $table->dropColumn('mode');
        });
    }
};
