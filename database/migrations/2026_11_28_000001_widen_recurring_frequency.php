<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Lebarkan CHECK frekuensi pola berulang: tambah 'daily' dan 'yearly' (QA-18).
     * SQLite tidak bisa mengubah CHECK, jadi tabel dibuat ulang dengan skema sama.
     */
    public function up(): void
    {
        $this->rebuild(['daily', 'weekly', 'monthly', 'yearly']);
    }

    public function down(): void
    {
        $this->rebuild(['weekly', 'monthly']);
    }

    private function rebuild(array $frequencies): void
    {
        $list = implode(', ', array_map(fn ($f) => "'{$f}'", $frequencies));

        Schema::disableForeignKeyConstraints();
        DB::statement("CREATE TABLE recurring_transactions_new (
            id integer primary key autoincrement not null,
            user_id integer not null,
            wallet_id integer not null,
            category_id integer,
            type varchar check (type in ('income', 'expense')) not null default 'expense',
            amount integer not null,
            note varchar,
            frequency varchar check (frequency in ({$list})) not null default 'monthly',
            day_of_month integer,
            next_run date not null,
            remind_days_before integer not null default '3',
            is_active tinyint(1) not null default '1',
            created_at datetime,
            updated_at datetime,
            foreign key(user_id) references users(id) on delete cascade,
            foreign key(wallet_id) references wallets(id) on delete cascade,
            foreign key(category_id) references categories(id) on delete set null
        )");
        DB::statement('INSERT INTO recurring_transactions_new SELECT * FROM recurring_transactions');
        DB::statement('DROP TABLE recurring_transactions');
        DB::statement('ALTER TABLE recurring_transactions_new RENAME TO recurring_transactions');
        Schema::enableForeignKeyConstraints();
    }
};
