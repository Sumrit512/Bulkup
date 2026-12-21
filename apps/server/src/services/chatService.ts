import crypto from 'crypto';
import mongoose from 'mongoose';
import {
  CHAT_LIMITS,
  ChatMessage,
  ImagePayload,
  ItemsPayload,
  LocationPayload,
  MessagePayload,
  MessageStatus,
  MessageType,
  PairRequest,
  PairSummary,
  StatusPayload,
  UpiPayload,
  PLATFORMS,
  isOrderMessageType,
  calculateCart,
  calculateSavings,
  calculateSplit,
  calculateSplitFromCart,
  derivePoolStage,
  normalizeMessage,
} from '@bulkup/shared';
import { ChatMessageModel } from '../models/ChatMessage';
import { isMongoConnected } from '../config/db';
import { AuthService } from './authService';
import { PairService } from './pairService';
import { PushService } from './pushService';
import { CartService } from './cartService';
import { RatingService } from './ratingService';
import { SocketService } from './socketService';

/** In-memory store, used only when MongoDB is not connected. */
export const chatMemory: Array<ChatMessage & { suppressed?: boolean }> = [];

export interface SendInput {
  type?: string;
  text?: unknown;
  payload?: unknown;
  replyTo?: unknown;
  clientId?: unknown;
}

export type SendResult =
  | { ok: true; message: ChatMessage; created: boolean }
  | { ok: false; error: string; code: number };

const CLIENT_TYPES: MessageType[] = ['text', 'items', 'location', 'upi', 'status', 'split', 'image'];
const IMAGE_DATA_URI_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;
const STAGES = ['paired', 'items', 'ordered', 'delivered'];

const fail = (error: string, code = 400): SendResult => ({ ok: false, error, code });
const isStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
const round2 = (n: number) => Math.round(n * 100) / 100;

function toMessage(doc: any): Internal {
  const id = (doc._id || doc.id).toString();
  const { _id, __v, ...rest } = doc.toObject ? doc.toObject() : doc;
  return normalizeMessage({ ...rest, id, pairRequestId: String(rest.pairRequestId) } as ChatMessage) as Internal;
}

type Internal = ChatMessage & { suppressed?: boolean };

/** What a given user is allowed to see: no suppressed messages from others, no blue ticks if receipts are off. */
function shapeFor(messages: Internal[], viewerId: string, viewerReceipts: boolean): ChatMessage[] {
  return messages
    .filter((m) => !(m.suppressed && m.senderId !== viewerId))
    .filter((m) => !m.visibleTo || m.visibleTo.includes(viewerId))
    .map(({ suppressed, ...m }) =>
      !viewerReceipts && m.senderId === viewerId && m.status === 'read' ? { ...m, status: 'delivered' as MessageStatus } : m
    );
}

