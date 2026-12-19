import mongoose from 'mongoose';
import {
  MessagePayload,
  NO_GUARANTEE_NOTICE,
  ORDER_DEFAULTS,
  ORDER_FUNDS_HELD,
  ORDER_LIMITS,
  Order,
  OrderEvent,
  OrderItem,
  OrderMessageType,
  OrderMode,
  OrderStatus,
  OrderView,
  PairRequest,
  buildOrderQuote,
  defaultOrderHostId,
} from '@bulkup/shared';
import { isMongoConnected } from '../config/db';
import { OrderModel } from '../models/Order';
import { ChatMessageModel } from '../models/ChatMessage';
import { AuthService } from './authService';
import { ChatService, chatMemory } from './chatService';
import { PairService } from './pairService';
import { PushService } from './pushService';
import { SocketService } from './socketService';
import { getPaymentProvider } from './payments/MockPaymentProvider';

/**
 * Company-guaranteed order flow. This file owns every transition; routes only translate HTTP.
 *
 * Rules every action follows:
 *  - the caller must be one of the two people in the pair, and the right one for the action;
 *  - repeating an action that already happened returns ok with changed:false (idempotent);
 *  - an action the current status does not allow is rejected with 409 and changes nothing;
 *  - transitions run one at a time per order (in-process lock + version check on Mongo).
 */

export type ActResult =
  | { ok: true; changed: boolean; order: Order; extra?: Record<string, unknown> }
  | { ok: false; error: string; code: number };

type Out = { ok: true; changed: boolean; extra?: Record<string, unknown> } | { ok: false; error: string; code: number };
type Actor = { id: string; name: string } | 'system';
type Kind = 'host' | 'mode' | 'items' | 'quote' | 'payment' | 'status';

const TYPE_OF: Record<Kind, OrderMessageType> = {
  host: 'order_host',
  mode: 'order_mode',
  items: 'order_items',
  quote: 'order_quote',
  payment: 'order_payment',
  status: 'order_status',
};

const fail = (error: string, code = 400): Out => ({ ok: false, error, code });
const same = (extra?: Record<string, unknown>): Out => ({ ok: true, changed: false, extra });
const done = (extra?: Record<string, unknown>): Out => ({ ok: true, changed: true, extra });
const inr = (n: number) => `₹${Number((Math.round(n * 100) / 100).toFixed(2))}`;
const modeName = (m: OrderMode) => (m === 'WITH_APP' ? 'With app' : 'Without app');

const ACCEPTED_OR_LATER: OrderStatus[] = ['ACCEPTED', 'PAID', 'ORDER_PLACED', 'HOST_RECEIVED', 'GUEST_RECEIVED', 'RELEASED'];
const PLACED_OR_LATER: OrderStatus[] = ['ORDER_PLACED', 'HOST_RECEIVED', 'GUEST_RECEIVED', 'RELEASED'];
const PAID_OR_LATER: OrderStatus[] = ['PAID', ...PLACED_OR_LATER];
const BEFORE_PAYMENT: OrderStatus[] = ['HOST_PENDING', 'MODE_PENDING', 'ITEMS_REQUESTED', 'QUOTED', 'ACCEPTED'];

function cfg(name: string, fallback: number): number {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
}
export const orderConfig = () => ({
  orderPlaceDeadlineMin: cfg('ORDER_PLACE_DEADLINE_MIN', ORDER_DEFAULTS.orderPlaceDeadlineMin),
  autoReleaseHours: cfg('AUTO_RELEASE_HOURS', ORDER_DEFAULTS.autoReleaseHours),
  sweepSeconds: cfg('ORDER_SWEEP_SEC', 60),
});
export const devSimulateEnabled = () => process.env.NODE_ENV !== 'production';

// ---------- storage (Mongo, or memory when Mongo is not connected) ----------

/** In-memory store, used only when MongoDB is not connected. Keyed by pair id. */
export const orderMemory = new Map<string, Order>();

function fromDoc(doc: any): Order {
  const { _id, __v, ...rest } = doc.toObject ? doc.toObject() : doc;
  const choices: Record<string, OrderMode> = {};
  for (const c of Array.isArray(rest.modeChoices) ? rest.modeChoices : []) if (c?.userId && c?.mode) choices[c.userId] = c.mode;
  return {
    ...rest,
    id: String(_id),
    pairRequestId: String(rest.pairRequestId),
    modeChoices: choices,
    items: rest.items || [],
    deadlines: rest.deadlines || {},
    chatRefs: rest.chatRefs || {},
    log: rest.log || [],
    version: rest.version || 0,
  } as Order;
}

function toDocFields(o: Order): Record<string, unknown> {
  const { id, createdAt, updatedAt, ...rest } = o;
  return { ...rest, modeChoices: Object.entries(o.modeChoices).map(([userId, mode]) => ({ userId, mode })) };
}

async function loadOrder(pairId: string): Promise<Order | null> {
  if (isMongoConnected()) {
    const doc = await OrderModel.findOne({ pairRequestId: pairId }).lean();
    return doc ? fromDoc(doc) : null;
  }
  const m = orderMemory.get(pairId);
  return m ? structuredClone(m) : null;
}

/** Returns false on a version conflict (someone else changed the order), so the caller can retry. */
async function saveOrder(o: Order, isNew: boolean): Promise<boolean> {
  const next = { ...o, version: o.version + 1, updatedAt: new Date() };
  if (isMongoConnected()) {
    if (isNew) {
      try {
        await OrderModel.create({ _id: new mongoose.Types.ObjectId(o.id), ...toDocFields(next) });
        return true;
      } catch (err: any) {
        if (err?.code === 11000) return false;
        throw err;
      }
    }
    const res = await OrderModel.updateOne({ _id: o.id, version: o.version }, { $set: toDocFields(next) });
    return res.matchedCount === 1;
  }
  orderMemory.set(o.pairRequestId, structuredClone(next));
  return true;
}

