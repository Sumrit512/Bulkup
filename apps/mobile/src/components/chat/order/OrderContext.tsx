import React, { createContext, useContext } from 'react';
import type { Order, OrderView } from '@bulkup/shared';
import type { OrderActions } from '../../../hooks/useOrder';

export type OrderSheetName = 'host' | 'mode' | 'items' | 'quote' | 'pay';

export interface OrderCtx {
  /** False outside the provider (older screens): every order card then renders as plain text. */
  active: boolean;
  pairId: string;
  myId: string;
  partnerId: string;
  partnerName: string;
  view: OrderView | null;
  order: Order | null;
  busy: boolean;
  actions: OrderActions;
  openSheet: (name: OrderSheetName) => void;
  closeSheet: () => void;
  /** The chat is closed (cancelled pool): hide new actions. */
  poolClosed: boolean;
}

const unavailable = async () => 'Unavailable';
const noActions: OrderActions = {
  start: unavailable,
  proposeHost: unavailable,
  acceptHost: unavailable,
  chooseMode: unavailable,
  sendItems: unavailable,
  sendQuote: unavailable,
  acceptQuote: unavailable,
  rejectQuote: unavailable,
  pay: unavailable,
  verifyPayment: async () => ({ error: 'Unavailable', paid: false }),
  simulatePayment: unavailable,
  markPlaced: unavailable,
  markReceived: unavailable,
  report: unavailable,
  cancel: unavailable,
};

const Ctx = createContext<OrderCtx>({
  active: false,
  pairId: '',
  myId: '',
  partnerId: '',
  partnerName: 'Partner',
  view: null,
  order: null,
  busy: false,
  actions: noActions,
  openSheet: () => {},
  closeSheet: () => {},
  poolClosed: false,
});

export const OrderContextProvider = Ctx.Provider;
export const useOrderCtx = () => useContext(Ctx);
