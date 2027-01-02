/**
 * Public IMF directory of the licence service (api_externe.md section 3, licence SPEC sections 2 and 15).
 *
 * Verification: 1. remove "\r", trim; 2. armor "-----BEGIN FINANCIAL IMF DIRECTORY-----" (same label at the end)
 * or compact form, remove every blank; 3. exactly 3 segments; 4. header fmt === 1, alg === "Ed25519",
 * typ === "directory"; 5. signed message = ASCII bytes of segment1 + "." + segment2 as received (never
 * re-serialized, no context string); 6. key chosen by kid (configuration keys refused); 7. Ed25519 signature
 * (64 bytes); 8. only then decode the content (JSON object) and refuse an expired valid_until.
 */
import { createPublicKey, verify as cryptoVerify } from 'node:crypto';
import { CreditCommerceError } from './errors.js';
import { json } from './models.js';
import { USER_AGENT } from './version.js';

export const DIRECTORY_URL = 'https://licencef.qctgroup.net/api/v1/annuaire';
export const DIRECTORY_KEYS_URL = 'https://licencef.qctgroup.net/api/v1/keys';
export const DIRECTORY_LABEL = 'FINANCIAL IMF DIRECTORY';
export const DEFAULT_DIRECTORY_TTL = 86400;

/**
 * Pinned public keys (kid => Ed25519 base64url). The licence service recommends embedding the trusted keys in your
 * code rather than downloading them at each run. Add the new kid here (or in the options) when the publisher rotates.
 */
export const PRODUCTION_KEYS: Readonly<Record<string, string>> = {
  '2026-01': 'PniwM9q_nyDgaZs0JYfbIiuZBHwVvUA0X_kpwf9tt3A',
};

export type DirectoryErrorReason =
  | 'FORMAT_INVALIDE' | 'FMT_INCONNU' | 'ALG_NON_SUPPORTE' | 'TYPE_INATTENDU' | 'KID_INCONNU' | 'KID_REVOQUE'
  | 'SIGNATURE_INVALIDE' | 'CONTENU_INVALIDE' | 'ANNUAIRE_PERIME' | 'HTTP';

export class DirectoryError extends CreditCommerceError {
  override readonly kind: string = 'directory';
  readonly reason: DirectoryErrorReason;
  constructor(reason: DirectoryErrorReason, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.reason = reason;
  }
}

/** One IMF of the directory (section 3.4). */
export interface DirectoryEntry {
  /** "<installation>:<institution id>", also the <imf> segment of client://achats/<imf>/… */
  id: string;
  installation: string | null;
  institution: string | null;
  name: string;
  acronym: string | null;
  country: string | null;
  /** Address of the MOBILE client API. Not the external API: use externalApiUrl. */
  mobileApiUrl: string | null;
  /** api_externe (SIG 2.8.0); null for an older SIG: ask the IMF. */
  externalApiUrl: string | null;
  logo: string | null;
  installationPublicKey: string | null;
  /** Unknown codes are kept: the list can grow. */
  modules: string[];
  participantCode: string | null;
  activationMode: string | null;
  /** actif | indisponible */
  state: string | null;
  charter: Record<string, unknown> | null;
  raw: Record<string, unknown>;
}

export interface Directory {
  kid: string;
  issuedAt: string | null;
  validUntil: string | null;
  /** Minimum version of the members' app (not relevant for shops). */
  minimumVersion: string | null;
  entries: DirectoryEntry[];
}

export const isConfigKid = (kid: string): boolean => /(^|-)cfg-/.test(kid);

export const parseDirectoryEntry = (d: Record<string, unknown>): DirectoryEntry => ({
  id: json.nstr(d, 'installation_id') ?? json.nstr(d, 'institution') ?? '',
  installation: json.nstr(d, 'installation'),
  institution: json.nstr(d, 'institution'),
  name: json.nstr(d, 'nom') ?? '',
  acronym: json.nstr(d, 'sigle'),
  country: json.nstr(d, 'pays'),
  mobileApiUrl: json.nstr(d, 'url'),
  externalApiUrl: json.nstr(d, 'api_externe'),
  logo: json.nstr(d, 'logo'),
  installationPublicKey: json.nstr(d, 'cle_publique'),
  modules: json.strings(d, 'modules'),
  participantCode: json.nstr(d, 'code_participant'),
  activationMode: json.nstr(d, 'mode_activation'),
  state: json.nstr(d, 'etat'),
  charter: json.nobj(d, 'charte'),
  raw: d,
});

