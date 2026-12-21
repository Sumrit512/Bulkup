import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { OrderPaymentCardPayload } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { SP } from '../../../theme/spacing';
import type { CardProps } from '../cards/CardShell';
import { useOrderCtx } from './OrderContext';
import { PayActions, PayBody, usePayFlow } from './PayPanel';
import { Money, OrderCard, StatePill, WaitingRow } from './OrderUi';

/** order_payment: the amount the guest pays to the CartPool wallet. The guest pays right here; the host just watches the state. */
export const OrderPaymentCard: React.FC<CardProps> = ({ message, mine }) => {
  const { colors } = useTheme();
  const ctx = useOrderCtx();
  const p = message.payload as unknown as OrderPaymentCardPayload;
  const order = ctx.order;
  const iAmGuest = order?.guestUserId === ctx.myId;
  const live = p.state === 'pending' && iAmGuest && order?.status === 'ACCEPTED' && !ctx.poolClosed && order.payment?.reference === p.reference;
  const flow = usePayFlow(live);
  const chip =
    p.state === 'paid' ? <StatePill label="Paid" tone="good" /> :
    p.state === 'released' ? <StatePill label="Paid out" tone="good" /> :
    p.state === 'refunded' ? <StatePill label="Refunded" tone="accent" /> :
    p.state === 'cancelled' ? <StatePill label="Cancelled" /> :
    <StatePill label="Waiting for payment" tone="amber" />;

  return (
    <OrderCard message={message} mine={mine} title="Payment" icon="wallet-outline" chip={chip} stateKey={p.state}>
      {live ? (
        <>
          <PayBody flow={flow} />
          <PayActions flow={flow} />
        </>
      ) : (
        <View style={{ gap: SP.sm }}>
          <Money value={p.amount} style={styles.amount} />
          <Text style={[styles.sub, { color: colors.textSecondary }]}>
            {p.state === 'pending'
              ? iAmGuest ? 'Open this card when it is time to pay.' : `${ctx.partnerName} pays CartPool, not you.`
              : p.state === 'paid' ? 'Held by CartPool until you both confirm you got your items.'
              : p.state === 'released' ? 'Released to the host.'
              : p.state === 'refunded' ? 'Refunded to the guest.'
              : 'This payment request was cancelled.'}
          </Text>
          {p.state === 'pending' && !iAmGuest && <WaitingRow text={`Waiting for ${ctx.partnerName} to pay`} />}
        </View>
      )}
    </OrderCard>
  );
};

const styles = StyleSheet.create({
  amount: { fontSize: 28, fontWeight: '800' },
  sub: { fontSize: 12, lineHeight: 17 },
});
