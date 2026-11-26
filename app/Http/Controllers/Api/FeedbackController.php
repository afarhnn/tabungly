<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Feedback;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class FeedbackController extends Controller
{
    /** Masukan dari pengguna yang sudah masuk. */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'message' => ['required', 'string', 'max:2000'],
        ]);

        Feedback::create([
            'user_id' => $request->user()->id,
            'email' => $request->user()->email,
            'message' => $data['message'],
        ]);

        return response()->json(['message' => 'Terima kasih, masukan Anda sudah kami terima.'], 201);
    }

    /** Masukan dari halaman depan (tamu). Dilindungi honeypot + throttle di rute. */
    public function storePublic(Request $request): JsonResponse
    {
        // Honeypot: kolom "website" disembunyikan; manusia tidak mengisinya, bot iya.
        if ($request->filled('website')) {
            return response()->json(['message' => 'Terima kasih, masukan Anda sudah kami terima.'], 201);
        }

        $data = $request->validate([
            'email' => ['nullable', 'email', 'max:255'],
            'message' => ['required', 'string', 'max:2000'],
        ]);

        Feedback::create($data);

        return response()->json(['message' => 'Terima kasih, masukan Anda sudah kami terima.'], 201);
    }
}