/** etat === "actif". */
export const isActive = (e: DirectoryEntry): boolean => e.state === 'actif';

/** The IMF announces the online purchase credit (hint only: the API answer remains the source of truth). */
export const offersCreditCommerce = (e: DirectoryEntry): boolean => e.modules.includes('credit_commerce');

/** Active IMFs offering the online purchase credit (section 3.5). */
export const creditCommerceImfs = (directory: Directory): DirectoryEntry[] => directory.entries.filter((e) => isActive(e) && offersCreditCommerce(e));

const B64URL = /^[A-Za-z0-9_-]*$/;
function b64urlDecode(s: string): Buffer {
  if (!B64URL.test(s) || s.length % 4 === 1) throw new DirectoryError('FORMAT_INVALIDE', 'Invalid base64url segment.');
  return Buffer.from(s, 'base64url');
}

interface Parsed { kid: string; segments: [string, string, string] }

function parseEnvelope(text: string): Parsed {
  text = text.replace(/\r/g, '').trim();
  let compact: string;
  if (text.startsWith('-----BEGIN ')) {
    const m = /^-----BEGIN ([A-Z ]+)-----\n([\s\S]+?)\n-----END \1-----$/.exec(text);
    if (!m) throw new DirectoryError('FORMAT_INVALIDE', 'Malformed armor.');
    if (m[1] !== DIRECTORY_LABEL) throw new DirectoryError('TYPE_INATTENDU', `Armor label is not ${DIRECTORY_LABEL}.`);
    compact = (m[2] ?? '').replace(/\s+/g, '');
  } else {
    compact = text.replace(/\s+/g, '');
  }
  const segments = compact.split('.');
  if (segments.length !== 3) throw new DirectoryError('FORMAT_INVALIDE', 'An envelope has exactly three segments.');
  let header: unknown;
  try { header = JSON.parse(b64urlDecode(segments[0]!).toString('utf8')); } catch (e) {
    if (e instanceof DirectoryError) throw e;
    throw new DirectoryError('FORMAT_INVALIDE', 'Header is not JSON.');
  }
  if (!json.isObj(header)) throw new DirectoryError('FORMAT_INVALIDE', 'Header is not an object.');
  if (header['fmt'] !== 1) throw new DirectoryError('FMT_INCONNU', 'Unknown envelope format (fmt).');
  if (header['alg'] !== 'Ed25519') throw new DirectoryError('ALG_NON_SUPPORTE', 'Unsupported algorithm.');
  if (header['typ'] !== 'directory') throw new DirectoryError('TYPE_INATTENDU', 'Envelope is not a directory.');
  if (typeof header['kid'] !== 'string' || header['kid'] === '') throw new DirectoryError('KID_INCONNU', 'Missing kid.');
  return { kid: header['kid'], segments: segments as [string, string, string] };
}

/** Kid announced in the header, without verifying anything. */
export const directoryKid = (text: string): string => parseEnvelope(text).kid;

/**
 * Verifies a directory envelope offline.
 * @param trustedKeys kid => base64url key (default: pinned production key)
 */