/** Validates + sanitises a client supplied message. Never trusts status, sender or timestamps. */
function validate(
  input: SendInput,
  allowSystem = false
): { ok: true; type: MessageType; text: string; payload: MessagePayload | null } | { ok: false; error: string } {
  const type = (input.type || 'text') as MessageType;
  if (type === 'system' && allowSystem) {
    const text = typeof input.text === 'string' ? input.text.trim() : '';
    if (!text || text.length > 200) return { ok: false, error: 'Invalid system text' };
    return { ok: true, type, text, payload: null };
  }
  // Order flow cards are server-only: OrderService passes system:true, clients can never send them.
  if (allowSystem && isOrderMessageType(type)) {
    const text = typeof input.text === 'string' ? input.text.trim().slice(0, 300) : '';
    const payload = input.payload && typeof input.payload === 'object' ? (input.payload as MessagePayload) : null;
    if (!text || !payload) return { ok: false, error: 'Invalid order message' };
    return { ok: true, type, text, payload };
  }
  // Review cards are server-only too ('review' is not in CLIENT_TYPES).
  if (allowSystem && type === 'review') {
    const text = typeof input.text === 'string' ? input.text.trim().slice(0, 300) : '';
    const payload = input.payload && typeof input.payload === 'object' ? (input.payload as MessagePayload) : null;
    if (!text || !payload) return { ok: false, error: 'Invalid review message' };
    return { ok: true, type, text, payload };
  }
  if (!CLIENT_TYPES.includes(type)) return { ok: false, error: 'Unsupported message type' };

  if (type === 'text') {
    const text = typeof input.text === 'string' ? input.text.trim() : '';
    if (!text) return { ok: false, error: 'Message text is required' };
    if (text.length > CHAT_LIMITS.maxTextLength) return { ok: false, error: 'Message is too long' };
    return { ok: true, type, text, payload: null };
  }

  const raw: any = input.payload && typeof input.payload === 'object' ? input.payload : {};

  if (type === 'items') {
    const list = Array.isArray(raw.items) ? raw.items : [];
    if (list.length < 1 || list.length > CHAT_LIMITS.maxItems) return { ok: false, error: 'Add 1 to 20 items' };
    const items = [];
    let total = 0;
    for (const it of list) {
      const name = typeof it?.name === 'string' ? it.name.trim() : '';
      const qty = num(it?.qty);
      const price = num(it?.price);
      if (!name || name.length > CHAT_LIMITS.maxItemNameLength) return { ok: false, error: 'Invalid item name' };
      if (!(qty >= 1 && qty <= 999 && Number.isInteger(qty))) return { ok: false, error: 'Invalid quantity' };
      if (!(price >= 0 && price <= 100000)) return { ok: false, error: 'Invalid price' };
      items.push({ name, qty, price: round2(price) });
      total += qty * price;
    }
    const payload: ItemsPayload = { items, total: round2(total) };
    return { ok: true, type, text: `Items added (total ₹${payload.total})`, payload };
  }

  if (type === 'location') {
    const lat = num(raw.lat);
    const lng = num(raw.lng);
    const label = typeof raw.label === 'string' ? raw.label.trim() : '';
    if (!(lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180)) return { ok: false, error: 'Invalid coordinates' };
    if (!label || label.length > CHAT_LIMITS.maxLabelLength) return { ok: false, error: 'Invalid location label' };
    const payload: LocationPayload = { label, lat, lng };
    return { ok: true, type, text: `Drop location: ${label}`, payload };
  }

  if (type === 'upi') {
    const amount = num(raw.amount);
    const upiId = typeof raw.upiId === 'string' ? raw.upiId.trim() : '';
    const payeeName = typeof raw.payeeName === 'string' ? raw.payeeName.trim().slice(0, 80) : '';
    if (!(amount > 0 && amount <= 100000)) return { ok: false, error: 'Invalid amount' };
    if (!/^[\w.\-]{2,64}@[\w.\-]{2,64}$/.test(upiId)) return { ok: false, error: 'Invalid UPI id' };
    const payload: UpiPayload = { amount: round2(amount), upiId, payeeName };
    return { ok: true, type, text: `Payment request ₹${payload.amount}`, payload };
  }

  if (type === 'status') {
    const stage = raw.stage;
    const text = typeof raw.text === 'string' ? raw.text.trim() : '';
    if (!STAGES.includes(stage)) return { ok: false, error: 'Invalid stage' };
    if (!text || text.length > CHAT_LIMITS.maxLabelLength) return { ok: false, error: 'Invalid status text' };
    const payload: StatusPayload = { stage, text };
    return { ok: true, type, text, payload };
  }

  if (type === 'image') {
    const uri = typeof raw.uri === 'string' ? raw.uri.trim() : '';
    if (!IMAGE_DATA_URI_RE.test(uri)) {
      return { ok: false, error: 'Invalid image format (only JPEG, PNG, or WebP supported)' };
    }
    if (uri.length > CHAT_LIMITS.maxImageDataLength) {
      return { ok: false, error: 'Image is too large (max ~2 MB)' };
    }
    const caption =
      typeof raw.caption === 'string'
        ? raw.caption.trim().slice(0, CHAT_LIMITS.maxCaptionLength)
        : '';
    const w = num(raw.width);
    const h = num(raw.height);
    const payload: ImagePayload = {
      uri,
      ...(Number.isFinite(w) && w > 0 ? { width: Math.round(w) } : {}),
      ...(Number.isFinite(h) && h > 0 ? { height: Math.round(h) } : {}),
      ...(caption ? { caption } : {}),
    };
    return { ok: true, type, text: caption || 'Photo', payload };
  }

  // 'split': the payload is computed server-side from the items cards in this chat.
  return { ok: true, type, text: 'Split bill summary', payload: null };
}

