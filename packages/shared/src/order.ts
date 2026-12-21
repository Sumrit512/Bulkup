/**
 * Company-guaranteed order flow: types, quote maths and helpers shared by the server and the app.
 * Everything here is additive. Nothing in this file touches the existing chat, cart or UPI card types.
 */

export const ORDER_STATUSES = [
  'HOST_PENDING',
  /** Legacy: orders created before guarantee became an offer. Treated like WITHOUT_APP. New orders never use it. */
  'MODE_PENDING',
  'WITHOUT_APP',
  'ITEMS_REQUESTED',
  'QUOTED',
  'ACCEPTED',
  'PAID',
  'ORDER_PLACED',
  'HOST_RECEIVED',
  'GUEST_RECEIVED',
  'RELEASED',
  'CANCELLED',
  'REFUNDED',
  'DISPUTED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export type OrderMode = 'WITH_APP' | 'WITHOUT_APP';

/** Chat message types used by the order flow. Older app builds render these as a plain text bubble. */
export const ORDER_MESSAGE_TYPES = [
  'order_host',
  'order_mode',
  'order_items',
  'order_quote',
  'order_payment',
  'order_status',
] as const;
export type OrderMessageType = (typeof ORDER_MESSAGE_TYPES)[number];
export const isOrderMessageType = (t: unknown): t is OrderMessageType =>
  typeof t === 'string' && (ORDER_MESSAGE_TYPES as readonly string[]).includes(t);

export const ORDER_DEFAULTS = {
  /** PAID but the host has not marked ORDER_PLACED within this many minutes: auto refund. */
  orderPlaceDeadlineMin: 120,
  /** Host confirmed receipt and the guest stays silent for this many hours: auto release. */
  autoReleaseHours: 24,
  /** A pending guarantee offer (or switch-back proposal) that nobody answers expires after this many minutes. */
  offerExpiryMin: 10,
} as const;

export const ORDER_LIMITS = {
  maxItems: 20,
  maxItemName: 80,
  maxNote: 200,
  maxQty: 999,
  maxUnitPrice: 100000,
  maxFee: 5000,
  maxReason: 200,
} as const;

/** Steps shown in the order header, in order. */
export const ORDER_STEPS = ['Host', 'Order type', 'Items', 'Quote', 'Pay', 'Delivery'] as const;

export const NO_GUARANTEE_NOTICE = 'No guarantee from us. Share UPI and pay at your own risk.';

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  HOST_PENDING: 'Choosing host',
  MODE_PENDING: 'Chat only (no guarantee)',
  WITHOUT_APP: 'Chat only (no guarantee)',
  ITEMS_REQUESTED: 'Waiting for items / quote',
  QUOTED: 'Quote sent',
  ACCEPTED: 'Quote accepted, payment due',
  PAID: 'Paid, waiting for host to order',
  ORDER_PLACED: 'Order placed',
  HOST_RECEIVED: 'Host received items',
  GUEST_RECEIVED: 'Guest received items',
  RELEASED: 'Completed',
  CANCELLED: 'Cancelled',
  REFUNDED: 'Refunded',
  DISPUTED: 'Problem reported, payout frozen',
};

export const orderStatusLabel = (s: string | null | undefined): string =>
  (s && (ORDER_STATUS_LABELS as Record<string, string>)[s]) || 'Order update';

const TERMINAL: OrderStatus[] = ['WITHOUT_APP', 'RELEASED', 'CANCELLED', 'REFUNDED', 'DISPUTED'];
export const isOrderTerminal = (s: OrderStatus) => TERMINAL.includes(s);

/** Statuses in which the company wallet holds the guest's money. */
export const ORDER_FUNDS_HELD: OrderStatus[] = ['PAID', 'ORDER_PLACED', 'HOST_RECEIVED', 'GUEST_RECEIVED'];

// ---------- data ----------

