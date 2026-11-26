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

        return response()->json($query->orderBy('type')->orderBy('name')->get());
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

        if ($category->transactions()->exists()) {
            return response()->json([
                'message' => 'Kategori yang sudah dipakai transaksi tidak dapat dihapus.',
            ], 422);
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