export function verifyDirectory(text: string, trustedKeys: Readonly<Record<string, string>> = PRODUCTION_KEYS, now: Date = new Date()): Directory {
  const { kid, segments } = parseEnvelope(text);
  if (isConfigKid(kid)) throw new DirectoryError('KID_INCONNU', `Key "${kid}" is a configuration key, refused for the directory.`);
  const keyB64 = trustedKeys[kid];
  if (!keyB64) throw new DirectoryError('KID_INCONNU', `Unknown signing key "${kid}": add it to the trusted keys.`);

  const publicKey = b64urlDecode(keyB64);
  const signature = b64urlDecode(segments[2]);
  if (publicKey.length !== 32 || signature.length !== 64) throw new DirectoryError('SIGNATURE_INVALIDE', 'Invalid key or signature length.');
  let valid = false;
  try {
    const key = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: keyB64 }, format: 'jwk' });
    valid = cryptoVerify(null, Buffer.from(`${segments[0]}.${segments[1]}`, 'ascii'), key, signature);
  } catch { valid = false; }
  if (!valid) throw new DirectoryError('SIGNATURE_INVALIDE', 'Invalid directory signature.');

  let content: unknown;
  try { content = JSON.parse(b64urlDecode(segments[1]).toString('utf8')); } catch (e) {
    throw new DirectoryError('CONTENU_INVALIDE', 'Directory content is not JSON.', { cause: e });
  }
  if (!json.isObj(content)) throw new DirectoryError('CONTENU_INVALIDE', 'Directory content is not an object.');
  const validUntil = json.nstr(content, 'valid_until');
  if (validUntil !== null) {
    const limit = Date.parse(validUntil);
    if (Number.isNaN(limit)) throw new DirectoryError('CONTENU_INVALIDE', 'Invalid valid_until.');
    if (limit < now.getTime()) throw new DirectoryError('ANNUAIRE_PERIME', 'The directory has expired (valid_until).');
  }
  const entries = Array.isArray(content['imf']) ? (content['imf'] as unknown[]).filter(json.isObj).map(parseDirectoryEntry) : [];
  return { kid, issuedAt: json.nstr(content, 'issued_at'), validUntil, minimumVersion: json.nstr(content, 'version_minimale'), entries };
}

/** Minimal async cache (Redis, KV...). The armored text is cached and re-verified at each load. */
export interface DirectoryCache {
  get(key: string): string | null | undefined | Promise<string | null | undefined>;
  set(key: string, value: string, ttlSeconds: number): void | Promise<void>;
}

