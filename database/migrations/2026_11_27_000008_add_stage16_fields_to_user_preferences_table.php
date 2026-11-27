<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Stage 16 (PRD Alur): uang bulanan untuk "sisa aman per hari",
     * pengingat catat harian + jam tenang, cakupan data untuk AI,
     * tema & format angka, dan penanda onboarding selesai.
     */
    public function up(): void
    {
        Schema::table('user_preferences', function (Blueprint $table) {
            $table->unsignedBigInteger('monthly_income')->nullable();
            $table->string('reminder_time', 5)->nullable();
            $table->string('quiet_start', 5)->nullable();
            $table->string('quiet_end', 5)->nullable();
            $table->boolean('notify_reminder')->default(true);
            $table->json('ai_scope_categories')->nullable();
            $table->json('ai_scope_wallets')->nullable();
            $table->string('theme', 10)->default('terang');
            $table->string('number_format', 10)->default('penuh');
            $table->timestamp('onboarded_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('user_preferences', function (Blueprint $table) {
            $table->dropColumn([
                'monthly_income', 'reminder_time', 'quiet_start', 'quiet_end',
                'notify_reminder', 'ai_scope_categories', 'ai_scope_wallets',
                'theme', 'number_format', 'onboarded_at',
            ]);
        });
    }
};