export class ChatService {
  static async assertMember(pairId: string, userId: string): Promise<PairRequest | null> {
    if (typeof pairId !== 'string' || !pairId) return null;
    const pair = await PairService.getById(pairId);
    if (!pair) return null;
    return pair.requesterId === userId || pair.targetUserId === userId ? pair : null;
  }

  static partnerOf(pair: PairRequest, userId: string): string {
    return pair.requesterId === userId ? pair.targetUserId : pair.requesterId;
  }

  /** Demo neighbours (seeded fake users) never connect, so treat them as always online. */
  private static isDemoBot(pair: PairRequest, userId: string): boolean {
    return Boolean(pair.isDemo) && userId === pair.targetUserId;
  }

  // ---------- fetch ----------

  /** `viewerId` shapes the result for that user (suppressed messages hidden, receipts privacy). */
  static async list(
    pairId: string,
    opts: { limit?: number; before?: string; viewerId?: string } = {}
  ): Promise<{ messages: ChatMessage[]; hasMore: boolean }> {
    const raw = await this.listRaw(pairId, opts);
    if (!opts.viewerId) return { messages: raw.messages.filter((m: Internal) => !m.visibleTo).map(({ suppressed, ...m }: Internal) => m), hasMore: raw.hasMore };
    const receipts = await AuthService.readReceiptsOn(opts.viewerId);
    return { messages: shapeFor(raw.messages, opts.viewerId, receipts), hasMore: raw.hasMore };
  }

  private static async listRaw(
    pairId: string,
    opts: { limit?: number; before?: string } = {}
  ): Promise<{ messages: Internal[]; hasMore: boolean }> {
    const paged = opts.limit !== undefined;
    const limit = Math.min(Math.max(Number(opts.limit) || CHAT_LIMITS.pageSize, 1), CHAT_LIMITS.maxPageSize);

    if (isMongoConnected()) {
      try {
        const filter: any = { pairRequestId: pairId };
        if (opts.before && mongoose.Types.ObjectId.isValid(opts.before)) {
          const ref: any = await ChatMessageModel.findById(opts.before).select('createdAt').lean();
          if (ref) {
            filter.$or = [
              { createdAt: { $lt: ref.createdAt } },
              { createdAt: ref.createdAt, _id: { $lt: opts.before } },
            ];
          }
        }
        if (!paged) {
          const docs = await ChatMessageModel.find(filter).sort({ createdAt: 1, _id: 1 }).lean();
          return { messages: docs.map(toMessage), hasMore: false };
        }
        const docs = await ChatMessageModel.find(filter)
          .sort({ createdAt: -1, _id: -1 })
          .limit(limit + 1)
          .lean();
        const hasMore = docs.length > limit;
        return { messages: docs.slice(0, limit).reverse().map(toMessage), hasMore };
      } catch (err) {
        console.error('[ChatService] list error:', err);
      }
    }

    let all = (chatMemory as Internal[]).filter((m) => m.pairRequestId === pairId);
    if (opts.before) {
      const idx = all.findIndex((m) => m.id === opts.before);
      if (idx >= 0) all = all.slice(0, idx);
    }
    if (!paged) return { messages: all.map(normalizeMessage) as Internal[], hasMore: false };
    return { messages: all.slice(-limit).map(normalizeMessage) as Internal[], hasMore: all.length > limit };
  }

  // ---------- send ----------

