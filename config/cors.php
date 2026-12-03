<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Cross-Origin Resource Sharing (CORS) Configuration
    |--------------------------------------------------------------------------
    |
    | Hanya asal milik Tabungly sendiri yang boleh membaca respons API dari
    | peramban lintas asal. Aplikasi berjalan satu asal dengan API-nya, jadi
    | pembatasan ini tidak mengubah perilaku aplikasi, hanya menutup akses
    | baca dari situs lain.
    |
    */

    'paths' => ['api/*', 'sanctum/csrf-cookie'],

    'allowed_methods' => ['*'],

    'allowed_origins' => [
        'https://tabungly.me',
        'https://www.tabungly.me',
        'https://farhan-server.eastasia.cloudapp.azure.com',
    ],

    'allowed_origins_patterns' => [],

    'allowed_headers' => ['*'],

    'exposed_headers' => [],

    'max_age' => 0,

    'supports_credentials' => false,

];
