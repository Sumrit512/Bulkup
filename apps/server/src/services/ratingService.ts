import crypto from 'crypto';
import { RATING_LIMITS, RatingEntry, ReviewEntry, ReviewsPage, REVIEWS_PAGE_SIZE } from '@bulkup/shared';
import { isMongoConnected } from '../config/db';
import { RatingModel } from '../models/Rating';
import { AuthService } from './authService';
import { ChatService } from './chatService';
import { PairService } from './pairService';
import { ModerationService } from './moderationService';
import { ProfileStatsService } from './profileStatsService';
import { ReviewNotifyService } from './reviewNotifyService';

interface Row {
  id?: string;
  pairRequestId: string;
  raterId: string;
  ratedUserId: string;
  stars: number;
  comment: string;
  tags?: string[];
  createdAt: Date;
}
const memoryRatings: Row[] = [];

export type RatingResult = { ok: true; ratingId?: string } | { ok: false; error: string; code: number };

export class RatingService {
  static async hasRated(pairId: string, raterId: string): Promise<boolean> {
    if (isMongoConnected()) return Boolean(await RatingModel.exists({ pairRequestId: pairId, raterId }));
    return memoryRatings.some((r) => r.pairRequestId === pairId && r.raterId === raterId);
  }

  /** One rating per member per pool, only of the other member, only after delivery. */
  static async submit(
    pairId: string,
    raterId: string,
    stars: unknown,
    comment: unknown,
    opts: { allowUndelivered?: boolean; tags?: string[] } = {}
  ): Promise<RatingResult> {
    const pair: any = await ChatService.assertMember(pairId, raterId);
    if (!pair) return { ok: false, error: 'Not authorized for this conversation', code: 403 };
    // opts.allowUndelivered: a guaranteed order that reached RELEASED is delivered even though the chat never posted a 'delivered' status.
    if (!pair.deliveredAt && !opts.allowUndelivered) return { ok: false, error: 'You can rate after the order is delivered', code: 409 };
    if (!(typeof stars === 'number' && Number.isInteger(stars) && stars >= RATING_LIMITS.minStars && stars <= RATING_LIMITS.maxStars)) {
      return { ok: false, error: 'Stars must be 1 to 5', code: 400 };
    }
    const rawText = typeof comment === 'string' ? comment.trim() : '';
    if (rawText.length > RATING_LIMITS.maxComment) return { ok: false, error: 'Comment is too long', code: 400 };
    const screened = ModerationService.screenText(rawText);
    if (!screened.ok) return { ok: false, error: screened.error, code: 400 };
    const text = screened.text;
    const ratedUserId = ChatService.partnerOf(pair, raterId);
    if (ratedUserId === raterId) return { ok: false, error: 'You cannot rate yourself', code: 400 };
    const tags = Array.isArray(opts.tags) ? opts.tags.filter((t) => typeof t === 'string').slice(0, 5) : [];

    let ratingId = '';
    let createdAt = new Date();
    if (isMongoConnected()) {
      try {
        const doc: any = await RatingModel.create({ pairRequestId: pairId, raterId, ratedUserId, stars, comment: text, tags });
        ratingId = String(doc._id);
        createdAt = doc.createdAt || createdAt;
      } catch (err: any) {
        if (err?.code === 11000) return { ok: false, error: 'You already rated this pool', code: 409 };
        throw err;
      }
    } else {
      if (await this.hasRated(pairId, raterId)) return { ok: false, error: 'You already rated this pool', code: 409 };
      ratingId = crypto.randomUUID();
      memoryRatings.push({ id: ratingId, pairRequestId: pairId, raterId, ratedUserId, stars, comment: text, tags, createdAt });
    }
    // Counters and the notification are best effort: the rating itself is already saved and must not fail because of them.
    try {
      await ProfileStatsService.applyRating(ratedUserId, stars as number, tags);
    } catch (err) {
      console.error('[RatingService] stats update failed:', err);
    }
    try {
      await ReviewNotifyService.notify({ ratingId, pairId, raterId, ratedUserId, stars: stars as number, tags, comment: text });
    } catch (err) {
      console.error('[RatingService] notify failed:', err);
    }
    return { ok: true, ratingId };
  }

