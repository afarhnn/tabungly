<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('user_keywords', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('category_id')->constrained()->cascadeOnDelete();
            $table->string('keyword');
            $table->enum('type', ['income', 'expense']);
            $table->timestamps();
            $table->unique(['user_id', 'keyword']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('user_keywords');
    }
};
