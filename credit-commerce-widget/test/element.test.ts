import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineCreditOffer, mountCreditOffer, type StanCreditOffer } from '../src/index';
import offers from '../../spec/fixtures/api/offers.response.json';
import created from '../../spec/fixtures/api/request-create.response.json';

defineCreditOffer();

type Call = { url: string; init: RequestInit };

function backend(statuses: string[]) {
  const calls: Call[] = [];
  const fetch = vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (url === '/api/credit/offers') return json(offers.data);
    if (url === '/api/credit/requests') return json((created as any).data);
    if (url.startsWith('/api/credit/requests/')) {
      const statut = statuses.shift() ?? 'livraison_autorisee';
      return json({ id: (created as any).data.id, statut, livraison: { autorisee: statut === 'livraison_autorisee' } });
    }
    return json({ error: 'not found' }, 404);
  });
  return { fetch, calls };
}

const flush = async () => { for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(0); };
const shadow = (el: StanCreditOffer) => el.shadowRoot!;
const text = (el: StanCreditOffer) => (shadow(el).textContent ?? '').replace(/[  ]/g, ' ');

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] }); vi.setSystemTime(new Date('2027-01-01T15:47:50Z')); document.body.innerHTML = ''; });
afterEach(() => { vi.useRealTimers(); });

function mount(fetch: typeof globalThis.fetch, extra: Record<string, unknown> = {}) {
  const events: Array<{ type: string; detail: any }> = [];
  const el = mountCreditOffer(document.body, {
    amount: 300000, offersUrl: '/api/credit/offers', createUrl: '/api/credit/requests', statusUrl: '/api/credit/requests/{id}',
    lang: 'fr', imfName: 'MEC Horizon', fetch, headers: { 'X-CSRF-Token': 'csrf-test' }, createBody: { cartId: 'cart-42' }, ...extra,
  });
  for (const type of ['offers-loaded', 'offer-selected', 'request-created', 'status', 'completed', 'error', 'other-method']) {
    el.addEventListener(`stan:${type}`, (e) => events.push({ type, detail: (e as CustomEvent).detail }));
  }
  return { el, events };
}

