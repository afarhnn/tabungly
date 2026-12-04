<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Category;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class CategoryController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Category::whereNull('user_id')
            ->orWhere('user_id', $request->user()->id);

        if ($type = $request->query('type')) {
            $query->where('type', $type);
        }

        $hidden = \App\Models\UserPreference::forUser($request->user())->hidden_categories ?? [];
        $categories = $query->orderBy('type')->orderBy('name')->get();
        $categories->each(function (Category $c) use ($hidden) {
            $c->hidden = in_array($c->id, $hidden, true);
        });

        return response()->json($categories);
    }

    /** Sembunyikan/tampilkan kategori dari pemilih (per pengguna). */
    public function visibility(Request $request, int $id): JsonResponse
    {
        $category = Category::where(function ($q) use ($request) {
            $q->whereNull('user_id')->orWhere('user_id', $request->user()->id);
        })->find($id);
        abort_if(! $category, 404, 'Kategori tidak ditemukan.');

        $data = $request->validate([
            'hidden' => ['required', 'boolean'],
        ]);

        $pref = \App\Models\UserPreference::forUser($request->user());
        $hidden = $pref->hidden_categories ?? [];
        if ($data['hidden']) {
            if (! in_array($id, $hidden, true)) {
                $hidden[] = $id;
            }
        } else {
            $hidden = array_values(array_filter($hidden, fn ($h) => $h !== $id));
        }
        $pref->update(['hidden_categories' => $hidden]);

        return response()->json(['id' => $id, 'hidden' => $data['hidden']]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'type' => ['required', Rule::in(['income', 'expense'])],
            'icon' => ['sometimes', 'nullable', 'string', 'max:50'],
        ]);

        $category = $request->user()->categories()->create($data);

        return response()->json($category, 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $category = $this->editableCategory($request, $id);

        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:100'],
            'icon' => ['sometimes', 'nullable', 'string', 'max:50'],
        ]);

        $category->update($data);

        return response()->json($category);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $category = $this->editableCategory($request, $id);

        // Transaksi terhapus-lunak ikut dihitung: kunci asing kategori
        // memakai cascadeOnDelete, jadi baris bertanda deleted_at pun
        // akan ikut terhapus permanen bila tidak dipindahkan dulu.
        $used = $category->transactions()->withTrashed()->exists()
            || \App\Models\RecurringTransaction::withTrashed()->where('category_id', $id)->exists();

        if ($used) {
            $data = $request->validate([
                'replacement_id' => ['nullable', 'integer'],
            ]);
            if (empty($data['replacement_id'])) {
                return response()->json([
                    'message' => 'Kategori yang sudah dipakai transaksi tidak dapat dihapus.',
                ], 422);
            }
            $replacement = Category::where(function ($q) use ($request) {
                $q->whereNull('user_id')->orWhere('user_id', $request->user()->id);
            })->find($data['replacement_id']);
            if (! $replacement || $replacement->id === $id || $replacement->type !== $category->type) {
                return response()->json([
                    'message' => 'Kategori pengganti tidak valid.',
                ], 422);
            }
            $category->transactions()->withTrashed()->update(['category_id' => $replacement->id]);
            \App\Models\RecurringTransaction::withTrashed()->where('category_id', $id)
                ->update(['category_id' => $replacement->id]);
        }

        $category->delete();

        return response()->json(['message' => 'Kategori dihapus.']);
    }

    private function editableCategory(Request $request, int $id): Category
    {
        $category = Category::find($id);
        abort_if(! $category, 404, 'Kategori tidak ditemukan.');
        abort_if($category->user_id === null, 403, 'Kategori bawaan tidak dapat diubah.');
        abort_if($category->user_id !== $request->user()->id, 403, 'Kategori ini bukan milik Anda.');

        return $category;
    }
}
