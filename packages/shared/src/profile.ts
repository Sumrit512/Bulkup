/**
 * Profile stats, rating summary, badges and review types. Pure functions: the server and the app read the same numbers.
 */

export const RATING_NEW_BELOW = 3;
export const MILESTONES = [1, 5, 10, 25, 50] as const;
export const TOP_RATED = { minAvg: 4.5, minCount: 10 } as const;
export const REVIEWS_PAGE_SIZE = 5;

export type StarKey = '1' | '2' | '3' | '4' | '5';

/** The counters kept on the User document. All optional there: an old user has none until they are computed. */
export interface ProfileCounters {
  completedOrders: number;
  completedAsHost: number;
  completedAsGuest: number;
  ratingAvg: number;
  ratingCount: number;
  ratingBreakdown: Record<StarKey, number>;
  ratingTags: Record<string, number>;
}

export const emptyCounters = (): ProfileCounters => ({
  completedOrders: 0,
  completedAsHost: 0,
  completedAsGuest: 0,
  ratingAvg: 0,
  ratingCount: 0,
  ratingBreakdown: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 },
  ratingTags: {},
});

/** Average of a star breakdown, one decimal. 0 when there are no ratings. */
export function averageOf(b: Record<StarKey, number>): number {
  let n = 0;
  let sum = 0;
  for (const k of ['1', '2', '3', '4', '5'] as StarKey[]) {
    n += b[k] || 0;
    sum += (b[k] || 0) * Number(k);
  }
  return n ? Math.round((sum / n) * 10) / 10 : 0;
}

export interface RatingSummary {
  /** Fewer than RATING_NEW_BELOW ratings: show "New" instead of an average. */
  isNew: boolean;
  avg: number | null;
  count: number;
  /** 5 stars first. pct is 0..100 of all ratings. */
  distribution: Array<{ stars: 5 | 4 | 3 | 2 | 1; count: number; pct: number }>;
  topTags: Array<{ tag: string; count: number }>;
}

export function summarizeRatings(c: ProfileCounters, topN = 3): RatingSummary {
  const count = c.ratingCount;
  return {
    isNew: count < RATING_NEW_BELOW,
    avg: count < RATING_NEW_BELOW ? null : c.ratingAvg,
    count,
    distribution: ([5, 4, 3, 2, 1] as const).map((stars) => {
      const n = c.ratingBreakdown[String(stars) as StarKey] || 0;
      return { stars, count: n, pct: count ? Math.round((n / count) * 100) : 0 };
    }),
    topTags: Object.entries(c.ratingTags)
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, topN)
      .map(([tag, count]) => ({ tag, count })),
  };
}

export interface ProfileBadge {
  key: string;
  label: string;
  kind: 'milestone' | 'top_rated';
}

/** Milestones at 1, 5, 10, 25 and 50 completed orders, plus "Top rated" (4.5 or more with at least 10 ratings). */
export function earnedBadges(c: ProfileCounters): ProfileBadge[] {
  const out: ProfileBadge[] = MILESTONES.filter((m) => c.completedOrders >= m).map((m) => ({
    key: `orders-${m}`,
    label: m === 1 ? 'First order' : `${m} orders`,
    kind: 'milestone' as const,
  }));
  if (c.ratingCount >= TOP_RATED.minCount && c.ratingAvg >= TOP_RATED.minAvg) out.push({ key: 'top-rated', label: 'Top rated', kind: 'top_rated' });
  return out;
}

/** What the profile screens show. No phone number, no email. */
export interface ProfileStatsView {
  completedOrders: number;
  completedAsHost: number;
  completedAsGuest: number;
  totalSaved: number;
  memberSince: string | Date | null;
  phoneVerified: boolean;
  rating: RatingSummary;
  badges: ProfileBadge[];
}

export function buildProfileStats(
  c: ProfileCounters,
  extra: { totalSaved: number; memberSince: string | Date | null; phoneVerified: boolean }
): ProfileStatsView {
  return {
    completedOrders: c.completedOrders,
    completedAsHost: c.completedAsHost,
    completedAsGuest: c.completedAsGuest,
    totalSaved: extra.totalSaved,
    memberSince: extra.memberSince,
    phoneVerified: extra.phoneVerified,
    rating: summarizeRatings(c),
    badges: earnedBadges(c),
  };
}

export interface ReviewEntry {
  id: string;
  stars: number;
  tags: string[];
  comment: string;
  /** First name only. */
  raterFirstName: string;
  createdAt: string | Date;
}

export interface ReviewsPage {
  items: ReviewEntry[];
  /** Pass back to get the next page; null on the last one. */
  nextCursor: string | null;
  total: number;
}

/** Payload of the recipient-only "review" chat card. */
export interface ReviewCardPayload {
  ratingId: string;
  stars: number;
  tags: string[];
  comment: string;
  raterName: string;
}

/** Socket event: you were just rated (for the in-app toast). */
export const RATING_RECEIVED_EVENT = 'rating:received';
export interface RatingReceivedEvent {
  pairId: string;
  raterName: string;
  stars: number;
}
