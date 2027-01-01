#!/usr/bin/env node
// Regenerates the cryptographic test vectors shared by the PHP and JS test suites:
//   spec/fixtures/webhooks/*.json      webhook deliveries signed with a fictional secret
//   spec/fixtures/directory/*.json     a signed IMF directory (test key, NOT the production key)
//
// Usage: node spec/tools/generate-vectors.mjs
// Everything here is fictional test data. The Ed25519 seed below is a public TEST seed: never trust it in production.
import { createHmac, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const readJson = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const write = (p, o) => writeFileSync(join(root, p), JSON.stringify(o, null, 2) + '\n');

// ---------------------------------------------------------------- webhooks
// Fictional secret: "whsec_" + 40 characters, like the SIG (doc section 11.1).
const SECRET = 'whsec_TEST0000000000000000000000000000000000';
const TIMESTAMP = 1798818472; // 2027-01-01T15:47:52Z
// The SIG serialises with JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES (compact): JSON.stringify matches that.
const body = (o) => JSON.stringify(o);
const signature = (ts, raw) => 'sha256=' + createHmac('sha256', SECRET).update(`${ts}.${raw}`).digest('hex');

const full = readJson('api/request-get.response.json').data; // livraison_autorisee
const created = { ...readJson('api/request-create.response.json').data, liens: null };
const disbursed = { ...full, statut: 'debloquee', livraison: { regle: 'immediate', autorisee: false, autorisee_le: null } };
const refused = { ...created, statut: 'refusee', consentement: { canal: 'page', le: '2027-01-01T15:48:10+00:00' }, decision: { mode: 'automatique', le: '2027-01-01T15:48:11+00:00', motif: 'non_eligible' } };
const failed = { ...created, statut: 'echec_deblocage', consentement: { canal: 'application', le: '2027-01-01T15:47:51+00:00' }, decision: { mode: 'automatique', le: '2027-01-01T15:47:52+00:00', motif: null }, echec: { code: 'solde_insuffisant' } };
const membership = { statut: 'en_attente_validation', validation: 'manuelle', creee_le: '2027-01-01T15:49:00+00:00', validee_le: null, refusee_le: null };
const awaitingMembership = { ...created, statut: 'en_attente_adhesion', consentement: { canal: 'page', le: '2027-01-01T15:49:00+00:00' }, adhesion: membership };
const ret = readJson('api/request-return.response.json').data;
const ref = (statut) => ({ id: full.id, reference_commande: full.reference_commande, statut });

const events = [
  ['demande-creee', 'credit_commerce.demande.creee', '2027-01-01T15:47:49+00:00', { demande: created }],
  ['demande-refusee', 'credit_commerce.demande.refusee', '2027-01-01T15:48:11+00:00', { demande: refused }],
  ['demande-debloquee', 'credit_commerce.demande.debloquee', '2027-01-01T15:47:52+00:00', { demande: disbursed }],
  ['demande-echec-deblocage', 'credit_commerce.demande.echec_deblocage', '2027-01-01T15:47:52+00:00', { demande: failed }],
  ['demande-livraison-autorisee', 'credit_commerce.demande.livraison_autorisee', '2027-01-01T15:47:52+00:00', { demande: full }],
  ['adhesion-creee', 'credit_commerce.adhesion.creee', '2027-01-01T15:49:00+00:00', { demande: awaitingMembership, adhesion: membership }],
  ['retour-effectue', 'credit_commerce.retour.effectue', '2027-01-01T15:47:53+00:00', { demande: ret.demande, retour: ret.retour }],
  ['credit-solde', 'credit_commerce.credit.solde', '2027-07-01T09:00:00+00:00', { demande: ref('soldee'), credit: { solde_le: '2027-07-01T09:00:00+00:00' } }],
  ['echeance-payee', 'credit_commerce.echeance.payee', '2027-02-01T10:00:00+00:00', { demande: ref('en_remboursement'), echeance: { numero: 1, date: '2027-02-01', montant: 46590, reglee_le: '2027-02-01T10:00:00+00:00', en_retard: false, statut: 'reglee' } }],
  ['echeance-en-retard', 'credit_commerce.echeance.en_retard', '2027-03-04T08:00:00+00:00', { demande: ref('en_remboursement'), echeance: { numero: 2, date: '2027-03-01', montant: 46590, reste_du: 46590, jours_de_retard: 3, statut: 'en_retard' } }],
];

let n = 0;
for (const [file, type, createdAt, donnees] of events) {
  n += 1;
  const id = `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const raw = body({ id, type, cree_le: createdAt, donnees });
  write(`webhooks/${file}.json`, {
    secret: SECRET,
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'SIG-Webhooks/1.0',
      'X-Event-Id': id,
      'X-Event-Type': type,
      'X-Timestamp': String(TIMESTAMP),
      'X-Delivery-Attempt': '1',
      'X-Signature': signature(TIMESTAMP, raw),
    },
    body: raw,
  });
}

const sample = body({ id: '00000000-0000-4000-8000-000000000003', type: 'credit_commerce.demande.debloquee', cree_le: '2027-01-01T15:47:52+00:00', donnees: { demande: disbursed } });
write('webhooks/signature-vectors.json', {
  secret: SECRET,
  tolerance: 300,
  cases: [
    { name: 'valid', timestamp: TIMESTAMP, now: TIMESTAMP + 10, body: sample, signature: signature(TIMESTAMP, sample), expected: 'valid' },
    { name: 'valid at the edge of the tolerance', timestamp: TIMESTAMP, now: TIMESTAMP - 300, body: sample, signature: signature(TIMESTAMP, sample), expected: 'valid' },
    { name: 'expired timestamp', timestamp: TIMESTAMP, now: TIMESTAMP + 301, body: sample, signature: signature(TIMESTAMP, sample), expected: 'timestamp_out_of_tolerance' },
    { name: 'body altered', timestamp: TIMESTAMP, now: TIMESTAMP, body: sample.replace('264600', '264601'), signature: signature(TIMESTAMP, sample), expected: 'signature_mismatch' },
    { name: 'timestamp altered', timestamp: TIMESTAMP + 1, now: TIMESTAMP, body: sample, signature: signature(TIMESTAMP, sample), expected: 'signature_mismatch' },
    { name: 'wrong secret', timestamp: TIMESTAMP, now: TIMESTAMP, body: sample, signature: 'sha256=' + createHmac('sha256', 'whsec_other').update(`${TIMESTAMP}.${sample}`).digest('hex'), expected: 'signature_mismatch' },
    { name: 'missing prefix', timestamp: TIMESTAMP, now: TIMESTAMP, body: sample, signature: signature(TIMESTAMP, sample).slice(7), expected: 'signature_mismatch' },
  ],
});

// ---------------------------------------------------------------- directory
// Canonical JSON (licence SPEC section 3): keys sorted by bytes recursively, no whitespace, unescaped UTF-8 and "/",
// null keys omitted, no floats.
const canonical = (v) => {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v !== null && typeof v === 'object') {
    const keys = Object.keys(v).filter((k) => v[k] !== null && v[k] !== undefined)
      .sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  }
  if (typeof v === 'number' && !Number.isInteger(v)) throw new Error('floats are not allowed in canonical JSON');
  return JSON.stringify(v);
};
const b64url = (buf) => Buffer.from(buf).toString('base64url');

const SEED_HEX = '74657374206469726563746f7279207365656420666f72207374616e2073646b'; // "test directory seed for stan sdk"
const privateKey = createPrivateKey({ key: Buffer.from('302e020100300506032b657004220420' + SEED_HEX, 'hex'), format: 'der', type: 'pkcs8' });
const publicJwk = createPublicKey(privateKey).export({ format: 'jwk' });
const KID = 'test-directory-2027';

const content = {
  issued_at: '2026-12-28T10:00:00Z',
  valid_until: '2027-01-04T10:00:00Z',
  version_minimale: '1.0.0',
  imf: [
    { installation_id: '3b0e6a52-0000-4000-8000-000000000000:7', installation: '3b0e6a52-0000-4000-8000-000000000000', institution: 'IMF01', nom: 'IMF Exemple', sigle: 'IMFX', pays: 'BJ', url: 'https://sig.imf.example/api/client/v1/IMF01', api_externe: 'https://sig.imf.example/api/externe/v1', cle_publique: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', modules: ['credit', 'tontine', 'credit_commerce'], mode_activation: 'otp_seul', etat: 'actif', charte: { personnalisee: false, nom_commercial: 'IMF Exemple', sigle: 'IMFX' } },
    { installation_id: '5c8d9e0f-0000-4000-8000-000000000000:1', installation: '5c8d9e0f-0000-4000-8000-000000000000', institution: 'MEC02', nom: 'Mutuelle Ancienne Version', sigle: 'MAV', pays: 'BJ', url: 'https://sig2.imf.example/api/client/v1/MEC02', cle_publique: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', modules: ['credit', 'mobile_money', 'pi_spi'], code_participant: 'BJ0042', mode_activation: 'otp_code_agence', etat: 'actif' },
    { installation_id: '7a1b2c3d-0000-4000-8000-000000000000:3', installation: '7a1b2c3d-0000-4000-8000-000000000000', institution: 'CEC03', nom: 'Caisse Retirée', sigle: 'CR', pays: 'TG', url: 'https://sig3.imf.example/api/client/v1/CEC03', api_externe: 'https://sig3.imf.example/api/externe/v1', cle_publique: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', modules: ['credit_commerce', 'futur_module'], mode_activation: 'otp_seul', etat: 'indisponible' },
  ],
};
const header = JSON.stringify({ fmt: 1, alg: 'Ed25519', kid: KID, typ: 'directory' });
const signingInput = `${b64url(header)}.${b64url(canonical(content))}`;
const compact = `${signingInput}.${b64url(sign(null, Buffer.from(signingInput, 'ascii'), privateKey))}`;
const armored = `-----BEGIN FINANCIAL IMF DIRECTORY-----\n${compact.match(/.{1,64}/g).join('\n')}\n-----END FINANCIAL IMF DIRECTORY-----`;

write('directory/directory-vector.json', {
  note: 'TEST key only (public test seed in spec/tools/generate-vectors.mjs). Verify with now = 2027-01-01T00:00:00Z.',
  kid: KID,
  public_key: publicJwk.x,
  now: '2027-01-01T00:00:00Z',
  armored,
  response: { success: true, data: { annuaire: armored }, error: null, meta: { request_id: '0f0e0d0c-0000-4000-8000-000000000000', api_version: 'v1' } },
  expected: {
    entries: 3,
    credit_commerce_imfs: ['3b0e6a52-0000-4000-8000-000000000000:7'],
    api_externe: 'https://sig.imf.example/api/externe/v1',
    valid_until: '2027-01-04T10:00:00Z',
  },
  keys_response: { success: true, data: [
    { kid: KID, alg: 'Ed25519', public_key: publicJwk.x, environment: 'production', status: 'active', activated_at: '2026-12-01T00:00:00Z', retired_at: null, revoked_at: null },
  ], error: null, meta: { request_id: '0f0e0d0c-0000-4000-8000-000000000001', api_version: 'v1' } },
});

console.log('Vectors written to', root);
