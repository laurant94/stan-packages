/**
 * Webhook verification (api_externe.md section 11.5):
 * X-Signature = "sha256=" + hex(HMAC-SHA256(secret, X-Timestamp + "." + raw body)), secret used as is ("whsec_..."),
 * constant-time comparison, timestamp tolerance of 5 minutes by default.
 *
 * Always pass the RAW body: express.raw({ type: 'application/json' }) in Express, `await request.text()` in a
 * Next.js route handler, rawBody in NestJS. Never a re-serialized JSON.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ConfigurationError, CreditCommerceError } from './errors.js';
import {
  json, parseCreditRequest, parseCreditReturn, parseMembership, parseRequestRef,
  type CreditRequest, type CreditReturn, type Membership, type RequestRef,
} from './models.js';

export const EventType = {
  RequestCreated: 'credit_commerce.demande.creee',
  RequestCustomerAgreed: 'credit_commerce.demande.accord_client',
  RequestUnderReview: 'credit_commerce.demande.en_etude',
  RequestApproved: 'credit_commerce.demande.approuvee',
  RequestRefused: 'credit_commerce.demande.refusee',
  RequestDisbursed: 'credit_commerce.demande.debloquee',
  RequestDisbursementFailed: 'credit_commerce.demande.echec_deblocage',
  RequestDeliveryAuthorized: 'credit_commerce.demande.livraison_autorisee',
  RequestCancelled: 'credit_commerce.demande.annulee',
  RequestExpired: 'credit_commerce.demande.expiree',
  MembershipCreated: 'credit_commerce.adhesion.creee',
  MembershipValidated: 'credit_commerce.adhesion.validee',
  MembershipRefused: 'credit_commerce.adhesion.refusee',
  ReturnRequested: 'credit_commerce.retour.demande',
  ReturnPending: 'credit_commerce.retour.en_attente',
  ReturnExecuted: 'credit_commerce.retour.effectue',
  ReturnRejected: 'credit_commerce.retour.rejete',
  /** Shared by default by the IMF; never emitted in sandbox. */
  CreditSettled: 'credit_commerce.credit.solde',
  /** Only if the IMF shares it; never emitted in sandbox. */
  InstalmentPaid: 'credit_commerce.echeance.payee',
  /** Only if the IMF shares it; never emitted in sandbox. */
  InstalmentLate: 'credit_commerce.echeance.en_retard',
} as const;
export type EventType = (typeof EventType)[keyof typeof EventType];
export const ALL_EVENT_TYPES: readonly EventType[] = Object.values(EventType);
/** Events whose "demande" is only {id, reference_commande, statut}. */
export const SHORT_REQUEST_EVENTS: readonly string[] = [EventType.CreditSettled, EventType.InstalmentPaid, EventType.InstalmentLate];

export const DEFAULT_TOLERANCE = 300;
/** Keep processed event ids long enough to cover the retries (1 min ... 24 h) and manual replays. */
export const DEFAULT_REPLAY_TTL = 7 * 24 * 3600;

export type WebhookVerificationReason =
  | 'missing_header' | 'invalid_timestamp' | 'timestamp_out_of_tolerance' | 'signature_mismatch' | 'invalid_payload' | 'event_id_mismatch';

/** The webhook must be refused with HTTP 401. */
export class WebhookVerificationError extends CreditCommerceError {
  override readonly kind: string = 'webhook_verification';
  readonly reason: WebhookVerificationReason;
  constructor(reason: WebhookVerificationReason, message: string) {
    super(message);
    this.reason = reason;
  }
}

/** echeance of echeance.payee / echeance.en_retard (personal data: restricted access, limited retention). */
export interface Instalment {
  number: number; date: string | null; amount: number | null; status: string | null; paidAt: string | null;
  late: boolean | null; remainingDue: number | null; daysLate: number | null; raw: Record<string, unknown>;
}

