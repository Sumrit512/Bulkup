/**
 * Company-guaranteed order flow: types, quote maths and helpers shared by the server and the app.
 * Everything here is additive. Nothing in this file touches the existing chat, cart or UPI card types.
 */

export const ORDER_STATUSES = [
  'HOST_PENDING',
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

export const NO_GUARANTEE_NOTICE = 'No guarantee from us. Share UPI and pay at your own risk.';

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  HOST_PENDING: 'Choosing host',
  MODE_PENDING: 'Choosing order type',
  WITHOUT_APP: 'Without app (no guarantee)',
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
  modeChoices: Record<string, OrderMode>;
  modeNote?: string | null;
  status: OrderStatus;
  items: OrderItem[];
  itemsRound: number;
  rejectReason?: string | null;
  quote: OrderQuote | null;
  payment: OrderPayment | null;
  deadlines: {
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
  /** Only filled once both have chosen (nobody sees the other's pick early). */
  choices: Record<string, OrderMode>;
  /** Who has chosen so far. */
  chosenBy: string[];
  result: OrderMode | null;
  reason?: string | null;
}
export interface OrderItemsCardPayload extends OrderCardBase {
  items: OrderItem[];
  round: number;
  state: 'sent' | 'quoted' | 'rejected' | 'superseded';
}
export interface OrderQuoteCardPayload extends OrderCardBase {
  quote: OrderQuote;
  state: 'pending' | 'accepted' | 'rejected' | 'superseded';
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

/** Guest pays their items plus a share of the fees in proportion to the items each person ordered. */
export function suggestGuestShare(guestItemsTotal: number, hostItemsTotal: number, fees: number): number {
  const itemsSum = guestItemsTotal + hostItemsTotal;
  const feeShare = itemsSum > 0 ? (fees * guestItemsTotal) / itemsSum : fees / 2;
  return round2(guestItemsTotal + feeShare);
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
  const total = round2(guestItems + hostItems + deliveryFee + platformFee);
  // The guest share is a whole rupee, decided here once. The quote card, the QR amount, the held amount and the
  // payout all read this same number, so they can never disagree.
  const suggested = Math.min(Math.round(suggestGuestShare(guestItems, hostItems, deliveryFee + platformFee)), Math.floor(total));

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
      hostShare: round2(total - guestShare),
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
  | 'choose_mode'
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
    case 'MODE_PENDING':
      return order.modeChoices[userId] ? null : { key: 'choose_mode', label: 'Choose order type' };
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
    case 'MODE_PENDING':
      return `Waiting for ${partnerName} to choose`;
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
