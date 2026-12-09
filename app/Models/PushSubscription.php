<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Satu langganan Web Push milik pengguna (Fase 5): satu baris per
 * perangkat/peramban yang menyalakan "Notifikasi push". Kunci p256dh
 * dan auth adalah kunci PUBLIK langganan dari peramban — bukan
 * rahasia server; kunci privat VAPID tidak pernah tinggal di sini.
 */
class PushSubscription extends Model
{
    protected $fillable = ['user_id', 'endpoint', 'p256dh', 'auth', 'user_agent'];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
