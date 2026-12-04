<?php

namespace App\Services;

/**
 * WebAuthn tingkat dasar untuk kunci sidik jari aplikasi (passkey):
 * dekode CBOR/COSE secukupnya untuk mengambil kunci publik saat
 * pendaftaran, dan verifikasi tanda tangan ECDSA P-256 saat membuka
 * kunci. Attestation tidak diverifikasi (fmt apa pun diterima) karena
 * kredensial dibuat saat pengguna sudah masuk penuh — model
 * kepercayaannya "percaya saat pendaftaran", sama seperti kunci PIN.
 */
class Webauthn
{
    /** Base64url tanpa padding (format standar WebAuthn). */
    public static function b64urlEncode(string $bin): string
    {
        return rtrim(strtr(base64_encode($bin), '+/', '-_'), '=');
    }

    public static function b64urlDecode(string $text): ?string
    {
        $pad = strlen($text) % 4;
        if ($pad) $text .= str_repeat('=', 4 - $pad);
        $out = base64_decode(strtr($text, '-_', '+/'), true);
        return $out === false ? null : $out;
    }

    /** Dekode JSON clientData dan kembalikan sebagai array. */
    public static function clientData(string $json): ?array
    {
        $data = json_decode($json, true);
        return is_array($data) ? $data : null;
    }

    /**
     * Ambil kredensial dari attestationObject (CBOR):
     * mengembalikan [credential_id_biner, public_key_pem, sign_count]
     * atau null bila strukturnya tidak dikenal.
     */
    public static function parseAttestation(string $bin): ?array
    {
        $off = 0;
        $obj = self::cborItem($bin, $off);
        if (!is_array($obj) || !isset($obj['authData']) || !is_string($obj['authData'])) {
            return null;
        }
        $auth = $obj['authData'];
        $parts = self::authDataParts($auth);
        if ($parts === null || !($parts['flags'] & 0x40)) return null; // bit AT wajib ada
        $pos = 37; // rpIdHash(32) + flags(1) + signCount(4)
        if (strlen($auth) < $pos + 18) return null;
        $pos += 16; // AAGUID
        $credLen = unpack('n', substr($auth, $pos, 2))[1];
        $pos += 2;
        $credId = substr($auth, $pos, $credLen);
        $pos += $credLen;
        $cose = self::cborItem($auth, $pos);
        if (!is_array($cose)) return null;
        if (($cose[1] ?? null) !== 2 || ($cose[3] ?? null) !== -7 || ($cose[-1] ?? null) !== 1) {
            return null; // hanya EC2 / ES256 / P-256 yang didukung
        }
        $x = $cose[-2] ?? null;
        $y = $cose[-3] ?? null;
        if (!is_string($x) || !is_string($y) || strlen($x) !== 32 || strlen($y) !== 32) return null;
        // SPKI DER untuk kunci EC P-256: awalan tetap + titik tak-terkompresi.
        $der = hex2bin('3059301306072a8648ce3d020106082a8648ce3d030107034200')
            . "\x04" . $x . $y;
        $pem = "-----BEGIN PUBLIC KEY-----\n"
            . chunk_split(base64_encode($der), 64, "\n")
            . "-----END PUBLIC KEY-----\n";
        return [$credId, $pem, $parts['sign_count']];
    }

    /** Potong authData menjadi rpIdHash, flags, dan signCount. */
    public static function authDataParts(string $auth): ?array
    {
        if (strlen($auth) < 37) return null;
        return [
            'rp_id_hash' => substr($auth, 0, 32),
            'flags' => ord($auth[32]),
            'sign_count' => unpack('N', substr($auth, 33, 4))[1],
        ];
    }

    /**
     * Verifikasi tanda tangan assertion: yang ditandatangani perangkat
     * adalah authData . SHA256(clientDataJSON), format ECDSA DER.
     */
    public static function verifyAssertion(
        string $publicKeyPem,
        string $authData,
        string $clientDataJson,
        string $signature
    ): bool {
        $signed = $authData . hash('sha256', $clientDataJson, true);
        return openssl_verify($signed, $signature, $publicKeyPem, OPENSSL_ALGO_SHA256) === 1;
    }

    /**
     * Dekoder CBOR minimal (major type 0–5) — cukup untuk struktur
     * attestation WebAuthn. $off maju mengikuti item yang terbaca.
     */
    private static function cborItem(string $bin, int &$off)
    {
        if ($off >= strlen($bin)) return null;
        $first = ord($bin[$off]);
        $off++;
        $major = $first >> 5;
        $info = $first & 31;
        if ($info < 24) {
            $len = $info;
        } elseif ($info === 24) {
            $len = ord($bin[$off]);
            $off += 1;
        } elseif ($info === 25) {
            $len = unpack('n', substr($bin, $off, 2))[1];
            $off += 2;
        } elseif ($info === 26) {
            $len = unpack('N', substr($bin, $off, 4))[1];
            $off += 4;
        } elseif ($info === 27) {
            $hi = unpack('N', substr($bin, $off, 4))[1];
            $lo = unpack('N', substr($bin, $off + 4, 4))[1];
            $len = $hi * 4294967296 + $lo;
            $off += 8;
        } else {
            return null; // panjang tak tentu / dicadangkan: tidak dipakai WebAuthn di sini
        }
        switch ($major) {
            case 0:
                return $len;
            case 1:
                return -1 - $len;
            case 2:
            case 3:
                $text = substr($bin, $off, $len);
                $off += $len;
                return $text;
            case 4:
                $list = [];
                for ($i = 0; $i < $len; $i++) $list[] = self::cborItem($bin, $off);
                return $list;
            case 5:
                $map = [];
                for ($i = 0; $i < $len; $i++) {
                    $key = self::cborItem($bin, $off);
                    $map[$key] = self::cborItem($bin, $off);
                }
                return $map;
            default:
                return null;
        }
    }
}
