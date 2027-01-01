/**
 * Typed models. Property names are English; the original API object is always kept in `raw` (French API names,
 * unchanged) so that no field is lost and the object can be forwarded as is (e.g. offers to a browser widget).
 * The mapping table is in the README and is identical in the PHP SDK.
 */
import { UnexpectedResponseError } from './errors.js';

type Json = Record<string, unknown>;

const isObj = (v: unknown): v is Json => v !== null && typeof v === 'object' && !Array.isArray(v);
const obj = (d: Json, k: string): Json => (isObj(d[k]) ? (d[k] as Json) : {});
const nobj = (d: Json, k: string): Json | null => (isObj(d[k]) ? (d[k] as Json) : null);
const str = (d: Json, k: string): string => {
  const v = d[k];
  if (typeof v !== 'string') throw new UnexpectedResponseError(`Field "${k}" must be a string.`);
  return v;
};
const nstr = (d: Json, k: string): string | null => {
  const v = d[k];
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : null;
};
const num = (d: Json, k: string): number => {
  const v = d[k];
  if (typeof v !== 'number') throw new UnexpectedResponseError(`Field "${k}" must be a number.`);
  return v;
};
const nnum = (d: Json, k: string): number | null => (typeof d[k] === 'number' ? (d[k] as number) : null);
const bool = (d: Json, k: string, def = false): boolean => (typeof d[k] === 'boolean' ? (d[k] as boolean) : def);
const nbool = (d: Json, k: string): boolean | null => (typeof d[k] === 'boolean' ? (d[k] as boolean) : null);
const list = <T>(d: Json, k: string, f: (x: Json) => T): T[] => (Array.isArray(d[k]) ? (d[k] as unknown[]).filter(isObj).map(f) : []);
const strings = (d: Json, k: string): string[] => (Array.isArray(d[k]) ? (d[k] as unknown[]).filter((x): x is string => typeof x === 'string') : []);
const maybe = <T>(d: Json, k: string, f: (x: Json) => T): T | null => (isObj(d[k]) ? f(d[k] as Json) : null);

/** @internal */
export const json = { isObj, obj, nobj, str, nstr, num, nnum, bool, list, strings };

/** Credit product {code, nom}. */
export interface Product { code: string; name: string | null; raw: Json }
export const parseProduct = (d: Json): Product => ({ code: str(d, 'code'), name: nstr(d, 'nom'), raw: d });

/** Indicative schedule line {numero, date, capital, interets, montant}. */
export interface ScheduleLine { number: number; date: string; principal: number; interest: number; amount: number; raw: Json }
export const parseScheduleLine = (d: Json): ScheduleLine => ({
  number: num(d, 'numero'), date: str(d, 'date'), principal: num(d, 'capital'), interest: num(d, 'interets'), amount: num(d, 'montant'), raw: d,
});

/** Delivery rule of a product. */
export type DeliveryRule = 'immediate' | 'after_down_payment' | 'after_first_installment' | 'after_full_payment' | 'after_manual_approval';

/**
 * Credit offer (section 8.1). Show at least: financed amount, down payment, duration, schedule, annual rate, TEG,
 * fees, total cost, total due and total purchase amount (section 16.3).
 */
