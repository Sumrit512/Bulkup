import {
  APP_FEEDBACK_LIMITS,
  ORDER_PROMPTS,
  ORDER_RATING_TAGS,
  Order,
  PendingOrderPrompt,
  RATING_LIMITS,
} from '@bulkup/shared';
import { isMongoConnected } from '../config/db';
import { AppFeedbackModel } from '../models/AppFeedback';
import { AuthService } from './authService';
import { ChatService } from './chatService';
import { OrderService } from './orderService';
import { PairService } from './pairService';
import { RatingService } from './ratingService';

/**
 * The two popups shown after an order is RELEASED:
 *  1. rate the fellow customer (the existing RatingService, one rating per person per pair),
 *  2. rate the app (AppFeedback, at most once per 14 days per person, never twice for one order).
 * What was answered or skipped is stored on the order, so a closed app does not repeat them.
 */

type Result = { ok: true; already?: boolean } | { ok: false; error: string; code: number };
const fail = (error: string, code = 400): Result => ({ ok: false, error, code });
const DAY = 86_400_000;

interface FeedbackRow {
  userId: string;
  orderId: string;
  stars: number;
  comment: string;
  appVersion: string;
  createdAt: Date;
}
/** In-memory store, used only when MongoDB is not connected. */
export const feedbackMemory: FeedbackRow[] = [];

const releasedAt = (o: Order) => new Date((o.payment?.releasedAt as any) || o.updatedAt || 0).getTime();

export class OrderPromptService {
  static async hasFeedback(userId: string, orderId: string): Promise<boolean> {
    if (isMongoConnected()) return Boolean(await AppFeedbackModel.exists({ userId, orderId }));
    return feedbackMemory.some((f) => f.userId === userId && f.orderId === orderId);
  }

  /** When this person was last asked for an app rating (answered or skipped), across all their orders. */
  private static lastAppPromptAt(orders: Order[], userId: string): number {
    let last = 0;
    for (const o of orders) {
      const e = o.prompts?.find((x) => x.userId === userId);
      if (e?.app && e.appAt) last = Math.max(last, new Date(e.appAt as any).getTime());
    }
    return last;
  }

  /** Popups still waiting for this user, newest finished order first. Only the newest gets the app popup. */
  static async pending(userId: string, now: Date = new Date()): Promise<PendingOrderPrompt[]> {
    const orders = await OrderService.listFor(userId);
    const appAllowed = now.getTime() - this.lastAppPromptAt(orders, userId) >= ORDER_PROMPTS.appRatingCooldownDays * DAY;
    let appOffered = false;
    const out: PendingOrderPrompt[] = [];
    for (const o of orders) {
      if (o.status !== 'RELEASED' || !o.hostUserId || !o.guestUserId) continue;
      const rel = releasedAt(o);
      if (now.getTime() - rel > ORDER_PROMPTS.windowDays * DAY) continue;
      const pair = await PairService.getById(o.pairRequestId);
      if (!pair) continue;
      const partnerId = ChatService.partnerOf(pair, userId);
      if ((await AuthService.hasBlocked(userId, partnerId)) || (await AuthService.hasBlocked(partnerId, userId))) continue;
      const e = o.prompts?.find((x) => x.userId === userId);
      const rating = !e?.rating && !(await RatingService.hasRated(o.pairRequestId, userId));
      const app = appAllowed && !appOffered && !e?.app && !(await this.hasFeedback(userId, o.id));
      if (!rating && !app) continue;
      if (app) appOffered = true;
      out.push({
        orderId: o.id,
        pairRequestId: o.pairRequestId,
        role: o.hostUserId === userId ? 'host' : 'guest',
        partnerId,
        partnerName: (partnerId === pair.requesterId ? pair.requesterName : pair.targetUserName) || 'Neighbour',
        ...(partnerId === pair.requesterId ? (pair.requesterAvatar ? { partnerAvatar: pair.requesterAvatar } : {}) : pair.targetUserAvatar ? { partnerAvatar: pair.targetUserAvatar } : {}),
        amount: o.payment?.amount ?? 0,
        releasedAt: new Date(rel).toISOString(),
        rating,
        app,
      });
    }
    return out;
  }

