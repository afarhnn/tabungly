<?php

namespace Database\Seeders;

use App\Models\Category;
use Illuminate\Database\Seeder;

class CategorySeeder extends Seeder
{
    public function run(): void
    {
        $expense = [
            'Makan & Minum', 'Transportasi', 'Pulsa & Data', 'Kos & Kontrakan',
            'Belanja', 'Hiburan', 'Kesehatan', 'Pendidikan', 'Lainnya',
        ];
        $income = ['Gaji', 'Uang Saku', 'Penjualan', 'Lainnya'];

        foreach ($expense as $name) {
            Category::firstOrCreate(['user_id' => null, 'name' => $name, 'type' => 'expense']);
        }
        foreach ($income as $name) {
            Category::firstOrCreate(['user_id' => null, 'name' => $name, 'type' => 'income']);
        }
    }
}