  static async send(
    pairId: string,
    sender: { id: string; name: string },
    input: SendInput,
    opts: { system?: boolean; visibleTo?: string[] } = {}
  ): Promise<SendResult> {
    const pair = await this.assertMember(pairId, sender.id);
    if (!pair) return fail('Not authorized for this conversation', 403);

    const v = validate(input, Boolean(opts.system));
    if (!v.ok) return fail(v.error);

    const partnerId = this.partnerOf(pair, sender.id);
    if (await AuthService.hasBlocked(sender.id, partnerId)) return fail('You blocked this user. Unblock to send messages.', 403);
    // The partner blocked the sender: store the message, but never deliver, notify or push it.
    const suppressed = await AuthService.hasBlocked(partnerId, sender.id);

    const clientId =
      typeof input.clientId === 'string' && input.clientId.length >= 8 && input.clientId.length <= 64
        ? input.clientId
        : undefined;
    const replyTo = typeof input.replyTo === 'string' && input.replyTo.length <= 64 ? input.replyTo : null;

    // Idempotent retry: return the message we already saved.
    if (clientId) {
      const existing = await this.findByClientId(pairId, clientId, sender.id);
      if (existing) return { ok: true, message: existing, created: false };
    }

    let payload = v.payload;
    if (v.type === 'split') {
      const { messages } = await this.list(pairId, { viewerId: sender.id });
      const names: Record<string, string> = {
        [pair.requesterId]: pair.requesterName,
        [pair.targetUserId]: pair.targetUserName || 'Partner',
      };
      const cartData = await PairService.getCartData(pairId);
      payload =
        cartData && cartData.carts.length > 0
          ? calculateSplitFromCart(cartData.carts, [pair.requesterId, pair.targetUserId], names)
          : calculateSplit(messages, [pair.requesterId, pair.targetUserId], names);
    }

    if (!opts.system && (pair as any).cancelledAt) return fail('This pool was cancelled', 409);
    if (v.type === 'status' && (v.payload as StatusPayload | null)?.stage === 'delivered') {
      const cd = await PairService.getCartData(pairId);
      const { messages: hist } = await this.list(pairId, { viewerId: sender.id });
      const st = derivePoolStage(hist.filter((m) => !m.deletedAt));
      if (!(cd?.locked || st === 'ordered' || st === 'delivered')) return fail('Place the order first', 409);
    }

    const deliverNow = !suppressed && (SocketService.isOnline(partnerId) || this.isDemoBot(pair, partnerId));
    const now = new Date();
    const data: any = {
      pairRequestId: pairId,
      senderId: sender.id,
      senderName: sender.name || 'Neighbor',
      text: v.text,
      type: v.type,
      payload,
      replyTo,
      status: (deliverNow ? 'delivered' : 'sent') as MessageStatus,
      deliveredAt: deliverNow ? now : null,
      readAt: null,
      deletedAt: null,
      suppressed,
      ...(opts.visibleTo?.length ? { visibleTo: opts.visibleTo } : {}),
      createdAt: now,
      ...(clientId ? { clientId } : {}),
    };

    let message: Internal | null = null;
    if (isMongoConnected()) {
      try {
        const doc = await ChatMessageModel.create(data);
        message = toMessage(doc);
      } catch (err: any) {
        if (err?.code === 11000 && clientId) {
          const existing = await this.findByClientId(pairId, clientId, sender.id);
          if (existing) return { ok: true, message: existing, created: false };
        }
        console.error('[ChatService] Mongo save error:', err);
        return fail('Could not save message', 500);
      }
    } else {
      message = normalizeMessage({ ...data, id: crypto.randomUUID() }) as Internal;
      chatMemory.push(message);
    }

    const { suppressed: _s, ...publicMessage } = message;
    if (!suppressed && opts.visibleTo?.length) {
      // Recipient-only card: only the listed users' sockets get it (never the sender, never the pair room).
      for (const uid of opts.visibleTo) SocketService.emitPrivateMessage(uid, publicMessage);
    } else if (!suppressed) {
      SocketService.notifyNewMessage(publicMessage, pair, partnerId);
      // Push only when the partner has no live socket, has not muted this chat and is a real user.
      if (
        !opts.system &&
        !SocketService.isOnline(partnerId) &&
        !(await PairService.isMutedBy(pairId, partnerId)) &&
        !(await PairService.isDeletedBy(pairId, partnerId))
      ) {
        void PushService.notifyMessage(partnerId, sender.name, publicMessage, pairId);
      }
    }

    // Posting "Order placed" locks the shared cart for both users.
    if (v.type === 'status' && (v.payload as StatusPayload | null)?.stage === 'ordered') {
      await PairService.lockCart(pairId);
      void CartService.broadcast(pairId);
    }
    if (v.type === 'status' && (v.payload as StatusPayload | null)?.stage === 'delivered') {
      await PairService.lockCart(pairId);
      await PairService.markDelivered(pairId);
      void CartService.broadcast(pairId);
    }

    // A demo neighbour answering means they "saw" everything so far.
    if (this.isDemoBot(pair, sender.id)) {
      void this.markRead(pairId, pair.requesterId, message.id, { silentIfNone: true });
    } else if (pair.isDemo && sender.id === pair.requesterId) {
      this.scheduleDemoReply(pair, message);
    }

    return { ok: true, message: publicMessage, created: true };
  }