// ---------- per-order lock ----------

const locks = new Map<string, Promise<unknown>>();
function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(key) || Promise.resolve();
  const run = prev.catch(() => {}).then(fn);
  locks.set(key, run);
  void run.finally(() => {
    if (locks.get(key) === run) locks.delete(key);
  }).catch(() => {});
  return run;
}

// ---------- chat card helpers ----------

async function patchCardPayload(pair: PairRequest, messageId: string, patch: Record<string, unknown>): Promise<void> {
  let payload: MessagePayload | null = null;
  if (isMongoConnected() && mongoose.Types.ObjectId.isValid(messageId)) {
    const set: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(patch)) set[`payload.${k}`] = v;
    const doc: any = await ChatMessageModel.findOneAndUpdate({ _id: messageId, pairRequestId: pair.id }, { $set: set }, { new: true }).lean();
    payload = doc?.payload ?? null;
  } else {
    const m = chatMemory.find((x) => x.id === messageId && x.pairRequestId === pair.id);
    if (m) {
      m.payload = { ...((m.payload as object) || {}), ...patch } as MessagePayload;
      payload = m.payload;
    }
  }
  if (payload) SocketService.emitMessageUpdate(pair, { pairId: pair.id, messageId, payload });
}

function sanitizeItems(raw: unknown): { ok: true; items: OrderItem[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: 'items must be a list' };
  if (raw.length < 1 || raw.length > ORDER_LIMITS.maxItems) return { ok: false, error: `Add 1 to ${ORDER_LIMITS.maxItems} items` };
  const items: OrderItem[] = [];
  for (const it of raw as any[]) {
    const name = typeof it?.name === 'string' ? it.name.trim() : '';
    const qty = it?.qty;
    const note = typeof it?.note === 'string' ? it.note.trim() : '';
    if (!name || name.length > ORDER_LIMITS.maxItemName) return { ok: false, error: 'Invalid item name' };
    if (!(typeof qty === 'number' && Number.isInteger(qty) && qty >= 1 && qty <= ORDER_LIMITS.maxQty)) return { ok: false, error: 'Invalid quantity' };
    if (note.length > ORDER_LIMITS.maxNote) return { ok: false, error: 'Note is too long' };
    items.push({ name, qty, ...(note ? { note } : {}) });
  }
  return { ok: true, items };
}

// ---------- the service ----------

interface Ctx {
  pair: PairRequest;
  o: Order;
  now: Date;
  actor: Actor;
  isNew: boolean;
  actorId: string;
  nameOf(userId: string): string;
  otherOf(userId: string): string;
  setStatus(to: OrderStatus, type: string, note?: string): void;
  log(type: string, note?: string): void;
  /** Run once the new state is saved (pushes): never twice on a retried transition. */
  after(fn: () => Promise<void>): void;
  post(kind: Kind, senderId: string, text: string, payload: Record<string, unknown>, notifyId?: string | null): Promise<void>;
  patch(kind: Kind, patch: Record<string, unknown>): Promise<void>;
}

export class OrderService {
  // ---------- reads ----------

  static async getView(pairId: string, userId: string): Promise<{ ok: true; view: OrderView } | { ok: false; error: string; code: number }> {
    const pair = await ChatService.assertMember(pairId, userId);
    if (!pair) return { ok: false, error: 'Not authorized for this conversation', code: 403 };
    const order = await loadOrder(pairId);
    return { ok: true, view: await this.toView(order, userId, pair) };
  }

  static async toView(order: Order | null, userId: string, pair?: PairRequest | null): Promise<OrderView> {
    return {
      order: order ? this.shapeFor(order, userId) : null,
      devSimulate: devSimulateEnabled(),
      hostItemsTotalSuggestion: order?.hostUserId && pair ? await this.cartSubtotal(pair.id, order.hostUserId) : 0,
    };
  }

  /** While the mode vote is open each person only sees their own choice. */
  static shapeFor(order: Order, userId: string): Order {
    if (order.status !== 'MODE_PENDING') return order;
    const own = order.modeChoices[userId];
    return { ...order, modeChoices: own ? { [userId]: own } : {} };
  }

  private static async cartSubtotal(pairId: string, userId: string): Promise<number> {
    try {
      const data = await PairService.getCartData(pairId);
      const cart = data?.carts.find((c) => c.userId === userId);
      const sum = (cart?.items || []).reduce((a, i) => a + (Number(i.qty) || 0) * (Number(i.price) || 0), 0);
      return Math.round(sum * 100) / 100;
    } catch {
      return 0;
    }
  }

  // ---------- after-order prompts (state only; the rules live in orderPromptService) ----------

  static async getOrder(pairId: string): Promise<Order | null> {
    return loadOrder(pairId);
  }

  /** Every order this user is part of (newest first). */
  static async listFor(userId: string): Promise<Order[]> {
    let rows: Order[];
    if (isMongoConnected()) {
      rows = (await OrderModel.find({ participants: userId }).lean()).map(fromDoc);
    } else {
      rows = [...orderMemory.values()].filter((o) => o.participants.includes(userId)).map((o) => structuredClone(o));
    }
    const at = (o: Order) => new Date((o.payment?.releasedAt as any) || o.updatedAt || 0).getTime();
    return rows.sort((a, b) => at(b) - at(a));
  }

