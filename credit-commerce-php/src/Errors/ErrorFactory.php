<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Errors;

/**
 * Maps an error envelope to a typed exception (api_externe.md section 7.3).
 *
 * @internal
 */
final class ErrorFactory
{
    private const BY_CODE = [
        'CLE_MANQUANTE' => AuthenticationException::class,
        'CLE_INVALIDE' => AuthenticationException::class,
        'CLE_NON_AUTORISEE' => AuthenticationException::class,
        'CLE_DESACTIVEE' => AuthenticationException::class,
        'CLE_EXPIREE' => AuthenticationException::class,
        'APPLICATION_DESACTIVEE' => AuthenticationException::class,
        'APPLICATION_EXPIREE' => AuthenticationException::class,
        'IP_NON_AUTORISEE' => IpNotAllowedException::class,
        'PERMISSION_REFUSEE' => PermissionException::class,
        'MODULE_NON_AUTORISE' => LicenceException::class,
        'LICENCE_RESTREINTE' => LicenceException::class,
        'MARCHAND_INACTIF' => MerchantInactiveException::class,
        'IDEMPOTENCE_REQUISE' => IdempotencyRequiredException::class,
        'IDEMPOTENCE_CONFLIT' => IdempotencyConflictException::class,
        'ERREUR_VALIDATION' => ValidationException::class,
        'REGLE_METIER' => BusinessRuleException::class,
        'RESSOURCE_INTROUVABLE' => NotFoundException::class,
        'ROUTE_INCONNUE' => NotFoundException::class,
        'TROP_DE_REQUETES' => RateLimitException::class,
        'ACCES_BLOQUE' => AccessBlockedException::class,
        'ERREUR_INTERNE' => ServerException::class,
    ];

    /**
     * @param array<string, string> $headers lower-case names
     * @param array<array-key, mixed>|null $body decoded JSON body
     */
    public static function fromResponse(int $status, array $headers, ?array $body): ApiException
    {
        $error = is_array($body['error'] ?? null) ? $body['error'] : [];
        $code = is_string($error['code'] ?? null) ? $error['code'] : 'HTTP_'.$status;
        $message = is_string($error['message'] ?? null) ? $error['message'] : sprintf('HTTP error %d.', $status);
        /** @var array<string, mixed> $details */
        $details = is_array($error['details'] ?? null) ? $error['details'] : [];

        $requestId = $headers['x-request-id'] ?? null;
        $meta = $body['meta'] ?? null;
        if ($requestId === null && is_array($meta) && is_string($meta['request_id'] ?? null)) {
            $requestId = $meta['request_id'];
        }

        $class = self::BY_CODE[$code] ?? match (true) {
            $status >= 500 => ServerException::class,
            $status === 429 => RateLimitException::class,
            $status === 401 => AuthenticationException::class,
            $status === 404 => NotFoundException::class,
            default => ApiException::class,
        };

        return new $class($message, $status, $code, $details, $requestId, self::retryAfter($headers, $details), $headers);
    }

    /**
     * @param array<string, string> $headers
     * @param array<string, mixed> $details
     */
    private static function retryAfter(array $headers, array $details): ?int
    {
        $header = trim($headers['retry-after'] ?? '');
        if ($header !== '' && ctype_digit($header)) {
            return (int) $header;
        }
        if ($header !== '' && ($time = strtotime($header)) !== false) {
            return max(0, $time - time());
        }
        foreach (['reessayer_dans_secondes', 'reessayer_dans'] as $key) {
            if (is_int($details[$key] ?? null)) {
                return $details[$key];
            }
        }

        return null;
    }
}
