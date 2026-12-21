import type { Order } from './order';
import type { ProfileStatsView } from './profile';
// ==========================================
// Shared Types & Constants for CartPool / BulkUp
// ==========================================

export type Platform = 'blinkit' | 'zepto' | 'zomato';

export interface PlatformMeta {
  id: Platform;
  name: string;
  tagline: string;
  primaryColor: string;
  accentColor: string;
  badgeBg: string;
  textColor: string;
  iconName: string;
  defaultFreeThreshold: number; // e.g., ₹199 or ₹299
}

export const PLATFORMS: Record<Platform, PlatformMeta> = {
  blinkit: {
    id: 'blinkit',
    name: 'Blinkit',
    tagline: 'Groceries in 10 minutes',
    primaryColor: '#F8CB46', // Iconic Blinkit yellow
    accentColor: '#0C831F', // Blinkit green
    badgeBg: 'rgba(248, 203, 70, 0.15)',
    textColor: '#1F1F1F',
    iconName: 'flash',
    defaultFreeThreshold: 199,
  },
  zepto: {
    id: 'zepto',
    name: 'Zepto',
    tagline: '10-minute grocery delivery',
    primaryColor: '#7B2CBF', // Deep purple
    accentColor: '#FF3366', // Electric magenta
    badgeBg: 'rgba(123, 44, 191, 0.18)',
    textColor: '#FFFFFF',
    iconName: 'rocket',
    defaultFreeThreshold: 199,
  },
  zomato: {
    id: 'zomato',
    name: 'Zomato',
    tagline: 'Food delivery & dining',
    primaryColor: '#E23744', // Classic Zomato red
    accentColor: '#FF6B6B', // Vibrant red-coral
    badgeBg: 'rgba(226, 55, 68, 0.16)',
    textColor: '#FFFFFF',
    iconName: 'restaurant',
    defaultFreeThreshold: 249,
  },
};

export type MatchMode = 'manual' | 'auto';

export type PingStatus = 'active' | 'paired' | 'expired' | 'cancelled';

export interface GeoPoint {
  type: 'Point';
  coordinates: [number, number]; // [longitude, latitude] GeoJSON standard
}

export interface UserProfile {
  id: string;
  phone: string;
  name: string;
  avatar?: string;
  upiId?: string;
  building?: string;
  lastSeenAt?: string | Date | null;
  /** Users this user has blocked (own profile only). */
  blockedUserIds?: string[];
  /** Default true. When false: no read receipts sent and no blue ticks shown. */
  readReceipts?: boolean;
  createdAt?: string | Date;
  updatedAt?: string | Date;
}

export interface RequestOtpResponse {
  success: boolean;
  phone: string;
  via: 'whatsapp' | 'dev_fallback';
  expiresInSeconds: number;
  devOtp?: string;
  notice?: string;
}

export interface VerifyOtpResponse {
  success: boolean;
  token: string;
  user: UserProfile;
}

export interface UpdateProfileDTO {
  name?: string;
  avatar?: string;
  upiId?: string;
  building?: string;
  readReceipts?: boolean;
}

export interface Ping {
  id: string;
  userId: string;
  userName: string;
  userAvatar?: string;
  platform: Platform;
  cartShortageAmount?: number; // e.g. need ₹80 more to hit free delivery
  currentCartAmount?: number;
  note?: string; // e.g. "Ordering from Sector 62, snacks & cold drinks"
  location: GeoPoint;
  addressName?: string;
  searchRadiusMeters: number; // 10 to 1000m
  matchMode: MatchMode;
  status: PingStatus;
  isDemo?: boolean;
  expiresAt: string | Date;
  /** Optional: end of the "searching for a neighbour" window. An unmatched ping past this becomes status 'expired'. */
  searchExpiresAt?: string | Date | null;
  createdAt: string | Date;
  distanceMeters?: number; // calculated relative to query location
}

export type PairRequestStatus = 'pending' | 'accepted' | 'declined' | 'completed';

