import { Order, ProfileCounters, StarKey, averageOf, emptyCounters } from '@bulkup/shared';
import { AuthService } from './authService';
import { OrderService } from './orderService';
import { RatingService } from './ratingService';

/**
 * Profile counters kept on the User document: completed orders (as host / as guest) and the rating summary.
 *  - applyReleasedOrder: called once when an order reaches RELEASED;
 *  - applyRating: called once when a rating is saved;
 *  - recompute: rebuilds one user's counters from the orders and ratings (used by the backfill script, and lazily the first time
 *    an old user's profile is read).
 * "Completed order" means a guaranteed order that reached RELEASED: that is the only place the host and guest roles are recorded.
 */
export class ProfileStatsService {
  static async applyReleasedOrder(order: Pick<Order, 'hostUserId' | 'guestUserId'>): Promise<void> {
    for (const [id, role] of [[order.hostUserId, 'completedAsHost'], [order.guestUserId, 'completedAsGuest']] as const) {
      if (!id) continue;
      if (!(await AuthService.getStatsRaw(id))) {
        await this.recompute(id); // already includes this order (it is saved as RELEASED before the hook runs)
        continue;
      }
      await AuthService.applyStats(id, { inc: { completedOrders: 1, [role]: 1 } });
    }
  }

  static async applyRating(ratedUserId: string, stars: number, tags: string[]): Promise<void> {
    if (!(await AuthService.getStatsRaw(ratedUserId))) {
      await this.recompute(ratedUserId); // already includes this rating
      return;
    }
    const inc: Record<string, number> = { ratingCount: 1, [`ratingBreakdown.${stars}`]: 1 };
    for (const t of tags) inc[`ratingTags.${t}`] = (inc[`ratingTags.${t}`] || 0) + 1;
    await AuthService.applyStats(ratedUserId, { inc });
    const c = await AuthService.getStatsRaw(ratedUserId);
    if (c) await AuthService.applyStats(ratedUserId, { set: { ratingAvg: averageOf(c.ratingBreakdown) } });
  }

  /** Counters from the source data. Safe to run any number of times. */
  static async compute(userId: string): Promise<ProfileCounters> {
    const c = emptyCounters();
    for (const o of await OrderService.listFor(userId)) {
      if (o.status !== 'RELEASED') continue;
      if (o.hostUserId === userId) c.completedAsHost++;
      else if (o.guestUserId === userId) c.completedAsGuest++;
      else continue;
      c.completedOrders++;
    }
    for (const r of await RatingService.allFor(userId)) {
      c.ratingCount++;
      c.ratingBreakdown[String(r.stars) as StarKey]++;
      for (const t of r.tags || []) c.ratingTags[t] = (c.ratingTags[t] || 0) + 1;
    }
    c.ratingAvg = averageOf(c.ratingBreakdown);
    return c;
  }

  static async recompute(userId: string): Promise<ProfileCounters> {
    const c = await this.compute(userId);
    await AuthService.applyStats(userId, { set: { ...c } });
    return c;
  }

  /** Stored counters, computed and stored first if this user has none yet. */
  static async get(userId: string): Promise<ProfileCounters> {
    const raw = await AuthService.getStatsRaw(userId);
    return (raw as ProfileCounters | null) ?? (await this.recompute(userId));
  }
}