describe('<stan-credit-offer>', () => {
  it('shows the offer with the mandatory consumer information', async () => {
    const { fetch, calls } = backend([]);
    const { el, events } = mount(fetch);
    await flush();

    expect(calls[0]).toMatchObject({ url: '/api/credit/offers' });
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ amount: 300000 });
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers['X-CSRF-Token']).toBe('csrf-test');
    expect(Object.keys(headers).map((h) => h.toLowerCase())).not.toContain('x-api-key');

    const t = text(el);
    expect(t).toContain('Payer en plusieurs fois');
    expect(t).toContain('Crédit proposé par MEC Horizon');
    expect(t).toContain('6 mois');
    expect(t).toContain('270 000 FCFA'); // montant financé
    expect(t).toContain('30 000 FCFA'); // apport
    expect(t).toContain('6 échéances de 46 590 FCFA');
    expect(t).toContain('12,84 %'); // TEG
    expect(t).toContain('9 540 FCFA'); // coût total
    expect(t).toContain('279 540 FCFA'); // montant total dû
    expect(t).toContain('309 540 FCFA'); // montant total de l'achat
    expect(t).toContain('Dates indicatives');
    expect(t).toContain('sous réserve d’acceptation');
    expect(shadow(el).querySelectorAll('tbody tr')).toHaveLength(6);
    expect(shadow(el).querySelector('input[type=radio]:checked')).not.toBeNull();
    expect(shadow(el).querySelector('fieldset legend')?.textContent).toBe('Choisissez la durée');
    expect(events.map((e) => e.type)).toEqual(['offers-loaded', 'offer-selected']);
    expect(events[0]!.detail).toEqual({ count: 1, sandbox: false });
    expect(el.hidden).toBe(false);
  });

  it('creates the request, shows the secure page link and the QR code, polls until success', async () => {
    const { fetch, calls } = backend(['en_attente_client', 'accord_client', 'livraison_autorisee']);
    const { el, events } = mount(fetch);
    await flush();
    (shadow(el).querySelector('[data-action="pay"]') as HTMLButtonElement).click();
    await flush();

    const create = calls.find((c) => c.url === '/api/credit/requests')!;
    expect(JSON.parse(String(create.init.body))).toEqual({ cartId: 'cart-42', amount: 300000, duration: 6, product: 'ACHAT-EN-LIGNE' });
    const link = shadow(el).querySelector('a[data-action="page"]') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toContain('https://sig.imf.example/achat-en-ligne/');
    expect(link.getAttribute('href')).toContain('langue=fr');
    expect(link.getAttribute('href')).toContain('jeton=');
    expect(shadow(el).querySelector('.qrbox svg[role="img"]')?.getAttribute('aria-label')).toContain('MEC Horizon');
    expect(text(el)).toContain('Donnez votre accord à MEC Horizon');
    expect(text(el)).toContain('En attente de votre accord…');
    expect(text(el)).toContain('Expire dans 29:59');
    expect(events.find((e) => e.type === 'request-created')!.detail).toEqual({ id: (created as any).data.id, status: 'en_attente_client', expiresAt: '2027-01-01T16:17:49+00:00' });
    expect(JSON.stringify(events)).not.toContain('jeton');

    await vi.advanceTimersByTimeAsync(5000);
    await flush();
    expect(calls.at(-1)!.url).toBe(`/api/credit/requests/${(created as any).data.id}`);
    await vi.advanceTimersByTimeAsync(6250);
    await flush();
    expect(text(el)).toContain('Accord reçu : traitement en cours…');
    expect(shadow(el).querySelector('a[data-action="page"]')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(7813);
    await flush();

    expect(text(el)).toContain('Paiement à crédit accepté');
    const completed = events.find((e) => e.type === 'completed')!;
    expect(completed.detail).toEqual({ id: (created as any).data.id, status: 'livraison_autorisee', outcome: 'success' });
    expect(events.filter((e) => e.type === 'status').map((e) => e.detail.status)).toEqual(['en_attente_client', 'accord_client', 'livraison_autorisee']);
    expect(events.find((e) => e.detail?.status === 'livraison_autorisee')!.detail.deliveryAuthorized).toBe(true);
    const n = calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls.length).toBe(n); // polling stopped
  });

  it('refusal shows a neutral message and lets the customer choose another method', async () => {
    const { fetch } = backend(['refusee']);
    const { el, events } = mount(fetch);
    await flush();
    (shadow(el).querySelector('[data-action="pay"]') as HTMLButtonElement).click();
    await flush();
    await vi.advanceTimersByTimeAsync(5000);
    await flush();
    expect(text(el)).toContain('Votre demande n’a pas abouti');
    (shadow(el).querySelector('[data-action="other"]') as HTMLButtonElement).click();
    expect(events.at(-1)).toEqual({ type: 'other-method', detail: { id: (created as any).data.id } });
    expect(el.state.view).toBe('offers');
  });

  it('hides itself when there is no offer and shows a retry on errors', async () => {
    const empty = vi.fn(async () => new Response(JSON.stringify({ success: true, data: { offres: [], exclues: [], bac_a_sable: false, canaux: [] } }), { status: 200 }));
    const { el } = mount(empty as any);
    await flush();
    expect(el.hidden).toBe(true);

    document.body.innerHTML = '';
    let fail = true;
    const flaky = vi.fn(async () => (fail ? new Response('{}', { status: 502 }) : new Response(JSON.stringify(offers.data), { status: 200 })));
    const { el: el2, events } = mount(flaky as any, { lang: 'en' });
    await flush();
    expect(text(el2)).toContain('Credit offers are temporarily unavailable.');
    expect(events.find((e) => e.type === 'error')!.detail).toEqual({ stage: 'offers', status: 502 });
    fail = false;
    (shadow(el2).querySelector('[data-action="retry"]') as HTMLButtonElement).click();
    await flush();
    expect(text(el2)).toContain('Pay in instalments');
    expect(text(el2)).toContain('12.84%');
  });

  it('reloads when the amount changes and is keyboard reachable', async () => {
    const { fetch, calls } = backend([]);
    const { el } = mount(fetch);
    await flush();
    el.setAttribute('amount', '150000');
    await vi.advanceTimersByTimeAsync(300);
    await flush();
    expect(JSON.parse(String(calls.at(-1)!.init.body))).toEqual({ amount: 150000 });
    const radio = shadow(el).querySelector('input[type=radio]') as HTMLInputElement;
    const button = shadow(el).querySelector('[data-action="pay"]') as HTMLButtonElement;
    expect(radio.disabled).toBe(false); // native radio: arrow keys move the selection
    expect(button.tagName).toBe('BUTTON');
    expect(shadow(el).querySelector('[aria-live="polite"]')).not.toBeNull();
  });
});