export interface OrderItem {
  name: string;
  qty: number;
  note?: string;
}

export interface OrderQuoteLine {
  name: string;
  qty: number;
  note?: string;
  unitPrice: number;
  lineTotal: number;
}

export interface OrderQuote {
  lines: OrderQuoteLine[];
  deliveryFee: number;
  platformFee: number;
  /** Host's own items subtotal (used to split the fees proportionally). */
  hostItemsTotal: number;
  /** What the guest pays: their items plus a share of the fees. */
  guestShare: number;
  hostShare: number;
  total: number;
  /** Automatic suggestion, kept so the card can show when the host edited the share. */
  suggestedGuestShare: number;
  edited: boolean;
}

export type OrderPaymentStatus = 'NONE' | 'PENDING' | 'PAID' | 'RELEASED' | 'REFUNDED';

export interface OrderPayment {
  provider: string;
  status: OrderPaymentStatus;
  amount: number;
  reference: string | null;
  /** upi:// payload the app renders as a QR code. */
  upiUri?: string | null;
  payeeVpa?: string | null;
  paidAt?: string | Date | null;
  releasedAt?: string | Date | null;
  /** Provider reference of the payout to the host (set when RELEASED). */
  payoutReference?: string | null;
  refundedAt?: string | Date | null;
}

export interface OrderEvent {
  at: string | Date;
  /** User id, or 'system' for timers. */
  by: string;
  type: string;
  from?: OrderStatus | null;
  to?: OrderStatus | null;
  note?: string;
}

export interface OrderOffer {
  /** 'guarantee': start the guaranteed flow. 'switch': go back to chat only (needs both people). */
  kind: 'guarantee' | 'switch';
  /** The person who sent it. The other person answers. */
  by: string;
  at: string | Date;
  expiresAt: string | Date;
}

export interface OrderHostProposal {
  hostUserId: string;
  /** null = the default suggestion made by the system. */
  proposedBy: string | null;
}

export interface Order {
  id: string;
  pairRequestId: string;
  /** Both people in the chat. */
  participants: [string, string];
  hostUserId: string | null;
  guestUserId: string | null;
  hostProposal: OrderHostProposal | null;
  mode: OrderMode | null;
  /** Legacy (the old "both pick" vote). Always empty for new orders. */
  modeChoices: Record<string, OrderMode>;
  modeNote?: string | null;
  /** An open question about the order type: a guarantee offer, or a proposal to switch back to chat only. */
  offer?: OrderOffer | null;
  /** True once the guaranteed flow started (ITEMS_REQUESTED reached). A new guarantee offer is not allowed after that. */
  guaranteeStarted?: boolean;
  status: OrderStatus;
  items: OrderItem[];
  /** One optional note for the whole list ("deliver after 6"). */
  itemsNote?: string | null;
  itemsRound: number;
  rejectReason?: string | null;
  quote: OrderQuote | null;
  payment: OrderPayment | null;
  deadlines: {
    /** Optional payment window: when set, the pay card shows a countdown. The server does not set it today. */
    payBy?: string | Date | null;
    orderPlaceBy?: string | Date | null;
    autoReleaseAt?: string | Date | null;
  };
  placedAt?: string | Date | null;
  hostReceivedAt?: string | Date | null;
  guestReceivedAt?: string | Date | null;
  dispute?: { by: string; reason: string; at: string | Date; fromStatus: OrderStatus } | null;
  cancelReason?: string | null;
  /** Latest chat message id of each card kind, so the server can update them live. */
  chatRefs: Partial<Record<'host' | 'mode' | 'items' | 'quote' | 'payment' | 'status', string>>;
  log: OrderEvent[];
  /** Rating / app-rating popups already answered or skipped, per person. Missing on older orders. */
  prompts?: OrderPromptState[];
  version: number;
  createdAt: string | Date;
  updatedAt: string | Date;
}

