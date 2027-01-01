import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'spec', 'fixtures');
export const fixturePath = (p = '') => join(root, p);
export const fixture = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
export const fixtureFiles = (dir) => readdirSync(join(root, dir)).filter((f) => f.endsWith('.json')).sort().map((f) => join(dir, f));

/** fetch mock: queue of responses (objects {status, body, headers} | Error), records the calls. */
export function mockFetch() {
  const queue = [];
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url: String(url), init, headers: Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])), body: init.body ? JSON.parse(init.body) : undefined, rawBody: init.body });
    const next = queue.shift();
    if (!next) throw new Error(`No queued response for ${init.method} ${url}`);
    if (next instanceof Error) throw next;
    const body = typeof next.body === 'string' ? next.body : JSON.stringify(next.body);
    return new Response(body, { status: next.status, headers: { 'content-type': 'application/json', ...(next.headers ?? {}) } });
  };
  fn.calls = calls;
  fn.json = (status, body, headers) => { queue.push({ status, body, headers }); return fn; };
  fn.raw = (status, body, headers) => { queue.push({ status, body, headers: { 'content-type': 'text/html', ...(headers ?? {}) } }); return fn; };
  fn.networkError = () => { queue.push(new TypeError('fetch failed')); return fn; };
  fn.last = () => calls[calls.length - 1];
  return fn;
}
