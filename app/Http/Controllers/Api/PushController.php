<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Langganan Web Push (Fase 5): peramban mendaftarkan langganannya
 * di sini supaya server bisa mengirim pengingat Perlu dicek ke
 * perangkat. Kunci publik VAPID aman dibagikan; kunci privat tidak
 * pernah meninggalkan server.
 */
class PushController extends Controller
{
    /** Kunci publik VAPID untuk PushManager.subscribe(). */
    public function key(): JsonResponse
    {
        return response()->json(['public_key' => config('webpush.vapid.public_key')]);
    }

    /** Daftarkan / segarkan satu langganan perangkat. */
    public function subscribe(Request $request): JsonResponse
    {
        $data = $request->validate([
            'endpoint' => ['required', 'string', 'max:512'],
            'keys' => ['required', 'array'],
            'keys.p256dh' => ['required', 'string', 'max:255'],
            'keys.auth' => ['required', 'string', 'max:255'],
        ]);

        $sub = $request->user()->pushSubscriptions()->updateOrCreate(
            ['endpoint' => $data['endpoint']],
            [
                'p256dh' => $data['keys']['p256dh'],
                'auth' => $data['keys']['auth'],
                'user_agent' => substr((string) $request->userAgent(), 0, 255),
            ]
        );

        return response()->json($sub, 201);
    }

    /** Hapus langganan perangkat ini (saklar dimatikan). */
    public function unsubscribe(Request $request): JsonResponse
    {
        $data = $request->validate([
            'endpoint' => ['required', 'string', 'max:512'],
        ]);

        $request->user()->pushSubscriptions()->where('endpoint', $data['endpoint'])->delete();

        return response()->json(['ok' => true]);
    }
}
