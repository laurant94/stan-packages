/**
 * <stan-credit-offer> custom element. Never holds an API key: it only calls the merchant backend endpoints.
 */
import { BackendError, createRequest, fetchOffers, fetchStatus, type BackendOptions } from './api.js';
import { esc, formatAmount, formatCountdown, formatDate, formatPercent, safeAppLink, safeHttpUrl } from './format.js';
import { resolveLang, translator, type Lang, type Messages, type Translator } from './i18n.js';
import { startPolling, type Poller } from './poller.js';
import { qrSvg } from './qr.js';
import { initialState, isTerminalOutcome, outcomeOf, reducer, type Action, type WidgetState, type WireOffer, type WireRequest } from './state.js';
import { STYLES } from './styles.js';

export interface WidgetConfig {
  /** Extra headers for the backend calls (e.g. CSRF token). Never an API key of the SIG. */
  headers?: Record<string, string>;
  credentials?: RequestCredentials;
  /** Extra fields sent to createUrl (e.g. {cartId}). The backend must recompute the amount from its cart. */
  createBody?: Record<string, unknown>;
  /** Text overrides. */
  messages?: Partial<Messages>;
  fetch?: typeof fetch;
  /**
   * Polling tuning (ms): initialDelayMs (default 5000), maxDelayMs (default 10000), maxDurationMs (default 20 min).
   * The error backoff is derived from initialDelayMs: initialDelayMs × 2, × 4, × 8… capped at 30 s.
   */
  polling?: { initialDelayMs?: number; maxDelayMs?: number; maxDurationMs?: number };
  /**
   * CSP nonce for the fallback <style> element, used only by browsers without constructable stylesheets
   * (adoptedStyleSheets). Same as the `nonce` attribute of the element; this option wins.
   */
  nonce?: string;
}

const ATTRS = ['amount', 'offers-url', 'create-url', 'status-url', 'lang', 'currency', 'product', 'duration', 'imf-name', 'page-target', 'theme'] as const;

/** Properties that may be set on the element before its definition is loaded (custom element "upgrade"). */
const UPGRADABLE_PROPERTIES = ['config', 'amount'] as const;

const BaseElement: typeof HTMLElement = typeof HTMLElement === 'undefined' ? (class {} as unknown as typeof HTMLElement) : HTMLElement;

let sharedSheet: CSSStyleSheet | null = null;

/**
 * One constructable stylesheet shared by every instance (strict CSP friendly: no inline <style>, no
 * 'unsafe-inline'). Null when the browser lacks adoptedStyleSheets / replaceSync (e.g. Safari < 16.4): the element
 * then falls back to a <style> element carrying the optional nonce.
 */
function constructedSheet(): CSSStyleSheet | null {
  try {
    if (typeof ShadowRoot === 'undefined' || typeof CSSStyleSheet === 'undefined') return null;
    if (!('adoptedStyleSheets' in ShadowRoot.prototype) || typeof CSSStyleSheet.prototype.replaceSync !== 'function') return null;
    if (!sharedSheet) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(STYLES);
      sharedSheet = sheet;
    }
    return sharedSheet;
  } catch {
    return null;
  }
}

export class StanCreditOffer extends BaseElement {
  static get observedAttributes(): readonly string[] { return ATTRS; }

  #root: ShadowRoot;
  #state: WidgetState = initialState;
  #config: WidgetConfig = {};
  #poller: Poller | null = null;
  #countdown: ReturnType<typeof setInterval> | null = null;
  #loadTimer: ReturnType<typeof setTimeout> | null = null;
  #loadController: AbortController | null = null;
  #renderedView: string | null = null;
  #connected = false;
  /** Fallback <style> (no constructable stylesheets), kept across renders. */
  #styleEl: HTMLStyleElement | null = null;

  constructor() {
    super();
    this.#root = this.attachShadow({ mode: 'open' });
    const sheet = constructedSheet();
    if (sheet) this.#root.adoptedStyleSheets = [sheet];
  }

