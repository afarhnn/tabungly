<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Perlu dicek di server (FR-NAV-02, Fase 2 Cetak Biru): satu tabel
     * kotak masuk untuk semua hal yang menunggu keputusan pengguna —
     * draf offline ragu, tagihan Berulang "Tanya dulu", utang jatuh
     * tempo, target tercapai, dan kabar pencatatan otomatis. HP dan web
     * membaca daftar yang sama.
     *
     * Baris recurring_pendings (v107) yang masih terbuka dilipat ke
     * sini sebagai type=recurring_due; tabel lamanya dibiarkan diam
     * sebagai warisan (tidak dipakai lagi).
     */
    public function up(): void
    {
        Schema::create('inbox_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('type', 24); // offline_draft | recurring_due | debt_due | goal_reached | auto_logged
            $table->string('ref_type', 32)->nullable();
            $table->unsignedBigInteger('ref_id')->nullable();
            $table->json('payload')->nullable();
            $table->string('status', 12)->default('open'); // open | done | dismissed
            $table->date('due_on')->nullable();
            $table->string('client_ref', 64)->nullable();
            $table->timestamps();

            $table->unique(['user_id', 'client_ref']);
            $table->index(['user_id', 'status', 'type']);
        });

        // Lipat pending Berulang v107 yang masih menunggu keputusan.
        if (Schema::hasTable('recurring_pendings')) {
            $rows = DB::table('recurring_pendings')->where('status', 'pending')->get();
            foreach ($rows as $p) {
                DB::table('inbox_items')->insert([
                    'user_id' => $p->user_id,
                    'type' => 'recurring_due',
                    'ref_type' => 'recurring_pending',
                    'ref_id' => $p->id,
                    'payload' => json_encode([
                        'recurring_id' => $p->recurring_transaction_id,
                        'type' => $p->type,
                        'amount' => (int) $p->amount,
                        'note' => $p->note,
                        'category_id' => $p->category_id,
                        'wallet_id' => $p->wallet_id,
                        'due_date' => $p->due_date,
                    ]),
                    'status' => 'open',
                    'due_on' => $p->due_date,
                    'created_at' => $p->created_at,
                    'updated_at' => $p->updated_at,
                ]);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('inbox_items');
    }
};
