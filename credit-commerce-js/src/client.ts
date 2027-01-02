import { AccessBlockedError, ApiError, ConfigurationError, RateLimitError, TransportError, UnexpectedResponseError, errorFromResponse } from './errors.js';
import { assertIdempotencyKey, generateIdempotencyKey } from './idempotency.js';
import {
  customerToApi, itemToApi, json, parseCharter, parseCreditRequest, parseCreditReturn, parseDashboard, parseOffersResult, parsePage, parseSettlement,
  type Charter, type CreateRequestResult, type CreditRequest, type Customer, type Dashboard, type Item, type OffersResult, type Page,
  type ReturnResult, type Settlement,
} from './models.js';
import type { RequestStatus } from './status.js';
import { USER_AGENT } from './version.js';

export type Language = 'fr' | 'en' | 'es' | 'de' | 'it';

/** Log entry: never contains the key, bodies, consent links or customer data (api_externe.md section 15.8). */
export interface LogEntry {
  level: 'info' | 'warning';
  message: 'stan.credit_commerce.http';
  method: string;
  path: string;
  status?: number;
  durationMs: number;
  attempt: number;
  errorCode?: string;
  motif?: string;
}

export interface ClientOptions {
  /** Base address of the external API of the IMF, e.g. https://sig.imf.example/api/externe/v1 (directory field api_externe). */
  baseUrl: string;
  /** Application key (X-Api-Key). Server side only: never in a browser, a mobile app or a repository. */
  apiKey: string;
  /** Milliseconds per attempt (default 15000; doc: 10-15 s for creations, 5-10 s for reads). */
  timeoutMs?: number;
  /** Automatic retries on network errors, 429 TROP_DE_REQUETES and 500/502/503/504 (default 2). */
  maxRetries?: number;
  /** Accept-Language for the translated error.message. */
  language?: Language;
  /** Do not wait more than this many seconds for a Retry-After (default 60): throw instead. */
  maxRetryAfter?: number;
  /** Base delay of the exponential backoff in ms (default 1000). */
  retryBaseDelayMs?: number;
  /** Accept an http:// base URL (local tests only). */
  allowInsecureHttp?: boolean;
  /** Appended to the User-Agent, e.g. "my-shop-plugin/1.2". */
  userAgentSuffix?: string;
  /**
   * DANGEROUS: disables the browser check of the constructor. The check is already skipped in a Node runtime (even
   * with a jsdom / happy-dom shim: `process.versions.node` is defined), so only set this in an exotic test runner
   * that emulates a browser without Node. Never ship a browser bundle containing an API key.
   */
  allowBrowser?: boolean;
  /** Logger hook (no personal data is ever passed). */
  logger?: (entry: LogEntry) => void;
  /** Custom fetch (tests, proxies). Default: global fetch. */
  fetch?: typeof fetch;
  /** @internal sleeper for tests */
  sleep?: (ms: number) => Promise<void>;
}

export interface CreateRequestParams {
  orderReference: string;
  /** Order amount including taxes (send integers in CFA francs). */
  amount: number;
  /** Months, among the durations of the offer. */
  duration: number;
  /** 1 to 50 items. */
  items: Item[];
  /** https://… (http accepted in sandbox only). */
  returnUrl: string;
  /** Product code, required when the merchant has several products. */
  product?: string;
  /** application and/or page (default: both). */
  channels?: Array<'application' | 'page'>;
  customer?: Customer;
}

export interface ListRequestsFilters {
  status?: RequestStatus | (string & {});
  orderReference?: string;
  /** YYYY-MM-DD, created from this day 00:00. */
  from?: string;
  /** YYYY-MM-DD, created until this day 23:59:59. */
  to?: string;
  page?: number;
  /** 1 to 100 (20 by default). */
  perPage?: number;
}

export interface PeriodFilter { from?: string; to?: string }
export interface SettlementFilters extends PeriodFilter { page?: number; perPage?: number }
export interface IdempotencyOptions { idempotencyKey?: string }

interface Sent { status: number; headers: Record<string, string>; data: unknown; meta: Record<string, unknown> }

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Client of the online purchase credit API of ONE IMF (prefix /api/externe/v1, api_externe.md section 8).
 * Server side only (Node >= 18): it refuses to run in a browser.
 */