export interface PairRequest {
  id: string;
  pingId: string;
  requesterId: string;
  requesterName: string;
  requesterAvatar?: string;
  targetUserId: string;
  targetUserName?: string;
  targetUserAvatar?: string;
  platform: Platform;
  status: PairRequestStatus;
  isDemo?: boolean;
  message?: string;
  cart?: UserCart[];
  cartLocked?: boolean;
  expiresAt?: string | Date | null;
  deliveredAt?: string | Date | null;
  cancelledAt?: string | Date | null;
  cancelledBy?: string | null;
  unseenMessageCount?: number;
  isRequestSeen?: boolean;
  lastMessageAt?: string | Date;
  lastMessageSenderId?: string;
  lastMessageText?: string;
  createdAt: string | Date;
  updatedAt?: string | Date;
}

export type MessageStatus = 'sent' | 'delivered' | 'read';
export type MessageType = 'text' | 'items' | 'location' | 'upi' | 'status' | 'system' | 'split' | 'image'
  // Order flow cards (additive, see order.ts). Older builds fall back to the plain text of the message.
  | 'order_host' | 'order_mode' | 'order_items' | 'order_quote' | 'order_payment' | 'order_status'
  // Recipient-only review card (see visibleTo). Older builds show the plain text of the message.
  | 'review';

export interface ChatItem {
  name: string;
  qty: number;
  price: number;
}
export interface ItemsPayload {
  items: ChatItem[];
  total: number;
}
export interface LocationPayload {
  label: string;
  lat: number;
  lng: number;
}
export type UpiPaymentStatus = 'pending' | 'paid' | 'received';
export interface UpiPayload {
  amount: number;
  upiId: string;
  payeeName: string;
  /** Missing on older cards: treat as 'pending'. */
  status?: UpiPaymentStatus;
  paidAt?: string | Date | null;
  receivedAt?: string | Date | null;
}
export type PoolStage = 'paired' | 'items' | 'ordered' | 'delivered';
export interface StatusPayload {
  stage: PoolStage;
  text: string;
}
export interface SplitShare {
  userId: string;
  name: string;
  subtotal: number;
  handlingShare: number;
  total: number;
}
export interface SplitPayload {
  shares: SplitShare[];
  subtotal: number;
  handlingFee: number;
  total: number;
}
export interface ImagePayload {
  uri: string;
  width?: number;
  height?: number;
  caption?: string;
}
export type MessagePayload =
  | ItemsPayload
  | LocationPayload
  | UpiPayload
  | StatusPayload
  | SplitPayload
  | ImagePayload
  | Record<string, unknown>;

export interface ChatMessage {
  id: string;
  pairRequestId: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string | Date;
  /** Client generated id; makes retries idempotent. Missing on legacy messages. */
  clientId?: string;
  /** Missing on legacy messages: treat as 'text'. */
  type?: MessageType;
  payload?: MessagePayload | null;
  /** Id of the message being replied to. */
  replyTo?: string | null;
  /** Missing on legacy messages: treat as 'read'. */
  status?: MessageStatus;
  deliveredAt?: string | Date | null;
  readAt?: string | Date | null;
  deletedAt?: string | Date | null;
  /** Optional. When set, only these users may see the message (the other person's list, previews and sockets skip it). */
  visibleTo?: string[] | null;
}

export type ReportReason = 'spam' | 'abusive' | 'scam' | 'other';
export const REPORT_REASONS: ReportReason[] = ['spam', 'abusive', 'scam', 'other'];

/** Full-history totals for a pair, computed server-side. */
export interface PairSummary {
  cartTotal: number;
  itemCount: number;
  stage: PoolStage;
  perUser: Array<{ userId: string; itemsTotal: number }>;
  split: SplitPayload;
  /** True when totals come from the shared cart rather than legacy items cards. */
  fromCart?: boolean;
  /** When the pool closes if no order is placed (absent on old pairs). */
  expiresAt?: string | Date | null;
  deliveredAt?: string | Date | null;
  cancelledAt?: string | Date | null;
  cancelledByName?: string | null;
  /** The viewer already rated the partner for this pool. */
  ratedByMe?: boolean;
  /** The viewer's estimated saving from the current cart. */
  mySavings?: UserSavings | null;
  /** Whether the requesting user muted this chat. */
  muted: boolean;
  /** Whether the requesting user blocked the partner. */
  blockedByMe: boolean;
}