  /**
   * Remember that this user answered or skipped a popup, so closing the app does not ask again.
   * First answer wins: a later call never changes done/skipped. Only a finished (RELEASED) order has popups.
   */
  static async setPrompt(
    pairId: string,
    user: { id: string; name: string },
    patch: { rating?: 'done' | 'skipped'; app?: 'done' | 'skipped' }
  ): Promise<ActResult> {
    return this.act(pairId, user, { allowClosedPool: true }, async (c) => {
      const o = c.o;
      if (o.status !== 'RELEASED') return fail('This order is not complete yet', 409);
      const list = (o.prompts = o.prompts || []);
      let e = list.find((x) => x.userId === user.id);
      if (!e) {
        e = { userId: user.id };
        list.push(e);
      }
      let changedAny = false;
      if (patch.rating && !e.rating) {
        e.rating = patch.rating;
        changedAny = true;
      }
      if (patch.app && !e.app) {
        e.app = patch.app;
        e.appAt = c.now;
        changedAny = true;
      }
      if (!changedAny) return same();
      c.log('prompt', JSON.stringify(patch));
      return done();
    });
  }

  // ---------- engine ----------

  private static async act(
    pairId: string,
    actor: Actor,
    opts: { create?: 'default' | 'blank'; allowClosedPool?: boolean },
    fn: (c: Ctx) => Promise<Out>
  ): Promise<ActResult> {
    if (typeof pairId !== 'string' || !pairId) return { ok: false, error: 'Order not found', code: 404 };
    return withLock(pairId, async () => {
      for (let attempt = 0; attempt < 4; attempt++) {
        const pair = await PairService.getById(pairId);
        if (!pair) return { ok: false, error: 'Conversation not found', code: 404 } as ActResult;
        if (actor !== 'system') {
          if (pair.requesterId !== actor.id && pair.targetUserId !== actor.id) {
            return { ok: false, error: 'Not authorized for this conversation', code: 403 } as ActResult;
          }
          const other = actor.id === pair.requesterId ? pair.targetUserId : pair.requesterId;
          if ((await AuthService.hasBlocked(actor.id, other)) || (await AuthService.hasBlocked(other, actor.id))) {
            return { ok: false, error: 'Not available while blocked', code: 403 } as ActResult;
          }
          if ((pair as any).cancelledAt && !opts.allowClosedPool) return { ok: false, error: 'This pool was cancelled', code: 409 } as ActResult;
        }

        let o = await loadOrder(pairId);
        const isNew = !o;
        if (!o) {
          if (!opts.create) return { ok: false, error: 'No order yet. Choose a host first.', code: 404 } as ActResult;
          if (pair.status !== 'accepted' && pair.status !== 'completed') {
            return { ok: false, error: 'Orders open once you are matched', code: 409 } as ActResult;
          }
          const now0 = new Date();
          o = {
            id: new mongoose.Types.ObjectId().toString(),
            pairRequestId: pairId,
            participants: [pair.requesterId, pair.targetUserId],
            hostUserId: null,
            guestUserId: null,
            hostProposal: null,
            mode: null,
            modeChoices: {},
            modeNote: null,
            status: 'HOST_PENDING',
            items: [],
            itemsRound: 0,
            rejectReason: null,
            quote: null,
            payment: null,
            deadlines: {},
            chatRefs: {},
            log: [],
            version: 0,
            createdAt: now0,
            updatedAt: now0,
          };
        }

        const working: Order = structuredClone(o);
        const afterSave: Array<() => Promise<void>> = [];
        const postCount: Record<string, number> = {};
        const now = new Date();
        const actorId = actor === 'system' ? 'system' : actor.id;
        const names: Record<string, string> = {
          [pair.requesterId]: pair.requesterName || 'Neighbor',
          [pair.targetUserId]: pair.targetUserName || 'Partner',
        };
        const ctx: Ctx = {
          pair,
          o: working,
          now,
          actor,
          isNew,
          actorId,
          nameOf: (id) => names[id] || 'Neighbor',
          otherOf: (id) => (id === pair.requesterId ? pair.targetUserId : pair.requesterId),
          setStatus(to, type, note) {
            const from = working.status;
            working.status = to;
            ctx.log(type, note);
            const last = working.log[working.log.length - 1];
            last.from = from;
            last.to = to;
          },
          log(type, note) {
            const ev: OrderEvent = { at: now, by: actorId, type, ...(note ? { note } : {}) };
            working.log.push(ev);
            if (working.log.length > 100) working.log.splice(0, working.log.length - 100);
          },
          after(fn) {
            afterSave.push(fn);
          },
          async post(kind, senderId, text, payload, notifyId) {
            const res = await ChatService.send(
              pair.id,
              { id: senderId, name: ctx.nameOf(senderId) },
              {
                type: TYPE_OF[kind],
                text,
                payload: { orderId: working.id, ...payload },
                // Deterministic, so a retried transition cannot post a card twice, but numbered, so two cards of the
                // same kind in one transition (e.g. "host received" then "payment credited") are not mistaken for a retry.
                clientId: `ord-${working.id}-${working.version + 1}-${kind}-${(postCount[kind] = (postCount[kind] || 0) + 1)}`,
              },
              { system: true }
            );
            if (!res.ok) {
              console.warn(`[Order] could not post ${kind} card:`, res.error);
              return;
            }
            working.chatRefs[kind] = res.message.id;
            // message:new goes to the sender's partner only. The sender (who may be the person this card is for, e.g. the
            // host on "Payment credited") needs it too, without waiting for a reload.
            if (res.created) SocketService.emitMessageToUser(senderId, res.message);
            if (res.created && notifyId && !SocketService.isOnline(notifyId) && !(await PairService.isMutedBy(pair.id, notifyId))) {
              void PushService.notifyMessage(notifyId, ctx.nameOf(senderId), res.message, pair.id);
            }
          },
          async patch(kind, patch) {
            const id = working.chatRefs[kind];
            if (id) await patchCardPayload(pair, id, patch);
          },
        };

        const out = await fn(ctx);
        if (!out.ok) return out as ActResult;
        if (!out.changed) return { ok: true, changed: false, order: working, extra: out.extra };
        if (await saveOrder(working, isNew)) {
          for (const fn of afterSave) void fn().catch((e) => console.warn('[Order] after-save step failed:', e?.message || e));
          return { ok: true, changed: true, order: { ...working, version: working.version + 1 }, extra: out.extra };
        }
        // version conflict: another instance changed the order, retry from fresh state
      }
      return { ok: false, error: 'Order is busy, try again', code: 409 } as ActResult;
    });
  }