  private static async findByClientId(
    pairId: string,
    clientId: string,
    senderId: string
  ): Promise<ChatMessage | null> {
    if (isMongoConnected()) {
      const doc = await ChatMessageModel.findOne({ pairRequestId: pairId, clientId, senderId }).lean();
      if (!doc) return null;
      const { suppressed, ...m } = toMessage(doc);
      return m;
    }
    const found = chatMemory.find((m) => m.pairRequestId === pairId && m.clientId === clientId && m.senderId === senderId);
    if (!found) return null;
    const { suppressed, ...m } = found;
    return m;
  }

  // ---------- receipts ----------

  /** Mark every 'sent' message addressed to this user as delivered (called when they connect). */
  static async markDeliveredForUser(userId: string): Promise<void> {
    const pairs = await PairService.listPairsLite(userId);
    const ids = pairs.map((p) => p.id);
    if (!ids.length) return;
    const now = new Date();
    const blocked = await AuthService.getBlocked(userId);

    let touched: Array<{ id: string; pairId: string; senderId: string }> = [];
    if (isMongoConnected()) {
      const docs: any[] = await ChatMessageModel.find({
        pairRequestId: { $in: ids },
        senderId: { $nin: [userId, ...blocked] },
        status: 'sent',
        suppressed: { $ne: true },
      })
        .select('_id pairRequestId senderId')
        .lean();
      if (docs.length) {
        await ChatMessageModel.updateMany(
          { _id: { $in: docs.map((d) => d._id) }, status: 'sent' },
          { $set: { status: 'delivered', deliveredAt: now } }
        );
      }
      touched = docs.map((d) => ({ id: d._id.toString(), pairId: String(d.pairRequestId), senderId: d.senderId }));
    } else {
      for (const m of chatMemory) {
        if (ids.includes(m.pairRequestId) && m.senderId !== userId && !blocked.includes(m.senderId) && !m.suppressed && m.status === 'sent') {
          m.status = 'delivered';
          m.deliveredAt = now;
          touched.push({ id: m.id, pairId: m.pairRequestId, senderId: m.senderId });
        }
      }
    }
    await this.emitGrouped(touched, 'delivered', now);
  }