  /** Programmatic configuration (headers, createBody, messages, fetch, polling, nonce). */
  get config(): WidgetConfig { return this.#config; }
  set config(value: WidgetConfig) {
    const previousNonce = this.#config.nonce;
    this.#config = { ...(value ?? {}) };
    if (this.#config.nonce !== previousNonce && this.#styleEl) { this.#styleEl.remove(); this.#styleEl = null; }
    this.#renderedView = null;
    this.#render();
  }

  /** Order amount (mirrors the `amount` attribute; setting it reloads the offers like the attribute). */
  get amount(): number { return Number(this.getAttribute('amount') ?? NaN); }
  set amount(v: number) { this.setAttribute('amount', String(v)); }

  /** Current state (read-only copy), for tests and integrations. */
  get state(): WidgetState { return this.#state; }

  connectedCallback(): void {
    // A property set before the element was defined (script loaded with defer / async, framework rendering
    // first) is an own property that hides the class setter: re-apply it through the setter.
    for (const prop of UPGRADABLE_PROPERTIES) this.#upgradeProperty(prop);
    this.#connected = true;
    this.#render();
    this.#scheduleLoad(0);
  }

  #upgradeProperty(prop: (typeof UPGRADABLE_PROPERTIES)[number]): void {
    if (!Object.prototype.hasOwnProperty.call(this, prop)) return;
    const self = this as unknown as Record<string, unknown>;
    const value = self[prop];
    delete self[prop];
    self[prop] = value;
  }

  disconnectedCallback(): void {
    this.#connected = false;
    this.#stopAsync();
    this.#loadController?.abort();
  }

  attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (oldValue === newValue || !this.#connected) return;
    if (name === 'amount' || name === 'offers-url' || name === 'product') {
      if (this.#state.view === 'idle' || this.#state.view === 'loading' || this.#state.view === 'offers' || this.#state.view === 'empty' || this.#state.view === 'error') this.#scheduleLoad(300);
    } else {
      this.#renderedView = null;
      this.#render();
    }
  }

  /** Reloads the offers. */
  refresh(): void { this.#scheduleLoad(0); }

  /** Back to the offers (stops polling). */
  reset(): void {
    this.#stopAsync();
    this.#dispatch({ type: 'RESET' });
  }

  // ------------------------------------------------------------------ internals

  get #lang(): Lang { return resolveLang(this.getAttribute('lang') ?? this.closest?.('[lang]')?.getAttribute('lang') ?? (typeof document !== 'undefined' ? document.documentElement.lang : 'fr')); }
  get #t(): Translator { return translator(this.#lang, this.#config.messages); }
  get #currency(): string { return this.getAttribute('currency') ?? 'FCFA'; }
  get #imf(): string { return this.getAttribute('imf-name') || this.#t('imfFallback'); }

  #backend(): BackendOptions {
    return {
      offersUrl: this.getAttribute('offers-url') ?? '',
      createUrl: this.getAttribute('create-url') ?? '',
      statusUrl: this.getAttribute('status-url') ?? '',
      headers: this.#config.headers,
      credentials: this.#config.credentials,
      fetch: this.#config.fetch,
    };
  }

  #emit(name: string, detail: unknown): void {
    this.dispatchEvent(new CustomEvent(`stan:${name}`, { detail, bubbles: true, composed: true }));
  }

  #dispatch(action: Action): void {
    this.#state = reducer(this.#state, action);
    this.#render();
  }

  #scheduleLoad(delay: number): void {
    if (this.#loadTimer) clearTimeout(this.#loadTimer);
    this.#loadTimer = setTimeout(() => { void this.#load(); }, delay);
  }

  async #load(): Promise<void> {
    const amount = this.amount;
    const url = this.getAttribute('offers-url');
    if (!url || !Number.isFinite(amount) || amount < 1) return;
    this.#stopAsync();
    this.#loadController?.abort();
    const controller = new AbortController();
    this.#loadController = controller;
    this.#dispatch({ type: 'LOAD' });
    const body: { amount: number; product?: string } = { amount };
    const product = this.getAttribute('product');
    if (product) body.product = product;
    try {
      const data = await fetchOffers(this.#backend(), body, controller.signal);
      if (controller.signal.aborted) return;
      const duration = Number(this.getAttribute('duration'));
      this.#dispatch({ type: 'OFFERS_LOADED', data, preferredDuration: Number.isFinite(duration) ? duration : null });
      this.#emit('offers-loaded', { count: this.#state.offers.length, sandbox: this.#state.sandbox });
      if (this.#state.view === 'offers') this.#emitSelected();
    } catch (error) {
      if (controller.signal.aborted) return;
      this.#dispatch({ type: 'OFFERS_FAILED' });
      this.#emit('error', { stage: 'offers', status: error instanceof BackendError ? error.status : null });
    }
  }

  #emitSelected(): void {
    const offer = this.#state.offers[this.#state.selected];
    if (offer) this.#emit('offer-selected', { offer, duration: offer.duree_mois, product: offer.produit?.code ?? null });
  }

  async #submit(): Promise<void> {
    const offer = this.#state.offers[this.#state.selected];
    if (!offer || this.#state.view !== 'offers') return;
    this.#dispatch({ type: 'SUBMIT' });
    try {
      const request = await createRequest(this.#backend(), {
        ...(this.#config.createBody ?? {}), amount: this.amount, duration: offer.duree_mois, product: offer.produit?.code,
      });
      this.#dispatch({ type: 'CREATED', request });
      this.#emit('request-created', { id: request.id, status: request.statut, expiresAt: request.expire_le ?? null });
      this.#emitStatus(request);
      if ((this.#state.view as string) === 'consent') this.#startPolling();
      else this.#complete();
    } catch (error) {
      this.#dispatch({ type: 'CREATE_FAILED' });
      this.#emit('error', { stage: 'create', status: error instanceof BackendError ? error.status : null });
    }
  }

  #emitStatus(r: WireRequest): void {
    this.#emit('status', { id: r.id, status: r.statut, outcome: outcomeOf(r.statut), deliveryAuthorized: r.livraison?.autorisee === true });
  }

  #complete(): void {
    const r = this.#state.request;
    this.#emit('completed', { id: r?.id ?? null, status: r?.statut ?? null, outcome: this.#state.timedOut ? 'timeout' : this.#state.outcome });
  }

  #startPolling(): void {
    const id = this.#state.request?.id;
    if (!id) return;
    const p = this.#config.polling ?? {};
    let last = this.#state.request?.statut;
    this.#poller = startPolling<WireRequest>({
      fetch: (signal) => fetchStatus(this.#backend(), id, signal),
      onResult: (request) => {
        this.#dispatch({ type: 'STATUS', request });
        if (request.statut !== last) { last = request.statut; this.#emitStatus(request); }
        const done = isTerminalOutcome(outcomeOf(request.statut));
        if (done) { this.#stopAsync(); this.#complete(); }
        return done;
      },
      onError: (error, consecutive) => {
        this.#dispatch({ type: 'POLL_ERROR', consecutive });
        if (consecutive === 1) this.#emit('error', { stage: 'status', status: error instanceof BackendError ? error.status : null });
      },
      onTimeout: () => { this.#dispatch({ type: 'POLL_TIMEOUT' }); this.#stopAsync(); this.#complete(); },
      initialDelayMs: p.initialDelayMs,
      maxDelayMs: p.maxDelayMs,
      maxDurationMs: p.maxDurationMs,
    });
  }

  #stopAsync(): void {
    this.#poller?.stop();
    this.#poller = null;
    if (this.#countdown) { clearInterval(this.#countdown); this.#countdown = null; }
  }

  // ------------------------------------------------------------------ rendering

  #render(): void {
    const s = this.#state;
    this.hidden = s.view === 'empty' || s.view === 'idle';
    const key = `${s.view}|${s.view === 'final' ? `${s.outcome}|${s.timedOut}` : ''}`;
    if (key !== this.#renderedView) {
      this.#renderedView = key;
      this.#root.innerHTML = `<section class="card" part="card" aria-labelledby="stan-title">${this.#header()}<div class="body" aria-busy="${s.view === 'loading' || s.view === 'creating'}">${this.#body()}</div><p class="sr" role="status" aria-live="polite" id="live"></p></section>`;
      this.#applyFallbackStyle();
      this.#bind();
      const heading = this.#root.querySelector<HTMLElement>('h3[tabindex]');
      if (heading && (s.view === 'consent' || s.view === 'final')) heading.focus();
    }
    this.#update();
  }

  /** Without adoptedStyleSheets: one <style> element (created with the DOM API, optional CSP nonce) kept first. */
  #applyFallbackStyle(): void {
    if (this.#root.adoptedStyleSheets?.length) return;
    if (!this.#styleEl) {
      const style = document.createElement('style');
      const nonce = this.#config.nonce || (this as { nonce?: string }).nonce || this.getAttribute('nonce');
      if (nonce) {
        style.setAttribute('nonce', nonce);
        (style as { nonce?: string }).nonce = nonce;
      }
      style.textContent = STYLES;
      this.#styleEl = style;
    }
    this.#root.prepend(this.#styleEl);
  }

  #header(): string {
    const t = this.#t;
    return `<header><h2 id="stan-title" part="title">${esc(t('title'))}</h2><p class="sub">${esc(t('subtitle', { imf: this.#imf }))}</p></header>`;
  }

