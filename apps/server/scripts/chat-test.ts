/**
 * Two-client chat integration test (in-memory mode, no MongoDB needed).
 * Run from apps/server:  npx tsx scripts/chat-test.ts
 */
process.env.JWT_SECRET = 'chat-test-secret';
import http from 'http';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { io as connect, Socket } from 'socket.io-client';
import { POOL_DURATION_MINUTES, SOCKET_EVENTS as EV, calculateCart, calculateSavings, getQuickReplies } from '@bulkup/shared';
import { SocketService } from '../src/services/socketService';
import { AuthService } from '../src/services/authService';
import { PairService } from '../src/services/pairService';
import { ChatService, chatMemory } from '../src/services/chatService';
import { ProfileService } from '../src/services/profileService';
import { RatingService } from '../src/services/ratingService';
import { CartService } from '../src/services/cartService';
import { ModerationService } from '../src/services/moderationService';
import { PushService } from '../src/services/pushService';
import { connectTestDB, isMongoConnected } from '../src/config/db';
import { ChatMessageModel } from '../src/models/ChatMessage';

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
const emitAck = (s: Socket, ev: string, data: any) =>
  new Promise<any>((res) => s.timeout(2000).emit(ev, data, (err: any, r: any) => res(err ? { ok: false, error: 'timeout' } : r)));
const sock = (port: number, token?: string) =>
  connect(`http://localhost:${port}`, { auth: token ? { token } : {}, transports: ['websocket'], reconnection: false });
const opened = (s: Socket) => new Promise<boolean>((res) => { s.on('connect', () => res(true)); s.on('connect_error', () => res(false)); });