export const CHAT_LIMITS = {
  maxTextLength: 2000,
  maxItems: 20,
  maxItemNameLength: 80,
  maxLabelLength: 200,
  maxImageDataLength: 3_000_000,
  maxCaptionLength: 500,
  pageSize: 30,
  maxPageSize: 100,
} as const;

/** Total handling fee (INR) shared equally between the two people in a pool. */
export const SPLIT_HANDLING_FEE = 12;

export const SOCKET_EVENTS = {
  messageSend: 'message:send',
  messageNew: 'message:new',
  messageStatus: 'message:status',
  messageDelete: 'message:delete',
  typingStart: 'typing:start',
  typingStop: 'typing:stop',
  chatRead: 'chat:read',
  presenceUpdate: 'presence:update',
  presenceGet: 'presence:get',
  cartUpdate: 'cart:update',
  messageUpdate: 'message:update',
} as const;

export interface MessageUpdateEvent {
  pairId: string;
  messageId: string;
  payload: MessagePayload;
}

export interface CartUpdateEvent {
  pairId: string;
  cart: PairCartState;
}

export interface MessageSendRequest {
  pairId: string;
  clientId: string;
  type?: MessageType;
  text?: string;
  payload?: MessagePayload | null;
  replyTo?: string | null;
}
export type MessageSendAck =
  | { ok: true; message: ChatMessage }
  | { ok: false; error: string };
export interface MessageStatusEvent {
  pairId: string;
  messageIds: string[];
  status: MessageStatus;
  at: string | Date;
}
export interface MessageDeleteEvent {
  pairId: string;
  messageId: string;
  deletedAt: string | Date;
}
export interface TypingEvent {
  pairId: string;
  userId?: string;
}
export interface ChatReadRequest {
  pairId: string;
  upToMessageId: string;
}
export interface PresenceUpdate {
  userId: string;
  online: boolean;
  lastSeenAt?: string | Date | null;
}

/** Legacy messages carry no type/status; normalise them. */
export function normalizeMessage(m: ChatMessage): ChatMessage {
  return {
    ...m,
    type: m.type || 'text',
    status: m.status || 'read',
    payload: m.payload ?? null,
    replyTo: m.replyTo ?? null,
  };
}

/**
 * Split bill: adds up the items cards of both users plus an equal share of the handling fee.
 * Used by both the app and the server so totals always agree.
 */
export function calculateSplit(
  messages: Array<Pick<ChatMessage, 'senderId' | 'senderName' | 'type' | 'payload' | 'deletedAt'>>,
  userIds: [string, string],
  names: Record<string, string> = {}
): SplitPayload {
  const subtotals: Record<string, number> = { [userIds[0]]: 0, [userIds[1]]: 0 };
  for (const m of messages) {
    if (m.type !== 'items' || m.deletedAt || !(m.senderId in subtotals)) continue;
    const items = (m.payload as ItemsPayload | null)?.items || [];
    for (const it of items) subtotals[m.senderId] += (Number(it.qty) || 0) * (Number(it.price) || 0);
  }
  const share = Math.round((SPLIT_HANDLING_FEE / 2) * 100) / 100;
  const shares: SplitShare[] = userIds.map((id) => ({
    userId: id,
    name: names[id] || '',
    subtotal: Math.round(subtotals[id] * 100) / 100,
    handlingShare: share,
    total: Math.round((subtotals[id] + share) * 100) / 100,
  }));
  const subtotal = shares.reduce((a, s) => a + s.subtotal, 0);
  return { shares, subtotal, handlingFee: SPLIT_HANDLING_FEE, total: subtotal + SPLIT_HANDLING_FEE };
}

