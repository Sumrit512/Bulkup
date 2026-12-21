/**
 * One-off backfill of the profile counters kept on the User document
 * (completedOrders, completedAsHost, completedAsGuest, ratingAvg, ratingCount, ratingBreakdown, ratingTags),
 * recomputed from the existing orders and ratings. Safe to run more than once: it sets, it never adds.
 *
 * Run from apps/server:
 *   npx tsx scripts/backfill-profile-stats.ts            -> dry run against the database in MONGODB_URI: prints what would change
 *   npx tsx scripts/backfill-profile-stats.ts --apply    -> writes the counters
 * Without MONGODB_URI it works on the in-memory store (which is empty in a fresh process, so it only reports 0 users).
 * Do NOT point it at the shared Atlas database until the owner says so.
 */
import 'dotenv/config';
import { connectDB, disconnectDB } from '../src/config/db';
import { AuthService } from '../src/services/authService';
import { ProfileStatsService } from '../src/services/profileStatsService';

(async () => {
  const apply = process.argv.includes('--apply');
  const connected = await connectDB();
  console.log(`[backfill] ${connected ? 'MongoDB' : 'in-memory'} store, ${apply ? 'APPLY' : 'dry run (add --apply to write)'}`);
  const ids = await AuthService.listUserIds();
  let changed = 0;
  for (const id of ids) {
    const next = await ProfileStatsService.compute(id);
    const before = await AuthService.getStatsRaw(id);
    const same =
      before &&
      before.completedOrders === next.completedOrders &&
      before.completedAsHost === next.completedAsHost &&
      before.completedAsGuest === next.completedAsGuest &&
      before.ratingCount === next.ratingCount &&
      before.ratingAvg === next.ratingAvg &&
      JSON.stringify(before.ratingBreakdown) === JSON.stringify(next.ratingBreakdown) &&
      JSON.stringify(before.ratingTags) === JSON.stringify(next.ratingTags);
    if (same) continue;
    changed++;
    console.log(`  ${id}: orders ${next.completedOrders} (host ${next.completedAsHost}, guest ${next.completedAsGuest}), ratings ${next.ratingCount}, avg ${next.ratingAvg}`);
    if (apply) await ProfileStatsService.recompute(id);
  }
  console.log(`[backfill] ${ids.length} users, ${changed} ${apply ? 'updated' : 'would be updated'}`);
  await disconnectDB();
  process.exit(0);
})().catch((err) => {
  console.error('[backfill] failed:', err);
  process.exit(1);
});