/** What the order API returns. */
export interface OrderView {
  order: Order | null;
  /** Dev only: the mock "payment received" endpoint is enabled. */
  devSimulate: boolean;
  /** Host's own items subtotal taken from the shared cart, used to prefill the quote. */
  hostItemsTotalSuggestion: number;
}

// ---------- after-order prompts (rate your fellow customer, rate the app) ----------

export interface OrderPromptState {
  userId: string;
  rating?: 'done' | 'skipped';
  app?: 'done' | 'skipped';
  /** When the app-rating prompt was answered or skipped (drives the 14 day rule). */
  appAt?: string | Date;
}

export const ORDER_PROMPTS = {
  /** Ask a person for an app rating at most once in this many days. */
  appRatingCooldownDays: 14,
  /** Prompts for an order stop appearing this many days after it was released. */
  windowDays: 7,
} as const;

/** Quick tags offered when rating the other person. Keyed by the role of the person being rated. */
export const ORDER_RATING_TAGS: Record<'host' | 'guest', string[]> = {
  host: ['Fair prices', 'Quick ordering', 'Polite'],
  guest: ['Paid on time', 'Clear list', 'Polite'],
};

export const APP_FEEDBACK_LIMITS = { maxComment: 300, maxVersion: 32 } as const;

/** One finished order that still has a popup waiting for this user. */
export interface PendingOrderPrompt {
  orderId: string;
  pairRequestId: string;
  /** The viewer's role in that order. */
  role: 'host' | 'guest';
  partnerId: string;
  partnerName: string;
  partnerAvatar?: string;
  amount: number;
  releasedAt: string | Date;
  /** Popup 1: rate the fellow customer. */
  rating: boolean;
  /** Popup 2: rate the app. */
  app: boolean;
}

// ---------- chat card payloads (server writes them, app reads them) ----------

export interface OrderCardBase {
  orderId: string;
}
export interface OrderHostCardPayload extends OrderCardBase {
  hostUserId: string;
  proposedBy: string | null;
  state: 'proposed' | 'accepted' | 'superseded';
}
export interface OrderModeCardPayload extends OrderCardBase {
  /** 'offer': the guarantee offer card. 'switch': a proposal to go back to chat only. */
  kind?: 'offer' | 'switch';
  /** idle: nobody offered yet. pending: waiting for an answer. Older cards (before offers) have no state. */
  state?: 'idle' | 'pending' | 'accepted' | 'declined' | 'expired' | 'superseded';
  offeredBy?: string | null;
  expiresAt?: string | Date | null;
  /** The payment was refunded as part of an accepted switch. */
  refunded?: boolean;
  // Legacy fields of the old vote card.
  choices?: Record<string, OrderMode>;
  chosenBy?: string[];
  result?: OrderMode | null;
  reason?: string | null;
}
export interface OrderItemsCardPayload extends OrderCardBase {
  items: OrderItem[];
  note?: string | null;
  round: number;
  state: 'sent' | 'quoted' | 'rejected' | 'superseded' | 'cancelled';
}
export interface OrderQuoteCardPayload extends OrderCardBase {
  quote: OrderQuote;
  state: 'pending' | 'accepted' | 'rejected' | 'superseded' | 'cancelled';
  rejectReason?: string | null;
}
export interface OrderPaymentCardPayload extends OrderCardBase {
  amount: number;
  reference: string | null;
  upiUri?: string | null;
  state: 'pending' | 'paid' | 'released' | 'refunded' | 'cancelled';
}
export interface OrderStatusCardPayload extends OrderCardBase {
  status: OrderStatus;
  text: string;
  // Final "Completed" card (status RELEASED). All optional: older cards do not have them.
  title?: string;
  /** Amount paid out to the host: the same number as the quote's guest share. */
  amount?: number;
  /** Short payout reference id. */
  reference?: string;
  at?: string | Date;
  hostUserId?: string;
  hostName?: string;
  guestName?: string;
  /** Line for the guest: where their money went. */
  guestLine?: string;
  /** The payment layer is the mock one: no real money moved. */
  testMode?: boolean;
}

