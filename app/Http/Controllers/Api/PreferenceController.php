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
            'monthly_income' => ['sometimes', 'nullable', 'integer', 'min:0'],
            'reminder_time' => ['sometimes', 'nullable', 'date_format:H:i'],
            'quiet_start' => ['sometimes', 'nullable', 'date_format:H:i'],
            'quiet_end' => ['sometimes', 'nullable', 'date_format:H:i'],
            'notify_reminder' => ['sometimes', 'boolean'],
            'ai_scope_categories' => ['sometimes', 'nullable', 'array'],
            'ai_scope_categories.*' => ['integer'],
            'ai_scope_wallets' => ['sometimes', 'nullable', 'array'],
            'ai_scope_wallets.*' => ['integer'],
            'theme' => ['sometimes', 'in:terang,gelap,sistem'],
            'number_format' => ['sometimes', 'in:penuh,ringkas'],
            'onboarded' => ['sometimes', 'boolean'],
            'menu_baru' => ['sometimes', 'boolean'],
            'onboarding_step' => ['sometimes', 'integer', 'min:0', 'max:2'],
            'notif_seen' => ['sometimes', 'nullable', 'array'],
            'notif_seen.*' => ['string', 'max:120'],
        ]);

        // Penanda onboarding diubah menjadi cap waktu (atau dikosongkan).
        if (array_key_exists('onboarded', $data)) {
            $data['onboarded_at'] = $data['onboarded'] ? now() : null;
            unset($data['onboarded']);
        }

        $pref = UserPreference::forUser($request->user());
        $pref->update($data);

        return response()->json($pref);
    }
}
