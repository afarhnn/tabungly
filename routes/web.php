<?php

use Illuminate\Support\Facades\Route;

// Pintu depan langsung ke aplikasi MoneyLog (PWA di public/app).
Route::redirect('/', '/app/');
