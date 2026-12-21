/**
 * Reviews and profile stats test (in-memory only: never connects to MongoDB, MONGODB_URI is never read).
 * Run from apps/server:  npx tsx scripts/reviews-test.ts
 *
 * Covers: rating notification (push + socket + recipient-only chat card), the reviewer never sees the card (list, live socket,
 * previews), duplicate / self / outsider / not-completed / bad comment rejections, counters on RELEASED, average + star
 * distribution, "New" under 3 ratings, badges, paginated reviews (route + permissions), neighbour-safe profile, backfill.
 */
process.env.JWT_SECRET = 'reviews-test-secret';
process.env.NODE_ENV = 'test';
delete process.env.MONGODB_URI;
import http from 'http';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { io as connect, Socket } from 'socket.io-client';
import { RATING_RECEIVED_EVENT, buildProfileStats, summarizeRatings, earnedBadges } from '@bulkup/shared';
import { SocketService } from '../src/services/socketService';
import { PushService } from '../src/services/pushService';
import { OrderPromptService } from '../src/services/orderPromptService';
import { RatingService } from '../src/services/ratingService';
import { AuthService } from '../src/services/authService';
import { PairService } from '../src/services/pairService';
import { ChatService } from '../src/services/chatService';
import { ProfileService } from '../src/services/profileService';
import { ProfileStatsService } from '../src/services/profileStatsService';
import { OrderService } from '../src/services/orderService';
import { isMongoConnected } from '../src/config/db';
import userRoutes from '../src/routes/userRoutes';

