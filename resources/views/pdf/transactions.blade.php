<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<title>Laporan Tabungly {{ $month }}</title>
<style>
  body { font-family: "DejaVu Sans", sans-serif; color: #0B2420; font-size: 12px; }
  h1 { font-size: 20px; margin: 0 0 2px; }
  h1 span { color: #0F5D4E; }
  .sub { color: #777; margin-bottom: 16px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border-bottom: 1px solid #eee; padding: 6px 8px; text-align: left; }
  th { background: #FAFAF8; }
  .num { text-align: right; }
  .in { color: #34A853; }
  .out { color: #b3261e; }
  .total { margin-top: 14px; font-size: 13px; }
  .total td { border: none; padding: 3px 8px; }
</style>
</head>
<body>
  <h1>Tabung<span>ly</span></h1>
  <div class="sub">Laporan transaksi {{ $month }} — {{ $user->name }} ({{ $user->email }})</div>

  <table>
    <tr><th>Tanggal</th><th>Dompet</th><th>Kategori</th><th>Catatan</th><th class="num">Nominal</th></tr>
    @forelse ($transactions as $t)
      <tr>
        <td>{{ $t->date->format('d-m-Y') }}</td>
        <td>{{ $t->wallet?->name }}</td>
        <td>{{ $t->category?->name }}</td>
        <td>{{ $t->note }}</td>
        <td class="num {{ $t->type === 'income' ? 'in' : 'out' }}">{{ $t->type === 'income' ? '+' : '−' }}Rp{{ number_format($t->amount, 0, ',', '.') }}</td>
      </tr>
    @empty
      <tr><td colspan="5">Tidak ada transaksi pada bulan ini.</td></tr>
    @endforelse
  </table>

  <table class="total">
    <tr><td>Total pemasukan</td><td class="num in">Rp{{ number_format($totalIn, 0, ',', '.') }}</td></tr>
    <tr><td>Total pengeluaran</td><td class="num out">Rp{{ number_format($totalOut, 0, ',', '.') }}</td></tr>
    <tr><td><strong>Sisa</strong></td><td class="num"><strong>Rp{{ number_format($totalIn - $totalOut, 0, ',', '.') }}</strong></td></tr>
  </table>
</body>
</html>
