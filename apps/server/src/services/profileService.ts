import { NeighbourProfile, ReviewsPage, UserStats, buildProfileStats, calculateSavings } from '@bulkup/shared';
import { AuthService } from './authService';
import { CartService } from './cartService';
import { PairService } from './pairService';
import { RatingService } from './ratingService';
import { ProfileStatsService } from './profileStatsService';

export type ProfileResult = { ok: true; profile: NeighbourProfile } | { ok: false; error: string; code: number };

export class ProfileService {
  /**
   * Public neighbour profile. Only available to someone who shares a pair with the user.
   * Contains no phone number, email, push tokens or block lists.
   */
  static async neighbour(callerId: string, targetId: string): Promise<ProfileResult> {
    if (!targetId || typeof targetId !== 'string') return { ok: false, error: 'Invalid user', code: 400 };
    const pairs = await PairService.listPairsLite(callerId);
    const shared = pairs.filter((p) => p.requesterId === targetId || p.targetUserId === targetId);
    if (shared.length === 0) return { ok: false, error: 'You can only view people you share a chat with', code: 403 };
    if (await AuthService.hasBlocked(targetId, callerId)) return { ok: false, error: 'Profile unavailable', code: 403 };
    const user = await AuthService.getUserById(targetId);
    if (!user) return { ok: false, error: 'User not found', code: 404 };

    const pair = await PairService.getById(shared[0].id);
    const rating = await RatingService.stats(targetId);
    const delivered = await PairService.listDeliveredPairs(targetId);
    const stats = await this.statsView(targetId, user.createdAt || null);
    return {
      ok: true,
      profile: {
        id: user.id,
        name: user.name || 'Neighbour',
        avatar: user.avatar || undefined,
        platform: pair?.platform,
        ratingAvg: rating.avg,
        ratingCount: rating.count,
        pairsCompleted: delivered.length,
        phoneVerified: true, // everyone signs in with a phone OTP
        memberSince: user.createdAt || null,
        recentRatings: await RatingService.recent(targetId, 3),
        stats,
      },
    };
  }

  /** Counters-based stats for a neighbour profile (no phone or email involved). */
  private static async statsView(userId: string, memberSince: string | Date | null) {
    const mine = await this.myStats(userId);
    return buildProfileStats(await ProfileStatsService.get(userId), { totalSaved: mine.totalSaved, memberSince, phoneVerified: true });
  }

  /**
   * Reviews of a user, newest first. Allowed for the user themself or someone who shares a chat with them
   * (and not when the user blocked the caller). Only first names, never phone or e-mail.
   */
  static async reviews(callerId: string, targetId: string, opts: { cursor?: unknown; limit?: unknown }): Promise<{ ok: true; page: ReviewsPage } | { ok: false; error: string; code: number }> {
    if (!targetId || typeof targetId !== 'string') return { ok: false, error: 'Invalid user', code: 400 };
    if (callerId !== targetId) {
      const pairs = await PairService.listPairsLite(callerId);
      if (!pairs.some((p) => p.requesterId === targetId || p.targetUserId === targetId)) {
        return { ok: false, error: 'You can only view people you share a chat with', code: 403 };
      }
      if (await AuthService.hasBlocked(targetId, callerId)) return { ok: false, error: 'Profile unavailable', code: 403 };
    }
    return { ok: true, page: await RatingService.listReviews(targetId, opts) };
  }

  /** The caller's own savings and rating, from delivered pools. */
  static async myStats(userId: string): Promise<UserStats> {
    const delivered = await PairService.listDeliveredPairs(userId);
    const now = new Date();
    let total = 0;
    let month = 0;
    for (const p of delivered) {
      const state = await CartService.state(p);
      const mine = calculateSavings(state).find((s) => s.userId === userId)?.total || 0;
      total += mine;
      const at = new Date(p.deliveredAt);
      if (at.getFullYear() === now.getFullYear() && at.getMonth() === now.getMonth()) month += mine;
    }
    const rating = await RatingService.stats(userId);
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const me = await AuthService.getUserById(userId);
    const counters = await ProfileStatsService.get(userId);
    return {
      stats: buildProfileStats(counters, { totalSaved: r2(total), memberSince: me?.createdAt || null, phoneVerified: true }),
      savedThisMonth: r2(month),
      totalSaved: r2(total),
      pairsCompleted: delivered.length,
      ratingAvg: rating.avg,
      ratingCount: rating.count,
    };
  }
}
