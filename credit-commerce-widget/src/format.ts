/**
 * Formatting. The API returns no currency (amounts in the currency of the IMF, CFA franc in the WAEMU): the
 * label is configurable and defaults to "FCFA".
 */
import type { Lang } from './i18n.js';

const cache = new Map<string, Intl.NumberFormat>();
function nf(lang: Lang, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = lang + JSON.stringify(options);
  let f = cache.get(key);
  if (!f) { f = new Intl.NumberFormat(lang, options); cache.set(key, f); }
  return f;
}

/** 300000 -> "300 000 FCFA" (fr), "300,000 FCFA" (en). Up to 2 decimals. */
export function formatAmount(value: number, lang: Lang, currency = 'FCFA'): string {
  const n = nf(lang, { maximumFractionDigits: 2 }).format(value);
  return currency ? `${n} ${currency}` : n;
}

/** 12.84 -> "12,84 %" (fr), "12.84%" (en). The API gives percentages as numbers. */
export function formatPercent(value: number | null | undefined, lang: Lang): string {
  if (value === null || value === undefined) return '—';
  return nf(lang, { style: 'percent', maximumFractionDigits: 2 }).format(value / 100);
}

/** "2027-02-01" -> "1 févr. 2027" (fr). Dates only (no time zone shift). */
export function formatDate(isoDate: string, lang: Lang): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!m) return isoDate;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d);
}

/** Remaining time "mm:ss" (or "h:mm:ss"), never negative. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** Escapes text for HTML insertion. */
export function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Only http(s) URLs may become links (defense in depth against javascript: URLs from a compromised backend). */
export function safeHttpUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  try {
    const u = new URL(url, 'https://invalid.example');
    return u.protocol === 'https:' || u.protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
}

/** App deep link: only the client:// scheme of the members' app is accepted. */
export function safeAppLink(url: unknown): string | null {
  return typeof url === 'string' && /^client:\/\/achats\//.test(url) ? url : null;
}
