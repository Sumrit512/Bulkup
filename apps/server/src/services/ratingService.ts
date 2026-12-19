import { RATING_LIMITS, RatingEntry } from '@bulkup/shared';
import { isMongoConnected } from '../config/db';
import { RatingModel } from '../models/Rating';
import { AuthService } from './authService';
import { ChatService } from './chatService';
import { PairService } from './pairService';

interface Row {
  pairRequestId: string;
  raterId: string;
  ratedUserId: string;
  stars: number;
  comment: string;
  tags?: string[];
  createdAt: Date;
}
const memoryRatings: Row[] = [];

export type RatingResult = { ok: true } | { ok: false; error: string; code: number };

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
    const text = typeof comment === 'string' ? comment.trim() : '';
    if (text.length > RATING_LIMITS.maxComment) return { ok: false, error: 'Comment is too long', code: 400 };
    const ratedUserId = ChatService.partnerOf(pair, raterId);

    if (isMongoConnected()) {
      try {
        await RatingModel.create({ pairRequestId: pairId, raterId, ratedUserId, stars, comment: text, tags: opts.tags || [] });
      } catch (err: any) {
        if (err?.code === 11000) return { ok: false, error: 'You already rated this pool', code: 409 };
        throw err;
      }
    } else {
      if (await this.hasRated(pairId, raterId)) return { ok: false, error: 'You already rated this pool', code: 409 };
      memoryRatings.push({ pairRequestId: pairId, raterId, ratedUserId, stars, comment: text, tags: opts.tags || [], createdAt: new Date() });
    }
    return { ok: true };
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