/** Pool stage derived from the latest status message and whether an items card exists. */
export function derivePoolStage(
  messages: Array<Pick<ChatMessage, 'type' | 'payload' | 'deletedAt'>>
): PoolStage {
  const order: PoolStage[] = ['paired', 'items', 'ordered', 'delivered'];
  let idx = 0;
  for (const m of messages) {
    if (m.deletedAt) continue;
    if (m.type === 'items') idx = Math.max(idx, 1);
    if (m.type === 'status') {
      const i = order.indexOf((m.payload as StatusPayload | null)?.stage as PoolStage);
      if (i >= 0) idx = Math.max(idx, i);
    }
  }
  return order[idx];
}

/**
 * The stage the progress bar shows. One place decides it:
 *  - Paired: the two users are matched.
 *  - Items: (guaranteed flow) the guest has sent items, the quote / payment is under way.
 *  - Ordered: order ORDER_PLACED, or the delivery tracker reports ORDERED or later.
 *  - Delivered: order HOST_RECEIVED / GUEST_RECEIVED / RELEASED, or the delivery tracker says DELIVERED.
 * `legacyStage` is what the bar showed before (from the chat's status messages and cart): it is the fallback when there is
 * no order or the chat is Without app, and the bar never moves backwards from it. A disputed order keeps the stage it
 * was in; a cancelled or refunded order adds nothing.
 * `delivery` is any object with a `stage` string (the delivery tracker), so this works before that module exists.
 */
export function getPoolStage(
  pair: Pick<PairRequest, 'status' | 'deliveredAt' | 'cartLocked'>,
  order?: Pick<Order, 'status' | 'items' | 'dispute'> | null,
  delivery?: { stage?: string | null } | null,
  legacyStage?: PoolStage
): PoolStage {
  const ranks: PoolStage[] = ['paired', 'items', 'ordered', 'delivered'];
  let best: PoolStage =
    legacyStage ?? (pair.deliveredAt || pair.status === 'completed' ? 'delivered' : pair.cartLocked ? 'ordered' : 'paired');
  const bump = (s: PoolStage) => {
    if (ranks.indexOf(s) > ranks.indexOf(best)) best = s;
  };

  if (order) {
    const status = order.status === 'DISPUTED' ? order.dispute?.fromStatus : order.status;
    switch (status) {
      case 'ORDER_PLACED':
        bump('ordered');
        break;
      case 'HOST_RECEIVED':
      case 'GUEST_RECEIVED':
      case 'RELEASED':
        bump('delivered');
        break;
      case 'ITEMS_REQUESTED':
        if (order.items.length > 0) bump('items');
        break;
      case 'QUOTED':
      case 'ACCEPTED':
      case 'PAID':
        bump('items');
        break;
      default:
        break; // HOST_PENDING, MODE_PENDING, WITHOUT_APP, CANCELLED, REFUNDED: nothing to add
    }
  }

  const d = String(delivery?.stage ?? '').trim().toUpperCase();
  if (d === 'DELIVERED') bump('delivered');
  else if (d && d !== 'NONE' && d !== 'PENDING') bump('ordered'); // ORDERED or any later tracker stage
  return best;
}

export interface CreatePingDTO {
  platform: Platform;
  cartShortageAmount?: number;
  currentCartAmount?: number;
  note?: string;
  latitude: number;
  longitude: number;
  addressName?: string;
  searchRadiusMeters: number;
  matchMode?: MatchMode;
  durationMinutes?: number; // defaults to 45 mins
}

export interface QueryNearbyPingsDTO {
  latitude: number;
  longitude: number;
  radiusMeters?: number; // 10 to 1000
  platform?: Platform;
}

export interface AutoMatchResult {
  matched: boolean;
  pairRequest?: PairRequest;
  candidate?: Ping;
  partnerName?: string;
  distanceMeters?: number;
  cartAmount?: number;
  platform?: Platform;
  message: string;
}

// Config Constants
export const APP_CONFIG = {
  appName: 'CartPool', // Easy to change anytime
  minRadiusMeters: 10,
  maxRadiusMeters: 1000,
  defaultRadiusMeters: 100,
  defaultPingDurationMinutes: 45,
};


// ---------- shared cart ----------

