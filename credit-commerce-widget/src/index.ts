/**
 * @stan-financial/credit-commerce-widget — browser widget of the Stan online purchase credit.
 * No API key ever: the widget only calls your backend, which uses the server SDK.
 */
import { defineCreditOffer, StanCreditOffer, type WidgetConfig } from './element.js';

export { StanCreditOffer, defineCreditOffer };
export type { WidgetConfig };
export { MESSAGES, LANGS, resolveLang, translator } from './i18n.js';
export type { Lang, Messages, MessageKey } from './i18n.js';
export { formatAmount, formatCountdown, formatDate, formatPercent } from './format.js';
export { encodeQr, qrSvg } from './qr.js';
export type { Ecc, QrMatrix } from './qr.js';
export { reducer, initialState, outcomeOf, isTerminalOutcome } from './state.js';
export type { Outcome, WidgetState, WireOffer, WireOffers, WireRequest } from './state.js';
export { startPolling } from './poller.js';
export type { Poller, PollerOptions } from './poller.js';
export { BackendError } from './api.js';
/** Stylesheet of the shadow root (e.g. to compute a CSP 'sha256-…' hash for the fallback <style>). */
export { STYLES } from './styles.js';

/**
 * Options of mountCreditOffer(): the attributes (amount, offersUrl → offers-url, createUrl, statusUrl, lang, currency,
 * product, duration, imfName → imf-name, pageTarget → page-target, theme) plus every WidgetConfig field (headers,
 * credentials, createBody, messages, fetch, polling, nonce), applied to the element's config property.
 */
export interface MountOptions extends WidgetConfig {
  amount: number;
  offersUrl: string;
  createUrl: string;
  statusUrl: string;
  lang?: string;
  currency?: string;
  product?: string;
  duration?: number;
  imfName?: string;
  pageTarget?: '_self' | '_blank';
  theme?: 'light' | 'dark';
}

/**
 * Tiny JS API: creates a <stan-credit-offer> inside `target` (element or CSS selector) and returns it.
 * Listen to the stan:* events on the returned element.
 */
export function mountCreditOffer(target: Element | string, options: MountOptions): StanCreditOffer {
  defineCreditOffer();
  const host = typeof target === 'string' ? document.querySelector(target) : target;
  if (!host) throw new Error(`mountCreditOffer: target not found (${String(target)})`);
  const el = document.createElement('stan-credit-offer') as StanCreditOffer;
  const { amount, offersUrl, createUrl, statusUrl, lang, currency, product, duration, imfName, pageTarget, theme, ...config } = options;
  el.config = config;
  const attrs: Record<string, string | number | undefined> = {
    'offers-url': offersUrl, 'create-url': createUrl, 'status-url': statusUrl, lang, currency, product, duration, 'imf-name': imfName, 'page-target': pageTarget, theme,
  };
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined) el.setAttribute(k, String(v));
  el.setAttribute('amount', String(amount));
  host.appendChild(el);
  return el;
}