  /** Mark partner messages up to (and including) upToMessageId as read by `userId`. */
  static async markRead(
    pairId: string,
    userId: string,
    upToMessageId: string,
    opts: { silentIfNone?: boolean } = {}
  ): Promise<boolean> {
    const pair = await this.assertMember(pairId, userId);
    if (!pair) return false;
    // Always keep the unread badge in sync.
    await PairService.markChatRead(pairId, userId).catch(() => {});
    // Reader turned receipts off, or blocked the partner: nothing visible changes for the partner.
    if (!(await AuthService.readReceiptsOn(userId))) return true;
    if (await AuthService.hasBlocked(userId, this.partnerOf(pair, userId))) return true;
    const now = new Date();
    let touched: Array<{ id: string; pairId: string; senderId: string }> = [];

    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(upToMessageId)) {
      const ref: any = await ChatMessageModel.findOne({ _id: upToMessageId, pairRequestId: pairId })
        .select('createdAt')
        .lean();
      if (!ref) return false;
      const docs: any[] = await ChatMessageModel.find({
        pairRequestId: pairId,
        senderId: { $ne: userId },
        status: { $in: ['sent', 'delivered'] },
        suppressed: { $ne: true },
        createdAt: { $lte: ref.createdAt },
      })
        .select('_id senderId')
        .lean();
      if (docs.length) {
        await ChatMessageModel.updateMany(
          { _id: { $in: docs.map((d) => d._id) } },
          { $set: { status: 'read', readAt: now } }
        );
        // deliveredAt stays null for messages read without a separate delivery step
        await ChatMessageModel.updateMany(
          { _id: { $in: docs.map((d) => d._id) }, deliveredAt: null },
          { $set: { deliveredAt: now } }
        );
      }
      touched = docs.map((d) => ({ id: d._id.toString(), pairId, senderId: d.senderId }));
    } else {
      const refIdx = chatMemory.findIndex((m) => m.id === upToMessageId && m.pairRequestId === pairId);
      if (refIdx < 0) return false;
      chatMemory.forEach((m, i) => {
        if (
          i <= refIdx &&
          m.pairRequestId === pairId &&
          m.senderId !== userId &&
          !m.suppressed &&
          (m.status === 'sent' || m.status === 'delivered')
        ) {
          m.status = 'read';
          m.readAt = now;
          m.deliveredAt = m.deliveredAt || now;
          touched.push({ id: m.id, pairId, senderId: m.senderId });
        }
      });
    }

