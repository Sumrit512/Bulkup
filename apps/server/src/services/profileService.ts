import { NeighbourProfile, UserStats, calculateSavings } from '@bulkup/shared';
import { AuthService } from './authService';
import { CartService } from './cartService';
import { PairService } from './pairService';
import { RatingService } from './ratingService';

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
      },
    };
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
    return {
      savedThisMonth: r2(month),
      totalSaved: r2(total),
      pairsCompleted: delivered.length,
      ratingAvg: rating.avg,
      ratingCount: rating.count,
    };
  }
}
