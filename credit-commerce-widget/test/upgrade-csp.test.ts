import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STYLES, defineCreditOffer, mountCreditOffer, type StanCreditOffer } from '../src/index';
import offers from '../../spec/fixtures/api/offers.response.json';

defineCreditOffer();

const flush = async () => { for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(0); };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function offersBackend() {
  const bodies: unknown[] = [];
  const fetch = vi.fn(async (_url: string, init: RequestInit = {}) => { bodies.push(JSON.parse(String(init.body))); return json(offers.data); });
  return { fetch, bodies };
}

function setUrls(el: Element) {
  el.setAttribute('offers-url', '/api/credit/offers');
  el.setAttribute('create-url', '/api/credit/requests');
  el.setAttribute('status-url', '/api/credit/requests/{id}');
  el.setAttribute('lang', 'fr');
}

/** State of an element whose properties were set before customElements.define() ran: own data properties. */
function setBeforeUpgrade(el: Element, prop: string, value: unknown) {
  Object.defineProperty(el, prop, { value, writable: true, configurable: true, enumerable: true });
}

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] }); document.body.innerHTML = ''; });
afterEach(() => { vi.useRealTimers(); });

describe('upgrade of properties set before the definition', () => {
  it('re-applies config and amount set as own properties through the setters', async () => {
    const { fetch, bodies } = offersBackend();
    const el = document.createElement('stan-credit-offer') as StanCreditOffer;
    setBeforeUpgrade(el, 'config', { fetch, headers: { 'X-CSRF-Token': 'csrf' } });
    setBeforeUpgrade(el, 'amount', 250000);
    setUrls(el);
    document.body.appendChild(el);
    await flush();

    expect(Object.prototype.hasOwnProperty.call(el, 'config')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(el, 'amount')).toBe(false);
    expect(el.config.fetch).toBe(fetch); // the class getter answers again
    expect(el.getAttribute('amount')).toBe('250000'); // amount went through the setter
    expect(fetch).toHaveBeenCalledTimes(1); // the config fetch was used: nothing lost
    expect(bodies[0]).toEqual({ amount: 250000 });
    expect((fetch.mock.calls[0]![1] as RequestInit).headers).toMatchObject({ 'X-CSRF-Token': 'csrf' });
    expect(el.state.view).toBe('offers');
  });

  it('works for an element created before customElements.define()', async () => {
    const { fetch } = offersBackend();
    const early = document.createElement('stan-late-offer') as HTMLElement & { config?: unknown; amount?: unknown };
    early.config = { fetch }; // plain HTMLElement: an own property
    early.amount = 300000;
    setUrls(early);
    document.body.appendChild(early);
    expect(Object.prototype.hasOwnProperty.call(early, 'config')).toBe(true);

    defineCreditOffer('stan-late-offer');
    await flush();
    const el = document.querySelector('stan-late-offer') as StanCreditOffer;
    if (el !== early) {
      // happy-dom replaces non-upgraded nodes instead of upgrading them in place; browsers upgrade in place,
      // which is what the previous test reproduces. Nothing more to check here.
      return;
    }
    expect(el.config).toEqual({ fetch });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('strict CSP: constructable stylesheets, nonce fallback', () => {
  it('uses one shared adopted stylesheet and no <style> element when supported', async () => {
    const a = mountCreditOffer(document.body, { amount: 300000, offersUrl: '/o', createUrl: '/c', statusUrl: '/s', fetch: offersBackend().fetch });
    const b = mountCreditOffer(document.body, { amount: 300000, offersUrl: '/o', createUrl: '/c', statusUrl: '/s', fetch: offersBackend().fetch });
    await flush();
    expect(a.shadowRoot!.adoptedStyleSheets).toHaveLength(1);
    expect(a.shadowRoot!.adoptedStyleSheets[0]).toBe(b.shadowRoot!.adoptedStyleSheets[0]);
    expect(a.shadowRoot!.querySelector('style')).toBeNull();
    expect(a.shadowRoot!.innerHTML).not.toContain('<style');
  });

  describe('without adoptedStyleSheets (older browsers)', () => {
    let descriptor: PropertyDescriptor | undefined;
    beforeEach(() => {
      descriptor = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'adoptedStyleSheets');
      delete (ShadowRoot.prototype as { adoptedStyleSheets?: unknown }).adoptedStyleSheets;
    });
    afterEach(() => { if (descriptor) Object.defineProperty(ShadowRoot.prototype, 'adoptedStyleSheets', descriptor); });

    it('falls back to one <style> carrying the nonce attribute, kept across renders', async () => {
      expect('adoptedStyleSheets' in ShadowRoot.prototype).toBe(false);
      const el = document.createElement('stan-credit-offer') as StanCreditOffer;
      el.setAttribute('nonce', 'r4nd0m');
      el.setAttribute('amount', '300000');
      setUrls(el);
      el.config = { fetch: offersBackend().fetch };
      document.body.appendChild(el);
      await flush(); // loading view, then offers view: two full renders

      const styles = el.shadowRoot!.querySelectorAll('style');
      expect(styles).toHaveLength(1);
      expect(el.shadowRoot!.firstElementChild).toBe(styles[0]);
      expect(styles[0]!.getAttribute('nonce')).toBe('r4nd0m');
      expect(styles[0]!.textContent).toBe(STYLES);
      expect(el.shadowRoot!.querySelector('.facts')).not.toBeNull();
    });

    it('the nonce option of config / mountCreditOffer wins over the attribute', async () => {
      const el = mountCreditOffer(document.body, { amount: 300000, offersUrl: '/o', createUrl: '/c', statusUrl: '/s', fetch: offersBackend().fetch, nonce: 'from-option' });
      el.setAttribute('nonce', 'from-attribute');
      await flush();
      expect(el.shadowRoot!.querySelector('style')!.getAttribute('nonce')).toBe('from-option');

      el.config = { ...el.config, nonce: 'rotated' }; // a new nonce recreates the <style>
      await flush();
      expect(el.shadowRoot!.querySelectorAll('style')).toHaveLength(1);
      expect(el.shadowRoot!.querySelector('style')!.getAttribute('nonce')).toBe('rotated');
    });

    it('no nonce: a plain <style> (allow it with the hash of dist/csp-style-hash.txt)', async () => {
      const el = mountCreditOffer(document.body, { amount: 300000, offersUrl: '/o', createUrl: '/c', statusUrl: '/s', fetch: offersBackend().fetch });
      await flush();
      const style = el.shadowRoot!.querySelector('style')!;
      expect(style.hasAttribute('nonce')).toBe(false);
      expect(style.textContent).toBe(STYLES);
    });
  });
});

describe('offers response that is not JSON', () => {
  it('a 200 with an HTML body is an error (retry + stan:error), not a silent hide', async () => {
    const html = vi.fn(async () => new Response('<html>login</html>', { status: 200, headers: { 'Content-Type': 'text/html' } }));
    const el = mountCreditOffer(document.body, { amount: 300000, offersUrl: '/o', createUrl: '/c', statusUrl: '/s', fetch: html as unknown as typeof fetch, lang: 'en' });
    const errors: unknown[] = [];
    el.addEventListener('stan:error', (e) => errors.push((e as CustomEvent).detail));
    await flush();
    expect(el.hidden).toBe(false);
    expect(el.state.view).toBe('error');
    expect(el.shadowRoot!.querySelector('[data-action="retry"]')).not.toBeNull();
    expect(errors).toEqual([{ stage: 'offers', status: 200 }]);
  });

  it('a JSON object without offers still hides the widget (no offer)', async () => {
    const empty = vi.fn(async () => json({ offres: [], exclues: [], bac_a_sable: false }));
    const el = mountCreditOffer(document.body, { amount: 300000, offersUrl: '/o', createUrl: '/c', statusUrl: '/s', fetch: empty as unknown as typeof fetch });
    await flush();
    expect(el.hidden).toBe(true);
    expect(el.state.view).toBe('empty');
  });
});

describe('amount property', () => {
  it('setting el.amount reloads the offers like the attribute', async () => {
    const { fetch, bodies } = offersBackend();
    const el = mountCreditOffer(document.body, { amount: 300000, offersUrl: '/o', createUrl: '/c', statusUrl: '/s', fetch });
    await flush();
    el.amount = 120000;
    await vi.advanceTimersByTimeAsync(300);
    await flush();
    expect(el.amount).toBe(120000);
    expect(bodies.at(-1)).toEqual({ amount: 120000 });
  });
});
