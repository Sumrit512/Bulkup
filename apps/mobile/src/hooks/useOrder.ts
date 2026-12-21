import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { OrderItem, OrderView, isOrderMessageType } from '@bulkup/shared';
import { OrderApiResult, orderApi } from '../services/api';
import { useSocket } from '../context/SocketContext';
import type { UiMessage } from './useChat';

export interface OrderActions {
  start: () => Promise<string | null>;
  proposeHost: (hostUserId: string) => Promise<string | null>;
  acceptHost: () => Promise<string | null>;
  /** Send "Use CartPool guarantee". The other person accepts or declines. */
  offerGuarantee: () => Promise<string | null>;
  /** After the guarantee started: ask to go back to chat only (needs the other person to agree). */
  proposeSwitch: () => Promise<string | null>;
  /** Accept the pending offer or switch proposal sent by the other person. */
  acceptOffer: () => Promise<string | null>;
  declineOffer: () => Promise<string | null>;
  sendItems: (items: OrderItem[], note?: string) => Promise<string | null>;
  sendQuote: (q: { unitPrices: number[]; deliveryFee: number; platformFee: number; hostItemsTotal?: number; guestShare?: number }) => Promise<string | null>;
  acceptQuote: () => Promise<string | null>;
  rejectQuote: (reason: string) => Promise<string | null>;
  pay: () => Promise<string | null>;
  /** Resolves to { error, paid }: paid=false means the money has not arrived yet. */
  verifyPayment: () => Promise<{ error: string | null; paid: boolean }>;
  simulatePayment: () => Promise<string | null>;
  markPlaced: () => Promise<string | null>;
  markReceived: () => Promise<string | null>;
  report: (reason: string) => Promise<string | null>;
  cancel: (reason?: string) => Promise<string | null>;
}

/**
 * Live state of the guaranteed order for one chat. The server is the source of truth: every action returns the
 * new order, and we re-fetch whenever an order card in the chat appears or changes (message:new / message:update).
 */
export function useOrder(opts: { pairId: string; messages: UiMessage[] }) {
  const { pairId, messages } = opts;
  const socket = useSocket();
  const [view, setView] = useState<OrderView | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    const r = await orderApi.get(pairId);
    if (!alive.current) return;
    if (r.view) setView(r.view);
    setLoaded(true);
  }, [pairId]);

  useEffect(() => {
    setView(null);
    setLoaded(false);
  }, [pairId]);

  // Changes whenever an order card is added or edited by the server.
  const key = useMemo(
    () =>
      messages
        .filter((m) => isOrderMessageType(m.type))
        .map((m) => `${m.id}${JSON.stringify(m.payload)}`)
        .join('|'),
    [messages]
  );
  useEffect(() => {
    const t = setTimeout(() => void refresh(), 150);
    return () => clearTimeout(t);
  }, [key, refresh, socket.connectCount]);

  const run = useCallback(async (call: () => Promise<OrderApiResult>): Promise<OrderApiResult> => {
    setBusy(true);
    const r = await call();
    if (alive.current) {
      if (r.view) setView(r.view);
      setBusy(false);
    }
    return r;
  }, []);
  const err = async (call: () => Promise<OrderApiResult>) => (await run(call)).error;

  const actions: OrderActions = useMemo(
    () => ({
      start: () => err(() => orderApi.start(pairId)),
      proposeHost: (id) => err(() => orderApi.proposeHost(pairId, id)),
      acceptHost: () => err(() => orderApi.acceptHost(pairId)),
      offerGuarantee: () => err(() => orderApi.offerGuarantee(pairId)),
      proposeSwitch: () => err(() => orderApi.proposeSwitch(pairId)),
      acceptOffer: () => err(() => orderApi.acceptOffer(pairId)),
      declineOffer: () => err(() => orderApi.declineOffer(pairId)),
      sendItems: (items, note) => err(() => orderApi.sendItems(pairId, items, note)),
      sendQuote: (q) => err(() => orderApi.sendQuote(pairId, q)),
      acceptQuote: () => err(() => orderApi.acceptQuote(pairId)),
      rejectQuote: (reason) => err(() => orderApi.rejectQuote(pairId, reason)),
      pay: () => err(() => orderApi.pay(pairId)),
      verifyPayment: async () => {
        const r = await run(() => orderApi.verifyPayment(pairId));
        return { error: r.error, paid: r.extra?.paid !== false };
      },
      simulatePayment: () => err(() => orderApi.simulatePayment(pairId)),
      markPlaced: () => err(() => orderApi.markPlaced(pairId)),
      markReceived: () => err(() => orderApi.markReceived(pairId)),
      report: (reason) => err(() => orderApi.report(pairId, reason)),
      cancel: (reason) => err(() => orderApi.cancel(pairId, reason)),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pairId, run]
  );

  return { view, order: view?.order ?? null, loaded, busy, refresh, actions };
}
