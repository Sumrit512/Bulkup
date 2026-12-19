import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ORDER_FUNDS_HELD, OrderStatus, OrderStatusCardPayload, getOrderNextAction, orderRoleOf, orderStatusLabel } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { useRunOrderNext } from '../../../hooks/useOrderNext';
import { SP } from '../../../theme/spacing';
import { formatINR, formatTime } from '../utils';
import { CardProps, CardShell } from '../cards/CardShell';
import { useOrderCtx } from './OrderContext';
import { OrderButton, ReasonBox, StatePill } from './OrderUi';

const TONE: Partial<Record<OrderStatus, 'accent' | 'warn' | 'muted'>> = {
  RELEASED: 'accent',
  PAID: 'accent',
  ORDER_PLACED: 'accent',
  DISPUTED: 'warn',
  CANCELLED: 'muted',
  REFUNDED: 'muted',
  WITHOUT_APP: 'warn',
};

/** order_status: a progress step. Only the newest status card shows buttons, matched to this user's role. */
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
  const warn = p.status === 'WITHOUT_APP' || p.status === 'DISPUTED';

  // Final card: the money reached the host. Written for the host; the guest gets one short line.
  if (p.status === 'RELEASED' && p.title && typeof p.amount === 'number') {
    const iAmHost = p.hostUserId ? p.hostUserId === ctx.myId : mine;
    return (
      <CardShell message={message} mine={mine} label="COMPLETED">
        <View style={styles.head}>
          <Ionicons name="checkmark-circle" size={22} color={colors.accentText} />
          <View style={{ flexDirection: 'row', gap: SP.xs }}>
            {p.testMode && <StatePill label="Test mode" tone="warn" />}
            <StatePill label={orderStatusLabel('RELEASED')} tone="accent" />
          </View>
        </View>
        {iAmHost ? (
          <>
            <Text style={[styles.title, { color: colors.textPrimary }]}>{p.title}</Text>
            <Text style={[styles.amount, { color: colors.accentText }]}>{formatINR(p.amount)}</Text>
            <Text style={[styles.text, { color: colors.textPrimary }]}>{p.text}</Text>
          </>
        ) : (
          <>
            <Text style={[styles.title, { color: colors.textPrimary }]}>Order complete</Text>
            <Text style={[styles.text, { color: colors.textPrimary }]}>{p.guestLine || p.text}</Text>
            <Text style={[styles.sub, { color: colors.textMuted }]}>{formatINR(p.amount)} paid out</Text>
          </>
        )}
        <Text style={[styles.sub, { color: colors.textMuted }]}>
          {p.reference ? `Ref ${p.reference}` : ''}
          {p.reference && p.at ? ' · ' : ''}
          {p.at ? formatTime(p.at) : ''}
        </Text>
        {p.testMode && <Text style={[styles.sub, { color: colors.textMuted }]}>Test mode: no real money moved.</Text>}
      </CardShell>
    );
  }

  return (
    <CardShell message={message} mine={mine} label="ORDER UPDATE">
      <View style={styles.head}>
        <Ionicons
          name={warn ? 'warning-outline' : p.status === 'RELEASED' ? 'checkmark-circle' : 'shield-checkmark-outline'}
          size={20}
          color={warn ? colors.status.pending : colors.accentText}
        />
        <StatePill label={orderStatusLabel(p.status)} tone={TONE[p.status] || 'muted'} />
      </View>
      <Text style={[styles.text, { color: colors.textPrimary }]}>{p.text || message.text}</Text>
      {latest && !!order?.rejectReason && order.status === 'ITEMS_REQUESTED' && (
        <Text style={[styles.sub, { color: colors.textSecondary }]}>Reason given: {order.rejectReason}</Text>
      )}
      {!!next && (
        <OrderButton
          label={next.label}
          onPress={() => runNext(next.key)}
          loading={ctx.busy && (next.key === 'place_order' || next.key === 'confirm_received')}
        />
      )}
      {canReport && !reporting && <OrderButton label="Report problem" variant="danger" onPress={() => setReporting(true)} />}
      {canReport && reporting && (
        <ReasonBox
          placeholder="What went wrong? The payout will be frozen."
          submitLabel="Report"
          danger
          onCancel={() => setReporting(false)}
          onSubmit={async (reason) => {
            const err = await ctx.actions.report(reason);
            if (err) Alert.alert('Could not report', err);
            return err;
          }}
        />
      )}
    </CardShell>
  );
};

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SP.sm },
  text: { fontSize: 14, lineHeight: 19 },
  title: { fontSize: 16, fontWeight: '700' },
  amount: { fontSize: 30, fontWeight: '800' },
  sub: { fontSize: 12, fontStyle: 'italic' },
});