export interface CartItem {
  id: string;
  name: string;
  qty: number;
  price: number;
}
export interface UserCart {
  userId: string;
  items: CartItem[];
  updatedAt?: string | Date;
}
export const CART_LIMITS = {
  maxItems: 30,
  maxNameLength: 60,
  minQty: 1,
  maxQty: 99,
  maxPrice: 100000,
} as const;

export interface CartCalc {
  perUser: Array<{ userId: string; subtotal: number; itemCount: number }>;
  /** Sum of both subtotals (before the handling fee). */
  total: number;
  itemCount: number;
  handlingFee: number;
  handlingShare: number;
  grandTotal: number;
  freeThreshold: number;
  /** 0 to 1 */
  freeProgress: number;
  remainingForFree: number;
  isFree: boolean;
}
export interface PairCartState {
  carts: UserCart[];
  locked: boolean;
  calc: CartCalc;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Subtotals, combined total, item count, handling fee share and free-delivery progress. */
export function calculateCart(
  carts: UserCart[] | undefined | null,
  userIds: [string, string],
  freeThreshold: number
): CartCalc {
  const perUser = userIds.map((userId) => {
    const items = (carts || []).find((c) => c.userId === userId)?.items || [];
    return {
      userId,
      subtotal: r2(items.reduce((a, i) => a + (Number(i.qty) || 0) * (Number(i.price) || 0), 0)),
      itemCount: items.reduce((a, i) => a + (Number(i.qty) || 0), 0),
    };
  });
  const total = r2(perUser.reduce((a, u) => a + u.subtotal, 0));
  const handlingShare = r2(SPLIT_HANDLING_FEE / 2);
  const threshold = Math.max(0, freeThreshold || 0);
  return {
    perUser,
    total,
    itemCount: perUser.reduce((a, u) => a + u.itemCount, 0),
    handlingFee: SPLIT_HANDLING_FEE,
    handlingShare,
    grandTotal: r2(total + SPLIT_HANDLING_FEE),
    freeThreshold: threshold,
    freeProgress: threshold > 0 ? Math.min(1, total / threshold) : 1,
    remainingForFree: Math.max(0, r2(threshold - total)),
    isFree: threshold > 0 && total >= threshold,
  };
}

/** Split bill from the cart. Reuses calculateSplit by presenting each user's cart as one items message. */
export function calculateSplitFromCart(
  carts: UserCart[] | undefined | null,
  userIds: [string, string],
  names: Record<string, string> = {}
): SplitPayload {
  const pseudo = userIds.map((userId) => {
    const items = (carts || []).find((c) => c.userId === userId)?.items || [];
    return {
      senderId: userId,
      senderName: names[userId] || '',
      type: 'items' as MessageType,
      payload: { items: items.map((i) => ({ name: i.name, qty: i.qty, price: i.price })), total: 0 } as ItemsPayload,
      deletedAt: null,
    };
  });
  return calculateSplit(pseudo, userIds, names);
}

// ---------- quick replies ----------

const QUICK_REPLIES_BY_STAGE: Record<PoolStage, string[]> = {
  paired: ['Hi', 'Want to combine carts?', 'What are you ordering?'],
  items: ['Which gate?', "I'll pay via UPI", 'Share your drop-off point'],
  ordered: ['Where are you?', 'Reached', 'Thanks!'],
  delivered: ['Thanks!', 'See you next time'],
};

/**
 * Suggested replies for the current pool stage. Replies that already appear in the last 5 messages
 * are hidden. Returns at most 3.
 */
export function getQuickReplies(stage: PoolStage, recentTexts: string[]): string[] {
  const used = new Set(recentTexts.slice(-5).map((t) => (t || '').trim().toLowerCase()));
  return (QUICK_REPLIES_BY_STAGE[stage] || []).filter((r) => !used.has(r.toLowerCase())).slice(0, 3);
}

// ---------- savings, ratings, pool lifetime ----------

/** What a person would typically pay in delivery charges ordering alone (INR). */
export const SOLO_DELIVERY_FEE = 35;
/** Minutes a pool stays open after acceptance, unless the order is placed. */
export const POOL_DURATION_MINUTES = 60;
export const RATING_LIMITS = { minStars: 1, maxStars: 5, maxComment: 140 } as const;

export interface UserSavings {
  userId: string;
  deliverySaved: number;
  handlingSaved: number;
  total: number;
}

/**
 * Estimated saving per user. Delivery: the pooled cart got free delivery but this person's own items alone
 * would not have. Handling: they pay half of SPLIT_HANDLING_FEE instead of all of it (needs both carts non-empty).
 */
export function calculateSavings(cart: { carts?: UserCart[]; calc: CartCalc }): UserSavings[] {
  const { calc } = cart;
  const bothHaveItems = calc.perUser.length === 2 && calc.perUser.every((u) => u.subtotal > 0);
  return calc.perUser.map((u) => {
    const deliverySaved = u.subtotal > 0 && calc.isFree && u.subtotal < calc.freeThreshold ? SOLO_DELIVERY_FEE : 0;
    const handlingSaved = u.subtotal > 0 && bothHaveItems ? r2(SPLIT_HANDLING_FEE - SPLIT_HANDLING_FEE / 2) : 0;
    return { userId: u.userId, deliverySaved, handlingSaved, total: r2(deliverySaved + handlingSaved) };
  });
}

export interface RatingEntry {
  stars: number;
  comment: string;
  raterFirstName: string;
  createdAt: string | Date;
}
/** Public neighbour profile. Never contains phone, email, push tokens or block lists. */
export interface NeighbourProfile {
  id: string;
  name: string;
  avatar?: string;
  platform?: Platform;
  ratingAvg: number;
  ratingCount: number;
  pairsCompleted: number;
  phoneVerified: boolean;
  memberSince: string | Date | null;
  recentRatings: RatingEntry[];
  /** Order history, rating summary and badges. Optional: older servers do not send it. */
  stats?: ProfileStatsView;
}
export interface UserStats {
  savedThisMonth: number;
  totalSaved: number;
  pairsCompleted: number;
  ratingAvg: number;
  ratingCount: number;
  /** Order history, rating summary and badges. Optional: older servers do not send it. */
  stats?: ProfileStatsView;
}

/** Single-line chat preview text for conversation lists. */
export function formatMessagePreview(m: {
  text?: string | null;
  type?: MessageType | string;
  payload?: MessagePayload | Record<string, unknown> | null;
  deletedAt?: string | Date | null;
}): string {
  if (m.deletedAt) return 'This message was deleted';
  const payload = (m.payload || {}) as Record<string, any>;
  switch (m.type) {
    case 'items':
      return typeof payload.total === 'number' && payload.total > 0
        ? `Cart items · ₹${Math.round(payload.total)}`
        : 'Shared cart items';
    case 'location':
      return payload.label ? `📍 ${String(payload.label)}` : '📍 Drop location';
    case 'upi':
      return typeof payload.amount === 'number' && payload.amount > 0
        ? `UPI request · ₹${Math.round(payload.amount)}`
        : 'UPI payment';
    case 'split':
      return typeof payload.total === 'number' && payload.total > 0
        ? `Split bill · ₹${Math.round(payload.total)}`
        : 'Split bill';
    case 'status':
      return String(payload.text || m.text || 'Order status updated');
    case 'image':
      return payload.caption ? `📷 ${String(payload.caption)}` : '📷 Photo';
    case 'system':
      return String(m.text || 'Pool update');
    default:
      return String(m.text || '').trim();
  }
}

export * from './order';
export * from './profile';

// ---------- unmatched request expiry ----------

/** Socket event sent to the owner when an unmatched request ran out of time. */
export const REQUEST_EXPIRED_EVENT = 'request:expired';
export interface RequestExpiredEvent {
  pingId: string;
  ping: Ping;
}
export const REQUEST_EXPIRY_DEFAULT_MINUTES = 10;

/** Messages shown in turn (every 4 seconds) while a request is searching. */
export const SEARCHING_MESSAGES = [
  'Hold tight, finding a neighbour near you',
  'Checking nearby orders',
  'Almost there, good things take a minute',
  'Still looking, more neighbours are joining',
] as const;
