import React, { createContext, useContext } from 'react';
import type { UpiPaymentStatus } from '@bulkup/shared';

export interface ChatActions {
  partnerName: string;
  /** Move a UPI card to paid (payer) or received (payee). Resolves to an error message, or null on success. */
  updateUpi: (messageId: string, status: Exclude<UpiPaymentStatus, 'pending'>) => Promise<string | null>;
  /** Delivered status card: the viewer has not rated yet. */
  canRate: boolean;
  openRate: () => void;
}

const noop: ChatActions = {
  partnerName: 'Partner',
  updateUpi: async () => 'Unavailable',
  canRate: false,
  openRate: () => {},
};

const Ctx = createContext<ChatActions>(noop);
export const ChatActionsProvider = Ctx.Provider;
export const useChatActions = () => useContext(Ctx);