export interface Offer {
  product: Product;
  durationMonths: number;
  instalmentCount: number;
  periodicity: string | null;
  annualRate: number;
  /** Taux effectif global (%). */
  teg: number | null;
  usuryCap: number | null;
  usuryCompliant: boolean;
  orderAmount: number;
  downPayment: number;
  downPaymentRate: number;
  financedAmount: number;
  fees: number;
  interest: number;
  totalCost: number;
  totalDue: number;
  totalPurchaseAmount: number;
  averageInstalment: number;
  schedule: ScheduleLine[];
  deliveryRule: DeliveryRule | (string & {}) | null;
  raw: Json;
}
export const parseOffer = (d: Json): Offer => ({
  product: parseProduct(obj(d, 'produit')),
  durationMonths: num(d, 'duree_mois'),
  instalmentCount: num(d, 'nombre_echeances'),
  periodicity: nstr(d, 'periodicite'),
  annualRate: num(d, 'taux_annuel'),
  teg: nnum(d, 'teg'),
  usuryCap: nnum(d, 'plafond_usure'),
  usuryCompliant: bool(d, 'conforme_usure', true),
  orderAmount: num(d, 'montant_commande'),
  downPayment: num(d, 'apport'),
  downPaymentRate: num(d, 'taux_apport'),
  financedAmount: num(d, 'montant_finance'),
  fees: num(d, 'frais'),
  interest: num(d, 'interets'),
  totalCost: num(d, 'cout_total'),
  totalDue: num(d, 'montant_total_du'),
  totalPurchaseAmount: num(d, 'montant_total_achat'),
  averageInstalment: num(d, 'echeance_moyenne'),
  schedule: list(d, 'echeancier', parseScheduleLine),
  deliveryRule: nstr(d, 'livraison'),
  raw: d,
});

/** Offer excluded from the simulation {produit, duree?, motif}. */
export interface ExcludedOffer { product: string; duration: number | null; reason: string; raw: Json }
export const parseExcludedOffer = (d: Json): ExcludedOffer => ({ product: nstr(d, 'produit') ?? '', duration: nnum(d, 'duree'), reason: nstr(d, 'motif') ?? '', raw: d });

/** Result of POST /commerce/offres. `raw` is the unchanged data (forward it to the browser widget). */
export interface OffersResult { offers: Offer[]; excluded: ExcludedOffer[]; sandbox: boolean; channels: string[]; raw: Json }
export const parseOffersResult = (d: Json): OffersResult => ({
  offers: list(d, 'offres', parseOffer), excluded: list(d, 'exclues', parseExcludedOffer), sandbox: bool(d, 'bac_a_sable'), channels: strings(d, 'canaux'), raw: d,
});

/** Ordered item {libelle, quantite?, prix_unitaire?, reference?}. */
export interface Item { label: string; quantity?: number | null; unitPrice?: number | null; reference?: string | null }
export const parseItem = (d: Json): Item & { raw: Json } => ({ label: str(d, 'libelle'), quantity: nnum(d, 'quantite'), unitPrice: nnum(d, 'prix_unitaire'), reference: nstr(d, 'reference'), raw: d });
/** @internal */
export const itemToApi = (i: Item): Json => {
  const o: Json = { libelle: i.label };
  if (i.quantity != null) o['quantite'] = i.quantity;
  if (i.unitPrice != null) o['prix_unitaire'] = i.unitPrice;
  if (i.reference != null) o['reference'] = i.reference;
  return o;
};

/**
 * Optional customer block (client.*). identifier = member or account number (reserves the request and notifies the
 * member). lastName, firstName, phone, email only pre-fill the online membership form: personal data, never log them.
 */
export interface Customer { identifier?: string; lastName?: string; firstName?: string; phone?: string; email?: string }
/** @internal */
export const customerToApi = (c: Customer): Json => {
  const o: Json = {};
  if (c.identifier != null) o['identifiant'] = c.identifier;
  if (c.lastName != null) o['nom'] = c.lastName;
  if (c.firstName != null) o['prenom'] = c.firstName;
  if (c.phone != null) o['telephone'] = c.phone;
  if (c.email != null) o['email'] = c.email;
  return o;
};

