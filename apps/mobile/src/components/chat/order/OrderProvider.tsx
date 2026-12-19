import React, { useCallback, useMemo, useState } from 'react';
import type { UiMessage } from '../../../hooks/useChat';
import { useOrder } from '../../../hooks/useOrder';
import { HostSheet } from './HostSheet';
import { ItemsRequestSheet } from './ItemsRequestSheet';
import { ModeSheet } from './ModeSheet';
import { OrderContextProvider, OrderCtx, OrderSheetName } from './OrderContext';
import { PayQRSheet } from './PayQRSheet';
import { QuoteSheet } from './QuoteSheet';

interface Props {
  pairId: string;
  myId: string;
  partnerId: string;
  partnerName: string;
  messages: UiMessage[];
  /** The person who created the request: the default host suggestion. */
  defaultHostId: string;
  poolClosed: boolean;
  children: React.ReactNode;
}

/**
 * Owns the order state and the order sheets for one chat. ChatScreen wraps its content in this; the cards, the bar and the
 * sheets all read the same live order through context.
 */
export const OrderProvider: React.FC<Props> = ({ pairId, myId, partnerId, partnerName, messages, defaultHostId, poolClosed, children }) => {
  const { view, order, busy, actions } = useOrder({ pairId, messages });
  const [sheet, setSheet] = useState<OrderSheetName | null>(null);
  const openSheet = useCallback((name: OrderSheetName) => setSheet(name), []);
  const closeSheet = useCallback(() => setSheet(null), []);

  const value: OrderCtx = useMemo(
    () => ({ active: true, pairId, myId, partnerId, partnerName, view, order, busy, actions, openSheet, closeSheet, poolClosed }),
    [pairId, myId, partnerId, partnerName, view, order, busy, actions, openSheet, closeSheet, poolClosed]
  );

  return (
    <OrderContextProvider value={value}>
      {children}
      <HostSheet visible={sheet === 'host'} defaultHostId={defaultHostId} />
      <ModeSheet visible={sheet === 'mode'} />
      <ItemsRequestSheet visible={sheet === 'items'} />
      <QuoteSheet visible={sheet === 'quote'} />
      <PayQRSheet visible={sheet === 'pay'} />
    </OrderContextProvider>
  );
};
