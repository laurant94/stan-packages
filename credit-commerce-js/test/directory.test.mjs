import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import {
  DIRECTORY_KEYS_URL, DIRECTORY_URL, DirectoryClient, DirectoryError, InMemoryDirectoryCache, PRODUCTION_KEYS, creditCommerceImfs, isActive,
  offersCreditCommerce, verifyDirectory,
} from '../dist/esm/index.js';
import { fixture, mockFetch } from './helpers.mjs';

const v = fixture('directory/directory-vector.json');
const now = new Date(v.now);
const keys = { [v.kid]: v.public_key };
const b64 = (s) => Buffer.from(s).toString('base64url');
const reason = (fn) => { try { fn(); return null; } catch (e) { assert.ok(e instanceof DirectoryError, String(e)); return e.reason; } };
const areason = async (p) => { try { await p; return null; } catch (e) { assert.ok(e instanceof DirectoryError, String(e)); return e.reason; } };

const canonical = (x) => {
  if (Array.isArray(x)) return `[${x.map(canonical).join(',')}]`;
  if (x && typeof x === 'object') {
    const ks = Object.keys(x).filter((k) => x[k] !== null && x[k] !== undefined).sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
    return `{${ks.map((k) => `${JSON.stringify(k)}:${canonical(x[k])}`).join(',')}}`;
  }
  return JSON.stringify(x);
};
function keypair() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return { pub: publicKey.export({ format: 'jwk' }).x, privateKey };
}
function seal(content, privateKey, kid, header, armor = true) {
  const h = b64(JSON.stringify(header ?? { fmt: 1, alg: 'Ed25519', kid, typ: 'directory' }));
  const p = b64(canonical(content));
  const compact = `${h}.${p}.${sign(null, Buffer.from(`${h}.${p}`), privateKey).toString('base64url')}`;
  return armor ? `-----BEGIN FINANCIAL IMF DIRECTORY-----\n${compact.match(/.{1,64}/g).join('\n')}\n-----END FINANCIAL IMF DIRECTORY-----` : compact;
}

test('shared vector verifies', () => {
  const d = verifyDirectory(v.armored, keys, now);
  assert.equal(d.kid, v.kid);
  assert.equal(d.entries.length, v.expected.entries);
  assert.equal(d.validUntil, v.expected.valid_until);
  const imfs = creditCommerceImfs(d);
  assert.deepEqual(imfs.map((e) => e.id), v.expected.credit_commerce_imfs);
  assert.equal(imfs[0].externalApiUrl, v.expected.api_externe);
  assert.notEqual(imfs[0].mobileApiUrl, imfs[0].externalApiUrl);
  const old = d.entries.find((e) => e.id === '5c8d9e0f-0000-4000-8000-000000000000:1');
  assert.equal(old.externalApiUrl, null);
  assert.equal(offersCreditCommerce(old), false);
  const withdrawn = d.entries.find((e) => e.id === '7a1b2c3d-0000-4000-8000-000000000000:3');
  assert.equal(offersCreditCommerce(withdrawn), true);
  assert.equal(isActive(withdrawn), false);
  assert.ok(withdrawn.modules.includes('futur_module'));
});

test('compact form and CRLF are accepted', () => {
  const compact = v.armored.replace(/-----[A-Z ]+-----|\s+/g, '');
  assert.equal(verifyDirectory(compact, keys, now).entries.length, 3);
  assert.equal(verifyDirectory(`  ${v.armored.replace(/\n/g, '\r\n')}\n`, keys, now).entries.length, 3);
});

test('expired, unknown kid with production keys, tampered content', () => {
  assert.equal(reason(() => verifyDirectory(v.armored, keys, new Date('2027-01-04T10:00:01Z'))), 'ANNUAIRE_PERIME');
  assert.equal(reason(() => verifyDirectory(v.armored, undefined, now)), 'KID_INCONNU');
  assert.ok('2026-01' in PRODUCTION_KEYS);
  const parts = v.armored.replace(/-----[A-Z ]+-----|\s+/g, '').split('.');
  const content = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
  content.imf[1].modules.push('credit_commerce');
  parts[1] = b64(JSON.stringify(content));
  assert.equal(reason(() => verifyDirectory(parts.join('.'), keys, now)), 'SIGNATURE_INVALIDE');
});

