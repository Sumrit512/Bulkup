import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { OrderHostCardPayload } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { SP } from '../../../theme/spacing';
import type { CardProps } from '../cards/CardShell';
import { useOrderCtx } from './OrderContext';
import { Avatar, CardSkeleton, CompactLine, InlineError, OptionTile, OrderButton, OrderCard, StatePill, useAct } from './OrderUi';

/**
 * order_host: "Who will place the order?" as two tiles in the chat. Tapping a tile suggests that person; if the other person
 * already suggested it, tapping (or Confirm) locks it. Once locked it collapses to "Triman Kaur is hosting".
 */
export const OrderHostCard: React.FC<CardProps> = ({ message, mine }) => {
  const { colors } = useTheme();
  const ctx = useOrderCtx();
  const { busy, error, run, retry } = useAct();
  const p = message.payload as unknown as OrderHostCardPayload;
  const order = ctx.order;
  const name = (id: string) => (id === ctx.myId ? 'You' : ctx.partnerName);

  if (p.state === 'accepted') {
    return <CompactLine icon="person-circle-outline" text={p.hostUserId === ctx.myId ? 'You are hosting' : `${ctx.partnerName} is hosting`} />;
  }
  if (p.state === 'superseded') return <CompactLine icon="swap-horizontal-outline" text="Host suggestion replaced" iconColor={colors.textMuted} />;

  const live = order?.status === 'HOST_PENDING' && order.chatRefs.host === message.id && !ctx.poolClosed;
  const iProposed = p.proposedBy === ctx.myId;
  const answering = live && !iProposed;
  const chip = iProposed ? (
    <StatePill label={`Waiting for ${ctx.partnerName} to confirm`} tone="accent" />
  ) : p.proposedBy === null ? (
    <StatePill label="Suggested" />
  ) : (
    <StatePill label={`${ctx.partnerName} suggested ${name(p.hostUserId) === 'You' ? 'you' : 'themselves'}`} tone="accent" />
  );

  const pick = (id: string) => {
    if (!live || busy) return;
    if (id === p.hostUserId && answering) return void run(ctx.actions.acceptHost);
    if (id === p.hostUserId && iProposed) return;
    void run(() => ctx.actions.proposeHost(id));
  };

  const tiles = [ctx.myId, ctx.partnerId].map((id) => (
    <OptionTile
      key={id}
      title={name(id)}
      sub={id === ctx.myId ? 'You place the order and pay the app' : `${ctx.partnerName} places the order and pays the app`}
      selected={p.hostUserId === id}
      disabled={!live || busy}
      onPress={live ? () => pick(id) : undefined}
      leading={<Avatar name={id === ctx.myId ? 'You' : ctx.partnerName} />}
    />
  ));

  return (
    <OrderCard message={message} mine={mine} title="Who will place the order?" icon="cart-outline" chip={chip} stateKey={`${p.state}-${p.hostUserId}`}>
      <Text style={[styles.caption, { color: colors.textSecondary }]}>Hosts place the order and pay the app. Others send a list and pay their share.</Text>
      {!ctx.loaded ? (
        <CardSkeleton lines={3} />
      ) : (
        <View style={{ gap: SP.sm }} accessibilityRole="radiogroup">
          {tiles}
        </View>
      )}
      {answering && (
        <OrderButton
          label={`Confirm: ${name(p.hostUserId) === 'You' ? 'You host' : `${ctx.partnerName} hosts`}`}
          onPress={() => void run(ctx.actions.acceptHost)}
          loading={busy}
        />
      )}
      {live && iProposed && <Text style={[styles.caption, { color: colors.textMuted }]}>Changed your mind? Tap the other tile.</Text>}
      <InlineError text={error} onRetry={() => void retry()} />
    </OrderCard>
  );
};

const styles = StyleSheet.create({
  caption: { fontSize: 12, lineHeight: 17 },
});
