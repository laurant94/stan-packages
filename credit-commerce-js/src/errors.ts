/**
 * Errors thrown by the SDK. Every error extends CreditCommerceError and exposes a stable `kind`, identical in the
 * PHP SDK (ApiException::kind()).
 */

/** Base class of every error of this SDK. */
export class CreditCommerceError extends Error {
  readonly kind: string = 'error';
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = new.target.name;
  }
}

export interface ApiErrorInit {
  httpStatus: number;
  code: string;
  details?: Record<string, unknown>;
  requestId?: string | null;
  retryAfter?: number | null;
  headers?: Record<string, string>;
}

/**
 * Error returned by the IMF external API: {"success": false, "error": {code, message, details?}}.
 * Test `code` (stable, never translated); `message` is translated and must only be displayed or logged.
 */
export class ApiError extends CreditCommerceError {
  override readonly kind: string = 'api';
  /** HTTP status. */
  readonly httpStatus: number;
  /** error.code of the envelope, e.g. "REGLE_METIER". */
  readonly code: string;
  /** error.details ({} when absent). */
  readonly details: Record<string, unknown>;
  /** Request id when the server sends one (X-Request-Id or meta.request_id); the SIG API currently does not. */
  readonly requestId: string | null;
  /** Seconds to wait before retrying (Retry-After header or delay in details), when known. */
  readonly retryAfter: number | null;
  /** Response headers (lower-case names). */
  readonly headers: Record<string, string>;

  constructor(message: string, init: ApiErrorInit) {
    super(message);
    this.httpStatus = init.httpStatus;
    this.code = init.code;
    this.details = init.details ?? {};
    this.requestId = init.requestId ?? null;
    this.retryAfter = init.retryAfter ?? null;
    this.headers = init.headers ?? {};
  }

  /** True for errors that may succeed later with the same request (429 rate limit, 5xx). */
  get retryable(): boolean {
    return false;
  }
}

/** CLE_MANQUANTE, CLE_INVALIDE, CLE_NON_AUTORISEE, CLE_DESACTIVEE, CLE_EXPIREE, APPLICATION_DESACTIVEE, APPLICATION_EXPIREE. */
export class AuthenticationError extends ApiError { override readonly kind: string = 'authentication'; }
/** IP_NON_AUTORISEE (403): details.ip, details.niveau. */
export class IpNotAllowedError extends ApiError { override readonly kind: string = 'ip_not_allowed'; }
/** PERMISSION_REFUSEE (403): a scope is missing on the application. */
export class PermissionError extends ApiError { override readonly kind: string = 'permission'; }
/** MODULE_NON_AUTORISE or LICENCE_RESTREINTE (403). */
export class LicenceError extends ApiError { override readonly kind: string = 'licence'; }
/** MARCHAND_INACTIF (403): disable the payment method temporarily. */
export class MerchantInactiveError extends ApiError { override readonly kind: string = 'merchant_inactive'; }
/** IDEMPOTENCE_REQUISE (400). */
export class IdempotencyRequiredError extends ApiError { override readonly kind: string = 'idempotency_required'; }
/** IDEMPOTENCE_CONFLIT (409): key already used with another body. */
export class IdempotencyConflictError extends ApiError { override readonly kind: string = 'idempotency_conflict'; }
/** RESSOURCE_INTROUVABLE or ROUTE_INCONNUE (404). */
export class NotFoundError extends ApiError { override readonly kind: string = 'not_found'; }

/** ERREUR_VALIDATION (422): details.champs = {"<field>": ["message", ...]}. */
export class ValidationError extends ApiError {
  override readonly kind: string = 'validation';
  /** Field name (API name) => messages. */
  get fieldErrors(): Record<string, string[]> {
    const fields = this.details['champs'];
    const out: Record<string, string[]> = {};
    if (fields && typeof fields === 'object') {
      for (const [name, messages] of Object.entries(fields as Record<string, unknown>)) {
        out[name] = (Array.isArray(messages) ? messages : [messages]).filter((m): m is string => typeof m === 'string');
      }
    }
    return out;
  }
}

/** REGLE_METIER (403, 409 or 422): reason in details.motif (api_externe.md section 7.4). */
export class BusinessRuleError extends ApiError {
  override readonly kind: string = 'business_rule';
  /** details.motif, e.g. "annulation_impossible". */
  get reason(): string | null {
    const motif = this.details['motif'];
    return typeof motif === 'string' ? motif : null;
  }
  /** details.statut for annulation_impossible / retour_impossible / retour_en_cours. */
  get currentStatus(): string | null {
    const status = this.details['statut'];
    return typeof status === 'string' ? status : null;
  }
}

/** Values of details.motif for REGLE_METIER. `non_eligible` is the neutral reason (cause never disclosed). */
export const BusinessRuleReason = {
  MODULE_DISABLED: 'module_desactive',
  PRODUCT_NOT_ALLOWED: 'produit_non_autorise',
  PRODUCT_REQUIRED: 'produit_requis',
  PRODUCT_NOT_OPEN: 'produit_non_ouvert',
  AMOUNT_TOO_LOW: 'montant_trop_faible',
  AMOUNT_TOO_HIGH: 'montant_trop_eleve',
  MERCHANT_ORDER_CAP: 'plafond_marchand',
  DURATION_NOT_ALLOWED: 'duree_non_autorisee',
  USURY_RATE: 'taux_usure',
  OFFER_UNAVAILABLE: 'offre_indisponible',
  DAILY_CAP: 'plafond_journalier',
  MONTHLY_CAP: 'plafond_mensuel',
  CHANNEL_UNAVAILABLE: 'canal_indisponible',
  RETURN_URL_HTTPS: 'url_retour_https',
  CANCELLATION_IMPOSSIBLE: 'annulation_impossible',
  RETURN_IMPOSSIBLE: 'retour_impossible',
  RETURN_IN_PROGRESS: 'retour_en_cours',
  RETURN_AMOUNT_INVALID: 'montant_retour_invalide',
  RETURN_PERIOD_EXCEEDED: 'delai_retour_depasse',
  NOT_ELIGIBLE: 'non_eligible',
} as const;