export class CreditCommerceClient {
  readonly baseUrl: string;
  readonly #apiKey: string;
  readonly #options: Required<Pick<ClientOptions, 'timeoutMs' | 'maxRetries' | 'maxRetryAfter' | 'retryBaseDelayMs'>> & ClientOptions;
  readonly #fetch: typeof fetch;
  readonly #sleep: (ms: number) => Promise<void>;

  constructor(options: ClientOptions) {
    if (!options?.allowBrowser && looksLikeBrowser() && options?.apiKey) {
      throw new ConfigurationError(
        'CreditCommerceClient must run on your server only: the API key must never reach a browser. Use @stan-financial/credit-commerce-widget in the browser, calling your own backend.',
      );
    }
    const baseUrl = String(options?.baseUrl ?? '').trim().replace(/\/+$/, '');
    let scheme = '';
    try { scheme = new URL(baseUrl).protocol; } catch { /* invalid */ }
    if (scheme !== 'https:' && !(scheme === 'http:' && options.allowInsecureHttp)) {
      throw new ConfigurationError('The base URL must be an https:// address (e.g. https://sig.imf.example/api/externe/v1).');
    }
    if (!options.apiKey || !options.apiKey.trim()) throw new ConfigurationError('The API key (X-Api-Key) is required.');
    if (options.language && !['fr', 'en', 'es', 'de', 'it'].includes(options.language)) {
      throw new ConfigurationError('language must be one of: fr, en, es, de, it.');
    }
    const f = options.fetch ?? globalThis.fetch;
    if (typeof f !== 'function') throw new ConfigurationError('No fetch implementation: use Node >= 18 or pass options.fetch.');
    this.baseUrl = baseUrl;
    this.#apiKey = options.apiKey;
    this.#options = { timeoutMs: 15000, maxRetries: 2, maxRetryAfter: 60, retryBaseDelayMs: 1000, ...options };
    this.#fetch = f;
    this.#sleep = options.sleep ?? defaultSleep;
  }

  /** Client for an IMF of the directory (field api_externe). Compare it with the address given by the IMF. */
  static fromDirectoryEntry(entry: { name: string; externalApiUrl: string | null }, apiKey: string, options: Omit<ClientOptions, 'baseUrl' | 'apiKey'> = {}): CreditCommerceClient {
    if (!entry.externalApiUrl) {
      throw new ConfigurationError(`The IMF "${entry.name}" publishes no api_externe address (SIG older than 2.8.0): ask the IMF for it.`);
    }
    return new CreditCommerceClient({ ...options, baseUrl: entry.externalApiUrl, apiKey });
  }

  /** Never print the key. */
  toJSON(): Record<string, unknown> {
    return { baseUrl: this.baseUrl, apiKey: `…${this.#apiKey.slice(-4)}` };
  }

  /** POST /commerce/offres — offers for an order amount, without any customer data. */
  async getOffers(params: { amount: number; product?: string; duration?: number }): Promise<OffersResult> {
    const body: Record<string, unknown> = { montant: params.amount };
    if (params.product != null) body['produit'] = params.product;
    if (params.duration != null) body['duree'] = params.duration;
    const res = await this.#send('POST', '/commerce/offres', {}, body);
    return parseOffersResult(asObject(res.data));
  }

  /**
   * POST /commerce/demandes — creates the credit request of an order. An Idempotency-Key is generated when none is
   * given: store `result.idempotencyKey` on the payment attempt and reuse it to replay after a network error.
   */
  async createRequest(params: CreateRequestParams, options: IdempotencyOptions = {}): Promise<CreateRequestResult> {
    const key = options.idempotencyKey != null ? assertIdempotencyKey(options.idempotencyKey) : generateIdempotencyKey();
    const body: Record<string, unknown> = { reference_commande: params.orderReference, montant: params.amount };
    if (params.product != null) body['produit'] = params.product;
    body['duree'] = params.duration;
    body['articles'] = params.items.map(itemToApi);
    body['url_retour'] = params.returnUrl;
    if (params.channels != null) body['canaux'] = params.channels;
    if (params.customer != null) {
      const client = customerToApi(params.customer);
      if (Object.keys(client).length > 0) body['client'] = client;
    }
    const res = await this.#send('POST', '/commerce/demandes', {}, body, key);
    return { request: parseCreditRequest(asObject(res.data)), idempotencyKey: key, replayed: isReplay(res) };
  }

  /** GET /commerce/demandes/{id} — full state (source of truth). */
  async getRequest(requestId: string): Promise<CreditRequest> {
    const res = await this.#send('GET', `/commerce/demandes/${encodeURIComponent(requestId)}`);
    return parseCreditRequest(asObject(res.data));
  }

