<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SecurityEvent;
use App\Services\Webauthn;
use App\Support\SecurityNotify;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

/**
 * Kunci sidik jari aplikasi (WebAuthn/passkey): pendaftaran kredensial
 * platform (sidik jari/wajah/PIN perangkat) dan verifikasi buka kunci.
 * Kunci privat tidak pernah meninggalkan perangkat; server hanya
 * menyimpan kunci publik dan memeriksa tanda tangan tantangan.
 */
class PasskeyController extends Controller
{
    /** Domain WebAuthn (rpId) diturunkan dari host yang sedang dipakai. */
    private function rpId(Request $request): string
    {
        $host = $request->getHost();
        return str_ends_with($host, 'tabungly.me') ? 'tabungly.me' : $host;
    }

    /** Asal di clientData harus host yang sama / subdomain dari rpId. */
    private function originOk(array $clientData, string $rpId): bool
    {
        $host = parse_url($clientData['origin'] ?? '', PHP_URL_HOST);
        return $host === $rpId || (is_string($host) && str_ends_with($host, '.' . $rpId));
    }

    /** Opsi pendaftaran kredensial baru. */
    public function options(Request $request)
    {
        $user = $request->user();
        $challenge = random_bytes(32);
        Cache::put('passkey_reg_' . $user->id, Webauthn::b64urlEncode($challenge), now()->addMinutes(5));

        return response()->json([
            'challenge' => Webauthn::b64urlEncode($challenge),
            'rp' => ['id' => $this->rpId($request), 'name' => 'Tabungly'],
            'user' => [
                'id' => Webauthn::b64urlEncode((string) $user->id),
                'name' => $user->email,
                'displayName' => $user->name,
            ],
            'pubKeyCredParams' => [['type' => 'public-key', 'alg' => -7]],
            'authenticatorSelection' => [
                'authenticatorAttachment' => 'platform',
                'residentKey' => 'preferred',
                'userVerification' => 'required',
            ],
            'excludeCredentials' => $user->passkeys()
                ->pluck('credential_id')
                ->map(fn ($id) => ['type' => 'public-key', 'id' => $id])
                ->all(),
            'timeout' => 60000,
            'attestation' => 'none',
        ]);
    }

    /** Simpan kredensial hasil pendaftaran (kunci publik saja). */
    public function store(Request $request)
    {
        $data = $request->validate([
            'attestation_object' => ['required', 'string'],
            'client_data_json' => ['required', 'string'],
            'label' => ['nullable', 'string', 'max:60'],
        ]);
        $user = $request->user();
        $client = Webauthn::clientData($data['client_data_json']);
        $expected = Cache::pull('passkey_reg_' . $user->id);
        if (!$client || ($client['type'] ?? null) !== 'webauthn.create'
            || !$expected || !hash_equals($expected, $client['challenge'] ?? '')
            || !$this->originOk($client, $this->rpId($request))) {
            return response()->json(['message' => 'Pendaftaran sidik jari tidak valid, coba lagi.'], 422);
        }
        $att = Webauthn::b64urlDecode($data['attestation_object']);
        $parsed = $att ? Webauthn::parseAttestation($att) : null;
        if (!$parsed) {
            return response()->json(['message' => 'Perangkat tidak memberikan kredensial yang didukung.'], 422);
        }
        [$credId, $pem, $signCount] = $parsed;
        $passkey = $user->passkeys()->updateOrCreate(
            ['credential_id' => Webauthn::b64urlEncode($credId)],
            ['public_key' => $pem, 'sign_count' => $signCount, 'label' => $data['label'] ?? 'Perangkat ini'],
        );

        SecurityEvent::record($user, 'passkey_added', $request);
        SecurityNotify::alert($user, 'passkey_added');

        return response()->json([
            'id' => $passkey->id,
            'credential_id' => $passkey->credential_id,
            'message' => 'Sidik jari terdaftar.',
        ], 201);
    }

    /** Daftar kredensial milik pengguna (tanpa kunci publik). */
    public function index(Request $request)
    {
        return response()->json($request->user()->passkeys()
            ->latest()
            ->get(['id', 'credential_id', 'label', 'created_at']));
    }

    /** Hapus satu kredensial milik pengguna. */
    public function destroy(Request $request, int $id)
    {
        $passkey = $request->user()->passkeys()->findOrFail($id);
        $passkey->delete();
        SecurityEvent::record($request->user(), 'passkey_removed', $request);
        SecurityNotify::alert($request->user(), 'passkey_removed');
        return response()->json(['message' => 'Sidik jari dihapus.']);
    }

    /** Opsi tantangan untuk membuka kunci. */
    public function unlockOptions(Request $request)
    {
        $user = $request->user();
        $ids = $user->passkeys()->pluck('credential_id');
        if ($ids->isEmpty()) {
            return response()->json(['message' => 'Belum ada sidik jari terdaftar.'], 422);
        }
        $challenge = random_bytes(32);
        Cache::put('passkey_get_' . $user->id, Webauthn::b64urlEncode($challenge), now()->addMinutes(5));

        return response()->json([
            'challenge' => Webauthn::b64urlEncode($challenge),
            'rpId' => $this->rpId($request),
            'allowCredentials' => $ids
                ->map(fn ($id) => ['type' => 'public-key', 'id' => $id])
                ->all(),
            'userVerification' => 'required',
            'timeout' => 60000,
        ]);
    }

    /** Verifikasi tanda tangan assertion untuk membuka kunci. */
    public function unlock(Request $request)
    {
        $data = $request->validate([
            'credential_id' => ['required', 'string'],
            'authenticator_data' => ['required', 'string'],
            'client_data_json' => ['required', 'string'],
            'signature' => ['required', 'string'],
        ]);
        $user = $request->user();
        $passkey = $user->passkeys()->where('credential_id', $data['credential_id'])->first();
        $client = Webauthn::clientData($data['client_data_json']);
        $expected = Cache::pull('passkey_get_' . $user->id);
        $auth = Webauthn::b64urlDecode($data['authenticator_data']);
        $sig = Webauthn::b64urlDecode($data['signature']);
        $fail = fn () => response()->json(['message' => 'Verifikasi sidik jari gagal, coba lagi.'], 422);
        if (!$passkey || !$client || !$auth || !$sig) return $fail();
        if (($client['type'] ?? null) !== 'webauthn.get'
            || !$expected || !hash_equals($expected, $client['challenge'] ?? '')
            || !$this->originOk($client, $this->rpId($request))) {
            return $fail();
        }
        $parts = Webauthn::authDataParts($auth);
        if (!$parts) return $fail();
        // rpId cocok, pengguna hadir (UP) dan terverifikasi (UV: sidik jari/PIN perangkat).
        if (!hash_equals(hash('sha256', $this->rpId($request), true), $parts['rp_id_hash'])) return $fail();
        if (!($parts['flags'] & 0x01) || !($parts['flags'] & 0x04)) return $fail();
        if (!Webauthn::verifyAssertion($passkey->public_key, $auth, $data['client_data_json'], $sig)) {
            return $fail();
        }
        // Penghitung tanda tangan tidak boleh mundur (anti putar ulang).
        $count = $parts['sign_count'];
        if ($count !== 0 && $passkey->sign_count !== 0 && $count <= $passkey->sign_count) return $fail();
        if ($count > $passkey->sign_count) {
            $passkey->update(['sign_count' => $count]);
        }

        return response()->json(['unlocked' => true]);
    }
}
