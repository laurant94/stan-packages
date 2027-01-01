/**
 * Request statuses (api_externe.md section 9) and helpers. Same names as the PHP SDK (RequestStatus, ShopOrderState).
 */
import type { CreditRequest } from './models.js';

export const RequestStatus = {
  AwaitingCustomer: 'en_attente_client',
  AwaitingMembership: 'en_attente_adhesion',
  CustomerAgreed: 'accord_client',
  UnderReview: 'en_etude',
  Approved: 'approuvee',
  Refused: 'refusee',
  MembershipRefused: 'adhesion_refusee',
  Disbursed: 'debloquee',
  DisbursementFailed: 'echec_deblocage',
  DeliveryAuthorized: 'livraison_autorisee',
  Repaying: 'en_remboursement',
  Settled: 'soldee',
  Expired: 'expiree',
  Cancelled: 'annulee',
  ReturnRequested: 'retour_demande',
  ReturnPending: 'retour_en_attente',
  Returned: 'retournee',
  PartiallyReturned: 'retour_partiel',
} as const;
export type RequestStatus = (typeof RequestStatus)[keyof typeof RequestStatus];

export const ALL_STATUSES: readonly RequestStatus[] = Object.values(RequestStatus);

export const ShopOrderState = {
  PendingPayment: 'pending_payment',
  OnHold: 'on_hold',
  PaidHoldShipment: 'paid_hold_shipment',
  PaidReadyToShip: 'paid_ready_to_ship',
  Failed: 'failed',
  Expired: 'expired',
  Cancelled: 'cancelled',
  RefundInProgress: 'refund_in_progress',
  PartiallyRefunded: 'partially_refunded',
  Refunded: 'refunded',
} as const;
export type ShopOrderState = (typeof ShopOrderState)[keyof typeof ShopOrderState];

const S = RequestStatus;
const FINAL: readonly string[] = [S.Refused, S.MembershipRefused, S.Expired, S.Cancelled, S.Returned];
const REFUSED: readonly string[] = [S.Refused, S.MembershipRefused];
const PENDING: readonly string[] = [S.AwaitingCustomer, S.AwaitingMembership, S.CustomerAgreed, S.UnderReview, S.Approved];
const CANCELLABLE: readonly string[] = [...PENDING, S.DisbursementFailed];
const RETURNABLE: readonly string[] = [S.Disbursed, S.DeliveryAuthorized, S.Repaying, S.PartiallyReturned, S.Settled];
const DISBURSED: readonly string[] = [S.Disbursed, S.DeliveryAuthorized, S.Repaying, S.Settled, S.ReturnRequested, S.ReturnPending, S.Returned, S.PartiallyReturned];

type StatusLike = string | { status: string };
const st = (s: StatusLike): string => (typeof s === 'string' ? s : s.status);

/** No transition leaves this status: refusee, adhesion_refusee, expiree, annulee, retournee. Unknown: false. */
export const isFinal = (s: StatusLike): boolean => FINAL.includes(st(s));
/** refusee or adhesion_refusee: offer another payment method, never comment on the refusal. */
export const isRefused = (s: StatusLike): boolean => REFUSED.includes(st(s));
/** Waiting for the customer or the decision. */
export const isPending = (s: StatusLike): boolean => PENDING.includes(st(s));
/** Cancellation allowed (before disbursement, section 8.5). */
export const canCancel = (s: StatusLike): boolean => CANCELLABLE.includes(st(s));
/** Return allowed by status (section 8.6); period and amount are checked by the API. */
export const canReturn = (s: StatusLike): boolean => RETURNABLE.includes(st(s));
/** The credit was disbursed at some point (merchant credited), including the return statuses. */
export const isDisbursed = (s: StatusLike): boolean => DISBURSED.includes(st(s));

/** Delivery criterion to program: livraison.autorisee === true, never the status (section 9.3). */
export const canDeliver = (request: Pick<CreditRequest, 'delivery'>): boolean => request.delivery?.authorized === true;

