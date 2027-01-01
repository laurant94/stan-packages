import { describe, expect, it } from 'vitest';
import { LANGS, MESSAGES, resolveLang, translator } from '../src/i18n';

const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

describe('i18n', () => {
  it('has the 5 languages of the SIG with the same keys and placeholders', () => {
    expect(LANGS).toEqual(['fr', 'en', 'es', 'de', 'it']);
    const keys = Object.keys(MESSAGES.fr).sort();
    for (const lang of LANGS) {
      expect(Object.keys(MESSAGES[lang]).sort()).toEqual(keys);
      for (const key of keys) {
        const text = MESSAGES[lang][key as keyof typeof MESSAGES.fr];
        expect(text.trim().length, `${lang}.${key}`).toBeGreaterThan(0);
        expect(placeholders(text), `${lang}.${key}`).toEqual(placeholders(MESSAGES.fr[key as keyof typeof MESSAGES.fr]));
      }
    }
  });

  it('never says SFD and names the TEG in every language', () => {
    for (const lang of LANGS) {
      expect(JSON.stringify(MESSAGES[lang])).not.toMatch(/\bSFD\b/);
      expect(MESSAGES[lang].teg).toContain('TEG');
    }
  });

  it('resolves languages and interpolates', () => {
    expect(resolveLang('fr-BJ')).toBe('fr');
    expect(resolveLang('EN_us')).toBe('en');
    expect(resolveLang('pt')).toBe('fr');
    expect(resolveLang(undefined)).toBe('fr');
    const t = translator('fr', { title: 'Payer à crédit' });
    expect(t('title')).toBe('Payer à crédit');
    expect(t('months', { n: 6 })).toBe('6 mois');
    expect(t('consentTitle', { imf: 'MEC Horizon' })).toBe('Donnez votre accord à MEC Horizon');
    expect(translator('de')('months', { n: 12 })).toBe('12 Monate');
  });
});