/** Verified event {id, type, cree_le, donnees}. Order not guaranteed, duplicates possible: deduplicate on `id`. */
export interface WebhookEvent {
  id: string;
  type: EventType | (string & {});
  /** Date of the event (not of the attempt). */
  createdAt: string | null;
  /** donnees, unchanged. */
  data: Record<string, unknown>;
  /** Full request for demande.*, adhesion.* and retour.* events. */
  request: CreditRequest | null;
  /** {id, reference_commande, statut}: always set. */
  requestRef: RequestRef;
  membership: Membership | null;
  return: CreditReturn | null;
  /** credit.solde: credit.solde_le */
  creditSettledAt: string | null;
  instalment: Instalment | null;
  deliveryAttempt: number;
}

/**
 * One secret, or several during a rotation (current first, then the previous one): the signature is accepted when
 * it matches any of them. Each candidate is compared in constant time.
 */
export type WebhookSecret = string | readonly string[];

function secretList(secret: WebhookSecret): string[] {
  if (typeof secret === 'string') return [secret];
  const list = Array.isArray(secret) ? secret.filter((s): s is string => typeof s === 'string' && s !== '') : [];
  if (list.length === 0) throw new ConfigurationError('No webhook secret configured.');
  return list;
}

export type HeadersLike = Headers | Record<string, string | string[] | undefined> | { get(name: string): string | null | undefined };

function header(headers: HeadersLike, name: string): string {
  if (typeof (headers as { get?: unknown }).get === 'function') {
    const v = (headers as { get(n: string): string | null | undefined }).get(name);
    return (v ?? '').trim();
  }
  const wanted = name.toLowerCase();
  for (const [k, v] of Object.entries(headers as Record<string, string | string[] | undefined>)) {
    if (k.toLowerCase() === wanted) return (Array.isArray(v) ? v[0] ?? '' : v ?? '').trim();
  }
  return '';
}

function toBuffer(body: string | Uint8Array | ArrayBuffer): Buffer {
  if (typeof body === 'string') return Buffer.from(body, 'utf8');
  if (body instanceof ArrayBuffer) return Buffer.from(body);
  return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
}

/** Computes the X-Signature value (useful to test your endpoint). */
export function signWebhook(secret: string, timestamp: number, rawBody: string | Uint8Array | ArrayBuffer): string {
  return 'sha256=' + createHmac('sha256', secret).update(Buffer.concat([Buffer.from(`${timestamp}.`), toBuffer(rawBody)])).digest('hex');
}

/**
 * Low-level check of the signature only. Throws WebhookVerificationError.
 * @param secret one secret, or a list (rotation: current first, then the previous one)
 */
export function verifyWebhookSignature(rawBody: string | Uint8Array | ArrayBuffer, timestamp: string, signature: string, secret: WebhookSecret, options: { tolerance?: number; now?: number } = {}): void {
  if (!/^\d{1,12}$/.test(timestamp)) throw new WebhookVerificationError('invalid_timestamp', 'X-Timestamp is not a Unix timestamp.');
  const now = options.now ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - Number(timestamp)) > (options.tolerance ?? DEFAULT_TOLERANCE)) {
    throw new WebhookVerificationError('timestamp_out_of_tolerance', 'X-Timestamp is outside the tolerance: check the clock (NTP).');
  }
  const given = Buffer.from(signature.trim());
  let matched = false;
  for (const candidate of secretList(secret)) {
    const expected = Buffer.from(signWebhook(candidate, Number(timestamp), rawBody));
    if (given.length === expected.length && timingSafeEqual(given, expected)) matched = true;
  }
  if (!matched) throw new WebhookVerificationError('signature_mismatch', 'Invalid webhook signature.');
}

/** Parses a decoded event body (after verification). */
export function parseWebhookEvent(payload: Record<string, unknown>, deliveryAttempt = 1): WebhookEvent {
  const type = json.str(payload, 'type');
  const data = json.obj(payload, 'donnees');
  const demande = json.obj(data, 'demande');
  const short = SHORT_REQUEST_EVENTS.includes(type) || !('livraison' in demande);
  const credit = json.nobj(data, 'credit');
  const e = json.nobj(data, 'echeance');
  return {
    id: json.str(payload, 'id'),
    type,
    createdAt: json.nstr(payload, 'cree_le'),
    data,
    request: short ? null : parseCreditRequest(demande),
    requestRef: parseRequestRef(demande),
    membership: json.isObj(data['adhesion']) ? parseMembership(data['adhesion']) : null,
    return: json.isObj(data['retour']) ? parseCreditReturn(data['retour']) : null,
    creditSettledAt: credit ? json.nstr(credit, 'solde_le') : null,
    instalment: e ? {
      number: json.nnum(e, 'numero') ?? 0, date: json.nstr(e, 'date'), amount: json.nnum(e, 'montant'), status: json.nstr(e, 'statut'),
      paidAt: json.nstr(e, 'reglee_le'), late: typeof e['en_retard'] === 'boolean' ? e['en_retard'] : null,
      remainingDue: json.nnum(e, 'reste_du'), daysLate: json.nnum(e, 'jours_de_retard'), raw: e,
    } : null,
    deliveryAttempt,
  };
}