// ---------- helpers ----------

const round2 = (n: number) => Math.round(n * 100) / 100;
const isMoney = (n: unknown, max: number): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max;

/** The person who created the request (ping owner) is the default host. */
export function defaultOrderHostId(pair: { requesterId: string; targetUserId: string }): string {
  return pair.targetUserId;
}

export function orderRoleOf(order: Pick<Order, 'hostUserId' | 'guestUserId'> | null, userId: string): 'host' | 'guest' | 'none' {
  if (!order) return 'none';
  if (order.hostUserId === userId) return 'host';
  if (order.guestUserId === userId) return 'guest';
  return 'none';
}

const clean = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0);

export interface GuestShareResult {
  /** Whole rupees. What the guest pays. */
  guestShare: number;
  /** Whole rupees. total - guestShare, so the two always add up to the total exactly. */
  hostShare: number;
  /** Whole rupees: everything that was bought, items and fees. */
  total: number;
  /** delivery + platform + other fees, before splitting. */
  fees: number;
  /** Guest items / (guest items + host items). 0.5 when both are zero. */
  proportion: number;
  /** The guest's items plus their share of the fees, before rounding. */
  rawGuestShare: number;
}

/**
 * THE one place the split is calculated. The quote form preview, the quote card, the QR amount, the amount held and the payout
 * all read this (through the quote), so they can never disagree.
 *
 *   guestShare = round(guestItems + fees * guestItems / (guestItems + hostItems))
 *   hostShare  = total - guestShare
 *
 * Negative or non-numeric inputs count as 0. With no items at all the fees are split half and half.
 * Example: guest 20, host 200, delivery 12, platform 35 -> guest 24, host 243, total 267.
 */
export function computeGuestShare(
  guestItemsTotal: number,
  hostItemsTotal: number,
  deliveryFee: number,
  platformFee: number,
  otherFees = 0
): GuestShareResult {
  const g = clean(guestItemsTotal);
  const h = clean(hostItemsTotal);
  const fees = clean(deliveryFee) + clean(platformFee) + clean(otherFees);
  const sum = g + h;
  const proportion = sum > 0 ? g / sum : 0.5;
  const rawGuestShare = g + fees * proportion;
  const total = Math.round(g + h + fees);
  const guestShare = Math.min(total, Math.max(0, Math.round(rawGuestShare)));
  return { guestShare, hostShare: total - guestShare, total, fees: round2(fees), proportion, rawGuestShare: round2(rawGuestShare) };
}

/** True when a host-typed share is far from the suggestion: more than Rs 20 and more than 25% off. Used for a warning only. */
export function isShareOverrideFar(suggested: number, override: number): boolean {
  const diff = Math.abs(override - suggested);
  return diff > 20 && diff > 0.25 * Math.max(suggested, 1);
}

export interface QuoteInput {
  items: OrderItem[];
  /** One price per item, same order as `items`. */
  unitPrices: number[];
  deliveryFee: number;
  platformFee: number;
  hostItemsTotal?: number;
  /** Host edit of what the guest pays. Omit to use the automatic suggestion. */
  guestShare?: number;
}