  /** Every rating of a user (stars and tags only): used to recompute the profile counters. */
  static async allFor(userId: string): Promise<Array<{ stars: number; tags: string[] }>> {
    if (isMongoConnected()) {
      const rows: any[] = await RatingModel.find({ ratedUserId: userId }).select('stars tags').lean();
      return rows.map((r) => ({ stars: r.stars, tags: r.tags || [] }));
    }
    return memoryRatings.filter((r) => r.ratedUserId === userId).map((r) => ({ stars: r.stars, tags: r.tags || [] }));
  }

  /** Reviews of a user, newest first, `limit` at a time. `cursor` is the number of reviews already loaded. Neighbour-safe: first name only. */
  static async listReviews(userId: string, opts: { cursor?: unknown; limit?: unknown } = {}): Promise<ReviewsPage> {
    const skip = Math.max(0, Math.floor(Number(opts.cursor) || 0));
    const limit = Math.min(20, Math.max(1, Math.floor(Number(opts.limit) || REVIEWS_PAGE_SIZE)));
    let rows: Row[];
    let total: number;
    if (isMongoConnected()) {
      total = await RatingModel.countDocuments({ ratedUserId: userId });
      rows = (await RatingModel.find({ ratedUserId: userId }).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean()).map((r: any) => ({ ...r, id: String(r._id) })) as unknown as Row[];
    } else {
      const all = memoryRatings.filter((r) => r.ratedUserId === userId).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      total = all.length;
      rows = all.slice(skip, skip + limit);
    }
    const items: ReviewEntry[] = [];
    for (const r of rows) {
      const rater = await AuthService.getUserById(r.raterId);
      items.push({
        id: r.id || '',
        stars: r.stars,
        tags: r.tags || [],
        comment: r.comment || '',
        raterFirstName: (rater?.name || 'Neighbour').trim().split(/\s+/)[0],
        createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
      });
    }
    return { items, nextCursor: skip + rows.length < total ? String(skip + rows.length) : null, total };
  }

  static async stats(userId: string): Promise<{ avg: number; count: number }> {
    let rows: Array<{ stars: number }>;
    if (isMongoConnected()) {
      const agg = await RatingModel.aggregate([
        { $match: { ratedUserId: userId } },
        { $group: { _id: null, avg: { $avg: '$stars' }, count: { $sum: 1 } } },
      ]);
      return agg[0] ? { avg: Math.round(agg[0].avg * 10) / 10, count: agg[0].count } : { avg: 0, count: 0 };
    }
    rows = memoryRatings.filter((r) => r.ratedUserId === userId);
    if (!rows.length) return { avg: 0, count: 0 };
    return { avg: Math.round((rows.reduce((a, r) => a + r.stars, 0) / rows.length) * 10) / 10, count: rows.length };
  }

  /** Latest comments (first name of the rater only). */
  static async recent(userId: string, limit = 3): Promise<RatingEntry[]> {
    let rows: Row[];
    if (isMongoConnected()) {
      rows = (await RatingModel.find({ ratedUserId: userId, comment: { $ne: '' } })
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean()) as unknown as Row[];
    } else {
      rows = memoryRatings
        .filter((r) => r.ratedUserId === userId && r.comment)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, limit);
    }
    const out: RatingEntry[] = [];
    for (const r of rows) {
      const rater = await AuthService.getUserById(r.raterId);
      out.push({
        stars: r.stars,
        comment: r.comment,
        raterFirstName: (rater?.name || 'Neighbour').trim().split(/\s+/)[0],
        createdAt: r.createdAt,
      });
    }
    return out;
  }
}
