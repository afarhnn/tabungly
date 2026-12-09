<?php

use App\Http\Controllers\Api\AiController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CategoryController;
use App\Http\Controllers\Api\DebtController;
use App\Http\Controllers\Api\FeedbackController;
use App\Http\Controllers\Api\GoalController;
use App\Http\Controllers\Api\ParserController;
use App\Http\Controllers\Api\PasskeyController;
use App\Http\Controllers\Api\PreferenceController;
use App\Http\Controllers\Api\ProfileController;
use App\Http\Controllers\Api\RecurringController;
use App\Http\Controllers\Api\SessionController;
use App\Http\Controllers\Api\SummaryController;
use App\Http\Controllers\Api\TransactionController;
use App\Http\Controllers\Api\TransferController;
use App\Http\Controllers\Api\TwoFactorController;
use App\Http\Controllers\Api\WalletController;
use Illuminate\Support\Facades\Route;

// Publik — dibatasi throttle supaya tidak diserang tebak kata sandi / spam daftar.
Route::middleware('throttle:5,1')->group(function () {
    Route::post('/register', [AuthController::class, 'register']);
    Route::post('/reset-password', [AuthController::class, 'resetPassword']);
});
// Masuk: batas per IP dilonggarkan (30/menit) karena banyak pengguna
// sah berbagi satu IP (WiFi kampus); perlindungan tebak kata sandi
// dipindah ke batas PER AKUN di AuthController (5 kegagalan/menit
// per email, dari IP mana pun).
Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:30,1');
Route::post('/forgot-password', [AuthController::class, 'forgotPassword'])->middleware('throttle:3,1');
Route::post('/email/resend-public', [AuthController::class, 'resendVerificationPublic'])->middleware('throttle:3,1');
Route::post('/login/two-factor', [AuthController::class, 'verifyTwoFactor'])->middleware('throttle:5,1');
// Pemulihan 2FA manual (FR-AUTH-16): dari layar tantangan (challenge) — publik tapi dibatasi.
Route::post('/two-factor/recovery-request', [AuthController::class, 'requestTwoFactorRecovery'])->middleware('throttle:3,1');
Route::post('/feedback-public', [FeedbackController::class, 'storePublic'])->middleware('throttle:3,1');

