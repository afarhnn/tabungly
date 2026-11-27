<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\UserPreference;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PreferenceController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        return response()->json(UserPreference::forUser($request->user()));
    }

    public function update(Request $request): JsonResponse
    {
        $data = $request->validate([
            'cycle_day' => ['sometimes', 'integer', 'min:1', 'max:28'],
            'ai_enabled' => ['sometimes', 'boolean'],
            'ai_frequency' => ['sometimes', 'in:harian,mingguan,bulanan'],
            'notify_bills' => ['sometimes', 'boolean'],
            'notify_reports' => ['sometimes', 'boolean'],
            'notify_goals' => ['sometimes', 'boolean'],
            'notify_ai' => ['sometimes', 'boolean'],
        ]);

        $pref = UserPreference::forUser($request->user());
        $pref->update($data);

        return response()->json($pref);
    }
}
