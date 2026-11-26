<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AiInsight;
use App\Services\AiAnalyst;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use InvalidArgumentException;
use RuntimeException;

class AiController extends Controller
{
    public function __construct(private AiAnalyst $analyst) {}

    /**
     * Minta analisis untuk satu bulan. Hasil tersimpan dipakai ulang
     * (cache) kecuali diminta buat ulang dengan force=true.
     */
    public function analyze(Request $request): JsonResponse
    {
        $data = $request->validate([
            'month' => ['required', 'regex:/^\d{4}-\d{2}$/'],
            'force' => ['sometimes', 'boolean'],
        ]);

        if (empty($data['force'])) {
            $existing = $this->findInsight($request, $data['month']);
            if ($existing) {
                return response()->json($this->payload($existing, true));
            }
        }

        try {
            $result = $this->analyst->analyze($request->user(), $data['month']);
        } catch (InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 502);
        }

        return response()->json($result);
    }

    /** Ambil analisis tersimpan untuk satu bulan (null bila belum ada). */
    public function insights(Request $request): JsonResponse
    {
        $data = $request->validate([
            'month' => ['required', 'regex:/^\d{4}-\d{2}$/'],
        ]);

        $existing = $this->findInsight($request, $data['month']);

        return response()->json([
            'insight' => $existing ? $this->payload($existing, true) : null,
        ]);
    }

    private function findInsight(Request $request, string $month): ?AiInsight
    {
        return AiInsight::where('user_id', $request->user()->id)
            ->where('month', $month)
            ->first();
    }

    private function payload(AiInsight $insight, bool $cached): array
    {
        return [
            'month' => $insight->month,
            'insight' => json_decode($insight->content, true),
            'generated_at' => $insight->updated_at->toIso8601String(),
            'cached' => $cached,
        ];
    }
}
