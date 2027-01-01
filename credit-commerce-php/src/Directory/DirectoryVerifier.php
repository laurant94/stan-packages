<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Directory;

/**
 * Offline verification of the signed directory envelope (api_externe.md section 3.3, licence SPEC sections 2 and 15):
 *
 * 1. remove "\r", trim; 2. armor "-----BEGIN FINANCIAL IMF DIRECTORY-----" (same label at the end) or compact form,
 * remove every blank; 3. exactly 3 segments; 4. header fmt === 1, alg === "Ed25519", typ === "directory";
 * 5. signed message = ASCII bytes of segment1 + "." + segment2 as received (never re-serialized, no context string);
 * 6. key chosen by kid (config keys refused); 7. Ed25519 detached signature (64 bytes); 8. only then decode the
 * content (JSON object) and refuse an expired valid_until.
 */
final class DirectoryVerifier
{
    public const LABEL = 'FINANCIAL IMF DIRECTORY';

    /** @param array<string, string> $trustedKeys kid => base64url public key */
    public function __construct(private readonly array $trustedKeys = TrustedKeys::PRODUCTION)
    {
    }

    /**
     * @param array<string, string>|null $extraKeys kid => key, e.g. fetched from /keys (already filtered)
     */
    public function verify(string $text, ?\DateTimeImmutable $now = null, ?array $extraKeys = null): Directory
    {
        [$header, $segments] = $this->parse($text);
        $kid = $header['kid'];
        $keys = $this->trustedKeys + ($extraKeys ?? []);
        if (TrustedKeys::isConfigKid($kid)) {
            throw new DirectoryException(DirectoryException::KID_UNKNOWN, sprintf('Key "%s" is a configuration key, refused for the directory.', $kid));
        }
        if (! isset($keys[$kid])) {
            throw new DirectoryException(DirectoryException::KID_UNKNOWN, sprintf('Unknown signing key "%s": add it to the trusted keys.', $kid));
        }

        $publicKey = Base64Url::decode($keys[$kid]);
        $signature = Base64Url::decode($segments[2]);
        if (strlen($publicKey) !== 32 || strlen($signature) !== 64) {
            throw new DirectoryException(DirectoryException::SIGNATURE_INVALID, 'Invalid key or signature length.');
        }
        if (! self::ed25519Verify($signature, $segments[0].'.'.$segments[1], $publicKey)) {
            throw new DirectoryException(DirectoryException::SIGNATURE_INVALID, 'Invalid directory signature.');
        }

        try {
            $content = json_decode(Base64Url::decode($segments[1]), true, 64, JSON_THROW_ON_ERROR);
        } catch (\JsonException $e) {
            throw new DirectoryException(DirectoryException::CONTENT_INVALID, 'Directory content is not JSON.', $e);
        }
        if (! is_array($content) || array_is_list($content) && $content !== []) {
            throw new DirectoryException(DirectoryException::CONTENT_INVALID, 'Directory content is not an object.');
        }

        $validUntil = is_string($content['valid_until'] ?? null) ? $content['valid_until'] : null;
        if ($validUntil !== null) {
            try {
                $limit = new \DateTimeImmutable($validUntil);
            } catch (\Exception $e) {
                throw new DirectoryException(DirectoryException::CONTENT_INVALID, 'Invalid valid_until.', $e);
            }
            if ($limit < ($now ?? new \DateTimeImmutable())) {
                throw new DirectoryException(DirectoryException::EXPIRED, 'The directory has expired (valid_until).');
            }
        }

        $entries = [];
        foreach (is_array($content['imf'] ?? null) ? $content['imf'] : [] as $item) {
            if (is_array($item)) {
                $entries[] = DirectoryEntry::fromArray($item);
            }
        }

        return new Directory(
            $kid,
            is_string($content['issued_at'] ?? null) ? $content['issued_at'] : null,
            $validUntil,
            is_string($content['version_minimale'] ?? null) ? $content['version_minimale'] : null,
            $entries,
        );
    }

    /**
     * Kid announced in the header, without verifying anything (used to decide whether remote keys are needed).
     */
    public function kidOf(string $text): string
    {
        return $this->parse($text)[0]['kid'];
    }

    /**
     * @return array{0: array{fmt: int, alg: string, kid: string, typ: string}, 1: list<string>}
     */
    private function parse(string $text): array
    {
        $text = trim(str_replace("\r", '', $text));
        if (str_starts_with($text, '-----BEGIN ')) {
            if (preg_match('/^-----BEGIN ([A-Z ]+)-----\n(.+?)\n-----END \1-----$/s', $text, $m) !== 1) {
                throw new DirectoryException(DirectoryException::FORMAT_INVALID, 'Malformed armor.');
            }
            if ($m[1] !== self::LABEL) {
                throw new DirectoryException(DirectoryException::TYPE_UNEXPECTED, 'Armor label is not '.self::LABEL.'.');
            }
            $compact = (string) preg_replace('/\s+/', '', $m[2]);
        } else {
            $compact = (string) preg_replace('/\s+/', '', $text);
        }

        $segments = explode('.', $compact);
        if (count($segments) !== 3) {
            throw new DirectoryException(DirectoryException::FORMAT_INVALID, 'An envelope has exactly three segments.');
        }
        try {
            $header = json_decode(Base64Url::decode($segments[0]), true, 8, JSON_THROW_ON_ERROR);
        } catch (\JsonException $e) {
            throw new DirectoryException(DirectoryException::FORMAT_INVALID, 'Header is not JSON.', $e);
        }
        if (! is_array($header)) {
            throw new DirectoryException(DirectoryException::FORMAT_INVALID, 'Header is not an object.');
        }
        if (($header['fmt'] ?? null) !== 1) {
            throw new DirectoryException(DirectoryException::FMT_UNKNOWN, 'Unknown envelope format (fmt).');
        }
        if (($header['alg'] ?? null) !== 'Ed25519') {
            throw new DirectoryException(DirectoryException::ALG_UNSUPPORTED, 'Unsupported algorithm.');
        }
        if (($header['typ'] ?? null) !== 'directory') {
            throw new DirectoryException(DirectoryException::TYPE_UNEXPECTED, 'Envelope is not a directory.');
        }
        if (! is_string($header['kid'] ?? null) || $header['kid'] === '') {
            throw new DirectoryException(DirectoryException::KID_UNKNOWN, 'Missing kid.');
        }

        return [['fmt' => 1, 'alg' => 'Ed25519', 'kid' => $header['kid'], 'typ' => 'directory'], $segments];
    }

    private static function ed25519Verify(string $signature, string $message, string $publicKey): bool
    {
        if ($signature === '' || $publicKey === '') {
            return false;
        }
        try {
            if (function_exists('sodium_crypto_sign_verify_detached')) {
                return sodium_crypto_sign_verify_detached($signature, $message, $publicKey);
            }

            return \ParagonIE_Sodium_Compat::crypto_sign_verify_detached($signature, $message, $publicKey);
        } catch (\Throwable) {
            return false;
        }
    }
}
