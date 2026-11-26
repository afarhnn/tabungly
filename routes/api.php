<?php

use App\Http\Controllers\Api\AiController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CategoryController;
use App\Http\Controllers\Api\ParserController;
use App\Http\Controllers\Api\ProfileController;
use App\Http\Controllers\Api\SummaryController;
use App\Http\Controllers\Api\TransactionController;
use App\Http\Controllers\Api\WalletController;
use Illuminate\Support\Facades\Route;

// Publik
Route::post('/register', [AuthController::class, 'register']);
Route::post('/login', [AuthController::class, 'login']);
Route::post('/forgot-password', [AuthController::class, 'forgotPassword']);
Route::post('/reset-password', [AuthController::class, 'resetPassword']);

// Perlu login (token Sanctum)
Route::middleware('auth:sanctum')->group(function () {
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/me', [AuthController::class, 'me']);

    // Profil: ubah nama/email, kata sandi, foto, dan hapus akun.
    Route::put('/profile', [ProfileController::class, 'update']);
    Route::put('/profile/password', [ProfileController::class, 'updatePassword']);
    Route::post('/profile/avatar', [ProfileController::class, 'updateAvatar']);
    Route::delete('/profile/avatar', [ProfileController::class, 'deleteAvatar']);
    Route::delete('/profile', [ProfileController::class, 'destroy']);

    Route::apiResource('wallets', WalletController::class);
    Route::apiResource('categories', CategoryController::class)->except(['show']);

    // Catat cepat teks bebas — harus sebelum /transactions/{id}
    Route::post('/transactions/parse', [ParserController::class, 'parse']);
    Route::post('/transactions/quick', [ParserController::class, 'quick']);
    Route::get('/transactions/export', [TransactionController::class, 'export']);
    Route::apiResource('transactions', TransactionController::class);

    Route::get('/summary', [SummaryController::class, 'show']);
    Route::get('/summary/compare', [SummaryController::class, 'compare']);
    Route::post('/ai/analyze', [AiController::class, 'analyze']);
    Route::get('/ai/insights', [AiController::class, 'insights']);

    // Analisis AI: tahap berikutnya.
});