  #body(): string {
    const t = this.#t;
    const s = this.#state;
    switch (s.view) {
      case 'idle': case 'empty': return '';
      case 'loading': return `<div class="loading"><span class="spinner" aria-hidden="true"></span>${esc(t('loading'))}</div>`;
      case 'error': return `<p class="alert" role="alert">${esc(t('loadError'))}</p><button type="button" class="btn secondary" data-action="retry">${esc(t('retry'))}</button>`;
      case 'offers': case 'creating': return this.#offersView();
      case 'consent': return this.#consentView();
      case 'final': return this.#finalView();
      default: return '';
    }
  }

  #offersView(): string {
    const t = this.#t; const s = this.#state; const lang = this.#lang; const cur = this.#currency;
    const multiProduct = new Set(s.offers.map((o) => o.produit?.code)).size > 1;
    const options = s.offers.map((o, i) => `<label class="opt${i === s.selected ? ' checked' : ''}"><input type="radio" name="stan-duration" value="${i}"${i === s.selected ? ' checked' : ''}${s.view === 'creating' ? ' disabled' : ''}>`
      + `<span class="opt-main">${esc(t('months', { n: o.duree_mois }))}</span>`
      + `<span class="opt-sub">${esc(t('perInstalment', { amount: formatAmount(o.echeance_moyenne, lang, cur) }))}</span>`
      + (multiProduct ? `<span class="opt-sub">${esc(o.produit?.nom ?? o.produit?.code ?? '')}</span>` : '')
      + '</label>').join('');
    const creating = s.view === 'creating';
    return `<fieldset class="durations"><legend>${esc(t('chooseDuration'))}</legend>${options}</fieldset>`
      + `<div class="detail">${this.#detail(s.offers[s.selected]!)}</div>`
      + (s.sandbox ? `<p class="badge">${esc(t('sandbox'))}</p>` : '')
      + (s.error === 'create' ? `<p class="alert" role="alert">${esc(t('createError'))}</p>` : '')
      + `<button type="button" class="btn primary" part="button" data-action="pay"${creating ? ' disabled' : ''}>${creating ? `<span class="spinner" aria-hidden="true"></span>${esc(t('creating'))}` : esc(t('payButton'))}</button>`;
  }

  /** Mandatory consumer information (api_externe.md section 16.3). */
  #detail(o: WireOffer): string {
    const t = this.#t; const lang = this.#lang; const cur = this.#currency;
    const a = (v: number) => esc(formatAmount(v, lang, cur));
    const amounts = (o.echeancier ?? []).map((e) => e.montant);
    const equal = amounts.length > 0 && amounts.every((m) => m === amounts[0]);
    const instalments = equal
      ? t('instalmentsEqual', { count: o.nombre_echeances, amount: formatAmount(amounts[0]!, lang, cur) })
      : t('instalmentsAverage', { count: o.nombre_echeances, amount: formatAmount(o.echeance_moyenne, lang, cur) });
    const row = (label: string, value: string, strong = false) => `<dt${strong ? ' class="strong"' : ''}>${esc(label)}</dt><dd${strong ? ' class="strong"' : ''}>${value}</dd>`;
    const schedule = (o.echeancier ?? []).map((e) => `<tr><td>${esc(e.numero)}</td><td>${esc(formatDate(e.date, lang))}</td><td>${a(e.capital)}</td><td>${a(e.interets)}</td><td>${a(e.montant)}</td></tr>`).join('');
    return `<dl class="facts">`
      + row(t('orderAmount'), a(o.montant_commande))
      + row(t('downPayment', { rate: formatPercent(o.taux_apport, lang) }), a(o.apport))
      + row(t('financed'), a(o.montant_finance))
      + row(t('duration'), esc(t('months', { n: o.duree_mois })))
      + row(t('instalments'), esc(instalments), true)
      + '<div class="sep"></div>'
      + row(t('annualRate'), esc(formatPercent(o.taux_annuel, lang)))
      + row(t('teg'), esc(formatPercent(o.teg, lang)), true)
      + row(t('fees'), a(o.frais))
      + row(t('totalCost'), a(o.cout_total), true)
      + row(t('totalDue'), a(o.montant_total_du))
      + row(t('totalPurchase'), a(o.montant_total_achat), true)
      + `</dl><details><summary>${esc(t('schedule'))}</summary><div class="table-wrap"><table><thead><tr><th scope="col">${esc(t('colNumber'))}</th><th scope="col">${esc(t('colDate'))}</th><th scope="col">${esc(t('colPrincipal'))}</th><th scope="col">${esc(t('colInterest'))}</th><th scope="col">${esc(t('colAmount'))}</th></tr></thead><tbody>${schedule}</tbody></table></div></details>`
      + `<p class="legal">${esc(t('legalDates'))} ${esc(t('legalApproval', { imf: this.#imf }))}</p>`;
  }

  #consentView(): string {
    const t = this.#t; const r = this.#state.request;
    let page = safeHttpUrl(r?.liens?.page);
    if (page) {
      try { const u = new URL(page); u.searchParams.set('langue', this.#lang); page = u.toString(); } catch { /* keep as is */ }
    }
    const app = safeAppLink(r?.liens?.application);
    const target = this.getAttribute('page-target') === '_blank' ? ' target="_blank" rel="noopener"' : '';
    const pageBlock = page ? `<div class="channel"><p>${esc(t('consentPageHint', { imf: this.#imf }))}</p><a class="btn primary" part="button" href="${esc(page)}"${target} data-action="page">${esc(t('consentPage'))}</a></div>` : '';
    let appBlock = '';
    if (app) {
      let svg = '';
      try { svg = qrSvg(app, { label: t('qrLabel', { imf: this.#imf }) }); } catch { svg = ''; }
      appBlock = `<div class="channel app"><div class="qrbox">${svg}</div><div class="app-text"><p>${esc(t('consentApp', { imf: this.#imf }))}</p><a class="btn secondary" href="${esc(app)}">${esc(t('openApp'))}</a></div></div>`;
    }
    return `<h3 tabindex="-1">${esc(t('consentTitle', { imf: this.#imf }))}</h3>`
      + (this.#state.sandbox ? `<p class="badge">${esc(t('sandbox'))}</p>` : '')
      + `<div class="consent">${pageBlock}${page && app ? `<div class="or" aria-hidden="true">${esc(t('or'))}</div>` : ''}${appBlock}</div>`
      + `<p class="status"><span class="spinner" aria-hidden="true"></span><span data-ref="status"></span></p>`
      + `<p class="countdown" data-ref="countdown"></p><p class="warn" data-ref="warn" hidden>${esc(t('connectionIssue'))}</p>`
      + `<button type="button" class="link" data-action="other">${esc(t('otherMethod'))}</button>`;
  }

  #finalView(): string {
    const t = this.#t; const s = this.#state;
    const o = s.timedOut ? 'timeout' : s.outcome;
    const kind = o === 'success' ? 'ok' : o === 'refused' || o === 'expired' || o === 'cancelled' ? 'ko' : 'info';
    const icon = kind === 'ok' ? '✓' : kind === 'ko' ? '!' : 'i';
    const key = o === 'success' ? 'success' : o === 'refused' ? 'refused' : o === 'expired' ? 'expired' : o === 'cancelled' ? 'cancelled' : o === 'membership' ? 'membership' : 'timeout';
    const actions = kind === 'ko'
      ? `<button type="button" class="btn secondary" data-action="restart">${esc(t('restart'))}</button><button type="button" class="link" data-action="other">${esc(t('otherMethod'))}</button>`
      : '';
    return `<div class="final ${kind}"><span class="icon" aria-hidden="true">${icon}</span><div><h3 tabindex="-1">${esc(t(key, { imf: this.#imf }))}</h3></div></div>${actions}`;
  }

  #bind(): void {
    this.#root.querySelectorAll<HTMLInputElement>('input[name="stan-duration"]').forEach((input) => {
      input.addEventListener('change', () => {
        this.#state = reducer(this.#state, { type: 'SELECT', index: Number(input.value) });
        this.#root.querySelectorAll('.opt').forEach((el, i) => el.classList.toggle('checked', i === this.#state.selected));
        const detail = this.#root.querySelector('.detail');
        const offer = this.#state.offers[this.#state.selected];
        if (detail && offer) detail.innerHTML = this.#detail(offer);
        this.#emitSelected();
      });
    });
    this.#root.querySelector('[data-action="pay"]')?.addEventListener('click', () => { void this.#submit(); });
    this.#root.querySelector('[data-action="retry"]')?.addEventListener('click', () => this.refresh());
    this.#root.querySelector('[data-action="restart"]')?.addEventListener('click', () => this.reset());
    this.#root.querySelectorAll('[data-action="other"]').forEach((el) => el.addEventListener('click', () => {
      const id = this.#state.request?.id ?? null;
      this.reset();
      this.#emit('other-method', { id });
    }));
  }

  /** In-place updates that must not rebuild the view (status text, countdown, warning). */
  #update(): void {
    const s = this.#state; const t = this.#t;
    if (s.view !== 'consent') { if (this.#countdown) { clearInterval(this.#countdown); this.#countdown = null; } return; }
    const statusKey = s.outcome === 'review' ? 'review' : s.outcome === 'processing' ? 'processing' : 'waiting';
    const statusEl = this.#root.querySelector('[data-ref="status"]');
    if (statusEl && statusEl.textContent !== t(statusKey)) {
      statusEl.textContent = t(statusKey);
      const live = this.#root.getElementById('live');
      if (live) live.textContent = t(statusKey);
    }
    const warn = this.#root.querySelector<HTMLElement>('[data-ref="warn"]');
    if (warn) warn.hidden = !s.unstable;
    const expires = s.request?.expire_le ? Date.parse(s.request.expire_le) : NaN;
    const cd = this.#root.querySelector('[data-ref="countdown"]');
    const tick = () => {
      if (!cd) return;
      const waiting = this.#state.outcome === 'waiting';
      cd.textContent = waiting && Number.isFinite(expires) ? t('expiresIn', { time: formatCountdown(expires - Date.now()) }) : '';
    };
    tick();
    if (!this.#countdown) this.#countdown = setInterval(tick, 1000);
  }
}

/** Registers the custom element (idempotent). */
export function defineCreditOffer(tag = 'stan-credit-offer'): void {
  if (typeof customElements === 'undefined' || customElements.get(tag)) return;
  customElements.define(tag, tag === 'stan-credit-offer' ? StanCreditOffer : class extends StanCreditOffer {});
}
