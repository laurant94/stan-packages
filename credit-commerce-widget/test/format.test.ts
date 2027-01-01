import { describe, expect, it } from 'vitest';
import { esc, formatAmount, formatCountdown, formatDate, formatPercent, safeAppLink, safeHttpUrl } from '../src/format';

const norm = (s: string) => s.replace(/[  ]/g, ' ');

describe('format', () => {
  it('formats amounts per language with the configurable currency label', () => {
    expect(norm(formatAmount(300000, 'fr'))).toBe('300 000 FCFA');
    expect(norm(formatAmount(300000, 'en'))).toBe('300,000 FCFA');
    expect(norm(formatAmount(46590, 'de', 'XOF'))).toBe('46.590 XOF');
    expect(norm(formatAmount(1234.5, 'fr'))).toBe('1 234,5 FCFA');
    expect(formatAmount(10, 'en', '')).toBe('10');
  });

  it('formats percentages given as numbers', () => {
    expect(norm(formatPercent(12.84, 'fr'))).toBe('12,84 %');
    expect(formatPercent(12.84, 'en')).toBe('12.84%');
    expect(norm(formatPercent(10, 'it'))).toMatch(/^10 ?%$/);
    expect(formatPercent(null, 'fr')).toBe('—');
  });

  it('formats dates without time zone shift', () => {
    expect(formatDate('2027-02-01', 'fr')).toMatch(/^1 févr\.? 2027$/);
    expect(formatDate('2027-02-01', 'en')).toBe('Feb 1, 2027');
    expect(formatDate('not a date', 'fr')).toBe('not a date');
  });

  it('formats the countdown', () => {
    expect(formatCountdown(29 * 60_000 + 41_000)).toBe('29:41');
    expect(formatCountdown(3_723_000)).toBe('1:02:03');
    expect(formatCountdown(-5)).toBe('00:00');
  });

  it('escapes HTML and filters URLs', () => {
    expect(esc('<img src=x onerror="a">&\'')).toBe('&lt;img src=x onerror=&quot;a&quot;&gt;&amp;&#39;');
    expect(safeHttpUrl('https://sig.imf.example/achat-en-ligne/x?jeton=y')).toBe('https://sig.imf.example/achat-en-ligne/x?jeton=y');
    expect(safeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(safeHttpUrl(42)).toBeNull();
    expect(safeAppLink('client://achats/imf%3A7/id?jeton=t')).toBe('client://achats/imf%3A7/id?jeton=t');
    expect(safeAppLink('javascript:alert(1)')).toBeNull();
  });
});