export class InMemoryDirectoryCache implements DirectoryCache {
  readonly #items = new Map<string, { value: string; expiry: number }>();
  readonly #clock: () => number;
  constructor(clock: () => number = () => Date.now()) { this.#clock = clock; }
  get(key: string): string | null {
    const item = this.#items.get(key);
    if (!item || item.expiry <= this.#clock()) { this.#items.delete(key); return null; }
    return item.value;
  }
  set(key: string, value: string, ttlSeconds: number): void {
    this.#items.set(key, { value, expiry: this.#clock() + ttlSeconds * 1000 });
  }
}

export interface DirectoryClientOptions {
  url?: string;
  /** Pinned keys, kid => base64url (default: production key 2026-01). */
  trustedKeys?: Record<string, string>;
  /**
   * When the kid is not pinned, download GET /keys and accept a production, non-revoked key of that kid.
   * Weaker than pinning (it trusts TLS only). Default false. When /keys marks the kid of the envelope revoked
   * (revoked_at set, or status "revoked"), the directory is refused with reason KID_REVOQUE.
   */
  allowRemoteKeys?: boolean;
  keysUrl?: string;
  /** Cache TTL in seconds (default 24 h). valid_until is always enforced. */
  ttl?: number;
  cache?: DirectoryCache;
  language?: string;
  fetch?: typeof fetch;
  now?: () => Date;
  timeoutMs?: number;
}

const CACHE_KEY = 'stan_credit_commerce_directory';

/** Fetches, verifies and caches the directory. No authentication; 120 requests per minute per IP. */
export class DirectoryClient {
  readonly #o: Required<Pick<DirectoryClientOptions, 'url' | 'keysUrl' | 'ttl' | 'timeoutMs'>> & DirectoryClientOptions;
  readonly #keys: Record<string, string>;
  readonly #cache: DirectoryCache;
  readonly #fetch: typeof fetch;
  readonly #now: () => Date;

  constructor(options: DirectoryClientOptions = {}) {
    this.#o = { url: DIRECTORY_URL, keysUrl: DIRECTORY_KEYS_URL, ttl: DEFAULT_DIRECTORY_TTL, timeoutMs: 10000, ...options };
    this.#keys = { ...(options.trustedKeys ?? PRODUCTION_KEYS) };
    this.#cache = options.cache ?? new InMemoryDirectoryCache();
    this.#fetch = options.fetch ?? globalThis.fetch;
    this.#now = options.now ?? (() => new Date());
  }

  /** Verified directory, from the cache when fresh (re-verified), otherwise downloaded. */
  async fetch(forceRefresh = false): Promise<Directory> {
    if (!forceRefresh) {
      const cached = await this.#cache.get(CACHE_KEY);
      if (cached) {
        try { return await this.#verify(cached); } catch (e) { if (!(e instanceof DirectoryError)) throw e; }
      }
    }
    const body = await this.#getJson(this.#o.url);
    const armored = json.obj(body, 'data')['annuaire'];
    if (typeof armored !== 'string') throw new DirectoryError('FORMAT_INVALIDE', 'Response without data.annuaire.');
    const directory = await this.#verify(armored);
    await this.#cache.set(CACHE_KEY, armored, this.#o.ttl);
    return directory;
  }

  /** Active IMFs offering the online purchase credit, with their api_externe address (null: ask the IMF). */
  async creditCommerceImfs(forceRefresh = false): Promise<DirectoryEntry[]> {
    return creditCommerceImfs(await this.fetch(forceRefresh));
  }

  async #verify(armored: string): Promise<Directory> {
    const kid = directoryKid(armored);
    let keys: Record<string, string> = this.#keys;
    if (this.#o.allowRemoteKeys && !(kid in this.#keys)) {
      const remote = await this.#remoteKeys();
      if (remote.revoked.has(kid)) {
        throw new DirectoryError('KID_REVOQUE', `Signing key "${kid}" is revoked (GET /keys): the directory is refused.`);
      }
      keys = { ...remote.keys, ...this.#keys };
    }
    return verifyDirectory(armored, keys, this.#now());
  }

  /** Usable production keys of GET /keys, and the kids marked revoked (revoked_at set, or status "revoked"). */
  async #remoteKeys(): Promise<{ keys: Record<string, string>; revoked: Set<string> }> {
    const body = await this.#getJson(this.#o.keysUrl);
    const keys: Record<string, string> = {};
    const revoked = new Set<string>();
    const data = body['data'];
    for (const k of Array.isArray(data) ? data : []) {
      if (!json.isObj(k) || typeof k['kid'] !== 'string') continue;
      if (k['status'] === 'revoked' || (k['revoked_at'] ?? null) !== null) { revoked.add(k['kid']); continue; }
      if (typeof k['public_key'] !== 'string') continue;
      if ((k['alg'] ?? 'Ed25519') !== 'Ed25519' || k['environment'] !== 'production' || isConfigKid(k['kid'])) continue;
      keys[k['kid']] = k['public_key'];
    }
    return { keys, revoked };
  }

  async #getJson(url: string): Promise<Record<string, unknown>> {
    const headers: Record<string, string> = { Accept: 'application/json', 'User-Agent': USER_AGENT };
    if (this.#o.language) headers['Accept-Language'] = this.#o.language;
    let response: Response;
    try {
      response = await this.#fetch(url, { headers, signal: AbortSignal.timeout(this.#o.timeoutMs) });
    } catch (e) {
      throw new DirectoryError('HTTP', `Directory unreachable: ${e instanceof Error ? e.message : String(e)}`, { cause: e });
    }
    let body: unknown = null;
    try { body = JSON.parse(await response.text()); } catch { body = null; }
    if (response.status !== 200 || !json.isObj(body) || body['success'] !== true) {
      const err = json.isObj(body) ? json.obj(body, 'error') : {};
      const code = typeof err['code'] === 'string' ? err['code'] : `HTTP_${response.status}`;
      const retry = response.headers.get('retry-after');
      throw new DirectoryError('HTTP', `Directory error ${code} (HTTP ${response.status})${retry ? `, retry after ${retry} s` : ''}.`);
    }
    return body;
  }
}
