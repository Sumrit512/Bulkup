import React from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import type {
  OrderHostCardPayload,
  OrderItemsCardPayload,
  OrderMode,
  OrderModeCardPayload,
  OrderPaymentCardPayload,
} from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { SP } from '../../../theme/spacing';
import { CardProps, CardShell } from '../cards/CardShell';
import { formatINR } from '../utils';
import { useOrderCtx } from './OrderContext';
import { OrderButton, StatePill } from './OrderUi';

const modeLabel = (m: OrderMode) => (m === 'WITH_APP' ? 'With app (guaranteed)' : 'Without app');

/** order_host: who hosts. */
export const OrderHostCard: React.FC<CardProps> = ({ message, mine }) => {
  const { colors } = useTheme();
  const ctx = useOrderCtx();
  const p = message.payload as unknown as OrderHostCardPayload;
  const who = p.hostUserId === ctx.myId ? 'You' : ctx.partnerName;
  const live = p.state === 'proposed' && ctx.order?.status === 'HOST_PENDING' && ctx.order.chatRefs.host === message.id && !ctx.poolClosed;
  const canAnswer = live && p.proposedBy !== ctx.myId;
  const accept = async () => {
    const err = await ctx.actions.acceptHost();
    if (err) Alert.alert('Could not accept', err);
  };
  return (
    <CardShell message={message} mine={mine} label="ORDER HOST">
      <View style={styles.head}>
        <Text style={[styles.big, { color: colors.textPrimary }]}>{who === 'You' ? 'You host' : `${who} hosts`}</Text>
        {p.state === 'accepted' ? <StatePill label="Locked" tone="accent" /> : p.state === 'superseded' ? <StatePill label="Replaced" /> : <StatePill label="Proposed" />}
      </View>
      <Text style={[styles.sub, { color: colors.textMuted }]}>
        {p.proposedBy === null ? 'Suggested because they created the request.' : p.proposedBy === ctx.myId ? 'You suggested this.' : `${ctx.partnerName} suggested this.`}
      </Text>
      {canAnswer && (
        <View style={{ gap: SP.sm }}>
          <OrderButton label="Accept" onPress={accept} loading={ctx.busy} />
          <OrderButton label="Choose someone else" variant="outline" onPress={() => ctx.openSheet('host')} />
        </View>
      )}
      {live && !canAnswer && <Text style={[styles.sub, { color: colors.textSecondary }]}>Waiting for {ctx.partnerName} to accept</Text>}
    </CardShell>
  );
};

/** order_mode: With app / Without app. */
export const OrderModeCard: React.FC<CardProps> = ({ message, mine }) => {
  const { colors } = useTheme();
  const ctx = useOrderCtx();
  const p = message.payload as unknown as OrderModeCardPayload;
  const order = ctx.order;
  const live = order?.status === 'MODE_PENDING' && order.chatRefs.mode === message.id && !ctx.poolClosed;
  const myChoice = order?.modeChoices?.[ctx.myId];
  const partnerChose = (p.chosenBy || []).includes(ctx.partnerId);
  const choose = async (m: OrderMode) => {
    const err = await ctx.actions.chooseMode(m);
    if (err) Alert.alert('Could not save', err);
  };
  return (
    <CardShell message={message} mine={mine} label="ORDER TYPE">
      {p.result ? (
        <>
          <View style={styles.head}>
            <Text style={[styles.big, { color: colors.textPrimary }]}>{modeLabel(p.result)}</Text>
            <StatePill label="Decided" tone="accent" />
          </View>
          {!!p.reason && <Text style={[styles.sub, { color: colors.textSecondary }]}>{p.reason}</Text>}
        </>
      ) : (
        <>
          <Text style={[styles.sub, { color: colors.textSecondary }]}>
            Both of you pick. With app: the company holds the payment until you both get your items. Without app: normal chat, no guarantee.
          </Text>
          {live && !myChoice && (
            <View style={{ gap: SP.sm }}>
              <OrderButton label="With app (guaranteed)" onPress={() => choose('WITH_APP')} loading={ctx.busy} />
              <OrderButton label="Without app" variant="outline" onPress={() => choose('WITHOUT_APP')} disabled={ctx.busy} />
            </View>
          )}
          {live && !!myChoice && (
            <Text style={[styles.sub, { color: colors.textSecondary }]}>You chose {modeLabel(myChoice)}. Waiting for {ctx.partnerName}.</Text>
          )}
          {live && !myChoice && partnerChose && <Text style={[styles.sub, { color: colors.textMuted }]}>{ctx.partnerName} has chosen.</Text>}
        </>
      )}
    </CardShell>
  );
};

/** order_items: what the guest wants. */
export const OrderItemsCard: React.FC<CardProps> = ({ message, mine }) => {
  const { colors } = useTheme();
  const p = message.payload as unknown as OrderItemsCardPayload;
  const pill =
    p.state === 'quoted' ? <StatePill label="Quoted" tone="accent" /> : p.state === 'rejected' ? <StatePill label="Rejected" tone="warn" /> : p.state === 'superseded' ? <StatePill label="Updated" /> : <StatePill label="Sent" />;
  return (
    <CardShell message={message} mine={mine} label="ITEMS REQUESTED">
      <View style={styles.head}>
        <Text style={[styles.sub, { color: colors.textSecondary }]}>
          {(p.items || []).reduce((n, i) => n + i.qty, 0)} items{p.round > 1 ? ` · version ${p.round}` : ''}
        </Text>
        {pill}
      </View>
      {(p.items || []).map((it, i) => (
        <View key={`${it.name}-${i}`}>
          <Text style={[styles.line, { color: colors.textPrimary }]}>
            {it.qty}× {it.name}
          </Text>
          {!!it.note && <Text style={[styles.sub, { color: colors.textMuted }]}>{it.note}</Text>}
        </View>
      ))}
    </CardShell>
  );
};

/** order_payment: the amount the guest pays to the company wallet. */
export const OrderPaymentCard: React.FC<CardProps> = ({ message, mine }) => {
  const { colors } = useTheme();
  const ctx = useOrderCtx();
  const p = message.payload as unknown as OrderPaymentCardPayload;
  const order = ctx.order;
  const iAmGuest = order?.guestUserId === ctx.myId;
  const pill =
    p.state === 'paid' ? <StatePill label="Paid" tone="accent" /> : p.state === 'released' ? <StatePill label="Paid out" tone="accent" /> : p.state === 'refunded' ? <StatePill label="Refunded" /> : p.state === 'cancelled' ? <StatePill label="Cancelled" /> : <StatePill label="Pending" />;
  return (
    <CardShell message={message} mine={mine} label="PAYMENT TO COMPANY WALLET">
      <View style={styles.head}>
        <Text style={[styles.big, { color: colors.textPrimary }]}>{formatINR(p.amount)}</Text>
        {pill}
      </View>
      <Text style={[styles.sub, { color: colors.textMuted }]}>Held by the company until both of you confirm you got your items.</Text>
      {p.state === 'pending' && iAmGuest && order?.status === 'ACCEPTED' && !ctx.poolClosed && (
        <OrderButton label="Show QR to pay" onPress={() => ctx.openSheet('pay')} />
      )}
    </CardShell>
  );
};

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SP.sm },
  big: { fontSize: 20, fontWeight: '700', flexShrink: 1 },
  line: { fontSize: 14, fontWeight: '600' },
  sub: { fontSize: 12 },
});
