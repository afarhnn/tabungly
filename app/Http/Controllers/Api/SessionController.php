<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SessionController extends Controller
{
    /** Daftar perangkat/sesi yang masuk (token Sanctum milik pengguna). */
    public function index(Request $request): JsonResponse
    {
        $currentId = $request->user()->currentAccessToken()->id;

        $sessions = $request->user()->tokens()
            ->orderByDesc('last_used_at')
            ->get()
            ->map(fn ($token) => [
                'id' => $token->id,
                'name' => $token->name,
                'last_used_at' => $token->last_used_at?->toIso8601String(),
                'created_at' => $token->created_at?->toIso8601String(),
                'current' => $token->id === $currentId,
            ]);

        return response()->json($sessions);
    }

    /** Keluarkan satu perangkat lain (token ini tidak bisa mengeluarkan dirinya). */
    public function destroy(Request $request, int $id): JsonResponse
    {
        $token = $request->user()->tokens()->find($id);
        if (! $token) {
            return response()->json(['message' => 'Sesi tidak ditemukan.'], 404);
        }
        if ($token->id === $request->user()->currentAccessToken()->id) {
            return response()->json(['message' => 'Ini perangkat yang sedang Anda pakai. Gunakan tombol Keluar untuk keluar.'], 422);
        }
        $token->delete();

        return response()->json(['message' => 'Perangkat dikeluarkan.']);
    }

    /** Keluarkan semua perangkat lain sekaligus. */
    public function revokeOthers(Request $request): JsonResponse
    {
        $currentId = $request->user()->currentAccessToken()->id;
        $request->user()->tokens()->where('id', '!=', $currentId)->delete();

        return response()->json(['message' => 'Semua perangkat lain dikeluarkan.']);
    }
}