  /** GET /commerce/demandes — requests of the merchant, most recent first (sandbox included). */
  async listRequests(filters: ListRequestsFilters = {}): Promise<Page<CreditRequest>> {
    const res = await this.#send('GET', '/commerce/demandes', {
      statut: filters.status, reference_commande: filters.orderReference, du: filters.from, au: filters.to, page: filters.page, par_page: filters.perPage,
    });
    return parsePage(res.data, res.meta, parseCreditRequest);
  }

  /** Iterates over every request matching the filters, page after page (100 per page by default). */
  async *iterateRequests(filters: Omit<ListRequestsFilters, 'page'> = {}): AsyncGenerator<CreditRequest> {
    let page = 1;
    for (;;) {
      const result = await this.listRequests({ perPage: 100, ...filters, page });
      yield* result.items;
      if (!result.hasNextPage) return;
      page += 1;
    }
  }

  /**
   * POST /commerce/demandes/{id}/annulation — cancels before disbursement. The Idempotency-Key is required but
   * not stored by the server; one is generated when none is given.
   */
  async cancelRequest(requestId: string, params: { reason?: string } = {}, options: IdempotencyOptions = {}): Promise<CreditRequest> {
    const key = options.idempotencyKey != null ? assertIdempotencyKey(options.idempotencyKey) : generateIdempotencyKey();
    const body: Record<string, unknown> = params.reason != null ? { motif: params.reason } : {};
    const res = await this.#send('POST', `/commerce/demandes/${encodeURIComponent(requestId)}/annulation`, {}, body, key);
    return parseCreditRequest(asObject(res.data));
  }

  /**
   * POST /commerce/demandes/{id}/retour — full (no amount) or partial return after disbursement.
   * Use a stable key per shop refund, e.g. "retour-<order>-<refund id>".
   */
  async createReturn(requestId: string, params: { reason: string; amount?: number }, options: IdempotencyOptions = {}): Promise<ReturnResult> {
    const key = options.idempotencyKey != null ? assertIdempotencyKey(options.idempotencyKey) : generateIdempotencyKey();
    const body: Record<string, unknown> = {};
    if (params.amount != null) body['montant'] = params.amount;
    body['motif'] = params.reason;
    const res = await this.#send('POST', `/commerce/demandes/${encodeURIComponent(requestId)}/retour`, {}, body, key);
    const data = asObject(res.data);
    return {
      request: parseCreditRequest(json.obj(data, 'demande')),
      return: parseCreditReturn(json.obj(data, 'retour')),
      idempotencyKey: key,
      replayed: isReplay(res),
    };
  }

  /**
   * GET /commerce/tableau-de-bord — aggregates of the period. Default: last 30 days. The period covers 367 days at
   * most: beyond a 366-day gap between `from` and `to`, the server pulls `from` back to `to` − 365 days (read
   * the period actually used in `dashboard.from` / `dashboard.to`).
   */
  async getDashboard(period: PeriodFilter = {}): Promise<Dashboard> {
    const res = await this.#send('GET', '/commerce/tableau-de-bord', { du: period.from, au: period.to });
    return parseDashboard(asObject(res.data));
  }

  /** GET /commerce/reglements — requests disbursed in the period (sandbox excluded), for reconciliation. */
  async listSettlements(filters: SettlementFilters = {}): Promise<Page<Settlement>> {
    const res = await this.#send('GET', '/commerce/reglements', { du: filters.from, au: filters.to, page: filters.page, par_page: filters.perPage });
    return parsePage(res.data, res.meta, parseSettlement);
  }

  async *iterateSettlements(filters: Omit<SettlementFilters, 'page'> = {}): AsyncGenerator<Settlement> {
    let page = 1;
    for (;;) {
      const result = await this.listSettlements({ perPage: 100, ...filters, page });
      yield* result.items;
      if (!result.hasNextPage) return;
      page += 1;
    }
  }

  /** GET /institution/charte — brand charter of the IMF of the application (key only, no scope). */
  async getCharter(): Promise<Charter> {
    const res = await this.#send('GET', '/institution/charte');
    return parseCharter(asObject(res.data));
  }

  async #send(method: string, path: string, query: Record<string, string | number | undefined | null> = {}, body?: Record<string, unknown>, idempotencyKey?: string): Promise<Sent> {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') params.append(k, String(v));
    const qs = params.toString();
    const url = `${this.baseUrl}${path}${qs ? `?${qs}` : ''}`;
    const headers: Record<string, string> = {
      'X-Api-Key': this.#apiKey,
      Accept: 'application/json',
      'User-Agent': USER_AGENT + (this.#options.userAgentSuffix ? ` ${this.#options.userAgentSuffix}` : ''),
    };
    if (this.#options.language) headers['Accept-Language'] = this.#options.language;
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
    let payload: string | undefined;
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }

    for (let attempt = 1; ; attempt += 1) {
      const started = Date.now();
      let response: Response;
      try {
        response = await this.#fetch(url, { method, headers, body: payload, redirect: 'manual', signal: AbortSignal.timeout(this.#options.timeoutMs) });
      } catch (error) {
        this.#log('warning', method, path, undefined, started, attempt, 'NETWORK');
        if (attempt <= this.#options.maxRetries) {
          await this.#sleep(this.#backoff(attempt));
          continue;
        }
        const reason = error instanceof Error ? error.message : String(error);
        throw new TransportError(`Network error while calling the IMF API: ${reason}`, idempotencyKey ?? null, { cause: error });
      }

      try {
        const result = await decode(response);
        this.#log('info', method, path, result.status, started, attempt);
        return result;
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        const motif = error.details['motif'];
        this.#log('warning', method, path, error.httpStatus, started, attempt, error.code, typeof motif === 'string' ? motif : undefined);
        const wait = this.#retryDelay(error, attempt);
        if (wait === null) throw error;
        await this.#sleep(wait);
      }
    }
  }

  #retryDelay(error: ApiError, attempt: number): number | null {
    if (attempt > this.#options.maxRetries || error instanceof AccessBlockedError || !error.retryable) return null;
    if (error instanceof RateLimitError) {
      const after = error.retryAfter ?? 1;
      return after <= this.#options.maxRetryAfter ? after * 1000 : null;
    }
    return this.#backoff(attempt);
  }

  #backoff(attempt: number): number {
    return this.#options.retryBaseDelayMs * 2 ** Math.min(attempt - 1, 3);
  }

  #log(level: LogEntry['level'], method: string, path: string, status: number | undefined, started: number, attempt: number, errorCode?: string, motif?: string): void {
    if (!this.#options.logger) return;
    const entry: LogEntry = { level, message: 'stan.credit_commerce.http', method, path, durationMs: Date.now() - started, attempt };
    if (status !== undefined) entry.status = status;
    if (errorCode !== undefined) entry.errorCode = errorCode;
    if (motif !== undefined) entry.motif = motif;
    try { this.#options.logger(entry); } catch { /* a logger must never break a payment */ }
  }
}