/** Webhook event emitted when a request enters this status, or null (section 9.1). */
export function statusEvent(status: string): string | null {
  const events: Record<string, string> = {
    [S.AwaitingCustomer]: 'creee', [S.CustomerAgreed]: 'accord_client', [S.UnderReview]: 'en_etude', [S.Approved]: 'approuvee',
    [S.Refused]: 'refusee', [S.Disbursed]: 'debloquee', [S.DisbursementFailed]: 'echec_deblocage', [S.DeliveryAuthorized]: 'livraison_autorisee',
    [S.Cancelled]: 'annulee', [S.Expired]: 'expiree',
  };
  const e = events[status];
  return e ? `credit_commerce.demande.${e}` : null;
}

/** Suggested shop order state from a status and the delivery authorization (section 15.4). Unknown status: null. */
export function shopStateFor(status: string, deliveryAuthorized: boolean): ShopOrderState | null {
  if (PENDING.includes(status)) return ShopOrderState.PendingPayment;
  switch (status) {
    case S.DisbursementFailed: return ShopOrderState.OnHold;
    case S.Disbursed: case S.DeliveryAuthorized: case S.Repaying: case S.Settled:
      return deliveryAuthorized ? ShopOrderState.PaidReadyToShip : ShopOrderState.PaidHoldShipment;
    case S.Refused: case S.MembershipRefused: return ShopOrderState.Failed;
    case S.Expired: return ShopOrderState.Expired;
    case S.Cancelled: return ShopOrderState.Cancelled;
    case S.ReturnRequested: case S.ReturnPending: return ShopOrderState.RefundInProgress;
    case S.PartiallyReturned: return ShopOrderState.PartiallyRefunded;
    case S.Returned: return ShopOrderState.Refunded;
    default: return null;
  }
}

/** Suggested shop order state of a request (section 15.4). */
export const shopState = (request: Pick<CreditRequest, 'status' | 'delivery'>): ShopOrderState | null => shopStateFor(request.status, canDeliver(request));

export interface PlatformStates {
  /** WooCommerce status, or null to keep the current one and add a note / refund entry. */
  woocommerce: string | null;
  /** Usual PrestaShop state label (French), or null to keep the current one with an internal note. */
  prestashop: string | null;
  /** Shopify transaction / financial status, or null to keep the current one. */
  shopify: string | null;
  action: string;
}

/** Platform suggestions for a shop state (section 15.4): adapt them to your platform. */
export const PLATFORM_STATES: Readonly<Record<ShopOrderState, PlatformStates>> = {
  pending_payment: { woocommerce: 'pending', prestashop: 'En attente de paiement', shopify: 'pending', action: 'reserve_stock_and_wait' },
  on_hold: { woocommerce: 'on-hold', prestashop: 'En attente de paiement', shopify: 'pending', action: 'do_not_ship_wait_or_cancel' },
  paid_hold_shipment: { woocommerce: 'on-hold', prestashop: 'Paiement accepté', shopify: 'paid', action: 'do_not_ship' },
  paid_ready_to_ship: { woocommerce: 'processing', prestashop: 'En cours de préparation', shopify: 'paid', action: 'ship' },
  failed: { woocommerce: 'failed', prestashop: 'Erreur de paiement', shopify: 'failed', action: 'offer_another_payment_method' },
  expired: { woocommerce: 'cancelled', prestashop: 'Annulé', shopify: 'voided', action: 'release_stock' },
  cancelled: { woocommerce: 'cancelled', prestashop: 'Annulé', shopify: 'voided', action: 'none' },
  refund_in_progress: { woocommerce: 'on-hold', prestashop: null, shopify: null, action: 'follow_up_fund_settlement_account' },
  partially_refunded: { woocommerce: null, prestashop: 'Remboursement partiel', shopify: 'partially_refunded', action: 'none' },
  refunded: { woocommerce: 'refunded', prestashop: 'Remboursé', shopify: 'refunded', action: 'none' },
};

/**
 * Checks that a re-read request matches the shop order (same reference and, when given, same amount).
 * Use it after the return to url_retour, whose parameters are not signed (section 10.1).
 */
export function matchesOrder(request: Pick<CreditRequest, 'orderReference' | 'orderAmount'>, orderReference: string, orderAmount?: number | null): boolean {
  if (request.orderReference !== orderReference) return false;
  return orderAmount == null || Number(orderAmount) === Number(request.orderAmount);
}
