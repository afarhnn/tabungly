<?php

namespace App\Services;

/**
 * TOTP (RFC 6238) sederhana untuk autentikasi dua langkah:
 * rahasia Base32, jendela 30 detik, HMAC-SHA1 — kompatibel dengan
 * Google Authenticator, Microsoft Authenticator, Authy, dll.
 */
class Totp
{
    private const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

    /** Buat rahasia baru (Base32, 32 karakter). */
    public static function generateSecret(): string
    {
        $bytes = random_bytes(20);
        $secret = '';
        $buffer = 0;
        $bits = 0;
        foreach (str_split($bytes) as $byte) {
            $buffer = ($buffer << 8) | ord($byte);
            $bits += 8;
            while ($bits >= 5) {
                $bits -= 5;
                $secret .= self::ALPHABET[($buffer >> $bits) & 31];
            }
        }
        if ($bits > 0) {
            $secret .= self::ALPHABET[($buffer << (5 - $bits)) & 31];
        }

        return $secret;
    }

    /** Kode 6 digit untuk satu stempel waktu (dipakai juga saat verifikasi). */
    public static function codeAt(string $secret, int $timestamp): string
    {
        $key = self::base32Decode($secret);
        $counter = intdiv($timestamp, 30);
        $binary = pack('N*', 0, $counter);
        $hash = hash_hmac('sha1', $binary, $key, true);
        $offset = ord($hash[19]) & 0x0F;
        $value = ((ord($hash[$offset]) & 0x7F) << 24)
            | (ord($hash[$offset + 1]) << 16)
            | (ord($hash[$offset + 2]) << 8)
            | ord($hash[$offset + 3]);

        return str_pad((string) ($value % 1000000), 6, '0', STR_PAD_LEFT);
    }

    /** Verifikasi kode dengan toleransi ±1 jendela (beda jam perangkat). */
    public static function verify(string $secret, string $code): bool
    {
        $code = preg_replace('/\D/', '', $code);
        if (strlen($code) !== 6) {
            return false;
        }
        $now = time();
        foreach ([-30, 0, 30] as $shift) {
            if (hash_equals(self::codeAt($secret, $now + $shift), $code)) {
                return true;
            }
        }

        return false;
    }

    /** URL otpauth:// untuk dimasukkan ke aplikasi authenticator. */
    public static function otpauthUrl(string $secret, string $email): string
    {
        $label = rawurlencode('Tabungly:' . $email);

        return "otpauth://totp/{$label}?secret={$secret}&issuer=Tabungly&digits=6&period=30";
    }

    private static function base32Decode(string $encoded): string
    {
        $encoded = strtoupper(rtrim($encoded, '='));
        $buffer = 0;
        $bits = 0;
        $out = '';
        foreach (str_split($encoded) as $char) {
            $value = strpos(self::ALPHABET, $char);
            if ($value === false) {
                continue;
            }
            $buffer = ($buffer << 5) | $value;
            $bits += 5;
            if ($bits >= 8) {
                $bits -= 8;
                $out .= chr(($buffer >> $bits) & 0xFF);
            }
        }

        return $out;
    }
}
