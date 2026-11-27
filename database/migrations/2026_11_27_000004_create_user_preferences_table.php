<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('user_preferences', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            // Tanggal mulai siklus bulanan (1–28), mengikuti tanggal gajian pengguna.
            $table->unsignedTinyInteger('cycle_day')->default(1);
            // Pengaturan AI
            $table->boolean('ai_enabled')->default(true);
            $table->string('ai_frequency')->default('mingguan');
            // Pengingat di dalam aplikasi
            $table->boolean('notify_bills')->default(true);
            $table->boolean('notify_reports')->default(true);
            $table->boolean('notify_goals')->default(true);
            $table->boolean('notify_ai')->default(true);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('user_preferences');
    }
};
