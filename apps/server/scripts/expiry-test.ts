/**
 * Unmatched request expiry test (in-memory only: never connects to MongoDB, MONGODB_URI is never read).
 * Run from apps/server:  npx tsx scripts/expiry-test.ts
 *
 * Covers: search window set on creation, expiry after the time (and not before), matched and answered requests are never
 * expired, expired requests cannot be matched or paired, owner gets the socket event + push, manual cancel still works,
 * list endpoint returns searchExpiresAt and the expired status, retry creates a fresh request, REQUEST_EXPIRY_MINUTES.
 */
process.env.JWT_SECRET = 'expiry-test-secret';
process.env.NODE_ENV = 'test';
delete process.env.MONGODB_URI;
delete process.env.REQUEST_EXPIRY_MINUTES;
import http from 'http';
import express from 'express';
import jwt from 'jsonwebtoken';
import { io as connect, Socket } from 'socket.io-client';
import { REQUEST_EXPIRED_EVENT } from '@bulkup/shared';
import { SocketService } from '../src/services/socketService';
import { PushService } from '../src/services/pushService';
import { AuthService } from '../src/services/authService';
import { PingService } from '../src/services/pingService';
import { PairService } from '../src/services/pairService';
import { RequestExpiryService } from '../src/services/requestExpiryService';
import { isMongoConnected } from '../src/config/db';
import pingRoutes from '../src/routes/pingRoutes';
import pairRoutes from '../src/routes/pairRoutes';

