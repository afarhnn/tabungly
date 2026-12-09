<?php

namespace App\Console\Commands;

use App\Models\SecurityEvent;
use Illuminate\Console\Command;

/**
 * Retensi jejak keamanan (NFR-09): peristiwa yang berumur lebih dari
 * 90 hari dihapus. Dijadwalkan harian di routes/console.php.
 */
class PurgeSecurityEventsCommand extends Command
{
    protected $signature = 'security:purge-events';

    protected $description = 'Hapus security_events yang berumur lebih dari 90 hari';

    public function handle(): int
    {
        $deleted = SecurityEvent::where('created_at', '<', now()->subDays(90))->delete();
        $this->info("{$deleted} peristiwa keamanan lama dihapus.");

        return self::SUCCESS;
    }
}