export interface Consent { channel: string | null; at: string | null; raw: Json }
export interface Decision { mode: string | null; at: string | null; reason: string | null; raw: Json }
export interface Disbursement { at: string | null; creditedAmount: number; commission: number; raw: Json }
export interface Failure { code: string; raw: Json }
export interface Delivery { rule: string | null; authorized: boolean; authorizedAt: string | null; raw: Json }
export interface CreditInstalment { number: number; date: string; amount: number; remainingDue: number | null; paid: boolean | null; raw: Json }
export interface Credit { number: string | null; schedule: CreditInstalment[]; raw: Json }
export interface Cancellation { at: string | null; reason: string | null; raw: Json }
export interface Membership { status: string | null; validation: string | null; createdAt: string | null; validatedAt: string | null; refusedAt: string | null; raw: Json }
/** Consent links: they carry a secret token. Never log them, send them only to the customer concerned. */
export interface ConsentLinks { page: string | null; app: string | null; raw: Json }

/** Return (section 8.6). status: demande, en_attente, effectue, rejete, abandonne. */
export interface CreditReturn {
  id: string; type: string | null; amount: number; reason: string | null; status: string; origin: string | null;
  validationRequired: boolean; merchantDebit: number | null; commissionRefunded: number | null; downPaymentRefundedToCustomer: number | null;
  createdAt: string | null; validatedAt: string | null; executedAt: string | null; rejectedAt: string | null;
  rejectionReason: string | null; retryUntil: string | null; raw: Json;
}
export const parseCreditReturn = (d: Json): CreditReturn => ({
  id: str(d, 'id'), type: nstr(d, 'type'), amount: num(d, 'montant'), reason: nstr(d, 'motif'), status: nstr(d, 'statut') ?? '', origin: nstr(d, 'origine'),
  validationRequired: bool(d, 'validation_requise'), merchantDebit: nnum(d, 'debit_marchand'), commissionRefunded: nnum(d, 'commission_rendue'),
  downPaymentRefundedToCustomer: nnum(d, 'apport_rendu_au_client'), createdAt: nstr(d, 'cree_le'), validatedAt: nstr(d, 'valide_le'),
  executedAt: nstr(d, 'effectue_le'), rejectedAt: nstr(d, 'rejete_le'), rejectionReason: nstr(d, 'motif_rejet'), retryUntil: nstr(d, 'relance_jusqu_au'), raw: d,
});

export const parseMembership = (d: Json): Membership => ({
  status: nstr(d, 'statut'), validation: nstr(d, 'validation'), createdAt: nstr(d, 'creee_le'), validatedAt: nstr(d, 'validee_le'), refusedAt: nstr(d, 'refusee_le'), raw: d,
});