/**
 * A real browser: window and document exist and this is not a Node runtime. Test environments (jsdom, happy-dom)
 * run on Node, where process.versions.node is defined, so they are not treated as browsers.
 */
function looksLikeBrowser(): boolean {
  const g = globalThis as { window?: unknown; document?: unknown; process?: { versions?: { node?: unknown } } };
  if (typeof g.window === 'undefined' || typeof g.document === 'undefined') return false;
  return typeof g.process?.versions?.node !== 'string';
}

function asObject(data: unknown): Record<string, unknown> {
  return json.isObj(data) ? data : {};
}

function isReplay(res: Sent): boolean {
  return (res.headers['idempotent-replay'] ?? '').toLowerCase() === 'true';
}

async function decode(response: Response): Promise<Sent> {
  const status = response.status;
  const headers: Record<string, string> = {};
  response.headers.forEach((value, name) => { headers[name.toLowerCase()] = value; });
  const text = await response.text();
  let body: unknown = null;
  if (text !== '') {
    try { body = JSON.parse(text); } catch { body = null; }
  }
  if (!json.isObj(body)) {
    if (status >= 400) throw errorFromResponse(status, headers, null);
    throw new UnexpectedResponseError(`Unexpected non-JSON response (HTTP ${status}): check the base URL.`, status);
  }
  if (status >= 400 || body['success'] === false) throw errorFromResponse(status, headers, body);
  if (status < 200 || status >= 300 || !('data' in body)) throw new UnexpectedResponseError(`Unexpected response (HTTP ${status}): missing data.`, status);
  return { status, headers, data: body['data'], meta: json.isObj(body['meta']) ? body['meta'] : {} };
}
