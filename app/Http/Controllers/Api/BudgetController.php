<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Services\BudgetService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Anggaran per kategori (FR-BUD-01, Fase 5). Anggaran hanya untuk
 * kategori PENGELUARAN — bawaan (milik bersama) maupun buatan
 * pengguna sendiri. Periode mengikuti Periode gajian pengguna.
 */
class BudgetController extends Controller
{
    /** Daftar anggaran + pemakaian periode berjalan per kategori. */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        [$from, $to] = BudgetService::periodFor($user, now());

        $budgets = $user->categoryBudgets()
            ->with('category:id,name,type')
            ->get()
            ->map(function ($b) use ($user, $from, $to) {
                $spent = BudgetService::usage($user, (int) $b->category_id, $from, $to);

                return [
                    'id' => $b->id,
                    'category_id' => (int) $b->category_id,
                    'category_name' => $b->category?->name,
                    'monthly_amount' => (int) $b->monthly_amount,
                    'spent' => $spent,
                    'percent' => $b->monthly_amount > 0 ? (int) floor($spent / $b->monthly_amount * 100) : 0,
                ];
            })
            ->values();

        return response()->json([
            'periode' => ['dari' => $from, 'sampai' => $to],
            'budgets' => $budgets,
        ]);
    }

    /** Tetapkan / ubah anggaran satu kategori. */
    public function upsert(Request $request, int $category): JsonResponse
    {
        $data = $request->validate([
            'monthly_amount' => ['required', 'integer', 'min:1'],
        ]);
        $cat = $this->expenseCategory($request, $category);

        $budget = $request->user()->categoryBudgets()->updateOrCreate(
            ['category_id' => $cat->id],
            ['monthly_amount' => $data['monthly_amount']]
        );

        return response()->json($budget, 200);
    }

    /** Hapus anggaran satu kategori. */
    public function destroy(Request $request, int $category): JsonResponse
    {
        $cat = $this->expenseCategory($request, $category);
        $request->user()->categoryBudgets()->where('category_id', $cat->id)->delete();

        return response()->json(['ok' => true]);
    }

    /** Kategori harus pengeluaran dan terlihat oleh pengguna ini. */
    private function expenseCategory(Request $request, int $id): Category
    {
        return Category::where('id', $id)
            ->where('type', 'expense')
            ->where(fn ($q) => $q->whereNull('user_id')->orWhere('user_id', $request->user()->id))
            ->firstOrFail();
    }
}