export function buildOrderQuote(input: QuoteInput): { ok: true; quote: OrderQuote } | { ok: false; error: string } {
  const { items, unitPrices } = input;
  if (!Array.isArray(items) || items.length < 1) return { ok: false, error: 'No items to quote' };
  if (!Array.isArray(unitPrices) || unitPrices.length !== items.length) return { ok: false, error: 'Add a price for every item' };
  if (!isMoney(input.deliveryFee, ORDER_LIMITS.maxFee)) return { ok: false, error: 'Invalid delivery fee' };
  if (!isMoney(input.platformFee, ORDER_LIMITS.maxFee)) return { ok: false, error: 'Invalid platform fee' };
  const hostItemsTotal = input.hostItemsTotal ?? 0;
  if (!isMoney(hostItemsTotal, 10_000_000)) return { ok: false, error: 'Invalid host items total' };

  const lines: OrderQuoteLine[] = [];
  let guestItems = 0;
  for (let i = 0; i < items.length; i++) {
    const price = unitPrices[i];
    if (!isMoney(price, ORDER_LIMITS.maxUnitPrice)) return { ok: false, error: `Invalid price for ${items[i].name}` };
    const lineTotal = round2(price * items[i].qty);
    guestItems += lineTotal;
    lines.push({
      name: items[i].name,
      qty: items[i].qty,
      ...(items[i].note ? { note: items[i].note } : {}),
      unitPrice: round2(price),
      lineTotal,
    });
  }
  guestItems = round2(guestItems);
  const deliveryFee = round2(input.deliveryFee);
  const platformFee = round2(input.platformFee);
  const hostItems = round2(hostItemsTotal);
  // The guest share is a whole rupee, decided here once. The quote card, the QR amount, the held amount and the
  // payout all read this same number, so they can never disagree.
  const split = computeGuestShare(guestItems, hostItems, deliveryFee, platformFee);
  const total = split.total;
  const suggested = split.guestShare;

  let guestShare = suggested;
  let edited = false;
  if (input.guestShare !== undefined && input.guestShare !== null) {
    if (!(typeof input.guestShare === 'number' && Number.isFinite(input.guestShare))) return { ok: false, error: 'Invalid share' };
    const g = Math.round(input.guestShare);
    if (!(g > 0 && g <= total)) return { ok: false, error: 'Share must be more than 0 and at most the total' };
    edited = g !== suggested;
    guestShare = g;
  }
  if (!(guestShare > 0)) return { ok: false, error: 'Share must be more than 0' };
  return {
    ok: true,
    quote: {
      lines,
      deliveryFee,
      platformFee,
      hostItemsTotal: hostItems,
      guestShare,
      hostShare: total - guestShare,
      total,
      suggestedGuestShare: suggested,
      edited,
    },
  };
}

/** Standard upi:// deep link. The same string is what the QR code encodes. */
export function buildUpiUri(p: { vpa: string; name: string; amount: number; note?: string; reference?: string }): string {
  const q = [
    `pa=${encodeURIComponent(p.vpa)}`,
    `pn=${encodeURIComponent(p.name)}`,
    `am=${encodeURIComponent(p.amount.toFixed(2))}`,
    'cu=INR',
    ...(p.note ? [`tn=${encodeURIComponent(p.note)}`] : []),
    ...(p.reference ? [`tr=${encodeURIComponent(p.reference)}`] : []),
  ];
  return `upi://pay?${q.join('&')}`;
}

export type OrderNextActionKey =
  | 'choose_host'
  | 'accept_host'
  | 'send_items'
  | 'send_quote'
  | 'respond_quote'
  | 'pay'
  | 'place_order'
  | 'confirm_received';

export interface OrderNextAction {
  key: OrderNextActionKey;
  /** Short button label for the viewer. */
  label: string;
}