/** Credit request (« demande », section 8.3). Contains no personal data of the customer. */
export interface CreditRequest {
  id: string;
  orderReference: string;
  /** Raw status (see RequestStatus); unknown future values are kept as is. */
  status: string;
  sandbox: boolean;
  orderAmount: number;
  downPayment: number;
  financedAmount: number;
  durationMonths: number;
  product: Product | null;
  items: Array<Item & { raw: Json }>;
  offer: Offer | null;
  channels: string[];
  createdAt: string | null;
  expiresAt: string | null;
  consent: Consent | null;
  decision: Decision | null;
  disbursement: Disbursement | null;
  failure: Failure | null;
  delivery: Delivery;
  credit: Credit | null;
  cancellation: Cancellation | null;
  membership: Membership | null;
  returnedAmount: number;
  returns: CreditReturn[];
  /** Only while en_attente_client (create and get); null in lists and webhooks. */
  links: ConsentLinks | null;
  raw: Json;
}
export const parseCreditRequest = (d: Json): CreditRequest => ({
  id: str(d, 'id'),
  orderReference: nstr(d, 'reference_commande') ?? '',
  status: str(d, 'statut'),
  sandbox: bool(d, 'bac_a_sable'),
  orderAmount: nnum(d, 'montant_commande') ?? 0,
  downPayment: nnum(d, 'apport') ?? 0,
  financedAmount: nnum(d, 'montant_finance') ?? 0,
  durationMonths: nnum(d, 'duree_mois') ?? 0,
  product: maybe(d, 'produit', parseProduct),
  items: list(d, 'articles', parseItem),
  offer: maybe(d, 'offre', parseOffer),
  channels: strings(d, 'canaux'),
  createdAt: nstr(d, 'cree_le'),
  expiresAt: nstr(d, 'expire_le'),
  consent: maybe(d, 'consentement', (x) => ({ channel: nstr(x, 'canal'), at: nstr(x, 'le'), raw: x })),
  decision: maybe(d, 'decision', (x) => ({ mode: nstr(x, 'mode'), at: nstr(x, 'le'), reason: nstr(x, 'motif'), raw: x })),
  disbursement: maybe(d, 'deblocage', (x) => ({ at: nstr(x, 'le'), creditedAmount: num(x, 'montant_credite'), commission: num(x, 'commission'), raw: x })),
  failure: maybe(d, 'echec', (x) => ({ code: nstr(x, 'code') ?? '', raw: x })),
  delivery: ((x: Json) => ({ rule: nstr(x, 'regle'), authorized: bool(x, 'autorisee'), authorizedAt: nstr(x, 'autorisee_le'), raw: x }))(obj(d, 'livraison')),
  credit: maybe(d, 'credit', (x) => ({
    number: nstr(x, 'numero'),
    schedule: list(x, 'echeancier', (e) => ({ number: num(e, 'numero'), date: str(e, 'date'), amount: num(e, 'montant'), remainingDue: nnum(e, 'reste_du'), paid: nbool(e, 'reglee'), raw: e })),
    raw: x,
  })),
  cancellation: maybe(d, 'annulation', (x) => ({ at: nstr(x, 'le'), reason: nstr(x, 'motif'), raw: x })),
  membership: maybe(d, 'adhesion', parseMembership),
  returnedAmount: nnum(d, 'montant_retourne') ?? 0,
  returns: list(d, 'retours', parseCreditReturn),
  links: maybe(d, 'liens', (x) => ({ page: nstr(x, 'page'), app: nstr(x, 'application'), raw: x })),
  raw: d,
});

/** Short request reference {id, reference_commande, statut} (credit.solde, echeance.* webhooks). */
export interface RequestRef { id: string; orderReference: string | null; status: string; raw: Json }
export const parseRequestRef = (d: Json): RequestRef => ({ id: str(d, 'id'), orderReference: nstr(d, 'reference_commande'), status: nstr(d, 'statut') ?? '', raw: d });

/** Result of POST /commerce/demandes. Store `idempotencyKey` on the payment attempt. */
export interface CreateRequestResult { request: CreditRequest; idempotencyKey: string; replayed: boolean }
/** Result of POST /commerce/demandes/{id}/retour. */
export interface ReturnResult { request: CreditRequest; return: CreditReturn; idempotencyKey: string; replayed: boolean }

