/**
 * Order flow test (in-memory mode only: it never connects to MongoDB, MONGODB_URI is never read).
 * Run from apps/server:  npx tsx scripts/order-test.ts
 *
 * Covers: host agreement, mode mismatch fallback, permissions, happy path to RELEASED,
 * reject then resend, auto refund, auto release, dispute freeze, idempotency, cancel, payout retry,
 * live message:update, and the HTTP routes.
 */
process.env.JWT_SECRET = 'order-test-secret';
process.env.NODE_ENV = 'test';
process.env.COMPANY_UPI_ID = 'bulkup.test@mockbank';
delete process.env.MONGODB_URI;
import http from 'http';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { io as connect, Socket } from 'socket.io-client';
import {
  NO_GUARANTEE_NOTICE,
  orderStatusLabel,
  Order,
  SOCKET_EVENTS as EV,
  buildOrderQuote,
  getPoolStage,
  getOrderNextAction,
  isOrderMessageType,
} from '@bulkup/shared';
import { SocketService } from '../src/services/socketService';
import { PushService } from '../src/services/pushService';
import { AuthService } from '../src/services/authService';
import { PairService } from '../src/services/pairService';
import { ChatService } from '../src/services/chatService';
import { ModerationService } from '../src/services/moderationService';
import { OrderService, ActResult, devSimulateEnabled, orderMemory } from '../src/services/orderService';
import { getPaymentProvider } from '../src/services/payments/MockPaymentProvider';
import { isMongoConnected } from '../src/config/db';
import orderRoutes from '../src/routes/orderRoutes';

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

const ok = (r: ActResult) => r.ok;
const code = (r: ActResult) => (r.ok ? 0 : r.code);
const changed = (r: ActResult) => r.ok && r.changed;
const orderOf = (r: ActResult): Order => (r as any).order;