  private static async released(pairId: string, userId: string): Promise<{ ok: true; order: Order } | Result & { ok: false }> {
    const pair = await ChatService.assertMember(pairId, userId);
    if (!pair) return { ok: false, error: 'Not authorized for this conversation', code: 403 };
    const order = await OrderService.getOrder(pairId);
    if (!order || order.status !== 'RELEASED') return { ok: false, error: 'This order is not complete yet', code: 409 };
    return { ok: true, order };
  }

  // ---------- popup 1: the fellow customer ----------

  static async submitRating(pairId: string, user: { id: string; name: string }, stars: unknown, comment: unknown, tags: unknown): Promise<Result> {
    const r = await this.released(pairId, user.id);
    if (!r.ok) return r;
    const ratedRole = r.order.hostUserId === user.id ? 'guest' : 'host';
    const allowed = ORDER_RATING_TAGS[ratedRole];
    let picked: string[] = [];
    if (tags !== undefined && tags !== null) {
      if (!Array.isArray(tags) || tags.length > 3 || tags.some((t) => typeof t !== 'string' || !allowed.includes(t))) return fail('Invalid tags');
      picked = [...new Set(tags as string[])];
    }
    if (await RatingService.hasRated(pairId, user.id)) {
      await OrderService.setPrompt(pairId, user, { rating: 'done' });
      return { ok: true, already: true };
    }
    const saved = await RatingService.submit(pairId, user.id, stars, comment, { allowUndelivered: true, tags: picked });
    if (!saved.ok) return saved;
    await OrderService.setPrompt(pairId, user, { rating: 'done' });
    return { ok: true };
  }

  static async skipRating(pairId: string, user: { id: string; name: string }): Promise<Result> {
    const r = await this.released(pairId, user.id);
    if (!r.ok) return r;
    const s = await OrderService.setPrompt(pairId, user, { rating: 'skipped' });
    return s.ok ? { ok: true } : s;
  }

  // ---------- popup 2: the app ----------

  static async submitApp(pairId: string, user: { id: string; name: string }, stars: unknown, comment: unknown, appVersion: unknown, now: Date = new Date()): Promise<Result> {
    const r = await this.released(pairId, user.id);
    if (!r.ok) return r;
    const mine = r.order.prompts?.find((x) => x.userId === user.id);
    if (mine?.app || (await this.hasFeedback(user.id, r.order.id))) return fail('You already answered this one', 409);
    const orders = await OrderService.listFor(user.id);
    if (now.getTime() - this.lastAppPromptAt(orders, user.id) < ORDER_PROMPTS.appRatingCooldownDays * DAY) {
      return fail(`We ask for an app rating once every ${ORDER_PROMPTS.appRatingCooldownDays} days`, 409);
    }
    if (!(typeof stars === 'number' && Number.isInteger(stars) && stars >= RATING_LIMITS.minStars && stars <= RATING_LIMITS.maxStars)) return fail('Stars must be 1 to 5');
    const text = typeof comment === 'string' ? comment.trim() : '';
    if (text.length > APP_FEEDBACK_LIMITS.maxComment) return fail('Comment is too long');
    const version = typeof appVersion === 'string' ? appVersion.trim().slice(0, APP_FEEDBACK_LIMITS.maxVersion) : '';

    if (isMongoConnected()) {
      try {
        await AppFeedbackModel.create({ userId: user.id, orderId: r.order.id, stars, comment: text, appVersion: version });
      } catch (err: any) {
        if (err?.code === 11000) return fail('You already answered this one', 409);
        throw err;
      }
    } else {
      feedbackMemory.push({ userId: user.id, orderId: r.order.id, stars, comment: text, appVersion: version, createdAt: now });
    }
    await OrderService.setPrompt(pairId, user, { app: 'done' });
    return { ok: true };
  }

  static async skipApp(pairId: string, user: { id: string; name: string }): Promise<Result> {
    const r = await this.released(pairId, user.id);
    if (!r.ok) return r;
    const s = await OrderService.setPrompt(pairId, user, { app: 'skipped' });
    return s.ok ? { ok: true } : s;
  }
}
