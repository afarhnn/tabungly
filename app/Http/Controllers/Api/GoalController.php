<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\GoalDeposit;
use App\Models\SavingsGoal;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class GoalController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $goals = $request->user()->savingsGoals()
            ->with(['deposits' => fn ($q) => $q->orderByDesc('date')->orderByDesc('id')])
            ->orderBy('id')
            ->get();

        return response()->json($goals);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'target_amount' => ['required', 'integer', 'min:1'],
            'deadline' => ['nullable', 'date'],
        ]);

        $goal = $request->user()->savingsGoals()->create($data);

        return response()->json($goal->load('deposits'), 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $goal = $this->owned($request, $id);

        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:100'],
            'target_amount' => ['sometimes', 'integer', 'min:1'],
            'deadline' => ['nullable', 'date'],
        ]);

        $goal->update($data);

        return response()->json($goal->load('deposits'));
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $this->owned($request, $id)->delete();

        return response()->json(['message' => 'Target tabungan dihapus.']);
    }

    public function restore(Request $request, int $id): JsonResponse
    {
        $goal = $request->user()->savingsGoals()->withTrashed()->findOrFail($id);
        $goal->restore();

        return response()->json(['message' => 'Target tabungan dipulihkan.']);
    }

    public function storeDeposit(Request $request, int $id): JsonResponse
    {
        $goal = $this->owned($request, $id);

        $data = $request->validate([
            'amount' => ['required', 'integer', 'min:1'],
            'date' => ['sometimes', 'date'],
            'note' => ['nullable', 'string', 'max:255'],
            'wallet_id' => ['nullable', 'integer', \Illuminate\Validation\Rule::exists('wallets', 'id')->where('user_id', $request->user()->id)],
        ]);
        $data['date'] = $data['date'] ?? now()->toDateString();

        $goal->deposits()->create($data);

        return response()->json($goal->fresh()->load('deposits'), 201);
    }

    public function destroyDeposit(Request $request, int $id, int $depositId): JsonResponse
    {
        $goal = $this->owned($request, $id);
        $deposit = $goal->deposits()->findOrFail($depositId);
        $deposit->delete();

        return response()->json($goal->fresh()->load('deposits'));
    }

    public function restoreDeposit(Request $request, int $id, int $depositId): JsonResponse
    {
        $goal = $this->owned($request, $id);
        $deposit = $goal->deposits()->withTrashed()->findOrFail($depositId);
        $deposit->restore();

        return response()->json($goal->fresh()->load('deposits'));
    }

    private function owned(Request $request, int $id): SavingsGoal
    {
        return $request->user()->savingsGoals()->findOrFail($id);
    }
}