/** TROP_DE_REQUETES (429): wait `retryAfter` seconds. */
export class RateLimitError extends ApiError {
  override readonly kind: string = 'rate_limit';
  override get retryable(): boolean { return true; }
}

/** ACCES_BLOQUE (429 then 403): IP banned or black-listed. Never retried automatically (retrying extends the ban). */
export class AccessBlockedError extends ApiError { override readonly kind: string = 'access_blocked'; }

/** ERREUR_INTERNE or any 5xx. Retry later with the same Idempotency-Key. */
export class ServerError extends ApiError {
  override readonly kind: string = 'server';
  override get retryable(): boolean { return [500, 502, 503, 504].includes(this.httpStatus); }
}

/** Network error or timeout: no HTTP response. Replay the call with the same `idempotencyKey`. */
export class TransportError extends CreditCommerceError {
  override readonly kind: string = 'transport';
  readonly idempotencyKey: string | null;
  constructor(message: string, idempotencyKey: string | null = null, options?: { cause?: unknown }) {
    super(message, options);
    this.idempotencyKey = idempotencyKey;
  }
}

/** The server answered something that is not the documented JSON envelope. */
export class UnexpectedResponseError extends CreditCommerceError {
  override readonly kind: string = 'unexpected_response';
  readonly httpStatus: number | null;
  constructor(message: string, httpStatus: number | null = null) {
    super(message);
    this.httpStatus = httpStatus;
  }
}

/** Invalid SDK usage detected locally (bad base URL, bad Idempotency-Key, use in a browser...). */
export class ConfigurationError extends CreditCommerceError { override readonly kind: string = 'configuration'; }

type ApiErrorClass = new (message: string, init: ApiErrorInit) => ApiError;

const BY_CODE: Record<string, ApiErrorClass> = {
  CLE_MANQUANTE: AuthenticationError,
  CLE_INVALIDE: AuthenticationError,
  CLE_NON_AUTORISEE: AuthenticationError,
  CLE_DESACTIVEE: AuthenticationError,
  CLE_EXPIREE: AuthenticationError,
  APPLICATION_DESACTIVEE: AuthenticationError,
  APPLICATION_EXPIREE: AuthenticationError,
  IP_NON_AUTORISEE: IpNotAllowedError,
  PERMISSION_REFUSEE: PermissionError,
  MODULE_NON_AUTORISE: LicenceError,
  LICENCE_RESTREINTE: LicenceError,
  MARCHAND_INACTIF: MerchantInactiveError,
  IDEMPOTENCE_REQUISE: IdempotencyRequiredError,
  IDEMPOTENCE_CONFLIT: IdempotencyConflictError,
  ERREUR_VALIDATION: ValidationError,
  REGLE_METIER: BusinessRuleError,
  RESSOURCE_INTROUVABLE: NotFoundError,
  ROUTE_INCONNUE: NotFoundError,
  TROP_DE_REQUETES: RateLimitError,
  ACCES_BLOQUE: AccessBlockedError,
  ERREUR_INTERNE: ServerError,
};

function parseRetryAfter(headers: Record<string, string>, details: Record<string, unknown>): number | null {
  const header = (headers['retry-after'] ?? '').trim();
  if (/^\d+$/.test(header)) return Number(header);
  if (header !== '') {
    const date = Date.parse(header);
    if (!Number.isNaN(date)) return Math.max(0, Math.round((date - Date.now()) / 1000));
  }
  for (const key of ['reessayer_dans_secondes', 'reessayer_dans']) {
    const v = details[key];
    if (typeof v === 'number' && Number.isInteger(v)) return v;
  }
  return null;
}

/** Maps an error envelope to a typed error (api_externe.md section 7.3). @internal */
export function errorFromResponse(status: number, headers: Record<string, string>, body: unknown): ApiError {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const error = (b['error'] && typeof b['error'] === 'object' ? b['error'] : {}) as Record<string, unknown>;
  const code = typeof error['code'] === 'string' ? error['code'] : `HTTP_${status}`;
  const message = typeof error['message'] === 'string' ? error['message'] : `HTTP error ${status}.`;
  const details = (error['details'] && typeof error['details'] === 'object' && !Array.isArray(error['details']) ? error['details'] : {}) as Record<string, unknown>;
  const meta = (b['meta'] && typeof b['meta'] === 'object' ? b['meta'] : {}) as Record<string, unknown>;
  const requestId = headers['x-request-id'] ?? (typeof meta['request_id'] === 'string' ? meta['request_id'] : null);

  const Cls: ApiErrorClass = BY_CODE[code]
    ?? (status >= 500 ? ServerError : status === 429 ? RateLimitError : status === 401 ? AuthenticationError : status === 404 ? NotFoundError : ApiError);

  return new Cls(message, { httpStatus: status, code, details, requestId, retryAfter: parseRetryAfter(headers, details), headers });
}