/** GET /commerce/tableau-de-bord (section 13.1). */
export interface Dashboard {
  from: string; to: string; totalRequests: number; requestsByStatus: Record<string, number>; sandboxRequests: number;
  acceptanceRate: number | null; refusalRate: number | null;
  /** All null under 5 active credits (a rate would point at a customer). */
  activeCredits: number | null; lateCredits: number | null; lateRate: number | null;
  orderAmount: number; financedDisbursed: number; downPayments: number; commissions: number; netCredited: number; creditsDisbursed: number;
  returnsCount: number; returnsAmount: number; returnsMerchantDebit: number; returnsCommissionsRefunded: number; returnsInProgress: number;
  raw: Json;
}
export const parseDashboard = (d: Json): Dashboard => {
  const period = obj(d, 'periode'); const req = obj(d, 'demandes'); const rates = obj(d, 'taux'); const late = obj(rates, 'retard');
  const amounts = obj(d, 'montants'); const ret = obj(d, 'retours');
  const byStatus: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj(req, 'par_statut'))) byStatus[k] = typeof v === 'number' ? v : 0;
  return {
    from: nstr(period, 'du') ?? '', to: nstr(period, 'au') ?? '', totalRequests: nnum(req, 'total') ?? 0, requestsByStatus: byStatus,
    sandboxRequests: nnum(req, 'bac_a_sable') ?? 0, acceptanceRate: nnum(rates, 'acceptation'), refusalRate: nnum(rates, 'refus'),
    activeCredits: nnum(late, 'credits_en_cours'), lateCredits: nnum(late, 'credits_en_retard'), lateRate: nnum(late, 'taux'),
    orderAmount: nnum(amounts, 'commandes') ?? 0, financedDisbursed: nnum(amounts, 'finance_debloque') ?? 0, downPayments: nnum(amounts, 'apports') ?? 0,
    commissions: nnum(amounts, 'commissions') ?? 0, netCredited: nnum(amounts, 'net_credite') ?? 0, creditsDisbursed: nnum(amounts, 'credits_debloques') ?? 0,
    returnsCount: nnum(ret, 'nombre') ?? 0, returnsAmount: nnum(ret, 'montant') ?? 0, returnsMerchantDebit: nnum(ret, 'debit_marchand') ?? 0,
    returnsCommissionsRefunded: nnum(ret, 'commissions_rendues') ?? 0, returnsInProgress: nnum(ret, 'en_cours') ?? 0, raw: d,
  };
};

/** Line of GET /commerce/reglements. */
export interface Settlement {
  requestId: string; orderReference: string | null; disbursedAt: string | null; downPaymentCredited: number; financedAmount: number;
  commission: number; netCredited: number; totalCredited: number;
  returns: Array<{ id: string; executedAt: string | null; debit: number; commissionRefunded: number | null; raw: Json }>;
  raw: Json;
}
export const parseSettlement = (d: Json): Settlement => ({
  requestId: str(d, 'demande'), orderReference: nstr(d, 'reference_commande'), disbursedAt: nstr(d, 'debloquee_le'),
  downPaymentCredited: num(d, 'apport_credite'), financedAmount: num(d, 'montant_finance'), commission: num(d, 'commission'),
  netCredited: num(d, 'net_credite'), totalCredited: num(d, 'total_credite'),
  returns: list(d, 'retours', (r) => ({ id: str(r, 'id'), executedAt: nstr(r, 'effectue_le'), debit: num(r, 'debit'), commissionRefunded: nnum(r, 'commission_rendue'), raw: r })),
  raw: d,
});

/** GET /institution/charte. */
export interface Charter {
  institution: string | null; tradeName: string | null; acronym: string | null; slogan: string | null; primaryColor: string | null;
  secondaryColor: string | null; logoUrl: string | null; darkLogoUrl: string | null; updatedAt: string | null; raw: Json;
}
export const parseCharter = (d: Json): Charter => ({
  institution: nstr(d, 'institution'), tradeName: nstr(d, 'nom_commercial'), acronym: nstr(d, 'sigle'), slogan: nstr(d, 'slogan'),
  primaryColor: nstr(d, 'couleur_principale'), secondaryColor: nstr(d, 'couleur_secondaire'), logoUrl: nstr(d, 'logo_url'),
  darkLogoUrl: nstr(d, 'logo_sombre_url'), updatedAt: nstr(d, 'maj'), raw: d,
});

/** One page of a list: meta = {page, par_page, total, pages}. */
export interface Page<T> { items: T[]; page: number; perPage: number; total: number; pages: number; hasNextPage: boolean }
export const parsePage = <T>(data: unknown, meta: Json, f: (x: Json) => T): Page<T> => {
  const items = Array.isArray(data) ? data.filter(isObj).map(f) : [];
  const page = nnum(meta, 'page') ?? 1;
  const pages = nnum(meta, 'pages') ?? 1;
  return { items, page, perPage: nnum(meta, 'par_page') ?? items.length, total: nnum(meta, 'total') ?? items.length, pages, hasNextPage: page < pages };
};
