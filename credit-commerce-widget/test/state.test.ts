import { describe, expect, it } from 'vitest';
import { initialState, isTerminalOutcome, outcomeOf, reducer, type WidgetState } from '../src/state';
import offers from '../../spec/fixtures/api/offers.response.json';
import created from '../../spec/fixtures/api/request-create.response.json';

const run = (...actions: Parameters<typeof reducer>[1][]): WidgetState => actions.reduce(reducer, initialState);
const req = created.data as any;

describe('state machine', () => {
  it('maps every documented status to an outcome', () => {
    expect(outcomeOf('en_attente_client')).toBe('waiting');
    expect(outcomeOf('accord_client')).toBe('processing');
    expect(outcomeOf('echec_deblocage')).toBe('processing');
    expect(outcomeOf('en_etude')).toBe('review');
    expect(outcomeOf('en_attente_adhesion')).toBe('membership');
    expect(outcomeOf('debloquee')).toBe('success');
    expect(outcomeOf('livraison_autorisee')).toBe('success');
    expect(outcomeOf('refusee')).toBe('refused');
    expect(outcomeOf('adhesion_refusee')).toBe('refused');
    expect(outcomeOf('expiree')).toBe('expired');
    expect(outcomeOf('annulee')).toBe('cancelled');
    expect(outcomeOf('statut_futur')).toBe('processing');
    expect(isTerminalOutcome('processing')).toBe(false);
    expect(isTerminalOutcome('membership')).toBe(true);
  });

  it('loads offers, selects, creates, polls and finishes', () => {
    let s = run({ type: 'LOAD' }, { type: 'OFFERS_LOADED', data: offers.data as any });
    expect(s.view).toBe('offers');
    expect(s.offers).toHaveLength(1);
    s = reducer(s, { type: 'SELECT', index: 5 });
    expect(s.selected).toBe(0);
    s = reducer(s, { type: 'SUBMIT' });
    expect(s.view).toBe('creating');
    s = reducer(s, { type: 'CREATED', request: req });
    expect(s.view).toBe('consent');
    expect(s.outcome).toBe('waiting');
    s = reducer(s, { type: 'STATUS', request: { id: req.id, statut: 'accord_client', liens: null } });
    expect(s.view).toBe('consent');
    expect(s.request?.liens?.page).toContain('achat-en-ligne');
    s = reducer(s, { type: 'STATUS', request: { id: 'other', statut: 'refusee' } });
    expect(s.outcome).toBe('processing');
    s = reducer(s, { type: 'POLL_ERROR', consecutive: 2 });
    expect(s.unstable).toBe(true);
    s = reducer(s, { type: 'STATUS', request: { id: req.id, statut: 'livraison_autorisee', livraison: { autorisee: true } } });
    expect(s.view).toBe('final');
    expect(s.outcome).toBe('success');
    expect(s.unstable).toBe(false);
    s = reducer(s, { type: 'RESET' });
    expect(s.view).toBe('offers');
    expect(s.request).toBeNull();
  });

  it('handles empty offers, load errors, create errors and timeouts', () => {
    expect(run({ type: 'LOAD' }, { type: 'OFFERS_LOADED', data: { offres: [] } }).view).toBe('empty');
    expect(run({ type: 'LOAD' }, { type: 'OFFERS_FAILED' })).toMatchObject({ view: 'error', error: 'load' });
    const s = run({ type: 'LOAD' }, { type: 'OFFERS_LOADED', data: offers.data as any }, { type: 'SUBMIT' }, { type: 'CREATE_FAILED' });
    expect(s).toMatchObject({ view: 'offers', error: 'create' });
    const t = run({ type: 'LOAD' }, { type: 'OFFERS_LOADED', data: offers.data as any }, { type: 'SUBMIT' }, { type: 'CREATED', request: req }, { type: 'POLL_TIMEOUT' });
    expect(t).toMatchObject({ view: 'final', timedOut: true });
  });

  it('prefers the requested duration and detects sandbox', () => {
    const data = { ...(offers.data as any), bac_a_sable: true, offres: [{ ...(offers.data as any).offres[0], duree_mois: 3 }, (offers.data as any).offres[0]] };
    const s = run({ type: 'OFFERS_LOADED', data, preferredDuration: 6 });
    expect(s.selected).toBe(1);
    expect(s.sandbox).toBe(true);
  });
});