  private static ensureHost(c: Ctx): Out | null {
    return c.o.hostUserId && c.o.guestUserId ? null : fail('Choose the host first', 409);
  }
  private static isHost = (c: Ctx) => c.actorId === c.o.hostUserId;
  private static isGuest = (c: Ctx) => c.actorId === c.o.guestUserId;

  // ---------- step 1: host ----------

  /** Create the order with the default host proposal (the person who created the request). Idempotent. */
  static async start(pairId: string, user: { id: string; name: string }): Promise<ActResult> {
    return this.act(pairId, user, { create: 'default' }, async (c) => {
      if (!c.isNew) return same();
      const hostId = defaultOrderHostId(c.pair);
      c.o.hostProposal = { hostUserId: hostId, proposedBy: null };
      c.log('created', `default host ${hostId}`);
      await c.post(
        'host',
        user.id,
        `🧾 Order with guarantee: ${c.nameOf(hostId)} created the request, so they host by default. Accept or choose another host.`,
        { hostUserId: hostId, proposedBy: null, state: 'proposed' },
        c.otherOf(user.id)
      );
      return done();
    });
  }

  static async proposeHost(pairId: string, user: { id: string; name: string }, hostUserId: unknown): Promise<ActResult> {
    return this.act(pairId, user, { create: 'blank' }, async (c) => {
      if (typeof hostUserId !== 'string' || !c.o.participants.includes(hostUserId)) return fail('Host must be one of you two');
      const o = c.o;
      if (o.status !== 'HOST_PENDING') {
        // already agreed on exactly this host: nothing to do
        return o.hostUserId === hostUserId && o.hostProposal?.proposedBy === user.id ? same() : fail('The host is already locked', 409);
      }
      const prev = o.hostProposal;
      if (prev && prev.proposedBy === user.id && prev.hostUserId === hostUserId) return same();
      // The partner already proposed this exact host: proposing it back is agreeing.
      if (prev && prev.proposedBy && prev.proposedBy !== user.id && prev.hostUserId === hostUserId) {
        return OrderService.lockHost(c, hostUserId);
      }
      await c.patch('host', { state: 'superseded' });
      o.hostProposal = { hostUserId, proposedBy: user.id };
      c.log('host_proposed', hostUserId);
      const text =
        hostUserId === user.id
          ? `🧾 ${user.name || 'Neighbor'} offers to host this order. Accept?`
          : `🧾 ${user.name || 'Neighbor'} suggests ${c.nameOf(hostUserId)} hosts this order. Accept?`;
      await c.post('host', user.id, text, { hostUserId, proposedBy: user.id, state: 'proposed' }, c.otherOf(user.id));
      return done();
    });
  }

  static async acceptHost(pairId: string, user: { id: string; name: string }): Promise<ActResult> {
    return this.act(pairId, user, {}, async (c) => {
      const o = c.o;
      const p = o.hostProposal;
      if (!p) return fail('Nobody proposed a host yet', 409);
      if (p.proposedBy === user.id) return fail('The other person has to accept your proposal', 403);
      if (o.status !== 'HOST_PENDING') return o.hostUserId === p.hostUserId ? same() : fail('The host is already locked', 409);
      return OrderService.lockHost(c, p.hostUserId);
    });
  }

  private static async lockHost(c: Ctx, hostUserId: string): Promise<Out> {
    const o = c.o;
    o.hostUserId = hostUserId;
    o.guestUserId = c.otherOf(hostUserId);
    c.setStatus('MODE_PENDING', 'host_locked', hostUserId);
    await c.patch('host', { hostUserId, state: 'accepted' });
    await c.post(
      'mode',
      c.actorId === 'system' ? o.participants[0] : c.actorId,
      `🧾 ${c.nameOf(hostUserId)} is the host. Choose how to order: With app (guaranteed) or Without app.`,
      { choices: {}, chosenBy: [], result: null },
      c.otherOf(c.actorId)
    );
    return done();
  }

  // ---------- step 2: mode ----------

  static async chooseMode(pairId: string, user: { id: string; name: string }, mode: unknown): Promise<ActResult> {
    return this.act(pairId, user, {}, async (c) => {
      const o = c.o;
      if (mode !== 'WITH_APP' && mode !== 'WITHOUT_APP') return fail('Choose With app or Without app');
      if (o.status === 'HOST_PENDING') return fail('Choose the host first', 409);
      if (o.status !== 'MODE_PENDING') return o.modeChoices[user.id] === mode ? same() : fail('The order type is already decided', 409);
      if (o.modeChoices[user.id] === mode) return same();
      o.modeChoices[user.id] = mode;
      c.log('mode_chosen', mode);

      const [a, b] = o.participants;
      const ca = o.modeChoices[a];
      const cb = o.modeChoices[b];
      if (!ca || !cb) {
        await c.patch('mode', { chosenBy: Object.keys(o.modeChoices) });
        return done();
      }

      const agree = ca === cb;
      const result: OrderMode = agree && ca === 'WITH_APP' ? 'WITH_APP' : 'WITHOUT_APP';
      o.mode = result;
      const reason = agree
        ? null
        : `You chose differently (${c.nameOf(a)}: ${modeName(ca)}, ${c.nameOf(b)}: ${modeName(cb)}), so we switched to Without app.`;
      o.modeNote = reason;
      await c.patch('mode', { choices: { ...o.modeChoices }, chosenBy: [a, b], result, reason });
      if (result === 'WITH_APP') {
        c.setStatus('ITEMS_REQUESTED', 'mode_with_app');
        await c.post(
          'status',
          user.id,
          `🧾 Guaranteed order started. ${c.nameOf(o.guestUserId!)} sends the items, then ${c.nameOf(o.hostUserId!)} replies with a quote.`,
          { status: 'ITEMS_REQUESTED', text: `Guaranteed order started. ${c.nameOf(o.guestUserId!)}, send your items.` },
          c.otherOf(user.id)
        );
      } else {
        c.setStatus('WITHOUT_APP', 'mode_without_app', reason || undefined);
        const text = `${reason ? reason + ' ' : ''}${NO_GUARANTEE_NOTICE}`;
        await c.post('status', user.id, `🧾 ${text}`, { status: 'WITHOUT_APP', text }, c.otherOf(user.id));
      }
      return done();
    });
  }