// Perlu login (token Sanctum). token.active menegakkan kedaluwarsa
// sliding 90 hari tanpa pemakaian (FR-AUTH-14).
Route::middleware(['auth:sanctum', 'token.active'])->group(function () {
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/me', [AuthController::class, 'me']);
    Route::post('/email/resend', [AuthController::class, 'resendVerification'])->middleware('throttle:3,1');

    // Profil: ubah nama/email, kata sandi, foto, ekspor data, dan hapus akun.
    Route::get('/profile/export', [ProfileController::class, 'export']);
    // Ekspor semua data sebagai arsip ZIP berisi CSV (FR-EXP-01).
    Route::get('/export/all', [ProfileController::class, 'exportAll']);
    Route::put('/profile', [ProfileController::class, 'update']);
    Route::post('/profile/email/resend', [ProfileController::class, 'resendPendingEmail'])->middleware('throttle:3,1');
    Route::post('/profile/email/cancel', [ProfileController::class, 'cancelPendingEmail']);
    Route::put('/profile/password', [ProfileController::class, 'updatePassword']);
    Route::post('/profile/avatar', [ProfileController::class, 'updateAvatar']);
    Route::delete('/profile/avatar', [ProfileController::class, 'deleteAvatar']);
    Route::delete('/profile', [ProfileController::class, 'destroy']);

    // Urungkan penghapusan (soft delete) — pulihkan baris bertanda.
    Route::post('/wallets/{id}/restore', [WalletController::class, 'restore']);
    // Arsip dompet (FR-WALLET-06) & sesuaikan saldo (FR-WALLET-05).
    Route::post('/wallets/{id}/archive', [WalletController::class, 'archive']);
    Route::post('/wallets/{id}/unarchive', [WalletController::class, 'unarchive']);
    Route::post('/wallets/{id}/adjust', [WalletController::class, 'adjust']);
    Route::post('/transactions/{id}/restore', [TransactionController::class, 'restore']);
    Route::post('/recurrings/{id}/restore', [RecurringController::class, 'restore']);
    Route::post('/goals/{id}/restore', [GoalController::class, 'restore']);
    Route::post('/goals/{id}/deposits/{depositId}/restore', [GoalController::class, 'restoreDeposit']);
    Route::apiResource('wallets', WalletController::class);
    Route::apiResource('categories', CategoryController::class)->except(['show']);
    Route::put('/categories/{id}/visibility', [CategoryController::class, 'visibility']);

    // Catat cepat teks bebas — harus sebelum /transactions/{id}
    Route::post('/transactions/parse', [ParserController::class, 'parse']);
    Route::post('/transactions/quick', [ParserController::class, 'quick']);
    Route::get('/transactions/trash', [TransactionController::class, 'trash']);
    Route::get('/transactions/totals', [TransactionController::class, 'totals']);
    Route::get('/transactions/export', [TransactionController::class, 'export']);
    Route::get('/transactions/export-pdf', [TransactionController::class, 'exportPdf']);
    Route::apiResource('transactions', TransactionController::class);

    // Transaksi berulang & pengingat tagihan
    Route::get('/recurrings/upcoming', [RecurringController::class, 'upcoming']);
    Route::get('/recurrings/pending', [\App\Http\Controllers\Api\RecurringPendingController::class, 'index']);
    Route::post('/recurrings/pending/{id}/confirm', [\App\Http\Controllers\Api\RecurringPendingController::class, 'confirm']);
    Route::post('/recurrings/pending/{id}/skip', [\App\Http\Controllers\Api\RecurringPendingController::class, 'skip']);
    Route::apiResource('recurrings', RecurringController::class)->except(['show']);

    // Perlu dicek di server (FR-NAV-02): satu daftar tindakan tertunda
    // untuk lonceng & kartu Beranda di HP dan web.
    Route::get('/inbox', [\App\Http\Controllers\Api\InboxController::class, 'index']);
    Route::get('/inbox/count', [\App\Http\Controllers\Api\InboxController::class, 'count']);
    Route::post('/inbox/offline-drafts', [\App\Http\Controllers\Api\InboxController::class, 'storeOfflineDraft']);
    Route::post('/inbox/{id}/resolve', [\App\Http\Controllers\Api\InboxController::class, 'resolve']);

    // Web Push (Fase 5): langganan notifikasi Perlu dicek ke perangkat.
    Route::get('/push/key', [\App\Http\Controllers\Api\PushController::class, 'key']);
    Route::post('/push/subscribe', [\App\Http\Controllers\Api\PushController::class, 'subscribe']);
    Route::post('/push/unsubscribe', [\App\Http\Controllers\Api\PushController::class, 'unsubscribe']);

    // Anggaran per kategori (FR-BUD-01, Fase 5).
    Route::get('/budgets', [\App\Http\Controllers\Api\BudgetController::class, 'index']);
    Route::put('/budgets/{category}', [\App\Http\Controllers\Api\BudgetController::class, 'upsert']);
    Route::delete('/budgets/{category}', [\App\Http\Controllers\Api\BudgetController::class, 'destroy']);

    // Target tabungan + setoran
    Route::apiResource('goals', GoalController::class)->except(['show']);
    Route::post('/goals/{id}/deposits', [GoalController::class, 'storeDeposit']);
    Route::post('/goals/{id}/use', [GoalController::class, 'useFunds']);
    Route::post('/goals/{id}/cancel', [GoalController::class, 'cancel']);
    Route::delete('/goals/{id}/deposits/{depositId}', [GoalController::class, 'destroyDeposit']);

    Route::post('/feedback', [FeedbackController::class, 'store']);

    Route::get('/summary', [SummaryController::class, 'show']);
    Route::get('/summary/compare', [SummaryController::class, 'compare']);
    Route::post('/ai/analyze', [AiController::class, 'analyze']);
    Route::get('/ai/insights', [AiController::class, 'insights']);
    Route::get('/ai/months', [AiController::class, 'months']);
    Route::delete('/ai/insights', [AiController::class, 'destroy']);

    // Pindah saldo antar dompet
    Route::post('/transfers', [TransferController::class, 'store']);

    // Preferensi pengguna (siklus, AI, pengingat)
    Route::get('/preferences', [PreferenceController::class, 'show']);
    Route::put('/preferences', [PreferenceController::class, 'update']);

    // Perangkat & sesi aktif
    Route::get('/sessions', [SessionController::class, 'index']);
    Route::delete('/sessions/{id}', [SessionController::class, 'destroy']);
    Route::post('/sessions/revoke-others', [SessionController::class, 'revokeOthers']);

    // Autentikasi dua langkah (TOTP)
    Route::get('/two-factor/status', [TwoFactorController::class, 'status']);
    Route::post('/two-factor/setup', [TwoFactorController::class, 'setup']);
    Route::post('/two-factor/confirm', [TwoFactorController::class, 'confirm']);
    Route::post('/two-factor/disable', [TwoFactorController::class, 'disable']);

    // Catatan utang & piutang
    Route::get('/debts', [DebtController::class, 'index']);
    // Bagi tagihan menjadi beberapa piutang sekaligus (FR-DEBT-09) — sebelum /debts/{id}.
    Route::post('/debts/split', [DebtController::class, 'split']);
    Route::post('/debts', [DebtController::class, 'store']);
    Route::get('/debts/{id}', [DebtController::class, 'show']);
    Route::put('/debts/{id}', [DebtController::class, 'update']);
    Route::delete('/debts/{id}', [DebtController::class, 'destroy']);
    Route::post('/debts/{id}/restore', [DebtController::class, 'restore']);
    Route::post('/debts/{id}/payments', [DebtController::class, 'storePayment']);
    Route::delete('/debts/{id}/payments/{paymentId}', [DebtController::class, 'destroyPayment']);
    Route::post('/debts/{id}/payments/{paymentId}/restore', [DebtController::class, 'restorePayment']);

    // Kunci sidik jari aplikasi (WebAuthn/passkey)
    Route::get('/passkeys', [PasskeyController::class, 'index']);
    Route::post('/passkeys/options', [PasskeyController::class, 'options']);
    Route::post('/passkeys', [PasskeyController::class, 'store']);
    Route::delete('/passkeys/{id}', [PasskeyController::class, 'destroy']);
    Route::post('/passkeys/unlock-options', [PasskeyController::class, 'unlockOptions']);
    Route::post('/passkeys/unlock', [PasskeyController::class, 'unlock'])->middleware('throttle:10,1');
});
