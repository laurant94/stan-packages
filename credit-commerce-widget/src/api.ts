/**
 * Calls to the MERCHANT backend (never to the SIG, never with an API key). The backend uses the server SDK.
 *
 * Contract (see README):
 *   POST offersUrl  {amount, product?, duration?}          -> data of POST /commerce/offres (SDK: offers.raw)
 *   POST createUrl  {amount, duration, product, ...extra}  -> {id, statut, expire_le, liens: {page, application}}
 *   GET  statusUrl  ("{id}" replaced by the request id)    -> {id, statut, livraison: {autorisee}}
 */
import type { WireOffers, WireRequest } from './state.js';

export interface BackendOptions {
  offersUrl: string;
  createUrl: string;
  statusUrl: string;
  /** Extra headers, e.g. a CSRF token. Never an API key of the SIG. */
  headers?: Record<string, string>;
  /** Fetch credentials mode (default same-origin). */
  credentials?: RequestCredentials;
  fetch?: typeof fetch;
}

export class BackendError extends Error {
  constructor(message: string, readonly status: number | null, readonly body: unknown = null) {
    super(message);
    this.name = 'BackendError';
  }
}

async function call<T>(o: BackendOptions, method: 'GET' | 'POST', url: string, body?: unknown, signal?: AbortSignal, requireObject = false): Promise<T> {
  const f = o.fetch ?? globalThis.fetch.bind(globalThis);
  const headers: Record<string, string> = { Accept: 'application/json', ...(o.headers ?? {}) };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let response: Response;
  try {
    response = await f(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: o.credentials ?? 'same-origin', signal });
  } catch (error) {
    throw new BackendError(error instanceof Error ? error.message : 'Network error', null);
  }
  let data: unknown = null;
  try { data = await response.json(); } catch { data = null; }
  if (!response.ok) throw new BackendError(`HTTP ${response.status}`, response.status, data);
  // Accept both the raw object and the SIG envelope {"success", "data"} forwarded as is.
  if (data && typeof data === 'object' && 'success' in data && 'data' in data) data = (data as { data: unknown }).data;
  if (requireObject && (!data || typeof data !== 'object' || Array.isArray(data))) {
    throw new BackendError(`Invalid response (HTTP ${response.status}, not a JSON object)`, response.status, data);
  }
  return data as T;
}

/**
 * A 2xx answer that is not a JSON object (HTML error page of a proxy, login page, empty body) is an error, not
 * "no offer": the widget shows its retry message and emits stan:error instead of hiding itself silently.
 */
export const fetchOffers = (o: BackendOptions, body: { amount: number; product?: string; duration?: number }, signal?: AbortSignal) =>
  call<WireOffers>(o, 'POST', o.offersUrl, body, signal, true);

export async function createRequest(o: BackendOptions, body: Record<string, unknown>): Promise<WireRequest> {
  const r = await call<WireRequest>(o, 'POST', o.createUrl, body);
  if (!r || typeof r.id !== 'string' || typeof r.statut !== 'string') throw new BackendError('Invalid create response', 200, r);
  return r;
}

export async function fetchStatus(o: BackendOptions, id: string, signal?: AbortSignal): Promise<WireRequest> {
  const url = o.statusUrl.includes('{id}') ? o.statusUrl.replace('{id}', encodeURIComponent(id)) : `${o.statusUrl.replace(/\/$/, '')}/${encodeURIComponent(id)}`;
  const r = await call<WireRequest>(o, 'GET', url, undefined, signal);
  if (!r || typeof r.statut !== 'string') throw new BackendError('Invalid status response', 200, r);
  return { ...r, id: typeof r.id === 'string' ? r.id : id };
}
