<?php

/**
 * Web Push (Fase 5 Cetak Biru Rombak). Kunci VAPID hidup HANYA di
 * .env server — tidak pernah di kode, git, atau basis data. Kunci
 * publik aman dibagikan ke peramban (dipakai PushManager untuk
 * berlangganan); kunci privat hanya dipakai server saat mengirim.
 */
return [
    'vapid' => [
        'public_key' => env('VAPID_PUBLIC_KEY'),
        'private_key' => env('VAPID_PRIVATE_KEY'),
        'subject' => env('VAPID_SUBJECT'),
    ],
];