/**
 * Verifies the signature and returns the parsed event. Throws WebhookVerificationError (answer 401).
 *
 * @param rawBody raw body (string, Buffer, Uint8Array)
 * @param headers Headers, Express `req.headers`, or any object with get()
 * @param secret the whsec_… secret, or a list during a rotation (current first, then the previous one)
 */
export function verifyWebhook(rawBody: string | Uint8Array | ArrayBuffer, headers: HeadersLike, secret: WebhookSecret, options: { tolerance?: number; now?: number } = {}): WebhookEvent {
  const signature = header(headers, 'X-Signature');
  const timestamp = header(headers, 'X-Timestamp');
  if (!signature || !timestamp) throw new WebhookVerificationError('missing_header', 'Missing X-Signature or X-Timestamp header.');
  verifyWebhookSignature(rawBody, timestamp, signature, secret, options);

  let payload: unknown;
  try { payload = JSON.parse(toBuffer(rawBody).toString('utf8')); } catch { payload = null; }
  if (!json.isObj(payload) || typeof payload['id'] !== 'string' || typeof payload['type'] !== 'string') {
    throw new WebhookVerificationError('invalid_payload', 'The webhook body is not a valid event.');
  }
  const eventId = header(headers, 'X-Event-Id');
  if (eventId && eventId !== payload['id']) throw new WebhookVerificationError('event_id_mismatch', 'X-Event-Id differs from the id of the body.');
  const attempt = Number.parseInt(header(headers, 'X-Delivery-Attempt') || '1', 10);
  return parseWebhookEvent(payload, Number.isFinite(attempt) && attempt > 0 ? attempt : 1);
}

/**
 * Store of processed X-Event-Id values (deduplication of deliveries and replays).
 *
 * claim() MUST be atomic: record the id and tell whether it was already there in ONE operation, so that two
 * concurrent deliveries of the same event cannot both get true. Good implementations: Redis
 * `SET key 1 NX EX ttl` (true when the reply is "OK"), an INSERT into a table with a unique index (true when one
 * row was inserted), Memcached `add`. A "get then set" implementation (two round trips) is NOT atomic: it still
 * works with the 0.1.0 contract (same signature) but lets concurrent duplicates through, so keep your processing
 * idempotent by status anyway.
 *
 * Returns true the first time, false for a duplicate delivery or a replay (answer 2xx without reprocessing).
 */
export interface ReplayStore {
  /** Atomically records eventId for ttlSeconds; true the first time, false when it was already recorded. */
  claim(eventId: string, ttlSeconds: number): boolean | Promise<boolean>;
}

/** Process-local store (tests, single-instance servers). Atomic within one process (synchronous Map). */
export class InMemoryReplayStore implements ReplayStore {
  readonly #seen = new Map<string, number>();
  readonly #clock: () => number;
  constructor(clock: () => number = () => Math.floor(Date.now() / 1000)) {
    this.#clock = clock;
  }
  claim(eventId: string, ttlSeconds: number): boolean {
    const now = this.#clock();
    for (const [id, expiry] of this.#seen) if (expiry <= now) this.#seen.delete(id);
    if (this.#seen.has(eventId)) return false;
    this.#seen.set(eventId, now + ttlSeconds);
    return true;
  }
}

/**
 * Replay protection: true the first time an event id is seen (delegates to the atomic store.claim()).
 */
export async function claimOnce(event: Pick<WebhookEvent, 'id'>, store: ReplayStore, ttlSeconds = DEFAULT_REPLAY_TTL): Promise<boolean> {
  return store.claim(event.id, ttlSeconds);
}