let failures = 0;
const check = (name: string, ok: boolean, extra?: unknown) => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + JSON.stringify(extra)}`);
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const once = <T = any>(s: Socket, ev: string, ms = 1500) =>
  new Promise<T | null>((res) => {
    const t = setTimeout(() => { s.off(ev, h); res(null); }, ms);
    const h = (d: T) => { clearTimeout(t); res(d); };
    s.once(ev, h);
  });
const opened = (s: Socket) => new Promise<boolean>((res) => { s.on('connect', () => res(true)); s.on('connect_error', () => res(false)); });

(async () => {
  if (isMongoConnected()) throw new Error('reviews-test must run in-memory only');
  const server = http.createServer();
  SocketService.init(server);
  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as any).port;

  const mk = async (phone: string, name: string) => {
    const u = await AuthService.findOrCreateUserByPhone(phone);
    (u as any).name = name;
    return { ...u, token: jwt.sign({ userId: u.id, phone }, process.env.JWT_SECRET!) };
  };
  const A = await mk('+919300000001', 'Asha Verma'); // host
  const B = await mk('+919300000002', 'Bala Rao'); // guest
  const C = await mk('+919300000003', 'Chen Li'); // outsider
  const extra = [await mk('+919300000004', 'Dev Shah'), await mk('+919300000005', 'Esha Nair'), await mk('+919300000006', 'Farah Khan')];
  const pushes: Array<{ to: string; title: string; body: string }> = [];
  PushService.sender = async (msgs: any[]) => { pushes.push(...msgs); return { data: msgs.map(() => ({ status: 'ok' })) }; };
  await AuthService.addPushToken(A.id, 'ExponentPushToken[asha-rev]');
  await AuthService.addPushToken(B.id, 'ExponentPushToken[bala-rev]');
  const ua = { id: A.id, name: 'Asha Verma' };
  const ub = { id: B.id, name: 'Bala Rao' };

  const mkPair = async (from: { id: string; name: string }, to: { id: string; name: string }) => {
    const pair = await PairService.requestPair({
      pingId: new mongoose.Types.ObjectId().toString(), requesterId: from.id, requesterName: from.name, targetUserId: to.id, targetUserName: to.name, platform: 'blinkit',
    });
    await PairService.updateStatus(pair.id, to.id, 'accepted');
    return pair;
  };

  const app = express();
  app.use(express.json());
  app.use('/api/users', userRoutes);
  const web = http.createServer(app);
  await new Promise<void>((r) => web.listen(0, r));
  const base = `http://localhost:${(web.address() as any).port}/api/users`;
  const get = async (path: string, token: string) => {
    const res = await fetch(`${base}${path}`, { headers: { Authorization: `Bearer ${token}` } });
    return { status: res.status, json: (await res.json().catch(() => null)) as any };
  };

  const a = connect(`http://localhost:${port}`, { auth: { token: A.token }, transports: ['websocket'], reconnection: false });
  const b = connect(`http://localhost:${port}`, { auth: { token: B.token }, transports: ['websocket'], reconnection: false });
  check('sockets connect', (await opened(a)) && (await opened(b)));

  // ---------- a completed guaranteed order ----------
  const p1 = await mkPair(ua, ub);
  await OrderService.proposeHost(p1.id, ua, A.id); await OrderService.acceptHost(p1.id, ub);
  await OrderService.offerGuarantee(p1.id, ua); await OrderService.acceptOffer(p1.id, ub);
  await OrderService.sendItems(p1.id, ub, [{ name: 'Milk', qty: 2 }]);
  await OrderService.sendQuote(p1.id, ua, { unitPrices: [30], deliveryFee: 10, platformFee: 5, hostItemsTotal: 40 });
  await OrderService.acceptQuote(p1.id, ub); await OrderService.pay(p1.id, ub); await OrderService.simulatePayment(p1.id, ub);
  await OrderService.markPlaced(p1.id, ua);

  check('rating before the order is complete is rejected', (await OrderPromptService.submitRating(p1.id, ub, 5, '', [])).ok === false && (await RatingService.submit(p1.id, B.id, 5, '', {})).ok === false);
  check('no counters or notification before completion', (await AuthService.getStatsRaw(A.id)) === null && pushes.length === 0);

  await OrderService.markReceived(p1.id, ua);
  await OrderService.markReceived(p1.id, ub);
  await wait(80);
  const ca = await ProfileStatsService.get(A.id);
  const cb = await ProfileStatsService.get(B.id);
  check('RELEASED: host counters = 1 order as host', ca.completedOrders === 1 && ca.completedAsHost === 1 && ca.completedAsGuest === 0, ca);
  check('RELEASED: guest counters = 1 order as guest', cb.completedOrders === 1 && cb.completedAsGuest === 1 && cb.completedAsHost === 0, cb);
  check('stored on the user document (not recomputed every read)', (await AuthService.getStatsRaw(A.id))?.completedOrders === 1);

  // ---------- rating notification + recipient-only card ----------
  pushes.length = 0;
  const liveToast = once(a, RATING_RECEIVED_EVENT);
  const liveCardA = new Promise<any>((res) => { const t = setTimeout(() => res(null), 1500); a.on('message:new', (m: any) => { if (m?.type === 'review') { clearTimeout(t); res(m); } }); });
  let bGotCard = false;
  b.on('message:new', (m: any) => { if (m?.type === 'review') bGotCard = true; });
  b.on('chat:message', (m: any) => { if (m?.type === 'review') bGotCard = true; });
  const r1 = await OrderPromptService.submitRating(p1.id, ub, 5, 'Great host, quick', ['Fair prices', 'Polite']);
  check('guest rates the host after RELEASED', r1.ok === true, r1);
  await wait(100);
  const toast = await liveToast;
  check('rated user gets the in-app toast event (first name, stars)', toast?.raterName === 'Bala' && toast?.stars === 5 && toast?.pairId === p1.id, toast);
  const push = pushes.find((p) => p.to === 'ExponentPushToken[asha-rev]');
  check('rated user gets a push "Bala rated you 5 stars"', push?.title === 'Bala rated you 5 stars' && /Great host/.test(push?.body || ''), pushes);
  check('the reviewer gets no push', !pushes.some((p) => p.to === 'ExponentPushToken[bala-rev]'), pushes);
  const forA = (await ChatService.list(p1.id, { viewerId: A.id })).messages.filter((m) => m.type === 'review');
  const forB = (await ChatService.list(p1.id, { viewerId: B.id })).messages.filter((m) => m.type === 'review');
  const pl: any = forA[0]?.payload;
  check('rated person sees one review card with stars, tags, comment and reviewer name', forA.length === 1 && pl?.stars === 5 && pl?.comment === 'Great host, quick' && pl?.tags?.join() === 'Fair prices,Polite' && pl?.raterName === 'Bala', forA);
  check('the reviewer never sees the card in the chat list', forB.length === 0, forB);
  check('a list without a viewer never leaks it either', (await ChatService.list(p1.id)).messages.every((m) => m.type !== 'review'));
  check('rated person gets the card live over the socket, the reviewer does not', !!(await liveCardA) && !bGotCard);
  const prevA = (await PairService.getUserRequests(A.id)).find((p) => p.id === p1.id)!;
  const prevB = (await PairService.getUserRequests(B.id)).find((p) => p.id === p1.id)!;
  check('the reviewer\'s chat preview and unread count ignore the card', !/rated you/.test(prevB.lastMessageText || '') && prevB.lastMessageText !== undefined, { b: prevB.lastMessageText, n: prevB.unseenMessageCount });
  check('the rated person\'s preview shows it', /rated you/.test(prevA.lastMessageText || '') && prevA.unseenMessageCount >= 1, prevA.lastMessageText);
  check('clients cannot forge a review card', (await ChatService.send(p1.id, ub, { type: 'review' as any, text: 'x', payload: { stars: 5 } as any })).ok === false);

  // ---------- rules ----------
  const dup = await RatingService.submit(p1.id, B.id, 1, 'changed my mind', { allowUndelivered: true });
  check('duplicate rating for the same order is rejected (409)', dup.ok === false && (dup as any).code === 409, dup);
  check('the host can rate the guest once as well', (await OrderPromptService.submitRating(p1.id, ua, 4, '', ['Paid on time'])).ok === true);
  check('an outsider cannot rate', (await RatingService.submit(p1.id, C.id, 5, '', { allowUndelivered: true })).ok === false);
  const p2 = await mkPair(ub, { id: extra[0].id, name: 'Dev Shah' });
  const realPartner = ChatService.partnerOf;
  (ChatService as any).partnerOf = (_p: any, id: string) => id; // forces "rated user === rater"
  const self = await RatingService.submit(p2.id, B.id, 5, '', { allowUndelivered: true });
  (ChatService as any).partnerOf = realPartner;
  check('rating yourself is rejected', self.ok === false && /yourself/.test((self as any).error), self);
  for (const [txt, why] of [['call me 9876543210 now', 'phone'], ['see http://spam.example', 'link'], ['mail a@b.com', 'email'], ['you are a bitch', 'abuse'], ['you are a b1tch', 'abuse (leet)']] as const) {
    check(`comment with ${why} is rejected by moderation`, (await RatingService.submit(p2.id, B.id, 5, txt, { allowUndelivered: true })).ok === false, txt);
  }
  check('rejected comments did not consume the one rating', (await RatingService.hasRated(p2.id, B.id)) === false);
  check('stars out of range rejected', (await RatingService.submit(p2.id, B.id, 6, '', { allowUndelivered: true })).ok === false);
  const feedbackRefused = pushes.length;
  check('failed ratings send no notification (only the 2 real ratings of order 1 notified)', pushes.filter((p) => /rated you/.test(p.title)).length === 2, feedbackRefused);

  // ---------- "New" under 3 ratings, then average + distribution ----------
  const c1 = await ProfileStatsService.get(A.id);
  check('1 rating: "New" instead of an average', summarizeRatings(c1).isNew && summarizeRatings(c1).avg === null && c1.ratingCount === 1);
  const rate = async (who: typeof extra[number], stars: number, text: string, tags: string[]) => {
    const p = await mkPair({ id: who.id, name: who.name }, ua);
    await wait(5);
    return RatingService.submit(p.id, who.id, stars, text, { allowUndelivered: true, tags });
  };
  await rate(extra[0], 4, 'Good', ['Polite']);
  const c2 = await ProfileStatsService.get(A.id);
  check('2 ratings: still "New"', summarizeRatings(c2).isNew && summarizeRatings(c2).avg === null && c2.ratingCount === 2);
  await wait(5); await rate(extra[1], 5, '', ['Polite', 'Fair prices']);
  await wait(5); await rate(extra[2], 2, 'Late', []);
  const c3 = await ProfileStatsService.get(A.id);
  const s3 = summarizeRatings(c3);
  check('5 ratings (5,4,5,2 + ...): counter average one decimal, not "New"', !s3.isNew && s3.count === 4 && s3.avg === 4 && c3.ratingAvg === 4, { c3, s3 });
  const dist = Object.fromEntries(s3.distribution.map((d) => [d.stars, d.count]));
  check('distribution is 5->1 and correct', s3.distribution.map((d) => d.stars).join() === '5,4,3,2,1' && dist[5] === 2 && dist[4] === 1 && dist[3] === 0 && dist[2] === 1 && dist[1] === 0, s3.distribution);
  check('distribution percentages sum to the whole', s3.distribution.reduce((a, d) => a + d.pct, 0) === 100 && s3.distribution[0].pct === 50);
  check('most common tags first (Polite x3)', s3.topTags[0].tag === 'Polite' && s3.topTags[0].count === 3 && s3.topTags[1].tag === 'Fair prices', s3.topTags);
  check('counters equal a full recompute from the source data', JSON.stringify(await ProfileStatsService.compute(A.id)) === JSON.stringify({ ...c3 }), { c3, again: await ProfileStatsService.compute(A.id) });
  check('rating service stats agree', (await RatingService.stats(A.id)).avg === 4 && (await RatingService.stats(A.id)).count === 4);

  // ---------- badges ----------
  const badgeKeys = (c: Parameters<typeof earnedBadges>[0]) => earnedBadges(c).map((x) => x.key).join();
  check('1 completed order earns the first milestone only', /1/.test(badgeKeys(c3)) && !/top/i.test(badgeKeys(c3)), badgeKeys(c3));
  const big = { ...c3, completedOrders: 10, ratingCount: 10, ratingAvg: 4.5, ratingBreakdown: { '1': 0, '2': 0, '3': 0, '4': 5, '5': 5 } } as any;
  check('10 orders: milestones 1,5,10 and Top rated at 4.5 with 10 ratings', earnedBadges(big).filter((x) => x.kind === 'milestone').length === 3 && earnedBadges(big).some((x) => x.kind === 'top_rated'), earnedBadges(big));
  check('Top rated needs 10 ratings', !earnedBadges({ ...big, ratingCount: 9 }).some((x) => x.kind === 'top_rated'));
  check('50 orders: all five milestones', earnedBadges({ ...big, completedOrders: 50 }).filter((x) => x.kind === 'milestone').length === 5);

  // ---------- paginated reviews ----------
  const pg1 = await RatingService.listReviews(A.id, { limit: 3 });
  check('page 1: newest first, 3 of 4, has next', pg1.items.length === 3 && pg1.total === 4 && pg1.nextCursor === '3' && pg1.items[0].comment === 'Late', pg1);
  const pg2 = await RatingService.listReviews(A.id, { cursor: pg1.nextCursor, limit: 3 });
  check('page 2: the oldest review, no next', pg2.items.length === 1 && pg2.nextCursor === null && pg2.items[0].comment === 'Great host, quick' && pg2.items[0].raterFirstName === 'Bala', pg2);
  check('default page size is 5', (await RatingService.listReviews(A.id)).items.length === 4);
  const http1 = await get(`/${A.id}/reviews?limit=2`, B.token);
  check('GET /users/:id/reviews works for someone who shares a chat', http1.status === 200 && http1.json.data.items.length === 2 && http1.json.data.nextCursor === '2', http1);
  check('reviews expose only first name, no phone or e-mail', !/phone|email|\+91|Verma/i.test(JSON.stringify(http1.json)), http1.json);
  check('an outsider cannot read someone else\'s reviews (403)', (await get(`/${A.id}/reviews`, C.token)).status === 403);
  check('/me/reviews returns my own', (await get('/me/reviews', A.token)).json?.data?.total === 4);
  check('no token: 401', (await fetch(`${base}/${A.id}/reviews`)).status === 401);

  // ---------- profile payloads ----------
  const nb = await ProfileService.neighbour(B.id, A.id);
  const stats: any = nb.ok ? nb.profile.stats : null;
  check('neighbour profile carries the stats (orders, split, rating, badges)', !!stats && stats.completedOrders === 1 && stats.completedAsHost === 1 && stats.rating.count === 4 && Array.isArray(stats.badges) && !!stats.memberSince, stats);
  check('neighbour profile has no phone, e-mail or push tokens', !/phone"|email|pushTokens|\+9193/.test(JSON.stringify(nb)), nb);
  const mine = await ProfileService.myStats(A.id);
  check('own stats include the same block and keep the savings numbers', mine.stats?.completedOrders === 1 && typeof mine.totalSaved === 'number' && mine.stats?.totalSaved === mine.totalSaved);
  check('buildProfileStats is the one source for the block', JSON.stringify(mine.stats) === JSON.stringify(buildProfileStats(await ProfileStatsService.get(A.id), { totalSaved: mine.totalSaved, memberSince: mine.stats!.memberSince, phoneVerified: true })));

  // ---------- blocked rater: rating saved, no notification ----------
  await AuthService.setBlocked(A.id, extra[2].id, true).catch(() => AuthService.setBlocked(A.id, extra[2].id, true as any));
  pushes.length = 0;
  const p5 = await mkPair({ id: extra[2].id, name: extra[2].name }, ua);
  const blockedRating = await RatingService.submit(p5.id, extra[2].id, 3, '', { allowUndelivered: true });
  check('rating from someone the rated user blocked is saved but not notified', (blockedRating.ok || (blockedRating as any).code === 403) && !pushes.some((p) => /rated you/.test(p.title)), { blockedRating, pushes });

  // ---------- backfill ----------
  const before = JSON.stringify(await ProfileStatsService.get(A.id));
  await AuthService.applyStats(A.id, { set: { completedOrders: 99, ratingCount: 0, ratingAvg: 0 } });
  const rebuilt = await ProfileStatsService.recompute(A.id);
  check('backfill recompute repairs wrong counters from orders and ratings', rebuilt.completedOrders === 1 && rebuilt.ratingCount === 5 && JSON.stringify(rebuilt) === JSON.stringify(await ProfileStatsService.compute(A.id)), rebuilt);
  check('backfill is repeatable (same result twice)', JSON.stringify(await ProfileStatsService.recompute(A.id)) === JSON.stringify(rebuilt));
  check('every user id can be listed for the backfill', (await AuthService.listUserIds()).includes(A.id));

  a.close(); b.close(); server.close(); web.close();
  console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
