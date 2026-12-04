<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Penghapusan lunak untuk fitur "Urungkan": baris yang dihapus
     * hanya ditandai deleted_at dan bisa dipulihkan lewat API restore.
     * Semua query biasa otomatis menyembunyikan baris bertanda.
     */
    private array $tables = [
        'transactions', 'wallets', 'savings_goals',
        'recurring_transactions', 'goal_deposits',
    ];

    public function up(): void
    {
        foreach ($this->tables as $name) {
            Schema::table($name, function (Blueprint $table) {
                $table->softDeletes();
            });
        }
    }

    public function down(): void
    {
        foreach ($this->tables as $name) {
            Schema::table($name, function (Blueprint $table) {
                $table->dropSoftDeletes();
            });
        }
    }
};