/** The one thing this user should do next, or null when they are waiting or the flow is over. */
export function getOrderNextAction(order: Order | null, userId: string): OrderNextAction | null {
  if (!order) return { key: 'choose_host', label: 'Choose host' };
  const role = orderRoleOf(order, userId);
  switch (order.status) {
    case 'HOST_PENDING': {
      const p = order.hostProposal;
      if (p && p.proposedBy !== userId) return { key: 'accept_host', label: 'Choose host' };
      return p && p.proposedBy === userId ? null : { key: 'choose_host', label: 'Choose host' };
    }
    case 'ITEMS_REQUESTED':
      if (role === 'guest') return { key: 'send_items', label: order.items.length ? 'Update items' : 'Send items' };
      return order.items.length ? { key: 'send_quote', label: 'Send quote' } : null;
    case 'QUOTED':
      return role === 'guest' ? { key: 'respond_quote', label: 'Review quote' } : null;
    case 'ACCEPTED':
      return role === 'guest' ? { key: 'pay', label: 'Pay now' } : null;
    case 'PAID':
      return role === 'host' ? { key: 'place_order', label: 'Mark order placed' } : null;
    case 'ORDER_PLACED':
    case 'HOST_RECEIVED':
    case 'GUEST_RECEIVED': {
      const mineDone = role === 'host' ? Boolean(order.hostReceivedAt) : Boolean(order.guestReceivedAt);
      return mineDone || role === 'none' ? null : { key: 'confirm_received', label: 'I received my items' };
    }
    default:
      return null;
  }
}

/** Text shown when the viewer has nothing to do (or the flow ended). */
export function orderWaitingText(order: Order | null, userId: string, partnerName: string): string | null {
  if (!order) return null;
  if (getOrderNextAction(order, userId)) return null;
  switch (order.status) {
    case 'HOST_PENDING':
      return `Waiting for ${partnerName} to accept the host`;
    case 'ITEMS_REQUESTED':
      return orderRoleOf(order, userId) === 'host' ? `Waiting for ${partnerName} to send items` : null;
    case 'QUOTED':
      return `Waiting for ${partnerName} to answer the quote`;
    case 'ACCEPTED':
      return `Waiting for ${partnerName} to pay`;
    case 'PAID':
      return `Waiting for ${partnerName} to place the order`;
    case 'ORDER_PLACED':
    case 'HOST_RECEIVED':
    case 'GUEST_RECEIVED':
      return `Waiting for ${partnerName} to confirm receipt`;
    default:
      return null;
  }
}

// ---------- order type: guarantee offer and switching back ----------

/** Statuses in which a guarantee can be offered (the host is locked and the guaranteed flow has not started). */
const OFFERABLE: OrderStatus[] = ['MODE_PENDING', 'WITHOUT_APP'];
/** Statuses in which both people can agree to go back to chat only. After the order is placed it is too late. */
export const ORDER_SWITCHABLE: OrderStatus[] = ['ITEMS_REQUESTED', 'QUOTED', 'ACCEPTED', 'PAID'];

/** The open offer, or null when there is none or it has expired (the server also clears it on its next pass). */
export function activeOffer(order: Pick<Order, 'offer'> | null, now: Date | number = Date.now()): OrderOffer | null {
  const o = order?.offer;
  if (!o) return null;
  const t = typeof now === 'number' ? now : now.getTime();
  return new Date(o.expiresAt as any).getTime() > t ? o : null;
}

/** Can somebody send a "Use CartPool guarantee" offer right now? */
export function canOfferGuarantee(order: Order | null): boolean {
  return !!order && !!order.hostUserId && OFFERABLE.includes(order.status) && !order.guaranteeStarted;
}

/** Can somebody propose going back to chat only? */
export function canProposeSwitch(order: Order | null): boolean {
  return !!order && ORDER_SWITCHABLE.includes(order.status);
}

/** Which of the six header steps is current (0-5), or 6 when everything is done. Steps before the index are done. */
export function getOrderStep(order: Order | null): number {
  if (!order || order.status === 'HOST_PENDING') return 0;
  switch (order.status) {
    case 'MODE_PENDING':
    case 'WITHOUT_APP':
      return 1;
    case 'ITEMS_REQUESTED':
      return 2;
    case 'QUOTED':
      return 3;
    case 'ACCEPTED':
      return 4;
    case 'PAID':
    case 'ORDER_PLACED':
    case 'HOST_RECEIVED':
    case 'GUEST_RECEIVED':
    case 'DISPUTED':
      return 5;
    case 'RELEASED':
      return 6;
    default:
      return 0;
  }
}