/** Optional real-MongoDB mode. Reads TEST_MONGODB_URI only, and only for databases named test*. */
async function setupMongo(): Promise<boolean> {
  const uri = process.env.TEST_MONGODB_URI?.trim();
  if (!uri) {
    console.log('SKIP  TEST_MONGODB_URI is not set: running against the in-memory store only.\n');
    return false;
  }
  let dbName = '';
  try {
    dbName = decodeURIComponent(new URL(uri).pathname.replace(/^\//, '').split('/')[0] || '');
  } catch {
    /* fall through */
  }
  if (!dbName.startsWith('test')) {
    console.error(`REFUSING to run: database name "${dbName}" must start with "test". MONGODB_URI is never used by this script.`);
    process.exit(2);
  }
  await connectTestDB(uri);
  await mongoose.connection.dropDatabase(); // safe: name verified above
  await ChatMessageModel.syncIndexes();
  console.log(`Running against MongoDB database "${dbName}" (dropped at start and end).\n`);
  return true;
}

(async () => {
  const usingMongo = await setupMongo();
  const server = http.createServer();
  SocketService.init(server);
  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as any).port;

  const mk = async (phone: string, name: string) => {
    const u = await AuthService.findOrCreateUserByPhone(phone);
    if (!usingMongo) (u as any).name = name;
    else await AuthService.updateProfile(u.id, { name });
    return { ...u, token: jwt.sign({ userId: u.id, phone }, process.env.JWT_SECRET!) };
  };
  const A = await mk('+919000000001', 'Asha');
  const B = await mk('+919000000002', 'Bala');
  const C = await mk('+919000000003', 'Chen');
  const pair = await PairService.requestPair({
    pingId: new mongoose.Types.ObjectId().toString(), requesterId: A.id, requesterName: 'Asha', targetUserId: B.id, targetUserName: 'Bala', platform: 'blinkit',
  });

  // 1. unauthenticated / bad token
  check('socket without token rejected', !(await opened(sock(port))));
  check('socket with bad token rejected', !(await opened(sock(port, 'nope'))));

  // 2. sent -> delivered -> read
  const a = sock(port, A.token);
  check('A connects', await opened(a));
  const ack1 = await emitAck(a, EV.messageSend, { pairId: pair.id, clientId: 'client-id-0001', type: 'text', text: 'hello', status: 'read', senderId: 'evil' });
  check('send acked, status sent (B offline), client status ignored', ack1.ok && ack1.message.status === 'sent' && ack1.message.senderId === A.id, ack1);
  const deliveredP = once(a, EV.messageStatus);
  const b = sock(port, B.token);
  const newP = once(b, EV.messageNew);
  check('B connects', await opened(b));
  const del = await deliveredP;
  check('A told delivered when B connects', del?.status === 'delivered' && del.messageIds.includes(ack1.message.id), del);
  const readP = once(a, EV.messageStatus);
  const ack2 = await emitAck(b, EV.chatRead, { pairId: pair.id, upToMessageId: ack1.message.id });
  const rd = await readP;
  check('B read -> A told read', ack2.ok && rd?.status === 'read', rd);
  void newP;

  // live delivery when partner online
  const incoming = once(b, EV.messageNew);
  const ack3 = await emitAck(a, EV.messageSend, { pairId: pair.id, clientId: 'client-id-0002', type: 'text', text: 'second' });
  check('online partner: delivered immediately', ack3.message.status === 'delivered', ack3);
  check('B receives message:new', (await incoming)?.id === ack3.message.id);

  // 3. typing
  const typ = once(a, EV.typingStart);
  b.emit(EV.typingStart, { pairId: pair.id });
  check('typing:start relayed', (await typ)?.pairId === pair.id);
  await wait(1100);
  const stop = once(a, EV.typingStop);
  b.emit(EV.typingStop, { pairId: pair.id });
  check('typing:stop relayed', (await stop)?.pairId === pair.id);

  // 4. duplicates on retry
  const dup = await emitAck(a, EV.messageSend, { pairId: pair.id, clientId: 'client-id-0002', type: 'text', text: 'second' });
  const all = await ChatService.list(pair.id);
  check('same clientId returns same message', dup.ok && dup.message.id === ack3.message.id);
  check('no duplicate stored', all.messages.filter((m) => m.clientId === 'client-id-0002').length === 1);

  // 5. cards + validation
  const items = await emitAck(a, EV.messageSend, { pairId: pair.id, clientId: 'client-id-0003', type: 'items', payload: { items: [{ name: 'Milk', qty: 2, price: 30 }], total: 1 } });
  check('items card total recomputed server side', items.ok && items.message.payload.total === 60, items);
  check('21 items rejected', !(await emitAck(a, EV.messageSend, { pairId: pair.id, type: 'items', payload: { items: Array.from({ length: 21 }, () => ({ name: 'x', qty: 1, price: 1 })) } })).ok);
  check('2001 chars rejected', !(await emitAck(a, EV.messageSend, { pairId: pair.id, type: 'text', text: 'x'.repeat(2001) })).ok);
  await emitAck(b, EV.messageSend, { pairId: pair.id, clientId: 'client-id-0004', type: 'items', payload: { items: [{ name: 'Eggs', qty: 1, price: 90 }] } });
  const split = await emitAck(a, EV.messageSend, { pairId: pair.id, clientId: 'client-id-0005', type: 'split' });
  check('split = 60+6 / 90+6', split.ok && split.message.payload.shares[0].total === 66 && split.message.payload.shares[1].total === 96, split);

  // 6. non member
  const c = sock(port, C.token);
  check('C connects', await opened(c));
  check('non-member cannot send', !(await emitAck(c, EV.messageSend, { pairId: pair.id, type: 'text', text: 'hi' })).ok);
  check('non-member cannot read-receipt', !(await emitAck(c, EV.chatRead, { pairId: pair.id, upToMessageId: ack3.message.id })).ok);
  check('non-member cannot see presence', !(await emitAck(c, EV.presenceGet, { pairId: pair.id })).ok);
  check('non-member cannot delete', !(await emitAck(c, EV.messageDelete, { pairId: pair.id, messageId: ack3.message.id })).ok);
  c.emit('pair:join', pair.id);
  const leak = once(c, EV.typingStart, 600);
  b.emit(EV.typingStart, { pairId: pair.id });
  check('non-member gets no typing events', (await leak) === null);
  check('assertMember false for non-member', (await ChatService.assertMember(pair.id, C.id)) === null);

  // 7. delete
  check('recipient cannot delete sender message', !(await emitAck(b, EV.messageDelete, { pairId: pair.id, messageId: ack3.message.id })).ok);
  const delEv = once(b, EV.messageDelete);
  check('sender deletes', (await emitAck(a, EV.messageDelete, { pairId: pair.id, messageId: ack3.message.id })).ok);
  check('delete broadcast to partner', (await delEv)?.messageId === ack3.message.id);
  const afterDel = (await ChatService.list(pair.id)).messages.find((m) => m.id === ack3.message.id)!;
  check('deleted text blanked', afterDel.deletedAt != null && afterDel.text === '');

  // 8. presence
  const pres = once(a, EV.presenceUpdate);
  b.disconnect();
  const p = await pres;
  check('A sees B offline with lastSeenAt', p?.online === false && !!p.lastSeenAt, p);
  const pg = await emitAck(a, EV.presenceGet, { pairId: pair.id });
  check('presence:get returns last seen', pg.ok && pg.online === false && !!pg.lastSeenAt, pg);

  // 9. legacy + pagination
  chatMemory.unshift({ id: 'legacy-1', pairRequestId: pair.id, senderId: B.id, senderName: 'Bala', text: 'old', createdAt: new Date(0) } as any);
  const full = (await ChatService.list(pair.id)).messages;
  const legacy = full.find((m) => m.id === 'legacy-1')!;
  check('legacy message = text/read', legacy.type === 'text' && legacy.status === 'read');
  const page1 = await ChatService.list(pair.id, { limit: 3 });
  const page2 = await ChatService.list(pair.id, { limit: 3, before: page1.messages[0].id });
  check('pagination pages are disjoint and ordered', page1.messages.length === 3 && page1.hasMore && !page2.messages.some((m) => page1.messages.find((x) => x.id === m.id)));

  // ---------- mongo only: unique clientId index ----------
  if (usingMongo) {
    const idx = await ChatMessageModel.collection.indexes();
    const uq = idx.find((i: any) => i.unique && i.key.pairRequestId === 1 && i.key.clientId === 1);
    check('unique clientId index exists', !!uq, idx);
    let dupBlocked = false;
    try {
      await ChatMessageModel.collection.insertMany([
        { pairRequestId: pair.id, senderId: A.id, senderName: 'x', clientId: 'dup-client-id-1', text: 'a', createdAt: new Date() },
        { pairRequestId: pair.id, senderId: A.id, senderName: 'x', clientId: 'dup-client-id-1', text: 'b', createdAt: new Date() },
      ]);
    } catch (e: any) {
      dupBlocked = e?.code === 11000;
    }
    check('index rejects a duplicate (pair, clientId)', dupBlocked);
    const nulls = await ChatMessageModel.collection.insertMany([
      { pairRequestId: pair.id, senderId: A.id, senderName: 'x', text: 'legacy1', createdAt: new Date() },
      { pairRequestId: pair.id, senderId: A.id, senderName: 'x', text: 'legacy2', createdAt: new Date() },
    ]).then(() => true, () => false);
    check('index is sparse: messages without clientId never collide', nulls);
  }

  // ---------- Phase 3: block / unblock ----------
  const fresh = async (tag: string) => {
    const X = await mk(`+9190000001${tag}1`, `Xan${tag}`);
    const Y = await mk(`+9190000001${tag}2`, `Yas${tag}`);
    const pr = await PairService.requestPair({ pingId: new mongoose.Types.ObjectId().toString(), requesterId: X.id, requesterName: `Xan${tag}`, targetUserId: Y.id, targetUserName: `Yas${tag}`, platform: 'zepto' });
    return { X, Y, pr };
  };
  {
    const { X, Y, pr } = await fresh('10');
    const x = sock(port, X.token);
    const y = sock(port, Y.token);
    await opened(x); await opened(y);
    check('block requires a shared chat', !(await ModerationService.block(X.id, C.id, true)).ok);
    check('X blocks Y', (await ModerationService.block(X.id, Y.id, true)).ok);
    const leak = once(x, EV.messageNew, 700);
    const sent = await emitAck(y, EV.messageSend, { pairId: pr.id, clientId: 'blocked-msg-0001', type: 'text', text: 'hello?' });
    check('blocked sender: save succeeds, ticks stay sent', sent.ok && sent.message.status === 'sent', sent);
    check('blocker gets no message:new', (await leak) === null);
    const xs = await ChatService.list(pr.id, { viewerId: X.id });
    const ys = await ChatService.list(pr.id, { viewerId: Y.id });
    check('blocker never sees the message', !xs.messages.some((m) => m.id === sent.message.id));
    check('blocked sender still sees own message', ys.messages.some((m) => m.id === sent.message.id));
    check('blocker cannot send while blocking', !(await emitAck(x, EV.messageSend, { pairId: pr.id, type: 'text', text: 'hi' })).ok);
    const tleak = once(x, EV.typingStart, 600);
    y.emit(EV.typingStart, { pairId: pr.id });
    check('blocker sees no typing', (await tleak) === null);
    await wait(1100);
    const tleak2 = once(y, EV.typingStart, 600);
    x.emit(EV.typingStart, { pairId: pr.id });
    check('blocked user sees no typing either', (await tleak2) === null);
    const py = await emitAck(y, EV.presenceGet, { pairId: pr.id });
    check('blocked user sees offline and no last seen', py.ok && py.online === false && py.lastSeenAt === null, py);
    const px = await emitAck(x, EV.presenceGet, { pairId: pr.id });
    check('blocker sees partner offline too', px.ok && px.online === false, px);
    // reconnect: suppressed message must not become delivered
    x.disconnect();
    await wait(200);
    const x2 = sock(port, X.token);
    await opened(x2);
    await wait(300);
    const stillSent = (await ChatService.list(pr.id, { viewerId: Y.id })).messages.find((m) => m.id === sent.message.id);
    check('reconnect does not deliver suppressed messages', stillSent?.status === 'sent', stillSent);
    check('unread badge ignores suppressed messages', ((await PairService.getUserRequests(X.id)).find((r) => r.id === pr.id)?.unseenMessageCount || 0) === 0);
    // unblock
    check('X unblocks Y', (await ModerationService.block(X.id, Y.id, false)).ok);
    const inc = once(x2, EV.messageNew);
    const after = await emitAck(y, EV.messageSend, { pairId: pr.id, clientId: 'after-unblock-01', type: 'text', text: 'hi again' });
    check('after unblock: normal delivery', after.ok && after.message.status === 'delivered' && (await inc)?.id === after.message.id, after);
    check('hidden message stays hidden after unblock', !(await ChatService.list(pr.id, { viewerId: X.id })).messages.some((m) => m.id === sent.message.id));
    x2.disconnect(); y.disconnect();
  }

  // ---------- Phase 3: mute + push (Phase 5) ----------
  {
    const { X, Y, pr } = await fresh('20');
    const pushes: any[] = [];
    PushService.sender = async (msgs) => { pushes.push(...msgs); return { data: msgs.map(() => ({ status: 'ok' })) }; };
    await AuthService.addPushToken(Y.id, 'ExponentPushToken[test-token-y]');
    const x = sock(port, X.token);
    await opened(x);
    await emitAck(x, EV.messageSend, { pairId: pr.id, clientId: 'push-msg-000001', type: 'text', text: 'a'.repeat(150) });
    await wait(150);
    check('push sent to offline partner', pushes.length === 1 && pushes[0].data.pairId === pr.id && pushes[0].title === 'Xan20', pushes);
    check('push body truncated to 100 chars', pushes[0]?.body.length <= 100);
    await emitAck(x, EV.messageSend, { pairId: pr.id, clientId: 'push-msg-000002', type: 'upi', payload: { amount: 120, upiId: 'xy@upi', payeeName: 'X' } });
    await wait(150);
    check('card push uses generic label', pushes[1]?.body === 'requested ₹120', pushes[1]);
    check('muting works', await PairService.setMuted(pr.id, Y.id, true));
    check('non-member cannot mute', !(await PairService.setMuted(pr.id, C.id, true)));
    const n = pushes.length;
    await emitAck(x, EV.messageSend, { pairId: pr.id, clientId: 'push-msg-000003', type: 'text', text: 'muted' });
    await wait(150);
    check('no push while muted', pushes.length === n);
    check('unmute works', await PairService.setMuted(pr.id, Y.id, false));
    await ModerationService.block(Y.id, X.id, true);
    await emitAck(x, EV.messageSend, { pairId: pr.id, clientId: 'push-msg-000004', type: 'text', text: 'blocked' });
    await wait(150);
    check('no push when recipient blocked sender', pushes.length === n);
    await ModerationService.block(Y.id, X.id, false);
    const y = sock(port, Y.token);
    await opened(y);
    await emitAck(x, EV.messageSend, { pairId: pr.id, clientId: 'push-msg-000005', type: 'text', text: 'online' });
    await wait(150);
    check('no push when recipient is online', pushes.length === n);
    y.disconnect();
    await wait(200);
    PushService.sender = async (msgs) => ({ data: msgs.map(() => ({ status: 'error', details: { error: 'DeviceNotRegistered' } })) });
    await emitAck(x, EV.messageSend, { pairId: pr.id, clientId: 'push-msg-000006', type: 'text', text: 'bye token' });
    await wait(200);
    check('invalid token removed', (await AuthService.getPushTokens(Y.id)).length === 0);
    x.disconnect();
  }

  // ---------- Phase 3: report ----------
  {
    const { X, pr } = await fresh('30');
    check('invalid reason rejected', !(await ModerationService.reportPair(X.id, pr.id, 'nope', '')).ok);
    check('non-member cannot report', !(await ModerationService.reportPair(C.id, pr.id, 'spam', '')).ok);
    let okCount = 0;
    for (let i = 0; i < 5; i++) if ((await ModerationService.reportPair(X.id, pr.id, 'spam', 'n')).ok) okCount++;
    const sixth: any = await ModerationService.reportPair(X.id, pr.id, 'scam', '');
    check('5 reports per hour allowed, 6th gets 429', okCount === 5 && !sixth.ok && sixth.code === 429, sixth);
  }

  // ---------- Phase 4: read receipts privacy ----------
  {
    const { X: D, Y: E, pr } = await fresh('40');
    const d = sock(port, D.token); const e = sock(port, E.token);
    await opened(d); await opened(e);
    // E (reader) has receipts OFF
    await AuthService.updateProfile(E.id, { readReceipts: false });
    const m1 = await emitAck(d, EV.messageSend, { pairId: pr.id, clientId: 'rr-msg-0000001', type: 'text', text: 'one' });
    const noEv = once(d, EV.messageStatus, 700);
    check('reader (off) mark read acked', (await emitAck(e, EV.chatRead, { pairId: pr.id, upToMessageId: m1.message.id })).ok);
    check('reader off: sender gets no read status', (await noEv) === null);
    const seen = (await ChatService.list(pr.id, { viewerId: D.id })).messages.find((m) => m.id === m1.message.id);
    check('reader off: message stays delivered, no readAt', seen?.status === 'delivered' && !seen.readAt, seen);
    check('reader off: unread badge still clears', ((await PairService.getUserRequests(E.id)).find((r) => r.id === pr.id)?.unseenMessageCount || 0) === 0);
    // both ON -> blue
    await AuthService.updateProfile(E.id, { readReceipts: true });
    const m2 = await emitAck(d, EV.messageSend, { pairId: pr.id, clientId: 'rr-msg-0000002', type: 'text', text: 'two' });
    const rd = once(d, EV.messageStatus);
    await emitAck(e, EV.chatRead, { pairId: pr.id, upToMessageId: m2.message.id });
    check('both on: sender gets read', (await rd)?.status === 'read');
    // sender OFF -> never sees blue
    await AuthService.updateProfile(D.id, { readReceipts: false });
    const m3 = await emitAck(d, EV.messageSend, { pairId: pr.id, clientId: 'rr-msg-0000003', type: 'text', text: 'three' });
    const none = once(d, EV.messageStatus, 700);
    await emitAck(e, EV.chatRead, { pairId: pr.id, upToMessageId: m3.message.id });
    check('sender off: no read event', (await none) === null);
    const listD = (await ChatService.list(pr.id, { viewerId: D.id })).messages;
    check('sender off: previously read messages show delivered', listD.filter((m) => m.senderId === D.id).every((m) => m.status !== 'read'));
    const listE = (await ChatService.list(pr.id, { viewerId: E.id })).messages;
    check('reader on keeps true state', listE.find((m) => m.id === m3.message.id)?.status === 'read');
    d.disconnect(); e.disconnect();
  }

  // ---------- Phase 6: summary over more than one page ----------
  {
    const { X, Y, pr } = await fresh('50');
    let expected = 0;
    let qty = 0;
    for (let i = 0; i < 40; i++) {
      const sender = i % 2 ? Y : X;
      const price = 10 + i;
      expected += price * 2;
      qty += 2;
      const r = await ChatService.send(pr.id, { id: sender.id, name: sender.name || 'n' }, { type: 'items', payload: { items: [{ name: `item${i}`, qty: 2, price }] }, clientId: `sum-msg-${String(i).padStart(6, '0')}` });
      if (!r.ok) throw new Error(r.error);
    }
    await ChatService.send(pr.id, { id: X.id, name: 'x' }, { type: 'status', payload: { stage: 'ordered', text: 'Order placed' }, clientId: 'sum-status-0001' });
    const page = await ChatService.list(pr.id, { limit: 30, viewerId: X.id });
    const sum = await ChatService.summary(pr.id, X.id);
    check('summary covers more than one page', page.hasMore && sum?.cartTotal === expected && sum.itemCount === qty, { sum, expected });
    check('summary stage + split', sum?.stage === 'ordered' && sum.split.total === expected + 12 && sum.perUser.length === 2, sum);
    check('summary reports mute/block state', sum?.muted === false && sum?.blockedByMe === false);
    check('non-member gets no summary', (await ChatService.summary(pr.id, C.id)) === null);
  }

  // ---------- quick replies (pure) ----------
  {
    check('qr: paired stage', JSON.stringify(getQuickReplies('paired', [])) === JSON.stringify(['Hi', 'Want to combine carts?', 'What are you ordering?']));
    check('qr: items stage', getQuickReplies('items', [])[0] === 'Which gate?' && getQuickReplies('items', []).length === 3);
    check('qr: ordered stage', JSON.stringify(getQuickReplies('ordered', [])) === JSON.stringify(['Where are you?', 'Reached', 'Thanks!']));
    check('qr: delivered stage has 2', JSON.stringify(getQuickReplies('delivered', [])) === JSON.stringify(['Thanks!', 'See you next time']));
    check('qr: used replies hidden (case-insensitive)', JSON.stringify(getQuickReplies('ordered', ['hello', 'reached', 'x'])) === JSON.stringify(['Where are you?', 'Thanks!']));
    check('qr: only the last 5 messages count', getQuickReplies('ordered', ['Reached', 'a', 'b', 'c', 'd', 'e']).includes('Reached'));
    check('qr: never more than 3', getQuickReplies('paired', ['Hi']).length <= 3);
  }

  // ---------- UPI payment status ----------
  {
    const { X, Y, pr } = await fresh('70');
    const x = sock(port, X.token);
    const y = sock(port, Y.token);
    await opened(x); await opened(y);
    const card = await ChatService.send(pr.id, { id: X.id, name: 'Xan70' }, { type: 'upi', payload: { amount: 120, upiId: 'xan@upi', payeeName: 'Xan' }, clientId: 'upi-card-00001' });
    if (!card.ok) throw new Error(card.error);
    const id = card.message.id;
    const upd = (u: string, status: string) => ChatService.updateMessage(pr.id, u, id, { status });
    check('upi: new card has no forged status', !(card.message.payload as any).status || (card.message.payload as any).status === 'pending');
    check('upi: payee cannot mark paid', !(await upd(X.id, 'paid')).ok);
    check('upi: cannot skip pending -> received', !(await upd(Y.id, 'received')).ok && !(await upd(X.id, 'received')).ok);
    check('upi: invalid status value rejected', !(await upd(Y.id, 'refunded')).ok);
    const evX = once(x, EV.messageUpdate);
    const evY = once(y, EV.messageUpdate);
    const paid = await upd(Y.id, 'paid');
    const [ux, uy] = [await evX, await evY];
    check('upi: payer marks paid with timestamp', paid.ok && (paid.message.payload as any).status === 'paid' && !!(paid.message.payload as any).paidAt, paid);
    check('upi: both users get message:update', ux?.messageId === id && uy?.messageId === id && ux.payload.status === 'paid', { ux, uy });
    check('upi: amount and upi id untouched', (ux?.payload as any)?.amount === 120 && (ux?.payload as any)?.upiId === 'xan@upi');
    check('upi: paid cannot be repeated', !(await upd(Y.id, 'paid')).ok);
    check('upi: payer cannot mark received', !(await upd(Y.id, 'received')).ok);
    check('upi: non-member rejected', !(await upd(C.id, 'received')).ok);
    await ModerationService.block(X.id, Y.id, true);
    check('upi: blocked pair rejected', !(await upd(X.id, 'received')).ok);
    await ModerationService.block(X.id, Y.id, false);
    const rec = await upd(X.id, 'received');
    check('upi: payee marks received with timestamp', rec.ok && (rec.message.payload as any).status === 'received' && !!(rec.message.payload as any).receivedAt, rec);
    check('upi: no reverse transition', !(await upd(X.id, 'paid')).ok && !(await upd(Y.id, 'paid')).ok);
    const text = await ChatService.send(pr.id, { id: X.id, name: 'x' }, { type: 'text', text: 'hi', clientId: 'upi-text-000001' });
    check('upi: only upi cards can be updated', text.ok && !(await ChatService.updateMessage(pr.id, Y.id, text.message.id, { status: 'paid' })).ok);
    const viaSocket = await emitAck(y, EV.messageUpdate, { pairId: pr.id, messageId: id, payload: { status: 'paid' } });
    check('upi: socket ack reports the rejection', viaSocket.ok === false);
    const stored = (await ChatService.list(pr.id, { viewerId: Y.id })).messages.find((m) => m.id === id)!;
    check('upi: stored card is received', (stored.payload as any).status === 'received');
    x.disconnect(); y.disconnect();
  }

  // ---------- delivered, savings, ratings ----------
  {
    const { X, Y, pr } = await fresh('80');
    const xu = { id: X.id, name: 'Xan80' };
    const yu = { id: Y.id, name: 'Yas80' };
    const del = { type: 'status', payload: { stage: 'delivered', text: 'Delivered' } };
    check('delivered: rejected before order placed', !(await ChatService.send(pr.id, xu, { ...del, clientId: 'dlv-early-00001' })).ok);
    await CartService.put(pr.id, xu, [{ name: 'Rice', qty: 1, price: 120 }]);
    await CartService.put(pr.id, yu, [{ name: 'Oil', qty: 1, price: 90 }]);
    const sv = calculateSavings(await CartService.state((await PairService.getById(pr.id))!));
    check('savings: pooled cart gets free delivery -> 35 + 6 each', sv.length === 2 && sv.every((s) => s.deliverySaved === 35 && s.handlingSaved === 6 && s.total === 41), sv);
    const solo = calculateSavings({ carts: [], calc: calculateCart([{ userId: 'a', items: [{ id: '1', name: 'x', qty: 1, price: 300 }] }], ['a', 'b'], 199) });
    check('savings: no saving when the partner has no items or no free delivery gain', solo.every((s) => s.total === 0), solo);
    check('rating: rejected before delivery', !(await RatingService.submit(pr.id, X.id, 5, 'great')).ok);
    await ChatService.send(pr.id, xu, { type: 'status', payload: { stage: 'ordered', text: 'Order placed' }, clientId: 'dlv-ordered-0001' });
    const d1 = await ChatService.send(pr.id, yu, { ...del, clientId: 'dlv-done-0000001' });
    check('delivered: accepted after order placed', d1.ok, d1);
    const cs = await CartService.get(pr.id, X.id);
    check('delivered: cart stays locked', cs.ok && cs.cart.locked);
    const sum = await ChatService.summary(pr.id, X.id);
    check('delivered: summary stage + deliveredAt + savings', sum?.stage === 'delivered' && !!sum.deliveredAt && sum.mySavings?.total === 41 && sum.ratedByMe === false, sum);

    check('rating: non-member rejected', !(await RatingService.submit(pr.id, C.id, 5, '')).ok);
    check('rating: 0 / 6 / 2.5 / string stars rejected', !(await RatingService.submit(pr.id, X.id, 0, '')).ok && !(await RatingService.submit(pr.id, X.id, 6, '')).ok && !(await RatingService.submit(pr.id, X.id, 2.5, '')).ok && !(await RatingService.submit(pr.id, X.id, '5', '')).ok);
    check('rating: 141 char comment rejected', !(await RatingService.submit(pr.id, X.id, 5, 'x'.repeat(141))).ok);
    check('rating: X rates Y', (await RatingService.submit(pr.id, X.id, 5, 'Very punctual')).ok);
    const again = await RatingService.submit(pr.id, X.id, 1, 'changed my mind');
    check('rating: only one per person per pool', !again.ok && again.code === 409, again);
    check('rating: partner can still rate', (await RatingService.submit(pr.id, Y.id, 4, '')).ok);
    const ys = await RatingService.stats(Y.id);
    check('rating: Y has 1 rating of 5 stars (rated by X only, about Y)', ys.count === 1 && ys.avg === 5, ys);
    const xs = await RatingService.stats(X.id);
    check('rating: rating is of the other user, never self', xs.count === 1 && xs.avg === 4, xs);
    check('rating: summary shows ratedByMe', (await ChatService.summary(pr.id, X.id))?.ratedByMe === true);
    const rec = await RatingService.recent(Y.id);
    check('rating: comment shows rater first name only', rec.length === 1 && rec[0].raterFirstName === 'Xan80' && rec[0].comment === 'Very punctual', rec);

    // neighbour profile (access control + no private fields)
    const prof = await ProfileService.neighbour(X.id, Y.id);
    check('profile: partner can view', prof.ok && prof.profile.ratingCount === 1 && prof.profile.ratingAvg === 5 && prof.profile.pairsCompleted === 1 && prof.profile.phoneVerified === true, prof);
    check('profile: recent comment with first name only', prof.ok && prof.profile.recentRatings[0]?.raterFirstName === 'Xan80');
    const blob = JSON.stringify(prof);
    check('profile: no phone, push tokens, block list or email', !blob.includes(Y.phone || 'NOPHONE') && !/pushTokens|blockedUserIds|"phone"|email/i.test(blob), blob);
    const own = await ProfileService.neighbour(C.id, Y.id);
    check('profile: stranger rejected (403)', !own.ok && own.code === 403, own);
    await AuthService.setBlocked(Y.id, X.id, true);
    check('profile: hidden from someone who blocked you', !(await ProfileService.neighbour(X.id, Y.id)).ok);
    await AuthService.setBlocked(Y.id, X.id, false);

    // my stats
    const st = await ProfileService.myStats(X.id);
    check('stats: savings + pairs + rating from delivered pools', st.totalSaved === 41 && st.savedThisMonth === 41 && st.pairsCompleted === 1 && st.ratingCount === 1 && st.ratingAvg === 4, st);
    const none = await ProfileService.myStats(C.id);
    check('stats: empty for someone with no delivered pool', none.totalSaved === 0 && none.pairsCompleted === 0 && none.ratingCount === 0, none);
  }

  // ---------- pool timer and leave ----------
  {
    const { X, Y, pr } = await fresh('90');
    check('timer: no expiry before acceptance', !(await PairService.getById(pr.id) as any)?.expiresAt);
    const before = Date.now();
    await PairService.updateStatus(pr.id, Y.id, 'accepted');
    const acc: any = await PairService.getById(pr.id);
    const exp = new Date(acc.expiresAt).getTime();
    check('timer: accepted pair expires POOL_DURATION_MINUTES later', exp >= before + POOL_DURATION_MINUTES * 60_000 - 1000 && exp <= Date.now() + POOL_DURATION_MINUTES * 60_000 + 1000, acc.expiresAt);
    const s0 = await ChatService.summary(pr.id, X.id);
    check('timer: summary exposes expiresAt', !!s0?.expiresAt && !s0.cancelledAt, s0);

    const x = sock(port, X.token);
    const y = sock(port, Y.token);
    await opened(x); await opened(y);
    await CartService.put(pr.id, { id: X.id, name: 'Xan90' }, [{ name: 'Tea', qty: 1, price: 50 }]);

    check('leave: non-member rejected', !(await ChatService.leavePool(pr.id, { id: C.id, name: 'C' })).ok);
    await wait(300);
    const sysEv = once(y, EV.messageNew);
    const cartEv = once(y, EV.cartUpdate);
    const left = await ChatService.leavePool(pr.id, { id: X.id, name: 'Xan90' });
    check('leave: ok', left.ok, left);
    const m = await sysEv;
    check('leave: partner gets a system message by socket', m?.type === 'system' && m.text === 'left the pool' && m.senderId === X.id, m);
    check('leave: cart locked + broadcast', (await cartEv)?.cart.locked === true);
    const pair: any = await PairService.getById(pr.id);
    check('leave: pair cancelled (declined) with cancelledBy', pair.status === 'declined' && !!pair.cancelledAt && pair.cancelledBy === X.id, pair);
    const sum = await ChatService.summary(pr.id, Y.id);
    check('leave: summary shows cancelled + who left', !!sum?.cancelledAt && sum.cancelledByName === 'Xan90', sum);
    check('leave: no more messages or cart edits', !(await ChatService.send(pr.id, { id: Y.id, name: 'Yas90' }, { type: 'text', text: 'hello?', clientId: 'leave-after-0001' })).ok && !(await CartService.put(pr.id, { id: Y.id, name: 'Y' }, [{ name: 'a', qty: 1, price: 1 }])).ok);
    const again = await ChatService.leavePool(pr.id, { id: Y.id, name: 'Y' });
    check('leave: cannot leave twice', !again.ok && again.code === 409, again);

    // push to an offline partner
    const L = await fresh('91');
    await PairService.updateStatus(L.pr.id, L.Y.id, 'accepted');
    await AuthService.addPushToken(L.Y.id, 'ExponentPushToken[leave-test-token]');
    const sent: any[] = [];
    PushService.sender = async (msgs) => { sent.push(...msgs); return { data: msgs.map(() => ({ status: 'ok' })) }; };
    await ChatService.leavePool(L.pr.id, { id: L.X.id, name: 'Xan91' });
    await wait(200);
    check('leave: offline partner gets a push', sent.length === 1 && sent[0].title === 'Xan91' && sent[0].body === 'left the pool' && sent[0].data.pairId === L.pr.id, sent);
    x.disconnect(); y.disconnect();
  }

  // ---------- shared cart ----------
  {
    const { X, Y, pr } = await fresh('60');
    const x = sock(port, X.token);
    const y = sock(port, Y.token);
    await opened(x); await opened(y);
    const xu = { id: X.id, name: 'Xan60' };
    const yu = { id: Y.id, name: 'Yas60' };
    const it = (name: string, qty: number, price: number) => ({ name, qty, price });

    const gotX = once(x, EV.cartUpdate);
    const gotY = once(y, EV.cartUpdate);
    const r1 = await CartService.put(pr.id, xu, [it('Milk', 2, 30), it('Bread', 1, 40)]);
    const [ex, ey] = [await gotX, await gotY];
    check('cart: put ok, ids assigned', r1.ok && r1.cart.carts[0].items.every((i) => !!i.id), r1);
    check('cart: both users receive cart:update', ex?.pairId === pr.id && ey?.pairId === pr.id && ex.cart.calc.total === 100 && ey.cart.calc.total === 100, { ex, ey });

    const r2 = await CartService.put(pr.id, yu, [it('Eggs', 1, 90)]);
    const mine = r2.ok ? r2.cart.carts.find((c) => c.userId === X.id)!.items : [];
    check('cart: only my own items are replaced', r2.ok && mine.length === 2 && r2.cart.calc.total === 190, r2);
    const g = await CartService.get(pr.id, Y.id);
    check('cart: GET returns both lists + calc', g.ok && g.cart.carts.length === 2 && g.cart.calc.itemCount === 4 && g.cart.calc.handlingShare === 6, g);

    const sysMsgs = (await ChatService.list(pr.id, { viewerId: X.id })).messages.filter((m) => m.type === 'system');
    check('cart: one system message per change, no items card', sysMsgs.length === 2 && sysMsgs[0].text === '3 items, ₹100', sysMsgs);
    const same = await CartService.put(pr.id, xu, [it('Milk', 2, 30), it('Bread', 1, 40)]);
    check('cart: unchanged save posts no extra message', same.ok && (await ChatService.list(pr.id, { viewerId: X.id })).messages.filter((m) => m.type === 'system').length === 2);

    check('cart: 31 items rejected', !(await CartService.put(pr.id, xu, Array.from({ length: 31 }, () => it('a', 1, 1)))).ok);
    check('cart: qty 100 rejected', !(await CartService.put(pr.id, xu, [it('a', 100, 1)])).ok);
    check('cart: qty 0 rejected', !(await CartService.put(pr.id, xu, [it('a', 0, 1)])).ok);
    check('cart: 61 char name rejected', !(await CartService.put(pr.id, xu, [it('x'.repeat(61), 1, 1)])).ok);
    check('cart: price 100001 rejected', !(await CartService.put(pr.id, xu, [it('a', 1, 100001)])).ok);
    check('cart: negative price rejected', !(await CartService.put(pr.id, xu, [it('a', 1, -1)])).ok);

    const outsider = await CartService.put(pr.id, { id: C.id, name: 'C' }, [it('a', 1, 1)]);
    check('cart: non-member rejected (put)', !outsider.ok && outsider.code === 403, outsider);
    check('cart: non-member rejected (get)', !(await CartService.get(pr.id, C.id)).ok);

    // old items cards are ignored once the pair has cart data
    await ChatService.send(pr.id, xu, { type: 'items', payload: { items: [{ name: 'Old', qty: 1, price: 999 }] }, clientId: 'cart-oldcard-0001' });
    const sum = await ChatService.summary(pr.id, X.id);
    check('cart: summary reads the cart, not the cards', sum?.fromCart === true && sum.cartTotal === 190 && sum.itemCount === 4, sum);
    const sp = await ChatService.send(pr.id, xu, { type: 'split', clientId: 'cart-split-00001' });
    check('cart: split bill reads the cart', sp.ok && (sp.message.payload as any).shares[0].total === 106 && (sp.message.payload as any).shares[1].total === 96, sp);

    // blocked users are rejected, unblock restores
    await ModerationService.block(X.id, Y.id, true);
    check('cart: blocked user rejected', !(await CartService.put(pr.id, yu, [it('z', 1, 1)])).ok);
    check('cart: blocker rejected while blocking', !(await CartService.put(pr.id, xu, [it('z', 1, 1)])).ok);
    check('cart: blocked user cannot read the cart', !(await CartService.get(pr.id, Y.id)).ok);
    await ModerationService.block(X.id, Y.id, false);
    check('cart: unblock restores editing', (await CartService.put(pr.id, yu, [it('Eggs', 1, 90)])).ok);

    // order placed locks
    await wait(300);
    const lockEv = once(y, EV.cartUpdate);
    await ChatService.send(pr.id, xu, { type: 'status', payload: { stage: 'ordered', text: 'Order placed' }, clientId: 'cart-ordered-0001' });
    const le = await lockEv;
    check('cart: order placed broadcasts locked cart', le?.cart.locked === true, le);
    const locked = await CartService.put(pr.id, xu, [it('late', 1, 1)]);
    check('cart: locked cart rejects changes', !locked.ok && locked.code === 409, locked);
    const sum2 = await ChatService.summary(pr.id, Y.id);
    check('cart: totals unchanged after the rejected edit', sum2?.cartTotal === 190 && sum2.stage === 'ordered', sum2);

    // legacy pair without cart data still counts its items cards
    const L = await fresh('61');
    await ChatService.send(L.pr.id, { id: L.X.id, name: 'x' }, { type: 'items', payload: { items: [{ name: 'Old', qty: 1, price: 50 }] }, clientId: 'cart-legacy-00001' });
    const ls = await ChatService.summary(L.pr.id, L.X.id);
    check('cart: pair with no cart data counts old items cards', ls?.fromCart === false && ls.cartTotal === 50, ls);
    x.disconnect(); y.disconnect();
  }

  a.disconnect(); c.disconnect();
  if (usingMongo) await mongoose.connection.dropDatabase();
  await SocketService.close();
  server.close();
  console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