    if (touched.length || !opts.silentIfNone) await this.emitGrouped(touched, 'read', now);
    return true;
  }

  private static async emitGrouped(
    touched: Array<{ id: string; pairId: string; senderId: string }>,
    status: MessageStatus,
    at: Date
  ) {
    const groups = new Map<string, { pairId: string; senderId: string; ids: string[] }>();
    for (const t of touched) {
      const key = `${t.pairId}:${t.senderId}`;
      const g = groups.get(key) || { pairId: t.pairId, senderId: t.senderId, ids: [] };
      g.ids.push(t.id);
      groups.set(key, g);
    }
    for (const g of groups.values()) {
      // Blue ticks only when both sides have receipts on: a sender with receipts off keeps seeing 'delivered'.
      if (status === 'read' && !(await AuthService.readReceiptsOn(g.senderId))) continue;
      SocketService.emitStatus(g.senderId, { pairId: g.pairId, messageIds: g.ids, status, at });
    }
  }

  // ---------- delete ----------

  static async deleteMessage(
    pairId: string,
    userId: string,
    messageId: string
  ): Promise<{ ok: true; deletedAt: Date; pair: PairRequest } | { ok: false; error: string }> {
    const pair = await this.assertMember(pairId, userId);
    if (!pair) return { ok: false, error: 'Not authorized for this conversation' };
    const now = new Date();

    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(messageId)) {
      const res = await ChatMessageModel.updateOne(
        { _id: messageId, pairRequestId: pairId, senderId: userId },
        { $set: { deletedAt: now, text: '', payload: null } }
      );
      if (!res.matchedCount) return { ok: false, error: 'Only the sender can delete a message' };
    } else {
      const m = chatMemory.find((x) => x.id === messageId && x.pairRequestId === pairId);
      if (!m || m.senderId !== userId) return { ok: false, error: 'Only the sender can delete a message' };
      m.deletedAt = now;
      m.text = '';
      m.payload = null;
    }
    SocketService.emitDeleted(pair, { pairId, messageId, deletedAt: now });
    return { ok: true, deletedAt: now, pair };
  }

  // ---------- leave pool ----------

  /** Leave the pool: cancels the pair, locks the cart, tells the partner by socket and push. */
  static async leavePool(
    pairId: string,
    user: { id: string; name: string }
  ): Promise<{ ok: true } | { ok: false; error: string; code: number }> {
    const pair: any = await this.assertMember(pairId, user.id);
    if (!pair) return { ok: false, error: 'Not authorized for this conversation', code: 403 };
    if (pair.cancelledAt) return { ok: false, error: 'This pool was already cancelled', code: 409 };
    if (pair.deliveredAt || pair.status === 'completed') return { ok: false, error: 'This pool is already complete', code: 409 };
    if (!(await PairService.cancelPair(pairId, user.id))) return { ok: false, error: 'Could not leave the pool', code: 500 };

    const res = await this.send(pairId, user, { type: 'system', text: 'left the pool', clientId: crypto.randomUUID() }, { system: true });
    void CartService.broadcast(pairId);

    const partnerId = this.partnerOf(pair, user.id);
    if (res.ok && !(await AuthService.hasBlocked(partnerId, user.id))) {
      if (!SocketService.isOnline(partnerId) && !(await PairService.isMutedBy(pairId, partnerId))) {
        void PushService.notifyMessage(partnerId, user.name, res.message, pairId);
      }
    }
    return { ok: true };
  }

  // ---------- update (UPI payment status) ----------

  /**
   * Move a UPI card through pending -> paid (by the payer) -> received (by the payee).
   * Only the status transition is taken from the client; amount, upi id and timestamps are server-set.
   */
  static async updateMessage(
    pairId: string,
    userId: string,
    messageId: string,
    rawPayload: unknown
  ): Promise<{ ok: true; message: ChatMessage; pair: PairRequest } | { ok: false; error: string; code: number }> {
    const pair = await this.assertMember(pairId, userId);
    if (!pair) return { ok: false, error: 'Not authorized for this conversation', code: 403 };
    const partnerId = this.partnerOf(pair, userId);
    if ((await AuthService.hasBlocked(userId, partnerId)) || (await AuthService.hasBlocked(partnerId, userId))) {
      return { ok: false, error: 'Not available while blocked', code: 403 };
    }
    const next = (rawPayload as any)?.status;
    if (next !== 'paid' && next !== 'received') return { ok: false, error: 'Invalid status', code: 400 };
    if (typeof messageId !== 'string' || !messageId) return { ok: false, error: 'Message not found', code: 404 };

    let found: Internal | null = null;
    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(messageId)) {
      const doc = await ChatMessageModel.findOne({ _id: messageId, pairRequestId: pairId }).lean();
      if (doc) found = toMessage(doc);
    } else {
      found = (chatMemory as Internal[]).find((m) => m.id === messageId && m.pairRequestId === pairId) || null;
    }
    if (!found || found.type !== 'upi' || found.deletedAt || !found.payload) {
      return { ok: false, error: 'Payment card not found', code: 404 };
    }

    const cur = ((found.payload as UpiPayload).status || 'pending') as 'pending' | 'paid' | 'received';
    const isPayee = found.senderId === userId;
    const allowed = (cur === 'pending' && next === 'paid' && !isPayee) || (cur === 'paid' && next === 'received' && isPayee);
    if (!allowed) return { ok: false, error: 'Invalid payment transition', code: 409 };

    const now = new Date();
    const updated: UpiPayload = {
      ...(found.payload as UpiPayload),
      status: next,
      ...(next === 'paid' ? { paidAt: now } : { receivedAt: now }),
    };

    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(messageId)) {
      const res = await ChatMessageModel.updateOne(
        { _id: messageId, pairRequestId: pairId, 'payload.status': cur === 'pending' ? { $in: [null, 'pending'] } : cur },
        { $set: { payload: updated } }
      );
      if (!res.matchedCount) return { ok: false, error: 'Invalid payment transition', code: 409 };
    } else {
      const m = (chatMemory as Internal[]).find((x) => x.id === messageId)!;
      m.payload = updated;
    }
    SocketService.emitMessageUpdate(pair, { pairId, messageId, payload: updated });
    return { ok: true, message: { ...found, payload: updated }, pair };
  }

  // ---------- summary ----------

  static async summary(pairId: string, viewerId: string): Promise<PairSummary | null> {
    const pair = await this.assertMember(pairId, viewerId);
    if (!pair) return null;
    const { messages } = await this.list(pairId, { viewerId });
    const live = messages.filter((m) => !m.deletedAt);
    const ids: [string, string] = [pair.requesterId, pair.targetUserId];
    const names: Record<string, string> = {
      [pair.requesterId]: pair.requesterName,
      [pair.targetUserId]: pair.targetUserName || 'Partner',
    };
    const cartData = await PairService.getCartData(pairId);
    const fromCart = Boolean(cartData && cartData.carts.length > 0);

    let perUser: Array<{ userId: string; itemsTotal: number }>;
    let cartTotal: number;
    let itemCount: number;
    let split;
    let stage = derivePoolStage(live);
    if (fromCart && cartData) {
      const calc = calculateCart(cartData.carts, ids, PLATFORMS[pair.platform]?.defaultFreeThreshold ?? 0);
      perUser = calc.perUser.map((u) => ({ userId: u.userId, itemsTotal: u.subtotal }));
      cartTotal = calc.total;
      itemCount = calc.itemCount;
      split = calculateSplitFromCart(cartData.carts, ids, names);
      if (itemCount > 0 && stage === 'paired') stage = 'items';
    } else {
      perUser = ids.map((userId) => ({
        userId,
        itemsTotal: round2(
          live
            .filter((m) => m.type === 'items' && m.senderId === userId)
            .reduce((a, m) => a + ((m.payload as ItemsPayload | null)?.total || 0), 0)
        ),
      }));
      cartTotal = round2(perUser.reduce((a, u) => a + u.itemsTotal, 0));
      itemCount = live
        .filter((m) => m.type === 'items')
        .reduce((a, m) => a + ((m.payload as ItemsPayload | null)?.items || []).reduce((n, i) => n + i.qty, 0), 0);
      split = calculateSplit(live, ids, names);
    }
    if (cartData?.locked && (stage === 'paired' || stage === 'items')) stage = 'ordered';
    const rawPair: any = await PairService.getById(pairId);
    if (rawPair?.deliveredAt) stage = 'delivered';
    const cartState = await CartService.state(pair);
    const mySavings = calculateSavings(cartState).find((s) => s.userId === viewerId) || null;
    const cancelledByName = rawPair?.cancelledBy
      ? rawPair.cancelledBy === pair.requesterId ? pair.requesterName : pair.targetUserName || 'Partner'
      : null;
    return {
      cartTotal,
      itemCount,
      stage,
      perUser,
      split,
      fromCart,
      expiresAt: rawPair?.expiresAt || null,
      deliveredAt: rawPair?.deliveredAt || null,
      cancelledAt: rawPair?.cancelledAt || null,
      cancelledByName,
      ratedByMe: await RatingService.hasRated(pairId, viewerId),
      mySavings,
      muted: await PairService.isMutedBy(pairId, viewerId),
      blockedByMe: await AuthService.hasBlocked(viewerId, this.partnerOf(pair, viewerId)),
    };
  }

  // ---------- demo neighbour ----------

  private static scheduleDemoReply(pair: PairRequest, userMsg: ChatMessage) {
    const peerId = pair.targetUserId;
    const peerName = pair.targetUserName || 'Partner';
    setTimeout(async () => {
      try {
        const lower = (userMsg.text || '').toLowerCase();
        let reply = `Got it! Adding that to our ${pair.platform.toUpperCase()} cart now. Let me know if you need anything else! 🙌`;
        if (userMsg.type === 'location' || /flat|tower|door|drop/.test(lower)) {
          reply = 'Noted! I will ask the delivery rider to deliver to your door/flat as well once it arrives. 📍';
        } else if (userMsg.type === 'upi' || userMsg.type === 'split' || /upi|pay|₹|split/.test(lower)) {
          reply = "Received payment details! I'll complete checkout right away. Saved on delivery fee! 🎉";
        } else if (userMsg.type === 'items' || /milk|bread|eggs|chips/.test(lower)) {
          reply = 'Added to cart! That brings our total right to the free delivery threshold. Placed order! 🚀';
        }
        await ChatService.send(pair.id, { id: peerId, name: peerName }, { type: 'text', text: reply });
      } catch (e) {
        console.warn('Error in simulated reply:', e);
      }
    }, 2000);
  }
}