(async () => {
  if (isMongoConnected()) throw new Error('order-test must run in-memory only');
  const server = http.createServer();
  SocketService.init(server);
  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as any).port;

  const mk = async (phone: string, name: string) => {
    const u = await AuthService.findOrCreateUserByPhone(phone);
    (u as any).name = name;
    return { ...u, token: jwt.sign({ userId: u.id, phone }, process.env.JWT_SECRET!) };
  };
  const A = await mk('+919100000001', 'Asha'); // requester (joins the ping)
  const B = await mk('+919100000002', 'Bala'); // target = ping owner = default host
  const C = await mk('+919100000003', 'Chen'); // outsider
  // capture pushes instead of calling Expo
  const pushes: Array<{ to: string; title: string; body: string }> = [];
  PushService.sender = async (msgs: any[]) => { pushes.push(...msgs); return { data: msgs.map(() => ({ status: 'ok' })) }; };
  await AuthService.addPushToken(A.id, 'ExponentPushToken[host-asha]');
  await AuthService.addPushToken(B.id, 'ExponentPushToken[guest-bala]');
  const ua = { id: A.id, name: 'Asha' };
  const ub = { id: B.id, name: 'Bala' };
  const uc = { id: C.id, name: 'Chen' };

  const mkPair = async (accept = true) => {
    const pair = await PairService.requestPair({
      pingId: new mongoose.Types.ObjectId().toString(), requesterId: A.id, requesterName: 'Asha', targetUserId: B.id, targetUserName: 'Bala', platform: 'blinkit',
    });
    if (accept) await PairService.updateStatus(pair.id, B.id, 'accepted');
    return pair;
  };
  const cards = async (pairId: string, type?: string) =>
    (await ChatService.list(pairId)).messages.filter((m) => (type ? m.type === type : isOrderMessageType(m.type)));
  const get = async (pairId: string) => orderMemory.get(pairId)!;
  const items = [{ name: 'Milk', qty: 2, note: 'toned' }, { name: 'Eggs', qty: 1 }];
  const quoteBody = { unitPrices: [30, 90], deliveryFee: 20, platformFee: 10, hostItemsTotal: 50 };

  /** Drive a pair to the given point of the happy path. Host = Asha (A), guest = Bala (B). */
  const drive = async (pairId: string, upTo: 'mode' | 'items' | 'quoted' | 'accepted' | 'paid' | 'placed') => {
    await OrderService.proposeHost(pairId, ua, A.id);
    await OrderService.acceptHost(pairId, ub);
    await OrderService.chooseMode(pairId, ua, 'WITH_APP');
    await OrderService.chooseMode(pairId, ub, 'WITH_APP');
    if (upTo === 'mode') return;
    await OrderService.sendItems(pairId, ub, items);
    if (upTo === 'items') return;
    await OrderService.sendQuote(pairId, ua, quoteBody);
    if (upTo === 'quoted') return;
    await OrderService.acceptQuote(pairId, ub);
    if (upTo === 'accepted') return;
    await OrderService.pay(pairId, ub);
    await OrderService.simulatePayment(pairId, ub);
    if (upTo === 'paid') return;
    await OrderService.markPlaced(pairId, ua);
  };

  // ---------- shared maths ----------
  const q = buildOrderQuote({ items: [{ name: 'Milk', qty: 2 }, { name: 'Eggs', qty: 1 }], unitPrices: [30, 90], deliveryFee: 20, platformFee: 10, hostItemsTotal: 50 });
  check('quote: guest 150 + 30 fees split 150:50 = 172.5, rounded to a whole rupee: guest 173, host 57, total 230',
    q.ok && q.quote.guestShare === 173 && q.quote.suggestedGuestShare === 173 && q.quote.hostShare === 57 && q.quote.total === 230 && !q.quote.edited, q);
  check('quote: an edited share is also rounded to a whole rupee', (() => {
    const r = buildOrderQuote({ items: [{ name: 'Milk', qty: 1 }], unitPrices: [100], deliveryFee: 0, platformFee: 0, guestShare: 80.4 });
    return r.ok && r.quote.guestShare === 80 && r.quote.edited;
  })());
  const qe = buildOrderQuote({ items: [{ name: 'Milk', qty: 1 }], unitPrices: [100], deliveryFee: 0, platformFee: 0, hostItemsTotal: 0, guestShare: 80 });
  check('quote: host can edit the share (marked edited)', qe.ok && qe.quote.guestShare === 80 && qe.quote.edited, qe);
  check('quote: share above total rejected', !buildOrderQuote({ items: [{ name: 'Milk', qty: 1 }], unitPrices: [100], deliveryFee: 0, platformFee: 0, guestShare: 101 }).ok);
  check('quote: share of 0 rejected', !buildOrderQuote({ items: [{ name: 'Milk', qty: 1 }], unitPrices: [100], deliveryFee: 0, platformFee: 0, guestShare: 0 }).ok);
  check('quote: missing price rejected', !buildOrderQuote({ items: [{ name: 'Milk', qty: 1 }], unitPrices: [], deliveryFee: 0, platformFee: 0 }).ok);
  check('quote: no host items means guest bears the fees', (() => {
    const r = buildOrderQuote({ items: [{ name: 'Milk', qty: 1 }], unitPrices: [100], deliveryFee: 10, platformFee: 5, hostItemsTotal: 0 });
    return r.ok && r.quote.guestShare === 115;
  })());

  // ---------- 1. host agreement ----------
  const p1 = await mkPair();
  check('no order until started', (await OrderService.getView(p1.id, A.id)).ok && !(await OrderService.getView(p1.id, A.id) as any).view.order);
  check('next action with no order = choose host', getOrderNextAction(null, A.id)?.key === 'choose_host');
  check('unmatched pair cannot start an order', code(await OrderService.start((await mkPair(false)).id, ua)) === 409);
  const s1 = await OrderService.start(p1.id, ua);
  check('start creates HOST_PENDING with the request creator (ping owner) as default host',
    changed(s1) && orderOf(s1).status === 'HOST_PENDING' && orderOf(s1).hostProposal?.hostUserId === B.id && orderOf(s1).hostProposal?.proposedBy === null, s1);
  check('start is idempotent (one order, one host card)', !changed(await OrderService.start(p1.id, ub)) && (await cards(p1.id, 'order_host')).length === 1 && orderMemory.size === 1);
  check('nothing unlocks before the host is locked: mode', code(await OrderService.chooseMode(p1.id, ua, 'WITH_APP')) === 409);
  check('nothing unlocks before the host is locked: items', code(await OrderService.sendItems(p1.id, ub, items)) === 409);
  check('nothing unlocks before the host is locked: quote', code(await OrderService.sendQuote(p1.id, ua, quoteBody)) === 409);
  check('outsider cannot act', code(await OrderService.acceptHost(p1.id, uc)) === 403 && code(await OrderService.proposeHost(p1.id, uc, C.id)) === 403);
  check('outsider cannot read', !(await OrderService.getView(p1.id, C.id)).ok);
  check('host must be one of the two', code(await OrderService.proposeHost(p1.id, ua, C.id)) === 400);

  check('A proposes "I will host"', changed(await OrderService.proposeHost(p1.id, ua, A.id)) && (await get(p1.id)).hostProposal?.hostUserId === A.id);
  check('proposing the same thing again changes nothing', !changed(await OrderService.proposeHost(p1.id, ua, A.id)));
  check('proposer cannot accept their own proposal', code(await OrderService.acceptHost(p1.id, ua)) === 403);
  check('host still not locked', (await get(p1.id)).status === 'HOST_PENDING' && (await get(p1.id)).hostUserId === null);
  check('older host card is superseded', (await cards(p1.id, 'order_host')).filter((m) => (m.payload as any).state === 'superseded').length === 1);
  const acc = await OrderService.acceptHost(p1.id, ub);
  check('B accepts: host = A, guest = B, MODE_PENDING', changed(acc) && orderOf(acc).hostUserId === A.id && orderOf(acc).guestUserId === B.id && orderOf(acc).status === 'MODE_PENDING', acc);
  check('accepting again is idempotent', ok(await OrderService.acceptHost(p1.id, ub)) && !changed(await OrderService.acceptHost(p1.id, ub)));
  check('host cannot be changed once locked', code(await OrderService.proposeHost(p1.id, ub, B.id)) === 409);
  check('a mode card was posted', (await cards(p1.id, 'order_mode')).length === 1);

  // counter-proposal that matches the partner's = agreement
  const p1b = await mkPair();
  await OrderService.start(p1b.id, ua);
  const acceptDefault = await OrderService.acceptHost(p1b.id, ua); // system default (B hosts): either can accept
  check('the system default can be accepted by either person', changed(acceptDefault) && orderOf(acceptDefault).hostUserId === B.id);
  const p1c = await mkPair();
  await OrderService.proposeHost(p1c.id, ua, B.id);
  const agree = await OrderService.proposeHost(p1c.id, ub, B.id);
  check('proposing what the partner proposed locks it', changed(agree) && orderOf(agree).status === 'MODE_PENDING' && orderOf(agree).hostUserId === B.id, agree);

  // ---------- 2. mode ----------
  check('choose mode must be WITH_APP or WITHOUT_APP', code(await OrderService.chooseMode(p1.id, ua, 'maybe')) === 400);
  check('A picks With app: still waiting', changed(await OrderService.chooseMode(p1.id, ua, 'WITH_APP')) && (await get(p1.id)).status === 'MODE_PENDING');
  const bView = await OrderService.getView(p1.id, B.id);
  check("B cannot see A's pick before choosing", bView.ok && Object.keys(bView.view.order!.modeChoices).length === 0, bView);
  check('next action for B is choose mode; for A it is nothing', getOrderNextAction((bView as any).view.order, B.id)?.key === 'choose_mode' && getOrderNextAction((await OrderService.getView(p1.id, A.id) as any).view.order, A.id) === null);
  check('repeating my choice is idempotent', !changed(await OrderService.chooseMode(p1.id, ua, 'WITH_APP')));
  const m1 = await OrderService.chooseMode(p1.id, ub, 'WITH_APP');
  check('both With app -> ITEMS_REQUESTED', changed(m1) && orderOf(m1).status === 'ITEMS_REQUESTED' && orderOf(m1).mode === 'WITH_APP', m1);
  check('mode is final: other choice rejected, same choice idempotent', code(await OrderService.chooseMode(p1.id, ub, 'WITHOUT_APP')) === 409 && !changed(await OrderService.chooseMode(p1.id, ub, 'WITH_APP')));

  // mismatch
  const p2 = await mkPair();
  await OrderService.proposeHost(p2.id, ua, A.id); await OrderService.acceptHost(p2.id, ub);
  await OrderService.chooseMode(p2.id, ua, 'WITH_APP');
  const mm = await OrderService.chooseMode(p2.id, ub, 'WITHOUT_APP');
  const mmNote = (await cards(p2.id, 'order_status')).pop();
  check('different choices fall back to WITHOUT_APP', changed(mm) && orderOf(mm).status === 'WITHOUT_APP' && orderOf(mm).mode === 'WITHOUT_APP', mm);
  check('the reason is in the order and in the chat',
    !!orderOf(mm).modeNote && /chose differently/.test(orderOf(mm).modeNote!) && /chose differently/.test(mmNote?.text || '') && (mmNote?.text || '').includes(NO_GUARANTEE_NOTICE), mmNote);
  const modeCard: any = (await cards(p2.id, 'order_mode'))[0].payload;
  check('mode card shows both picks and the result', modeCard.result === 'WITHOUT_APP' && modeCard.choices[A.id] === 'WITH_APP' && modeCard.choices[B.id] === 'WITHOUT_APP' && modeCard.chosenBy.length === 2, modeCard);
  check('guaranteed steps are closed in WITHOUT_APP', code(await OrderService.sendItems(p2.id, ub, items)) === 409 && code(await OrderService.cancel(p2.id, ua)) === 409);
  // both without app
  const p3 = await mkPair();
  await OrderService.proposeHost(p3.id, ua, A.id); await OrderService.acceptHost(p3.id, ub);
  await OrderService.chooseMode(p3.id, ua, 'WITHOUT_APP');
  const w = await OrderService.chooseMode(p3.id, ub, 'WITHOUT_APP');
  const wNote = (await cards(p3.id, 'order_status')).pop();
  check('both Without app -> WITHOUT_APP with the exact notice', orderOf(w).status === 'WITHOUT_APP' && (wNote?.payload as any).text === NO_GUARANTEE_NOTICE, wNote);

  // ---------- 3. permissions + validation (guaranteed flow) ----------
  check('host cannot send items', code(await OrderService.sendItems(p1.id, ua, items)) === 403);
  check('21 items rejected', code(await OrderService.sendItems(p1.id, ub, Array.from({ length: 21 }, (_, i) => ({ name: `i${i}`, qty: 1 })))) === 400);
  check('qty 0 / fractional / empty name rejected',
    code(await OrderService.sendItems(p1.id, ub, [{ name: 'x', qty: 0 }])) === 400 &&
    code(await OrderService.sendItems(p1.id, ub, [{ name: 'x', qty: 1.5 }])) === 400 &&
    code(await OrderService.sendItems(p1.id, ub, [{ name: ' ', qty: 1 }])) === 400);
  check('quote before items rejected', code(await OrderService.sendQuote(p1.id, ua, quoteBody)) === 409);
  const it1 = await OrderService.sendItems(p1.id, ub, items);
  check('guest sends items (with notes)', changed(it1) && orderOf(it1).items.length === 2 && orderOf(it1).items[0].note === 'toned', it1);
  check('same items again is idempotent', !changed(await OrderService.sendItems(p1.id, ub, items)) && (await cards(p1.id, 'order_items')).length === 1);
  check('guest cannot quote, accept or pay early',
    code(await OrderService.sendQuote(p1.id, ub, quoteBody)) === 403 &&
    code(await OrderService.acceptQuote(p1.id, ub)) === 409 &&
    code(await OrderService.pay(p1.id, ub)) === 409);
  check('quote needs a price for every item', code(await OrderService.sendQuote(p1.id, ua, { ...quoteBody, unitPrices: [30] })) === 400);
  check('negative fee rejected', code(await OrderService.sendQuote(p1.id, ua, { ...quoteBody, deliveryFee: -1 })) === 400);
  check('share above total rejected', code(await OrderService.sendQuote(p1.id, ua, { ...quoteBody, guestShare: 9999 })) === 400);
  const qt = await OrderService.sendQuote(p1.id, ua, quoteBody);
  check('host quotes: QUOTED with the suggested share', changed(qt) && orderOf(qt).status === 'QUOTED' && orderOf(qt).quote?.guestShare === 173, qt);
  check('same quote again is idempotent', !changed(await OrderService.sendQuote(p1.id, ua, quoteBody)));
  check('guest cannot change items while a quote is open', code(await OrderService.sendItems(p1.id, ub, [{ name: 'Tea', qty: 1 }])) === 409);
  check('host cannot answer their own quote', code(await OrderService.acceptQuote(p1.id, ua)) === 403 && code(await OrderService.rejectQuote(p1.id, ua, 'no')) === 403);
  check('next actions: guest reviews the quote', getOrderNextAction(orderOf(qt), B.id)?.key === 'respond_quote' && getOrderNextAction(orderOf(qt), A.id) === null);

  // ---------- 4. reject then resend ----------
  check('reject needs a reason', code(await OrderService.rejectQuote(p1.id, ub, '  ')) === 400);
  const rj = await OrderService.rejectQuote(p1.id, ub, 'Too expensive');
  check('reject returns to ITEMS_REQUESTED with the reason, quote cleared', changed(rj) && orderOf(rj).status === 'ITEMS_REQUESTED' && orderOf(rj).rejectReason === 'Too expensive' && orderOf(rj).quote === null, rj);
  check('rejecting again is idempotent', !changed(await OrderService.rejectQuote(p1.id, ub, 'Too expensive')));
  const rejCard = (await cards(p1.id, 'order_quote'))[0];
  check('quote card shows rejected + reason', (rejCard.payload as any).state === 'rejected' && (rejCard.payload as any).rejectReason === 'Too expensive', rejCard);
  const it2 = await OrderService.sendItems(p1.id, ub, [{ name: 'Milk', qty: 1 }]);
  check('guest resends items: round 2, reason cleared', changed(it2) && orderOf(it2).itemsRound === 2 && orderOf(it2).rejectReason === null, it2);
  check('older items card superseded', (await cards(p1.id, 'order_items')).filter((m) => (m.payload as any).state === 'superseded').length === 1);
  const qt2 = await OrderService.sendQuote(p1.id, ua, { unitPrices: [28], deliveryFee: 10, platformFee: 5, hostItemsTotal: 0, guestShare: 40 });
  check('host re-quotes with an edited share', changed(qt2) && orderOf(qt2).quote?.guestShare === 40 && orderOf(qt2).quote?.edited === true, qt2);
  const rq = await OrderService.sendQuote(p1.id, ua, { unitPrices: [28], deliveryFee: 10, platformFee: 5, hostItemsTotal: 0 });
  check('host can revise an open quote; the old card is superseded', changed(rq) && (await cards(p1.id, 'order_quote')).filter((m) => (m.payload as any).state === 'superseded').length === 1 && orderOf(rq).quote?.guestShare === 43, rq);

  // ---------- 5. happy path to RELEASED (with live updates) ----------
  const a = connect(`http://localhost:${port}`, { auth: { token: A.token }, transports: ['websocket'], reconnection: false });
  const b = connect(`http://localhost:${port}`, { auth: { token: B.token }, transports: ['websocket'], reconnection: false });
  check('sockets connect', (await opened(a)) && (await opened(b)));
  const liveUpd = once(a, EV.messageUpdate);
  const aq = await OrderService.acceptQuote(p1.id, ub);
  check('guest accepts: ACCEPTED', changed(aq) && orderOf(aq).status === 'ACCEPTED', aq);
  const upd = await liveUpd;
  check('quote card updated live over message:update', upd?.pairId === p1.id && upd?.payload?.state === 'accepted', upd);
  check('accept again is idempotent', !changed(await OrderService.acceptQuote(p1.id, ub)) && (await cards(p1.id, 'order_status')).filter((m) => (m.payload as any).status === 'ACCEPTED').length === 1);
  check('host cannot pay', code(await OrderService.pay(p1.id, ua)) === 403);
  check('cannot mark placed before payment', code(await OrderService.markPlaced(p1.id, ua)) === 409);
  const pay = await OrderService.pay(p1.id, ub);
  const pOrder = orderOf(pay);
  check('pay creates a collect with a upi:// QR payload to the company VPA for the guest share',
    changed(pay) && pOrder.payment?.status === 'PENDING' && pOrder.payment.amount === 43 && !!pOrder.payment.reference &&
    pOrder.payment.upiUri!.startsWith('upi://pay?pa=bulkup.test%40mockbank') && pOrder.payment.upiUri!.includes('am=43.00') && pOrder.payment.upiUri!.includes('cu=INR'), pOrder.payment);
  check('pay again returns the same collect (idempotent)', !changed(await OrderService.pay(p1.id, ub)) && (await get(p1.id)).payment!.reference === pOrder.payment!.reference && (await cards(p1.id, 'order_payment')).length === 1);
  const v0 = await OrderService.verifyPayment(p1.id, ub);
  check('"I have paid" before the money arrives keeps ACCEPTED (not trusted from the app)', ok(v0) && !changed(v0) && (v0 as any).extra?.paid === false && (await get(p1.id)).status === 'ACCEPTED', v0);
  check('host cannot verify the payment', code(await OrderService.verifyPayment(p1.id, ua)) === 403);
  const liveStatus = new Promise<any>((res) => {
    const t = setTimeout(() => res(null), 2000);
    a.on(EV.messageNew, (m: any) => { if (m?.type === 'order_status' && m.payload?.status === 'PAID') { clearTimeout(t); res(m); } });
  });
  const sim = await OrderService.simulatePayment(p1.id, ub);
  check('simulated payment moves to PAID with the place-order deadline (120 min)',
    changed(sim) && orderOf(sim).status === 'PAID' && orderOf(sim).payment?.status === 'PAID' &&
    Math.abs(new Date(orderOf(sim).deadlines.orderPlaceBy as any).getTime() - Date.now() - 120 * 60_000) < 5000, sim);
  check('host got the "payment received" card live', (await liveStatus)?.payload?.status === 'PAID');
  check('payment card shows paid', ((await cards(p1.id, 'order_payment'))[0].payload as any).state === 'paid');
  check('simulate again is idempotent', !changed(await OrderService.simulatePayment(p1.id, ub)) && !changed(await OrderService.verifyPayment(p1.id, ub)));
  check('guest cannot place the order or confirm before it is placed', code(await OrderService.markPlaced(p1.id, ub)) === 403 && code(await OrderService.markReceived(p1.id, ub)) === 409);
  check('next action: host places the order', getOrderNextAction(orderOf(sim), A.id)?.key === 'place_order');
  const pl = await OrderService.markPlaced(p1.id, ua);
  check('host marks placed: ORDER_PLACED, deadline cleared', changed(pl) && orderOf(pl).status === 'ORDER_PLACED' && !orderOf(pl).deadlines.orderPlaceBy, pl);
  check('placed again is idempotent', !changed(await OrderService.markPlaced(p1.id, ua)));
  const hr = await OrderService.markReceived(p1.id, ua);
  check('host received: HOST_RECEIVED, nothing paid out yet', changed(hr) && orderOf(hr).status === 'HOST_RECEIVED' && orderOf(hr).payment?.status === 'PAID' && getPaymentProvider().payouts.length === 0, hr);
  check('host received again is idempotent', !changed(await OrderService.markReceived(p1.id, ua)));
  pushes.length = 0;
  const gr = await OrderService.markReceived(p1.id, ub);
  await new Promise((r) => setTimeout(r, 50));
  check('both confirmed -> RELEASED and exactly one payout', changed(gr) && orderOf(gr).status === 'RELEASED' && orderOf(gr).payment?.status === 'RELEASED' && !!orderOf(gr).payment?.releasedAt && getPaymentProvider().payouts.length === 1, gr);
  const done1: any = (await cards(p1.id, 'order_status')).pop()!.payload;
  const textOf = (await cards(p1.id, 'order_status')).pop()!.text;
  check('RELEASED posts the final "Payment credited" card for the host (amount, short ref, time, names)',
    done1.status === 'RELEASED' && done1.title === 'Payment credited' && done1.amount === 43 && /^[A-Z0-9]{8}$/.test(done1.reference) && !!done1.at &&
    done1.hostName === 'Asha' && done1.guestName === 'Bala' && done1.hostUserId === A.id &&
    done1.text === '₹43 from Bala has been released to your account. Order complete.', done1);
  check('...and a short line for the guest', done1.guestLine === 'Your payment was released to Asha', done1);
  check('...flagged as test mode while the mock provider is used', done1.testMode === true, done1);
  check('...older builds get a readable text bubble', /Payment credited/.test(textOf) && textOf.includes('₹43'), textOf);
  check('the final status label is "Completed"', orderStatusLabel('RELEASED') === 'Completed');
  check('payout reference stored on the order', !!(orderOf(gr).payment as any).payoutReference && done1.reference === (orderOf(gr).payment as any).payoutReference.slice(-8).toUpperCase());
  const hostPush = pushes.filter((p) => p.to === 'ExponentPushToken[host-asha]');
  const guestPush = pushes.filter((p) => p.to === 'ExponentPushToken[guest-bala]');
  check('host is pushed "₹43 credited"', hostPush.length === 1 && hostPush[0].body === '₹43 credited', pushes);
  check('guest is pushed "Order complete"', guestPush.length === 1 && /^Order complete/.test(guestPush[0].body) && guestPush[0].title === 'Order complete', pushes);
  check('one amount everywhere: quote = held = QR = payout card',
    orderOf(gr).quote!.guestShare === 43 && orderOf(gr).payment!.amount === 43 && orderOf(gr).payment!.upiUri!.includes('am=43.00') && done1.amount === 43 &&
    ((await cards(p1.id, 'order_payment'))[0].payload as any).amount === 43 &&
    (await cards(p1.id, 'order_status')).filter((m) => (m.payload as any).status === 'PAID').every((m) => (m.payload as any).text.includes('₹43 held')));
  check('payment card shows released', ((await cards(p1.id, 'order_payment'))[0].payload as any).state === 'released');
  check('guest received again is idempotent: no second payout, no second push', !changed(await OrderService.markReceived(p1.id, ub)) && getPaymentProvider().payouts.length === 1 && pushes.length === 2);
  check('event log recorded the journey', ['created', 'host_locked', 'quote_accepted', 'payment_received', 'order_placed', 'released'].every((t) => (orderOf(gr).log.some((e) => e.type === t) || t === 'created')), orderOf(gr).log.map((e) => e.type));
  check('a released order cannot be cancelled or reported', code(await OrderService.cancel(p1.id, ua)) === 409 && code(await OrderService.report(p1.id, ub, 'late')) === 409);
  a.disconnect(); b.disconnect();

  // ---------- 5b. amounts stay consistent when the suggestion is fractional ----------
  const p13 = await mkPair();
  await OrderService.proposeHost(p13.id, ua, A.id); await OrderService.acceptHost(p13.id, ub);
  await OrderService.chooseMode(p13.id, ua, 'WITH_APP'); await OrderService.chooseMode(p13.id, ub, 'WITH_APP');
  await OrderService.sendItems(p13.id, ub, [{ name: 'Milk', qty: 1 }]);
  const fq = await OrderService.sendQuote(p13.id, ua, { unitPrices: [20], deliveryFee: 3, platformFee: 2, hostItemsTotal: 60 });
  check('fractional suggestion (21.25) is stored as a whole rupee', orderOf(fq).quote!.guestShare === 21 && orderOf(fq).quote!.suggestedGuestShare === 21 && orderOf(fq).quote!.total === 85 && orderOf(fq).quote!.hostShare === 64, orderOf(fq).quote);
  await OrderService.acceptQuote(p13.id, ub);
  const fp = await OrderService.pay(p13.id, ub);
  check('the QR amount is the same ₹21', orderOf(fp).payment!.amount === 21 && orderOf(fp).payment!.upiUri!.includes('am=21.00'), orderOf(fp).payment);
  await OrderService.simulatePayment(p13.id, ub);
  const heldCard: any = (await cards(p13.id, 'order_status')).filter((m) => (m.payload as any).status === 'PAID').pop()!.payload;
  check('the held amount says ₹21', heldCard.text.includes('₹21 held') && !heldCard.text.includes('25'), heldCard);
  await OrderService.markPlaced(p13.id, ua);
  await OrderService.markReceived(p13.id, ua);
  pushes.length = 0;
  await OrderService.markReceived(p13.id, ub);
  await new Promise((r) => setTimeout(r, 50));
  const fin: any = (await cards(p13.id, 'order_status')).pop()!.payload;
  check('the payout card and the host push say ₹21 too', fin.amount === 21 && fin.text.startsWith('₹21 ') && pushes.some((p) => p.body === '₹21 credited'), { fin, pushes });

  // ---------- 5b2. progress bar stage ----------
  const pr = (o: Partial<{ status: any; deliveredAt: any; cartLocked: boolean }> = {}) => ({ status: 'accepted' as const, deliveredAt: null, cartLocked: false, ...o });
  const ord = (status: string, n = 0, dispute: any = null) => ({ status, items: Array.from({ length: n }, () => ({ name: 'x', qty: 1 })), dispute }) as any;
  check('stage: matched, no order -> paired', getPoolStage(pr()) === 'paired');
  check('stage: no order keeps the old behaviour (legacy stage passed through)', getPoolStage(pr(), null, null, 'items') === 'items' && getPoolStage(pr(), null, null, 'ordered') === 'ordered');
  check('stage: Without app chat keeps the old behaviour', getPoolStage(pr(), ord('WITHOUT_APP'), null, 'items') === 'items' && getPoolStage(pr(), ord('WITHOUT_APP'), null, 'paired') === 'paired');
  check('stage: host / mode vote -> still paired', getPoolStage(pr(), ord('HOST_PENDING')) === 'paired' && getPoolStage(pr(), ord('MODE_PENDING')) === 'paired' && getPoolStage(pr(), ord('ITEMS_REQUESTED', 0)) === 'paired');
  check('stage: items sent, quoted, accepted, paid -> items', ['ITEMS_REQUESTED'].every((s) => getPoolStage(pr(), ord(s, 2)) === 'items') && ['QUOTED', 'ACCEPTED', 'PAID'].every((s) => getPoolStage(pr(), ord(s, 2)) === 'items'));
  check('stage: ORDER_PLACED -> ordered', getPoolStage(pr(), ord('ORDER_PLACED', 2)) === 'ordered');
  check('stage: HOST_RECEIVED / GUEST_RECEIVED / RELEASED -> delivered', ['HOST_RECEIVED', 'GUEST_RECEIVED', 'RELEASED'].every((s) => getPoolStage(pr(), ord(s, 2)) === 'delivered'));
  check('stage: delivery tracker ORDERED (or later) -> ordered, DELIVERED -> delivered', getPoolStage(pr(), null, { stage: 'ORDERED' }) === 'ordered' && getPoolStage(pr(), null, { stage: 'out_for_delivery' }) === 'ordered' && getPoolStage(pr(), null, { stage: 'DELIVERED' }) === 'delivered' && getPoolStage(pr(), null, { stage: 'PENDING' }) === 'paired');
  check('stage: never moves backwards', getPoolStage(pr(), ord('PAID', 2), null, 'ordered') === 'ordered' && getPoolStage(pr({ deliveredAt: new Date() }), ord('PAID', 2)) === 'delivered');
  check('stage: disputed keeps the stage it was in; cancelled / refunded add nothing',
    getPoolStage(pr(), ord('DISPUTED', 2, { fromStatus: 'ORDER_PLACED' })) === 'ordered' && getPoolStage(pr(), ord('CANCELLED', 2)) === 'paired' && getPoolStage(pr(), ord('REFUNDED', 2)) === 'paired');
  {
    // against the real flow: the stage follows the order as it moves
    const ps = await mkPair();
    const live = async () => getPoolStage(await PairService.getById(ps.id) as any, orderMemory.get(ps.id) || null);
    check('stage (live flow): fresh pair -> paired', (await live()) === 'paired');
    await drive(ps.id, 'mode');
    check('stage (live flow): both With app -> still paired', (await live()) === 'paired');
    await OrderService.sendItems(ps.id, ub, items);
    check('stage (live flow): items sent -> items', (await live()) === 'items');
    await OrderService.sendQuote(ps.id, ua, quoteBody); await OrderService.acceptQuote(ps.id, ub); await OrderService.pay(ps.id, ub); await OrderService.simulatePayment(ps.id, ub);
    check('stage (live flow): paid -> items', (await live()) === 'items');
    await OrderService.markPlaced(ps.id, ua);
    check('stage (live flow): order placed -> ordered', (await live()) === 'ordered');
    await OrderService.markReceived(ps.id, ua);
    check('stage (live flow): host received -> delivered', (await live()) === 'delivered');
    await OrderService.markReceived(ps.id, ub);
    check('stage (live flow): released -> delivered', (await live()) === 'delivered');
  }

  // ---------- 5c. both people see the "Payment credited" card live, whoever confirms last ----------
  for (const guestFirst of [false, true]) {
    const label = guestFirst ? 'guest confirms first, host last' : 'host confirms first, guest last';
    const pq = await mkPair();
    await drive(pq.id, 'placed');
    const sa = connect(`http://localhost:${port}`, { auth: { token: A.token }, transports: ['websocket'], reconnection: false });
    const sb = connect(`http://localhost:${port}`, { auth: { token: B.token }, transports: ['websocket'], reconnection: false });
    await Promise.all([opened(sa), opened(sb)]);
    const seen: Record<string, any[]> = { host: [], guest: [] };
    sa.on(EV.messageNew, (m: any) => seen.host.push(m));
    sb.on(EV.messageNew, (m: any) => seen.guest.push(m));
    const first = await OrderService.markReceived(pq.id, guestFirst ? ub : ua);
    check(`[${label}] first confirmation: ${guestFirst ? 'GUEST_RECEIVED' : 'HOST_RECEIVED'}, not released yet`,
      orderOf(first).status === (guestFirst ? 'GUEST_RECEIVED' : 'HOST_RECEIVED') && getPaymentProvider().payouts.every((x) => !x.endsWith(orderOf(first).id)), orderOf(first).status);
    const second = await OrderService.markReceived(pq.id, guestFirst ? ua : ub);
    check(`[${label}] the second confirmation releases`, changed(second) && orderOf(second).status === 'RELEASED' && orderOf(second).payment?.status === 'RELEASED', orderOf(second).status);
    check(`[${label}] payout ran once for this order`, getPaymentProvider().payouts.filter((x) => x.endsWith(orderOf(second).id)).length === 1);
    await wait(250);
    const credited = (list: any[]) => list.filter((m) => m.type === 'order_status' && m.payload?.status === 'RELEASED' && m.payload?.title === 'Payment credited');
    check(`[${label}] HOST receives the credited card over message:new`, credited(seen.host).length === 1, seen.host.map((m) => m.type));
    check(`[${label}] GUEST receives the credited card over message:new`, credited(seen.guest).length === 1, seen.guest.map((m) => m.type));
    check(`[${label}] neither gets it twice`, seen.host.filter((m) => m.type === 'order_status').length === new Set(seen.host.map((m) => m.id)).size);
    sa.disconnect(); sb.disconnect();
  }

  // ---------- 6. auto refund ----------
  const p4 = await mkPair();
  await drive(p4.id, 'paid');
  const payoutsBefore = getPaymentProvider().payouts.length;
  const base = Date.now();
  const s119 = await OrderService.sweep(new Date(base + 119 * 60_000));
  check('before the deadline nothing is refunded', s119.refunded === 0 && (await get(p4.id)).status === 'PAID');
  const s121 = await OrderService.sweep(new Date(base + 121 * 60_000));
  const o4 = await get(p4.id);
  check('after ORDER_PLACE_DEADLINE_MIN the guest is refunded', s121.refunded === 1 && o4.status === 'REFUNDED' && o4.payment?.status === 'REFUNDED' && !!o4.payment?.refundedAt && getPaymentProvider().refunds.length === 1, { s121, o4: o4.status });
  check('refunds are not repeated', (await OrderService.sweep(new Date(base + 500 * 60_000))).refunded === 0 && getPaymentProvider().refunds.length === 1);
  check('host cannot place a refunded order', code(await OrderService.markPlaced(p4.id, ua)) === 409);
  check('refund notice posted', (await cards(p4.id, 'order_status')).some((m) => (m.payload as any).status === 'REFUNDED'));
  // a failing refund changes nothing and is retried
  const p4b = await mkPair();
  await drive(p4b.id, 'paid');
  getPaymentProvider().failNextRefund = true;
  await OrderService.sweep(new Date(Date.now() + 130 * 60_000));
  check('failed refund leaves the order PAID', (await get(p4b.id)).status === 'PAID');
  await OrderService.sweep(new Date(Date.now() + 131 * 60_000));
  check('failed refund is retried by the next sweep', (await get(p4b.id)).status === 'REFUNDED');

  // ---------- 7. auto release ----------
  const p5 = await mkPair();
  await drive(p5.id, 'placed');
  await OrderService.markReceived(p5.id, ua);
  const t0 = Date.now();
  const r23 = await OrderService.sweep(new Date(t0 + 23 * 3_600_000));
  check('before AUTO_RELEASE_HOURS nothing is released', r23.released === 0 && (await get(p5.id)).status === 'HOST_RECEIVED');
  const nb = getPaymentProvider().payouts.length;
  pushes.length = 0;
  const r25 = await OrderService.sweep(new Date(t0 + 25 * 3_600_000));
  await new Promise((r) => setTimeout(r, 50));
  const o5 = await get(p5.id);
  check('host confirmed, guest silent 24 h -> auto release', r25.released === 1 && o5.status === 'RELEASED' && getPaymentProvider().payouts.length === nb + 1, { r25, s: o5.status });
  const autoCard: any = (await cards(p5.id, 'order_status')).pop()!.payload;
  check('auto release posts the same credited card and pushes both', autoCard.title === 'Payment credited' && /automatically/.test(autoCard.text) && pushes.length === 2, { autoCard, pushes });
  check('the silent guest confirming later is rejected cleanly (already released)', code(await OrderService.markReceived(p5.id, ub)) === 409 && getPaymentProvider().payouts.length === nb + 1);
  check('auto release is not repeated', (await OrderService.sweep(new Date(t0 + 99 * 3_600_000))).released === 0 && getPaymentProvider().payouts.length === nb + 1);
  // guest first, host silent: no auto release, host confirming releases at once
  const p5b = await mkPair();
  await drive(p5b.id, 'placed');
  await OrderService.markReceived(p5b.id, ub);
  check('guest confirmed first: status GUEST_RECEIVED, never auto released', (await get(p5b.id)).status === 'GUEST_RECEIVED' && (await OrderService.sweep(new Date(Date.now() + 999 * 3_600_000))).released === 0);
  check('host confirming after the guest releases immediately', orderOf(await OrderService.markReceived(p5b.id, ua)).status === 'RELEASED');
  // payout failure is retried
  const p5c = await mkPair();
  await drive(p5c.id, 'placed');
  await OrderService.markReceived(p5c.id, ua);
  getPaymentProvider().failNextPayout = true;
  const failed = await OrderService.markReceived(p5c.id, ub);
  check('failed payout: confirmations kept, not RELEASED', ok(failed) && orderOf(failed).status === 'GUEST_RECEIVED' && orderOf(failed).payment?.status === 'PAID', failed);
  await OrderService.sweep(new Date());
  check('failed payout is retried by the sweeper', (await get(p5c.id)).status === 'RELEASED');

  // ---------- 8. dispute freezes the payout ----------
  const p6 = await mkPair();
  await drive(p6.id, 'placed');
  await OrderService.markReceived(p6.id, ua); // starts the auto release clock
  check('report needs a reason', code(await OrderService.report(p6.id, ub, '')) === 400);
  check('outsider cannot report', code(await OrderService.report(p6.id, uc, 'x')) === 403);
  const rp = await OrderService.report(p6.id, ub, 'Items missing');
  const o6 = orderOf(rp);
  check('report sets DISPUTED and clears the timers', changed(rp) && o6.status === 'DISPUTED' && o6.dispute?.by === B.id && !o6.deadlines.autoReleaseAt && !o6.deadlines.orderPlaceBy, rp);
  check('report again is idempotent', !changed(await OrderService.report(p6.id, ua, 'me too')));
  const payoutsNow = getPaymentProvider().payouts.length;
  const refundsNow = getPaymentProvider().refunds.length;
  const sw = await OrderService.sweep(new Date(Date.now() + 9999 * 3_600_000));
  check('sweeper never releases or refunds a disputed order', sw.released === 0 && sw.refunded === 0 && getPaymentProvider().payouts.length === payoutsNow && getPaymentProvider().refunds.length === refundsNow && (await get(p6.id)).status === 'DISPUTED');
  check('payout stays frozen: received/placed/cancel are rejected',
    code(await OrderService.markReceived(p6.id, ub)) === 409 && code(await OrderService.markPlaced(p6.id, ua)) === 409 && code(await OrderService.cancel(p6.id, ua)) === 409);
  check('disputed card posted', (await cards(p6.id, 'order_status')).some((m) => (m.payload as any).status === 'DISPUTED'));
  // report while paid (before placed) also freezes the refund timer
  const p6b = await mkPair();
  await drive(p6b.id, 'paid');
  await OrderService.report(p6b.id, ua, 'Guest looks suspicious');
  check('disputed while PAID is not auto refunded', (await OrderService.sweep(new Date(Date.now() + 9999 * 60_000))).refunded === 0 && (await get(p6b.id)).status === 'DISPUTED');
  check('nothing held yet: report rejected', code(await OrderService.report((await (async () => { const p = await mkPair(); await drive(p.id, 'quoted'); return p; })()).id, ub, 'x')) === 409);

  // ---------- 9. cancel ----------
  const p7 = await mkPair();
  await drive(p7.id, 'quoted');
  const cn = await OrderService.cancel(p7.id, ub, 'Changed my mind');
  check('cancel before payment -> CANCELLED', changed(cn) && orderOf(cn).status === 'CANCELLED', cn);
  check('cancel again is idempotent', !changed(await OrderService.cancel(p7.id, ua)));
  check('quote card closed', ((await cards(p7.id, 'order_quote'))[0].payload as any).state === 'superseded');
  check('a cancelled order accepts nothing more', code(await OrderService.acceptQuote(p7.id, ub)) === 409 && code(await OrderService.pay(p7.id, ub)) === 409);
  const p8 = await mkPair();
  await drive(p8.id, 'paid');
  const cr = await OrderService.cancel(p8.id, ua, 'Out of stock');
  check('host cancels after payment -> REFUNDED', changed(cr) && orderOf(cr).status === 'REFUNDED' && orderOf(cr).payment?.status === 'REFUNDED', cr);
  const p9 = await mkPair();
  await drive(p9.id, 'placed');
  check('cannot cancel after the order is placed', code(await OrderService.cancel(p9.id, ub)) === 409 && (await get(p9.id)).status === 'ORDER_PLACED');

  // ---------- 10. chat safety ----------
  const forged = await ChatService.send(p1.id, ua, { type: 'order_status', text: 'forged', payload: { orderId: 'x', status: 'RELEASED' } });
  check('clients cannot send order_* messages', !forged.ok);
  const forged2 = await ChatService.send(p1.id, ua, { type: 'order_quote', text: 'forged', payload: { x: 1 } }, { system: false });
  check('...not even with a payload', !forged2.ok);
  const all = (await ChatService.list(p1.id)).messages;
  check('order cards carry text for older app builds', all.filter((m) => isOrderMessageType(m.type)).every((m) => (m.text || '').length > 0 && !!m.payload));
  check('existing chat still works next to an order', (await ChatService.send(p1.id, ua, { type: 'text', text: 'hello' })).ok);

  // blocked users cannot act
  const p10 = await mkPair();
  await OrderService.start(p10.id, ua);
  await ModerationService.block(B.id, A.id, true);
  check('a blocked pair cannot act on the order', code(await OrderService.acceptHost(p10.id, ua)) === 403 && code(await OrderService.acceptHost(p10.id, ub)) === 403);
  await ModerationService.block(B.id, A.id, false);
  check('after unblocking it works again', ok(await OrderService.acceptHost(p10.id, ua)));

  // leaving the pool closes the order flow but allows cancel
  const p11 = await mkPair();
  await OrderService.start(p11.id, ua);
  await ChatService.leavePool(p11.id, ua);
  check('a cancelled pool blocks new order steps but still allows cancel', code(await OrderService.acceptHost(p11.id, ub)) === 409 && ok(await OrderService.cancel(p11.id, ub)));

  // ---------- 11. production safety ----------
  process.env.NODE_ENV = 'production';
  check('dev simulate is disabled in production', devSimulateEnabled() === false && code(await OrderService.simulatePayment(p1.id, ub)) === 404);
  process.env.NODE_ENV = 'test';

  // ---------- 12. HTTP routes ----------
  const app = express();
  app.use(express.json());
  app.use('/api/orders', orderRoutes);
  const web = http.createServer(app);
  await new Promise<void>((r) => web.listen(0, r));
  const base2 = `http://localhost:${(web.address() as any).port}/api/orders`;
  const call = async (method: string, path: string, token?: string, body?: unknown) => {
    const res = await fetch(`${base2}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, json: (await res.json().catch(() => null)) as any };
  };
  const p12 = await mkPair();
  check('HTTP: no token -> 401', (await call('GET', `/${p12.id}`)).status === 401);
  const g0 = await call('GET', `/${p12.id}`, A.token);
  check('HTTP: GET before start -> order null, devSimulate on', g0.status === 200 && g0.json.data.order === null && g0.json.data.devSimulate === true, g0);
  check('HTTP: outsider GET -> 403', (await call('GET', `/${p12.id}`, C.token)).status === 403);
  const st = await call('POST', `/${p12.id}/start`, A.token);
  check('HTTP: start -> order HOST_PENDING', st.status === 200 && st.json.data.order.status === 'HOST_PENDING', st);
  check('HTTP: wrong user gets 403 and illegal step 409',
    (await call('POST', `/${p12.id}/host/accept`, C.token)).status === 403 && (await call('POST', `/${p12.id}/mode`, A.token, { mode: 'WITH_APP' })).status === 409);
  check('HTTP: accept host -> MODE_PENDING', (await call('POST', `/${p12.id}/host/accept`, B.token)).json.data.order.status === 'MODE_PENDING');
  const mv = await call('POST', `/${p12.id}/mode`, A.token, { mode: 'WITH_APP' });
  check("HTTP: partner's pick is hidden while the vote is open", mv.json.data.order.modeChoices[A.id] === 'WITH_APP' && !(B.id in mv.json.data.order.modeChoices));
  const ghost = await call('GET', `/${new mongoose.Types.ObjectId().toString()}`, A.token);
  check('HTTP: unknown pair -> 403 (no existence leak)', ghost.status === 403, ghost);
  const sims = await call('POST', `/${p12.id}/dev/simulate-payment`, B.token);
  check('HTTP: dev simulate route exists in test and rejects an illegal state', sims.status === 409, sims);
  web.close();

  server.close();
  await SocketService.close();
  console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
