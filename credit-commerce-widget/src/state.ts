/**
 * Pure state machine of the widget (no DOM): idle -> loading -> offers | empty | error -> creating -> consent
 * -> final. Data shapes are the API shapes (French field names) forwarded unchanged by the merchant backend.
 */

/** Offer as returned by POST /commerce/offres (field names of the API). */
export interface WireOffer {
  produit: { code: string; nom?: string | null };
  duree_mois: number;
  nombre_echeances: number;
  periodicite?: string | null;
  taux_annuel: number;
  teg: number | null;
  montant_commande: number;
  apport: number;
  taux_apport: number;
  montant_finance: number;
  frais: number;
  interets: number;
  cout_total: number;
  montant_total_du: number;
  montant_total_achat: number;
  echeance_moyenne: number;
  echeancier: Array<{ numero: number; date: string; capital: number; interets: number; montant: number }>;
  livraison?: string | null;
}

/** data of POST /commerce/offres (offers endpoint of the merchant backend). */
export interface WireOffers {
  offres: WireOffer[];
  exclues?: unknown[];
  bac_a_sable?: boolean;
  canaux?: string[];
}

/** Subset of the request object the widget needs (create and status endpoints of the merchant backend). */
export interface WireRequest {
  id: string;
  statut: string;
  expire_le?: string | null;
  bac_a_sable?: boolean;
  livraison?: { autorisee?: boolean } | null;
  liens?: { page?: string | null; application?: string | null } | null;
}

/** Outcome shown to the customer for a request status. */
export type Outcome = 'waiting' | 'processing' | 'review' | 'membership' | 'success' | 'refused' | 'expired' | 'cancelled';

const OUTCOMES: Record<string, Outcome> = {
  en_attente_client: 'waiting',
  accord_client: 'processing',
  approuvee: 'processing',
  echec_deblocage: 'processing',
  en_etude: 'review',
  en_attente_adhesion: 'membership',
  debloquee: 'success',
  livraison_autorisee: 'success',
  en_remboursement: 'success',
  soldee: 'success',
  retour_demande: 'success',
  retour_en_attente: 'success',
  retour_partiel: 'success',
  retournee: 'success',
  refusee: 'refused',
  adhesion_refusee: 'refused',
  expiree: 'expired',
  annulee: 'cancelled',
};

/** Unknown (future) statuses are treated as "processing": keep polling. */
export const outcomeOf = (status: string): Outcome => OUTCOMES[status] ?? 'processing';

/**
 * Outcomes that stop the polling. en_attente_adhesion can last days (validation by a branch): stop and tell the
 * customer he will be informed. echec_deblocage is not final (automatic retry): keep polling until the timeout.
 */
export const isTerminalOutcome = (o: Outcome): boolean => ['membership', 'success', 'refused', 'expired', 'cancelled'].includes(o);

export type View = 'idle' | 'loading' | 'empty' | 'error' | 'offers' | 'creating' | 'consent' | 'final';

export interface WidgetState {
  view: View;
  offers: WireOffer[];
  sandbox: boolean;
  selected: number;
  request: WireRequest | null;
  outcome: Outcome | null;
  /** 'load' | 'create' when view = error or an inline create error is shown. */
  error: 'load' | 'create' | null;
  /** true after repeated status polling failures (shown as a warning, polling continues). */
  unstable: boolean;
  /** Polling gave up before a terminal status. */
  timedOut: boolean;
}

export type Action =
  | { type: 'LOAD' }
  | { type: 'OFFERS_LOADED'; data: WireOffers; preferredDuration?: number | null }
  | { type: 'OFFERS_FAILED' }
  | { type: 'SELECT'; index: number }
  | { type: 'SUBMIT' }
  | { type: 'CREATED'; request: WireRequest }
  | { type: 'CREATE_FAILED' }
  | { type: 'STATUS'; request: WireRequest }
  | { type: 'POLL_ERROR'; consecutive: number }
  | { type: 'POLL_TIMEOUT' }
  | { type: 'RESET' };

export const initialState: WidgetState = {
  view: 'idle', offers: [], sandbox: false, selected: 0, request: null, outcome: null, error: null, unstable: false, timedOut: false,
};

export function reducer(state: WidgetState, action: Action): WidgetState {
  switch (action.type) {
    case 'LOAD':
      return { ...initialState, view: 'loading' };
    case 'OFFERS_LOADED': {
      const offers = Array.isArray(action.data?.offres) ? action.data.offres.filter((o) => o && typeof o.duree_mois === 'number') : [];
      if (offers.length === 0) return { ...initialState, view: 'empty', sandbox: action.data?.bac_a_sable === true };
      const preferred = offers.findIndex((o) => o.duree_mois === action.preferredDuration);
      return { ...initialState, view: 'offers', offers, sandbox: action.data.bac_a_sable === true, selected: preferred >= 0 ? preferred : 0 };
    }
    case 'OFFERS_FAILED':
      return { ...initialState, view: 'error', error: 'load' };
    case 'SELECT':
      if (state.view !== 'offers' || action.index < 0 || action.index >= state.offers.length) return state;
      return { ...state, selected: action.index, error: null };
    case 'SUBMIT':
      return state.view === 'offers' ? { ...state, view: 'creating', error: null } : state;
    case 'CREATED': {
      const outcome = outcomeOf(action.request.statut);
      const view: View = outcome === 'waiting' ? 'consent' : isTerminalOutcome(outcome) ? 'final' : 'consent';
      return { ...state, view, request: action.request, outcome, sandbox: state.sandbox || action.request.bac_a_sable === true };
    }
    case 'CREATE_FAILED':
      return state.view === 'creating' ? { ...state, view: 'offers', error: 'create' } : state;
    case 'STATUS': {
      if (!state.request || action.request.id !== state.request.id) return state;
      const outcome = outcomeOf(action.request.statut);
      // Keep the consent links of the creation: status responses carry liens only while en_attente_client.
      const request = { ...state.request, ...action.request, liens: action.request.liens ?? state.request.liens };
      return { ...state, request, outcome, unstable: false, view: isTerminalOutcome(outcome) ? 'final' : 'consent' };
    }
    case 'POLL_ERROR':
      return { ...state, unstable: action.consecutive >= 2 };
    case 'POLL_TIMEOUT':
      return state.view === 'consent' ? { ...state, view: 'final', timedOut: true } : state;
    case 'RESET':
      return state.offers.length > 0 ? { ...initialState, view: 'offers', offers: state.offers, sandbox: state.sandbox, selected: state.selected } : { ...initialState };
    default:
      return state;
  }
}