  // ---------- guaranteed flow ----------

  static async sendItems(pairId: string, user: { id: string; name: string }, rawItems: unknown): Promise<ActResult> {
    return this.act(pairId, user, {}, async (c) => {
      const o = c.o;
      const bad = OrderService.ensureHost(c);
      if (bad) return bad;
      if (!OrderService.isGuest(c)) return fail('Only the guest sends items', 403);
      if (o.status === 'QUOTED') return fail('Reject the quote first to change your items', 409);
      if (o.status !== 'ITEMS_REQUESTED') return fail('Items cannot be sent right now', 409);
      const v = sanitizeItems(rawItems);
      if (!v.ok) return fail(v.error);
      if (JSON.stringify(v.items) === JSON.stringify(o.items)) return same();
      await c.patch('items', { state: 'superseded' });
      o.items = v.items;
      o.itemsRound += 1;
      o.rejectReason = null;
      c.log('items_sent', `round ${o.itemsRound}`);
      const count = v.items.reduce((n, i) => n + i.qty, 0);
      await c.post(
        'items',
        user.id,
        `🧾 ${user.name || 'Neighbor'} requested ${count} item${count === 1 ? '' : 's'}: ${v.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}`,
        { items: v.items, round: o.itemsRound, state: 'sent' },
        o.hostUserId
      );
      return done();
    });
  }

