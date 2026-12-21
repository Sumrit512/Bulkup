import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ORDER_FUNDS_HELD, OrderStatus, OrderStatusCardPayload, getOrderNextAction, orderRoleOf, orderStatusLabel } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { useRunOrderNext } from '../../../hooks/useOrderNext';
import { SP } from '../../../theme/spacing';
import type { CardProps } from '../cards/CardShell';
import { formatINR, formatTime } from '../utils';
import { useOrderCtx } from './OrderContext';
import { OrderTimeline, buildTimeline } from './OrderTimeline';
import { CardSkeleton, CompactLine, Money, OrderButton, OrderCard, ReasonBox, StatePill, WaitingRow } from './OrderUi';

const PROGRESS: OrderStatus[] = ['PAID', 'ORDER_PLACED', 'HOST_RECEIVED', 'GUEST_RECEIVED'];

const TONE: Partial<Record<OrderStatus, 'accent' | 'warn' | 'muted' | 'good' | 'amber'>> = {
  RELEASED: 'good',
  PAID: 'good',
  ORDER_PLACED: 'accent',
  HOST_RECEIVED: 'accent',
  GUEST_RECEIVED: 'accent',
  DISPUTED: 'warn',
  CANCELLED: 'muted',
  REFUNDED: 'muted',
  WITHOUT_APP: 'amber',
};

/**
 * order_status: one step of the order. The newest progress card is the live timeline (Paid, Ordered, Received, Released) with
 * the next button; older ones shrink to a line. The final card is "Payment credited" for the host.
 */
export const OrderStatusCard: React.FC<CardProps> = ({ message, mine }) => {
  const { colors } = useTheme();
  const ctx = useOrderCtx();
  const runNext = useRunOrderNext();
  const [reporting, setReporting] = useState(false);
  const p = message.payload as unknown as OrderStatusCardPayload;
  const order = ctx.order;
  const latest = !!order && order.chatRefs.status === message.id && !ctx.poolClosed;
  const next = latest ? getOrderNextAction(order, ctx.myId) : null;
  const canReport = latest && !!order && ORDER_FUNDS_HELD.includes(order.status) && orderRoleOf(order, ctx.myId) !== 'none';
  const timeline = order ? <OrderTimeline rows={buildTimeline(order, ctx.myId, ctx.partnerName)} /> : <CardSkeleton lines={4} />;

  const report = !canReport ? null : !reporting ? (
    <OrderButton label="Report a problem" variant="danger" icon="flag-outline" onPress={() => setReporting(true)} />
  ) : (
    <ReasonBox
      placeholder="What went wrong? The payout will be frozen."
      submitLabel="Report"
      danger
      onCancel={() => setReporting(false)}
      onSubmit={ctx.actions.report}
    />
  );
  const nextButton = !!next && (
    <OrderButton label={next.label} onPress={() => runNext(next.key)} loading={ctx.busy && (next.key === 'place_order' || next.key === 'confirm_received')} />
  );

  // Final card: the money reached the host. Written for the host; the guest gets one short line. Both see the timeline.
  if (p.status === 'RELEASED' && p.title && typeof p.amount === 'number') {
    const iAmHost = p.hostUserId ? p.hostUserId === ctx.myId : mine;
    return (
      <OrderCard
        message={message}
        mine={mine}
        title={iAmHost ? p.title : 'Order complete'}
        icon="checkmark-circle"
        iconColor={colors.online}
        accent="good"
        chip={p.testMode ? <StatePill label="Test mode" tone="amber" /> : <StatePill label={orderStatusLabel('RELEASED')} tone="good" />}
        stateKey="released"
      >
        {iAmHost ? (
          <>
            <Money value={p.amount} style={styles.amount} color={colors.textPrimary} />
            <Text style={[styles.text, { color: colors.textPrimary }]}>{p.text}</Text>
          </>
        ) : (
          <>
            <Text style={[styles.text, { color: colors.textPrimary }]}>{p.guestLine || p.text}</Text>
            <Text style={[styles.sub, { color: colors.textMuted }]}>{formatINR(p.amount)} paid out</Text>
          </>
        )}
        {timeline}
        <Text style={[styles.sub, { color: colors.textMuted }]}>
          {p.reference ? `Ref ${p.reference}` : ''}
          {p.reference && p.at ? ' · ' : ''}
          {p.at ? formatTime(p.at) : ''}
          {p.testMode ? ' · Test mode: no real money moved' : ''}
        </Text>
      </OrderCard>
    );
  }

  // Progress steps: the live timeline on the newest one, a single line on the older ones.
  if (PROGRESS.includes(p.status)) {
    if (!latest) return <CompactLine icon="checkmark-circle-outline" text={p.text || message.text} />;
    return (
      <OrderCard message={message} mine={mine} title={orderStatusLabel(p.status)} icon="shield-checkmark" iconColor={colors.online} chip={<StatePill label="Guaranteed" tone="good" />} stateKey={p.status}>
        <Text style={[styles.text, { color: colors.textSecondary }]}>{p.text || message.text}</Text>
        {timeline}
        {!next && !!order && orderRoleOf(order, ctx.myId) !== 'none' && ORDER_FUNDS_HELD.includes(order.status) && (
          <WaitingRow text={`Waiting for ${ctx.partnerName}`} />
        )}
        {nextButton}
        {report}
      </OrderCard>
    );
  }

  const warn = p.status === 'WITHOUT_APP' || p.status === 'DISPUTED';
  return (
    <OrderCard
      message={message}
      mine={mine}
      title={orderStatusLabel(p.status)}
      icon={warn ? 'warning-outline' : 'shield-checkmark-outline'}
      iconColor={warn ? colors.status.pending : colors.accentText}
      accent={p.status === 'WITHOUT_APP' ? 'amber' : 'none'}
      chip={p.status === 'WITHOUT_APP' || p.status === 'DISPUTED' ? undefined : <StatePill label={p.status === 'ITEMS_REQUESTED' ? 'Guaranteed' : 'Update'} tone={p.status === 'ITEMS_REQUESTED' ? 'good' : TONE[p.status] || 'muted'} />}
      stateKey={p.status}
    >
      <Text style={[styles.text, { color: colors.textPrimary }]}>{p.text || message.text}</Text>
      {latest && !!order?.rejectReason && order.status === 'ITEMS_REQUESTED' && (
        <View style={styles.reason}>
          <Ionicons name="chatbox-ellipses-outline" size={16} color={colors.textMuted} />
          <Text style={[styles.sub, { color: colors.textSecondary, flex: 1 }]}>Reason given: {order.rejectReason}</Text>
        </View>
      )}
      {nextButton}
      {report}
    </OrderCard>
  );
};

const styles = StyleSheet.create({
  text: { fontSize: 14, lineHeight: 19 },
  amount: { fontSize: 30, fontWeight: '800' },
  sub: { fontSize: 12, lineHeight: 17 },
  reason: { flexDirection: 'row', alignItems: 'center', gap: SP.sm },
});