let failures = 0;
const check = (name: string, ok: boolean, extra?: unknown) => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + JSON.stringify(extra)}`);
};
const once = <T = any>(s: Socket, ev: string, ms = 1500) =>
  new Promise<T | null>((res) => {
    const t = setTimeout(() => { s.off(ev, h); res(null); }, ms);
    const h = (d: T) => { clearTimeout(t); res(d); };
    s.once(ev, h);
  });
const opened = (s: Socket) => new Promise<boolean>((res) => { s.on('connect', () => res(true)); s.on('connect_error', () => res(false)); });
const MIN = 60_000;

(async () => {
  if (isMongoConnected()) throw new Error('expiry-test must run in-memory only');
  const server = http.createServer();
  SocketService.init(server);
  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as any).port;

  const mk = async (phone: string, name: string) => {
    const u = await AuthService.findOrCreateUserByPhone(phone);
    await AuthService.updateProfile(u.id, { name } as any).catch(() => {});
    (u as any).name = name;
    return { ...u, token: jwt.sign({ userId: u.id, phone }, process.env.JWT_SECRET!) };
  };
  const A = await mk('+919200000001', 'Asha');
  const B = await mk('+919200000002', 'Bala');
  const C = await mk('+919200000003', 'Chen');
  const pushes: Array<{ to: string; title: string; body: string }> = [];
  PushService.sender = async (msgs: any[]) => { pushes.push(...msgs); return { data: msgs.map(() => ({ status: 'ok' })) }; };
  await AuthService.addPushToken(A.id, 'ExponentPushToken[asha-expiry]');

  const app = express();
  app.use(express.json());
  app.use('/api/pings', pingRoutes);
  app.use('/api/pairs', pairRoutes);
  const web = http.createServer(app);
  await new Promise<void>((r) => web.listen(0, r));
  const base = `http://localhost:${(web.address() as any).port}/api`;
  const call = async (method: string, path: string, token: string, body?: unknown) => {
    const res = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, json: (await res.json().catch(() => null)) as any };
  };
  const pingBody = { platform: 'blinkit', latitude: 28.6, longitude: 77.2, searchRadiusMeters: 200, currentCartAmount: 120, note: 'snacks', addressName: 'Sector 1', durationMinutes: 45 };
  const newPing = async (token: string, over: object = {}) => (await call('POST', '/pings', token, { ...pingBody, ...over })).json.data;

  // ---------- creation ----------
  const p1 = await newPing(A.token);
  const win = new Date(p1.searchExpiresAt).getTime() - Date.now();
  check('create: searchExpiresAt is set to about 10 minutes (default) and status is active', p1.status === 'active' && win > 9.5 * MIN && win <= 10 * MIN, p1);
  check('create: the existing 45 minute expiresAt is unchanged', Math.abs(new Date(p1.expiresAt).getTime() - Date.now() - 45 * MIN) < 5000);
  check('create: a demo ping has no search window', (await PingService.create(A.id, 'Asha', { platform: 'blinkit', latitude: 28.6, longitude: 77.2, searchRadiusMeters: 200 } as any, undefined, true, true)).searchExpiresAt === undefined);

  // ---------- expires after the time ----------
  const sa = connect(`http://localhost:${port}`, { auth: { token: A.token }, transports: ['websocket'], reconnection: false });
  check('socket connects', await opened(sa));
  const early = await RequestExpiryService.sweep(new Date(Date.now() + 9 * MIN));
  check('after 9 minutes nothing expires', early.length === 0 && (await PingService.getById(p1.id))!.status === 'active');
  const evt = once(sa, REQUEST_EXPIRED_EVENT);
  const late = await RequestExpiryService.sweep(new Date(Date.now() + 11 * MIN));
  check('after 11 minutes the unmatched request becomes expired', late.some((p) => p.id === p1.id) && (await PingService.getById(p1.id))!.status === 'expired', late);
  const got: any = await evt;
  check('owner gets the request:expired socket event with the ping', got?.pingId === p1.id && got.ping.status === 'expired', got);
  await new Promise((r) => setTimeout(r, 100));
  check('owner gets a push', pushes.some((m) => m.title === 'No match found'), pushes);
  check('sweeping again does not repeat it', (await RequestExpiryService.sweep(new Date(Date.now() + 12 * MIN))).filter((p) => p.id === p1.id).length === 0 && pushes.filter((m) => m.title === 'No match found').length === 1);

  // ---------- list endpoints ----------
  const mine = await call('GET', '/pings/my', A.token);
  const row = (mine.json.data as any[]).find((p) => p.id === p1.id);
  check('GET /pings/my returns the expired status and searchExpiresAt', mine.status === 200 && row?.status === 'expired' && !!row.searchExpiresAt, row);
  check('expired ping is not in nearby results', !(await call('GET', `/pings/nearby?lat=28.6&lng=77.2&radius=300`, B.token)).json.data.some((p: any) => p.id === p1.id));

  // ---------- expired is not matchable ----------
  const pr = await call('POST', '/pairs/request', B.token, { pingId: p1.id });
  check('a pair request for an expired ping is refused (404 PING_UNAVAILABLE)', pr.status === 404 && pr.json.error === 'PING_UNAVAILABLE', pr);
  const am = await PingService.autoMatch({ userId: B.id, userName: 'Bala', latitude: 28.6, longitude: 77.2, radiusMeters: 300, platform: 'blinkit' });
  check('auto-match skips the expired ping (it may only pick other pings)', !(am.matched && am.candidate?.id === p1.id), am);
  // the window ended but the sweep has not run yet: already out of matching
  const p2 = await newPing(A.token);
  const sooner = await PingService.findNearby({ latitude: 28.6, longitude: 77.2, radiusMeters: 300, platform: 'blinkit' });
  const ghost = (await PingService.getById(p2.id))!;
  ghost.searchExpiresAt = new Date(Date.now() - 1000);
  check('window over but sweep not run yet: not returned by matching', !(await PingService.findNearby({ latitude: 28.6, longitude: 77.2, radiusMeters: 300, platform: 'blinkit' })).some((p) => p.id === p2.id) && sooner.some((p) => p.id === p2.id));
  check('window over but sweep not run yet: pair request refused', (await call('POST', '/pairs/request', B.token, { pingId: p2.id })).status === 404);
  await RequestExpiryService.sweep();
  check('the sweep then marks it expired', (await PingService.getById(p2.id))!.status === 'expired');

  // ---------- matched is never expired ----------
  const p3 = await newPing(A.token);
  const req3 = await call('POST', '/pairs/request', B.token, { pingId: p3.id });
  check('B sends a pair request to A (still pending)', req3.status === 200 || req3.status === 201, req3);
  const pend = await RequestExpiryService.sweep(new Date(Date.now() + 11 * MIN));
  check('a ping with a request waiting for the owner is not expired', !pend.some((p) => p.id === p3.id) && (await PingService.getById(p3.id))!.status === 'active', pend);
  const accepted = await PairService.updateStatus(req3.json.data.id, A.id, 'accepted');
  check('A accepts: the ping is paired', accepted?.status === 'accepted' && (await PingService.getById(p3.id))!.status === 'paired', accepted);
  const after = await RequestExpiryService.sweep(new Date(Date.now() + 60 * MIN));
  check('a matched (paired) request is never expired, however late the sweep', !after.some((p) => p.id === p3.id) && (await PingService.getById(p3.id))!.status === 'paired');

  // ---------- manual cancel still works ----------
  const p4 = await newPing(C.token);
  const cancelled = await call('PATCH', `/pings/${p4.id}/cancel`, C.token);
  check('manual cancel of an active request still works', cancelled.status === 200 && (await PingService.getById(p4.id))!.status === 'cancelled', cancelled);
  const p5 = await newPing(C.token);
  await RequestExpiryService.sweep(new Date(Date.now() + 11 * MIN));
  const c5 = await call('PATCH', `/pings/${p5.id}/cancel`, C.token);
  check('"Close" on an expired request (cancel) works and it is no longer expired', c5.status === 200 && (await PingService.getById(p5.id))!.status === 'cancelled', c5);
  check('a cancelled request is not turned into expired by the sweep', (await PingService.getById(p4.id))!.status === 'cancelled' && !(await RequestExpiryService.sweep(new Date(Date.now() + 99 * MIN))).some((p) => p.id === p4.id));

  // ---------- retry ----------
  const old = (await PingService.getById(p1.id))!;
  const retry = await call('POST', '/pings', A.token, {
    platform: old.platform, latitude: old.location.coordinates[1], longitude: old.location.coordinates[0], searchRadiusMeters: old.searchRadiusMeters,
    currentCartAmount: old.currentCartAmount, note: old.note, addressName: old.addressName, matchMode: old.matchMode, durationMinutes: 45,
  });
  const fresh = retry.json.data;
  check('retry creates a fresh request with the same details', retry.status === 201 && fresh.id !== p1.id && fresh.status === 'active' && fresh.platform === old.platform && fresh.note === old.note && fresh.currentCartAmount === old.currentCartAmount && fresh.addressName === old.addressName, fresh);
  check('the fresh request has a new full search window (about 10 minutes from now)', (() => { const w = new Date(fresh.searchExpiresAt).getTime() - Date.now(); return w > 9.5 * MIN && w <= 10 * MIN; })());
  check('the fresh request is matchable', (await call('GET', `/pings/nearby?lat=28.6&lng=77.2&radius=300`, B.token)).json.data.some((p: any) => p.id === fresh.id));

  // ---------- configuration ----------
  process.env.REQUEST_EXPIRY_MINUTES = '3';
  const p6 = await newPing(A.token);
  const w6 = new Date(p6.searchExpiresAt).getTime() - Date.now();
  check('REQUEST_EXPIRY_MINUTES changes the window', w6 > 2.5 * MIN && w6 <= 3 * MIN, w6);
  delete process.env.REQUEST_EXPIRY_MINUTES;

  sa.disconnect();
  web.close();
  server.close();
  await SocketService.close();
  console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