  static async sendQuote(
    pairId: string,
    user: { id: string; name: string },
    body: { unitPrices?: unknown; deliveryFee?: unknown; platformFee?: unknown; hostItemsTotal?: unknown; guestShare?: unknown }
  ): Promise<ActResult> {
    return this.act(pairId, user, {}, async (c) => {
      const o = c.o;
      const bad = OrderService.ensureHost(c);
      if (bad) return bad;
      if (!OrderService.isHost(c)) return fail('Only the host sends the quote', 403);
      if (o.status !== 'ITEMS_REQUESTED' && o.status !== 'QUOTED') return fail('A quote cannot be sent right now', 409);
      if (!o.items.length) return fail('Wait for the guest to send items', 409);
      const num = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v);
      const hostItemsTotal =
        body.hostItemsTotal === undefined || body.hostItemsTotal === null
          ? await OrderService.cartSubtotal(c.pair.id, o.hostUserId!)
          : (num(body.hostItemsTotal) as number);
      const built = buildOrderQuote({
        items: o.items,
        unitPrices: Array.isArray(body.unitPrices) ? (body.unitPrices as unknown[]).map(num) as number[] : [],
        deliveryFee: num(body.deliveryFee ?? 0) as number,
        platformFee: num(body.platformFee ?? 0) as number,
        hostItemsTotal,
        guestShare: body.guestShare === undefined || body.guestShare === null ? undefined : (num(body.guestShare) as number),
      });
      if (!built.ok) return fail(built.error);
      if (o.status === 'QUOTED' && JSON.stringify(built.quote) === JSON.stringify(o.quote)) return same();
      if (o.status === 'QUOTED') await c.patch('quote', { state: 'superseded' }); // keep a 'rejected' card as it is
      o.quote = built.quote;
      o.rejectReason = null;
      c.setStatus('QUOTED', 'quote_sent', `guest share ${built.quote.guestShare}`);
      await c.patch('items', { state: 'quoted' });
      await c.post(
        'quote',
        user.id,
        `🧾 Quote from ${user.name || 'Neighbor'}: your share ${inr(built.quote.guestShare)} (total ${inr(built.quote.total)}). Accept or reject.`,
        { quote: built.quote, state: 'pending', rejectReason: null },
        o.guestUserId
      );
      return done();
    });
  }

  static async acceptQuote(pairId: string, user: { id: string; name: string }): Promise<ActResult> {
    return this.act(pairId, user, {}, async (c) => {
      const o = c.o;
      const bad = OrderService.ensureHost(c);
      if (bad) return bad;
      if (!OrderService.isGuest(c)) return fail('Only the guest answers the quote', 403);
      if (ACCEPTED_OR_LATER.includes(o.status)) return same();
      if (o.status !== 'QUOTED' || !o.quote) return fail('There is no quote to accept', 409);
      c.setStatus('ACCEPTED', 'quote_accepted');
      await c.patch('quote', { state: 'accepted' });
      await c.post(
        'status',
        user.id,
        `🧾 ${user.name || 'Neighbor'} accepted the quote. Pay ${inr(o.quote.guestShare)} to continue.`,
        { status: 'ACCEPTED', text: `Quote accepted. ${c.nameOf(user.id)} pays ${inr(o.quote.guestShare)} to the company wallet.` },
        o.hostUserId
      );
      return done();
    });
  }

  static async rejectQuote(pairId: string, user: { id: string; name: string }, reason: unknown): Promise<ActResult> {
    return this.act(pairId, user, {}, async (c) => {
      const o = c.o;
      const bad = OrderService.ensureHost(c);
      if (bad) return bad;
      if (!OrderService.isGuest(c)) return fail('Only the guest answers the quote', 403);
      const why = typeof reason === 'string' ? reason.trim() : '';
      if (!why || why.length > ORDER_LIMITS.maxReason) return fail('Tell the host why (up to 200 characters)');
      if (o.status === 'ITEMS_REQUESTED' && o.rejectReason === why) return same();
      if (o.status !== 'QUOTED') return fail('There is no quote to reject', 409);
      o.quote = null;
      o.rejectReason = why;
      c.setStatus('ITEMS_REQUESTED', 'quote_rejected', why);
      await c.patch('quote', { state: 'rejected', rejectReason: why });
      await c.patch('items', { state: 'rejected' });
      await c.post(
        'status',
        user.id,
        `🧾 ${user.name || 'Neighbor'} rejected the quote: ${why}`,
        { status: 'ITEMS_REQUESTED', text: `Quote rejected: ${why}. ${c.nameOf(user.id)} can update the items for a new quote.` },
        o.hostUserId
      );
      return done();
    });
  }

  // ---------- payment ----------

  /** Guest asks to pay: creates (or returns) the collect request the QR is built from. */
  static async pay(pairId: string, user: { id: string; name: string }): Promise<ActResult> {
    return this.act(pairId, user, {}, async (c) => {
      const o = c.o;
      const bad = OrderService.ensureHost(c);
      if (bad) return bad;
      if (!OrderService.isGuest(c)) return fail('Only the guest pays', 403);
      if (PAID_OR_LATER.includes(o.status)) return same();
      if (o.status !== 'ACCEPTED' || !o.quote) return fail('Accept the quote before paying', 409);
      if (o.payment?.status === 'PENDING' && o.payment.reference) return same();
      const provider = getPaymentProvider();
      const col = await provider.createCollect(o);
      o.payment = {
        provider: provider.name,
        status: 'PENDING',
        amount: col.amount,
        reference: col.reference,
        upiUri: col.upiUri,
        payeeVpa: col.payeeVpa,
      };
      c.log('collect_created', col.reference);
      await c.post(
        'payment',
        user.id,
        `🧾 Pay ${inr(col.amount)} to the company wallet to confirm this order.`,
        { amount: col.amount, reference: col.reference, upiUri: col.upiUri, state: 'pending' },
        null
      );
      return done();
    });
  }

  /** Guest says "I've paid": ask the provider. Stays ACCEPTED until the money is really there. */
  static async verifyPayment(pairId: string, user: { id: string; name: string }): Promise<ActResult> {
    return this.act(pairId, user, {}, async (c) => {
      const bad = OrderService.ensureHost(c);
      if (bad) return bad;
      if (!OrderService.isGuest(c)) return fail('Only the guest pays', 403);
      return OrderService.confirmPayment(c);
    });
  }

  private static async confirmPayment(c: Ctx): Promise<Out> {
    const o = c.o;
    const bad = OrderService.ensureHost(c);
    if (bad) return bad;
    if (PAID_OR_LATER.includes(o.status)) return same({ paid: true });
    if (o.status !== 'ACCEPTED') return fail('Nothing to pay right now', 409);
    if (!o.payment?.reference) return fail('Start the payment first', 409);
    const v = await getPaymentProvider().verify(o.payment.reference);
    if (v.status !== 'PAID') return same({ paid: false, providerStatus: v.status });
    o.payment = { ...o.payment, status: 'PAID', paidAt: v.paidAt || c.now };
    o.deadlines.orderPlaceBy = new Date(c.now.getTime() + orderConfig().orderPlaceDeadlineMin * 60_000);
    c.setStatus('PAID', 'payment_received', o.payment.reference || undefined);
    await c.patch('payment', { state: 'paid' });
    const minutes = orderConfig().orderPlaceDeadlineMin;
    const amount = o.payment.amount;
    await c.post(
      'status',
      o.guestUserId!,
      `🧾 Payment of ${inr(amount)} received. ${c.nameOf(o.hostUserId!)}, place the order within ${minutes} min.`,
      { status: 'PAID', text: `Payment received (${inr(amount)} held by the company). ${c.nameOf(o.hostUserId!)} should place the order within ${minutes} min or it is refunded.` },
      o.hostUserId
    );
    return done({ paid: true });
  }

  /** Dev only: pretend the bank confirmed the transfer, then run the normal verification. */
  static async simulatePayment(pairId: string, user: { id: string; name: string }): Promise<ActResult> {
    if (!devSimulateEnabled()) return { ok: false, error: 'Not available', code: 404 };
    return this.act(pairId, user, {}, async (c) => {
      const pay = c.o.payment;
      if (c.o.status === 'ACCEPTED' && pay?.reference) getPaymentProvider().simulateReceived(pay.reference, pay.amount);
      return OrderService.confirmPayment(c);
    });
  }

  // ---------- fulfilment ----------

  static async markPlaced(pairId: string, user: { id: string; name: string }): Promise<ActResult> {
    return this.act(pairId, user, {}, async (c) => {
      const o = c.o;
      const bad = OrderService.ensureHost(c);
      if (bad) return bad;
      if (!OrderService.isHost(c)) return fail('Only the host places the order', 403);
      if (PLACED_OR_LATER.includes(o.status)) return same();
      if (o.status === 'DISPUTED') return fail('A problem was reported. Everything is frozen until it is resolved.', 409);
      if (o.status !== 'PAID') return fail('The guest has not paid yet', 409);
      o.placedAt = c.now;
      o.deadlines.orderPlaceBy = null;
      c.setStatus('ORDER_PLACED', 'order_placed');
      await c.post(
        'status',
        user.id,
        `🧾 ${user.name || 'Neighbor'} placed the order.`,
        { status: 'ORDER_PLACED', text: `${c.nameOf(user.id)} placed the order. Confirm once your items arrive.` },
        o.guestUserId
      );
      return done();
    });
  }

  static async markReceived(pairId: string, user: { id: string; name: string }): Promise<ActResult> {
    return this.act(pairId, user, {}, async (c) => {
      const o = c.o;
      const bad = OrderService.ensureHost(c);
      if (bad) return bad;
      const host = OrderService.isHost(c);
      const mineAlready = host ? o.hostReceivedAt : o.guestReceivedAt;
      if (mineAlready) return same();
      if (o.status === 'DISPUTED') return fail('A problem was reported. Everything is frozen until it is resolved.', 409);
      if (!['ORDER_PLACED', 'HOST_RECEIVED', 'GUEST_RECEIVED'].includes(o.status)) return fail('The order has not been placed yet', 409);
      if (host) o.hostReceivedAt = c.now;
      else o.guestReceivedAt = c.now;
      if (host && !o.guestReceivedAt) {
        o.deadlines.autoReleaseAt = new Date(c.now.getTime() + orderConfig().autoReleaseHours * 3_600_000);
      }
      c.setStatus(host ? 'HOST_RECEIVED' : 'GUEST_RECEIVED', host ? 'host_received' : 'guest_received');
      const who = c.nameOf(user.id);
      await c.post(
        'status',
        user.id,
        `🧾 ${who} received their items.`,
        { status: o.status, text: `${who} received their items.` },
        c.otherOf(user.id)
      );
      if (o.hostReceivedAt && o.guestReceivedAt) await OrderService.tryRelease(c, 'both_confirmed');
      return done();
    });
  }

  /** Pay the host. If the provider fails the order stays where it is and the sweeper retries. */
  private static async tryRelease(c: Ctx, why: string): Promise<boolean> {
    const o = c.o;
    const provider = getPaymentProvider();
    const res = await provider.payout(o);
    if (res.status !== 'OK') {
      c.log('payout_failed', res.error || 'provider error');
      return false;
    }
    o.payment = { ...(o.payment as NonNullable<Order['payment']>), status: 'RELEASED', releasedAt: c.now, payoutReference: res.reference };
    o.deadlines.autoReleaseAt = null;
    c.setStatus('RELEASED', 'released', why);
    await c.patch('payment', { state: 'released' });

    // The final "Completed" card. One amount everywhere: it is the quote's guest share, the same number that was
    // shown on the quote, put in the QR and held.
    const amount = o.payment.amount;
    const hostId = o.hostUserId!;
    const guestId = o.guestUserId!;
    const hostName = c.nameOf(hostId);
    const guestName = c.nameOf(guestId);
    const shortRef = (res.reference || '').replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase();
    const auto = why === 'auto_release';
    const body = `${inr(amount)} from ${guestName} has been released to your account. Order complete.`;
    await c.post(
      'status',
      hostId,
      `🧾 Payment credited: ${inr(amount)} from ${guestName} released to ${hostName}. Order complete.`,
      {
        status: 'RELEASED',
        title: 'Payment credited',
        text: auto ? `${body} (${guestName} did not reply for ${orderConfig().autoReleaseHours} h, so it was released automatically.)` : body,
        guestLine: `Your payment was released to ${hostName}`,
        amount,
        reference: shortRef,
        at: c.now,
        hostUserId: hostId,
        hostName,
        guestName,
        testMode: provider.name === 'mock',
      },
      null
    );
    // Pushes go out once the new state is saved. They are sent even if the app is open: it is money.
    c.after(async () => {
      await PushService.notifyText(hostId, 'Payment credited', `${inr(amount)} credited`, c.pair.id);
      await PushService.notifyText(guestId, 'Order complete', `Order complete. Your payment was released to ${hostName}.`, c.pair.id);
    });
    return true;
  }

  // ---------- problems ----------

  static async report(pairId: string, user: { id: string; name: string }, reason: unknown): Promise<ActResult> {
    return this.act(pairId, user, { allowClosedPool: true }, async (c) => {
      const o = c.o;
      if (o.status === 'DISPUTED') return same();
      const why = typeof reason === 'string' ? reason.trim() : '';
      if (!why || why.length > ORDER_LIMITS.maxReason) return fail('Describe the problem (up to 200 characters)');
      if (!ORDER_FUNDS_HELD.includes(o.status)) return fail('Nothing is held yet. Cancel the order instead.', 409);
      const from = o.status;
      o.dispute = { by: user.id, reason: why, at: c.now, fromStatus: from };
      o.deadlines.orderPlaceBy = null;
      o.deadlines.autoReleaseAt = null;
      c.setStatus('DISPUTED', 'reported', why);
      await c.post(
        'status',
        user.id,
        `🧾 ${user.name || 'Neighbor'} reported a problem. The payout is frozen.`,
        { status: 'DISPUTED', text: `${c.nameOf(user.id)} reported a problem: ${why}. The payout is frozen until it is resolved.` },
        c.otherOf(user.id)
      );
      return done();
    });
  }

  static async cancel(pairId: string, user: { id: string; name: string }, reason?: unknown): Promise<ActResult> {
    return this.act(pairId, user, { allowClosedPool: true }, async (c) => {
      const o = c.o;
      if (o.status === 'CANCELLED' || o.status === 'REFUNDED') return same();
      const why = typeof reason === 'string' ? reason.trim().slice(0, ORDER_LIMITS.maxReason) : '';
      if (BEFORE_PAYMENT.includes(o.status)) {
        const was = o.status;
        o.cancelReason = why || null;
        c.setStatus('CANCELLED', 'cancelled', why || undefined);
        // Close the open cards so their buttons disappear.
        if (!o.hostUserId) await c.patch('host', { state: 'superseded' });
        if (was === 'QUOTED') await c.patch('quote', { state: 'superseded' });
        if (o.payment?.status === 'PENDING') await c.patch('payment', { state: 'cancelled' });
        await c.post(
          'status',
          user.id,
          `🧾 ${user.name || 'Neighbor'} cancelled the order.`,
          { status: 'CANCELLED', text: `${c.nameOf(user.id)} cancelled the order.${why ? ` ${why}` : ''}` },
          c.otherOf(user.id)
        );
        return done();
      }
      if (o.status === 'PAID') return OrderService.refund(c, why || 'cancelled', user.id);
      return fail(
        o.status === 'DISPUTED' ? 'A problem was reported. It must be resolved first.' : 'This order can no longer be cancelled',
        409
      );
    });
  }

  /** PAID -> REFUNDED. A provider failure changes nothing, so it can be retried. */
  private static async refund(c: Ctx, why: string, byUserId: string | null): Promise<Out> {
    const o = c.o;
    const res = await getPaymentProvider().refund(o);
    if (res.status !== 'OK') {
      c.log('refund_failed', res.error || 'provider error');
      return byUserId ? fail('Refund could not be processed, try again', 502) : fail('refund failed', 502);
    }
    o.payment = { ...(o.payment as NonNullable<Order['payment']>), status: 'REFUNDED', refundedAt: c.now };
    o.deadlines.orderPlaceBy = null;
    o.cancelReason = why;
    c.setStatus('REFUNDED', byUserId ? 'cancelled_refund' : 'auto_refund', why);
    await c.patch('payment', { state: 'refunded' });
    const amount = o.payment.amount;
    await c.post(
      'status',
      byUserId || o.guestUserId!,
      byUserId ? `🧾 Order cancelled. ${inr(amount)} refunded.` : `🧾 The host did not place the order in time. ${inr(amount)} refunded.`,
      {
        status: 'REFUNDED',
        text: byUserId
          ? `Order cancelled. ${inr(amount)} is being refunded to ${c.nameOf(o.guestUserId!)}.`
          : `The order was not placed within ${orderConfig().orderPlaceDeadlineMin} min. ${inr(amount)} is being refunded to ${c.nameOf(o.guestUserId!)}.`,
      },
      byUserId ? c.otherOf(byUserId) : null
    );
    return done();
  }

  // ---------- timers ----------

  /**
   * One pass of the timers. Safe to call at any time and on several instances:
   * every decision is re-checked inside the per-order lock.
   *  - PAID and the host missed the deadline -> refund
   *  - host confirmed and the guest stayed silent for AUTO_RELEASE_HOURS -> release
   *  - both confirmed but the payout failed earlier -> retry the payout
   * DISPUTED orders are never touched.
   */
  static async sweep(now: Date = new Date()): Promise<{ refunded: number; released: number }> {
    const out = { refunded: 0, released: 0 };
    let candidates: Order[] = [];
    if (isMongoConnected()) {
      const docs = await OrderModel.find({ status: { $in: ['PAID', 'HOST_RECEIVED', 'GUEST_RECEIVED'] } }).lean();
      candidates = docs.map(fromDoc);
    } else {
      candidates = [...orderMemory.values()].filter((o) => ['PAID', 'HOST_RECEIVED', 'GUEST_RECEIVED'].includes(o.status));
    }
    const at = (v: unknown) => (v ? new Date(v as any).getTime() : NaN);
    for (const cand of candidates) {
      const t = now.getTime();
      const pairId = cand.pairRequestId;
      if (cand.status === 'PAID' && at(cand.deadlines?.orderPlaceBy) <= t) {
        const r = await this.act(pairId, 'system', { allowClosedPool: true }, async (c) => {
          const o = c.o;
          const dl = at(o.deadlines.orderPlaceBy);
          if (o.status !== 'PAID' || !(dl <= t)) return same();
          return OrderService.refund(c, 'host did not place the order in time', null);
        });
        if (r.ok && r.changed) out.refunded++;
      } else if (cand.status === 'HOST_RECEIVED' || cand.status === 'GUEST_RECEIVED') {
        const bothDone = Boolean(cand.hostReceivedAt && cand.guestReceivedAt);
        const silentTooLong = cand.status === 'HOST_RECEIVED' && at(cand.deadlines?.autoReleaseAt) <= t;
        if (!bothDone && !silentTooLong) continue;
        const r = await this.act(pairId, 'system', { allowClosedPool: true }, async (c) => {
          const o = c.o;
          if (o.status !== 'HOST_RECEIVED' && o.status !== 'GUEST_RECEIVED') return same();
          const both = Boolean(o.hostReceivedAt && o.guestReceivedAt);
          const silent = o.status === 'HOST_RECEIVED' && at(o.deadlines.autoReleaseAt) <= t;
          if (!both && !silent) return same();
          await OrderService.tryRelease(c, both ? 'retry_release' : 'auto_release');
          return done(); // persists the log even when the payout failed
        });
        if (r.ok && r.changed && r.order.status === 'RELEASED') out.released++;
      }
    }
    return out;
  }

  private static timer: ReturnType<typeof setInterval> | null = null;
  static startSweeper(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.sweep().catch((err) => console.warn('[Order] sweep failed:', err?.message || err));
    }, orderConfig().sweepSeconds * 1000);
    this.timer.unref?.();
  }
  static stopSweeper(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
