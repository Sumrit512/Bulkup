/**
 * Two-client chat integration test (in-memory mode, no MongoDB needed).
 * Run from apps/server:  npx tsx scripts/chat-test.ts
 */
process.env.JWT_SECRET = 'chat-test-secret';
import http from 'http';
import jwt from 'jsonwebtoken';
import { io as connect, Socket } from 'socket.io-client';
import { SOCKET_EVENTS as EV } from '@bulkup/shared';
import { SocketService } from '../src/services/socketService';
import { AuthService } from '../src/services/authService';
import { PairService } from '../src/services/pairService';
import { ChatService, chatMemory } from '../src/services/chatService';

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

(async () => {
  const server = http.createServer();
  SocketService.init(server);
  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as any).port;

  const mk = async (phone: string, name: string) => {
    const u = await AuthService.findOrCreateUserByPhone(phone);
    (u as any).name = name;
    return { ...u, token: jwt.sign({ userId: u.id, phone }, process.env.JWT_SECRET!) };
  };
  const A = await mk('+919000000001', 'Asha');
  const B = await mk('+919000000002', 'Bala');
  const C = await mk('+919000000003', 'Chen');
  const pair = await PairService.requestPair({
    pingId: 'ping1', requesterId: A.id, requesterName: 'Asha', targetUserId: B.id, targetUserName: 'Bala', platform: 'blinkit',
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

  a.disconnect(); c.disconnect();
  await SocketService.close();
  server.close();
  console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