test('generated keypair and header checks', () => {
  const { pub, privateKey } = keypair();
  const content = { issued_at: '2026-12-31T00:00:00Z', valid_until: '2027-01-07T00:00:00Z', imf: [{ installation_id: 'a:1', nom: 'Test', etat: 'actif', modules: ['credit_commerce'], api_externe: 'https://sig.test.example/api/externe/v1' }] };
  const k = { k1: pub };
  assert.equal(creditCommerceImfs(verifyDirectory(seal(content, privateKey, 'k1'), k, now))[0].externalApiUrl, 'https://sig.test.example/api/externe/v1');
  assert.equal(reason(() => verifyDirectory(seal(content, privateKey, 'k1'), { k1: keypair().pub }, now)), 'SIGNATURE_INVALIDE');
  assert.equal(reason(() => verifyDirectory(seal(content, privateKey, 'k1', { fmt: 2, alg: 'Ed25519', kid: 'k1', typ: 'directory' }), k, now)), 'FMT_INCONNU');
  assert.equal(reason(() => verifyDirectory(seal(content, privateKey, 'k1', { fmt: 1, alg: 'RS256', kid: 'k1', typ: 'directory' }), k, now)), 'ALG_NON_SUPPORTE');
  assert.equal(reason(() => verifyDirectory(seal(content, privateKey, 'k1', { fmt: 1, alg: 'Ed25519', kid: 'k1', typ: 'licence' }), k, now)), 'TYPE_INATTENDU');
  assert.equal(reason(() => verifyDirectory(seal(content, privateKey, 'k2'), k, now)), 'KID_INCONNU');
  assert.equal(reason(() => verifyDirectory(seal(content, privateKey, 'cfg-2026-01'), { 'cfg-2026-01': pub }, now)), 'KID_INCONNU');
  assert.equal(reason(() => verifyDirectory('a.b', k, now)), 'FORMAT_INVALIDE');
  assert.equal(reason(() => verifyDirectory('-----BEGIN FINANCIAL IMF DIRECTORY-----\nabc\n-----END FINANCIAL LICENCE-----', k, now)), 'FORMAT_INVALIDE');
  assert.equal(reason(() => verifyDirectory(seal(content, privateKey, 'k1').replaceAll('FINANCIAL IMF DIRECTORY', 'FINANCIAL LICENCE'), k, now)), 'TYPE_INATTENDU');
  const h = b64('{"fmt":1,"alg":"Ed25519","kid":"k1","typ":"directory"}');
  const p = b64('[1,2]');
  assert.equal(reason(() => verifyDirectory(`${h}.${p}.${sign(null, Buffer.from(`${h}.${p}`), privateKey).toString('base64url')}`, k, now)), 'CONTENU_INVALIDE');
});

test('client fetches, caches and re-verifies', async () => {
  const fetch = mockFetch().json(200, v.response);
  let clock = new Date(v.now);
  const client = new DirectoryClient({ trustedKeys: keys, fetch, language: 'en', now: () => clock, cache: new InMemoryDirectoryCache(() => 0) });
  assert.equal((await client.creditCommerceImfs()).length, 1);
  assert.equal(fetch.last().url, DIRECTORY_URL);
  assert.equal(fetch.last().headers['accept-language'], 'en');
  assert.equal((await client.creditCommerceImfs()).length, 1);
  assert.equal(fetch.calls.length, 1);
  clock = new Date('2027-01-05T00:00:00Z');
  fetch.json(200, v.response);
  assert.equal(await areason(client.fetch()), 'ANNUAIRE_PERIME');
  assert.equal(fetch.calls.length, 2);
});

test('remote keys when allowed; revoked refused', async () => {
  let fetch = mockFetch().json(200, v.response).json(200, v.keys_response);
  assert.equal((await new DirectoryClient({ trustedKeys: {}, allowRemoteKeys: true, fetch, now: () => now }).fetch()).entries.length, 3);
  assert.equal(fetch.last().url, DIRECTORY_KEYS_URL);

  const revoked = structuredClone(v.keys_response);
  revoked.data[0].status = 'revoked';
  fetch = mockFetch().json(200, v.response).json(200, revoked);
  assert.equal(await areason(new DirectoryClient({ trustedKeys: {}, allowRemoteKeys: true, fetch, now: () => now }).fetch()), 'KID_REVOQUE');
});

test('remote key with revoked_at set: KID_REVOQUE for the matching kid only', async () => {
  const revoked = structuredClone(v.keys_response);
  revoked.data[0].revoked_at = '2027-01-01T00:00:00Z'; // status still "active": revoked_at is enough
  let fetch = mockFetch().json(200, v.response).json(200, revoked);
  const error = await new DirectoryClient({ trustedKeys: {}, allowRemoteKeys: true, fetch, now: () => now }).fetch().catch((e) => e);
  assert.ok(error instanceof DirectoryError);
  assert.equal(error.reason, 'KID_REVOQUE');
  assert.equal(error.kind, 'directory');

  // another kid is revoked: the envelope kid is simply unknown
  const other = structuredClone(v.keys_response);
  other.data[0].kid = 'old-2025';
  other.data[0].revoked_at = '2026-01-01T00:00:00Z';
  fetch = mockFetch().json(200, v.response).json(200, other);
  assert.equal(await areason(new DirectoryClient({ trustedKeys: {}, allowRemoteKeys: true, fetch, now: () => now }).fetch()), 'KID_INCONNU');

  // pinned keys win: /keys is not even downloaded
  fetch = mockFetch().json(200, v.response);
  assert.equal((await new DirectoryClient({ trustedKeys: keys, allowRemoteKeys: true, fetch, now: () => now }).fetch()).kid, v.kid);
  assert.equal(fetch.calls.length, 1);
});

test('HTTP errors are reported', async () => {
  const fetch = mockFetch().json(429, { success: false, data: null, error: { code: 'LIMITE_DEBIT', message: 'Trop de requêtes' } }, { 'Retry-After': '30' });
  await assert.rejects(new DirectoryClient({ fetch }).fetch(), (e) => e instanceof DirectoryError && e.reason === 'HTTP' && /LIMITE_DEBIT/.test(e.message) && /30/.test(e.message));
});
