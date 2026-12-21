import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { OrderQuote, OrderQuoteCardPayload, computeGuestShare } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { SP } from '../../../theme/spacing';
import type { CardProps } from '../cards/CardShell';
import { formatINR } from '../utils';
import { useOrderCtx } from './OrderContext';
import { CardSkeleton, CompactLine, Expandable, InlineError, Money, MoneyRow, OrderButton, OrderCard, ReasonBox, Rule, StatePill, TABULAR, WaitingRow, useAct } from './OrderUi';

const pct = (x: number) => `${(x * 100).toFixed(1).replace(/\.0$/, '')}%`;

/** The calculation behind "Your share", with the real numbers of this quote. Reads the same shared function as everything else. */
export const QuoteMath: React.FC<{ quote: OrderQuote; you: boolean; name: string }> = ({ quote, you, name }) => {
  const { colors } = useTheme();
  const guestItems = Math.round(quote.lines.reduce((n, l) => n + l.lineTotal, 0) * 100) / 100;
  const r = computeGuestShare(guestItems, quote.hostItemsTotal, quote.deliveryFee, quote.platformFee);
  const who = you ? 'Your' : `${name}'s`;
  const allItems = guestItems + quote.hostItemsTotal;
  const line = (text: string, strong?: boolean) => (
    <Text style={[styles.math, TABULAR, { color: strong ? colors.textPrimary : colors.textSecondary }, strong && { fontWeight: '700' }]}>{text}</Text>
  );
  return (
    <View style={{ gap: SP.xs }}>
      {line(`${who} share = ${you ? 'your' : 'their'} items + fees × ${you ? 'your' : 'their'} items ÷ all items`)}
      {line(`${who} items: ${formatINR(guestItems)}`)}
      {line(`All items: ${formatINR(guestItems)} + ${formatINR(quote.hostItemsTotal)} (host) = ${formatINR(allItems)}`)}
      {line(`${who} part: ${formatINR(guestItems)} ÷ ${formatINR(allItems)} = ${pct(r.proportion)}`)}
      {line(`Fees: ${formatINR(quote.deliveryFee)} delivery + ${formatINR(quote.platformFee)} platform = ${formatINR(r.fees)}`)}
      {line(`${who} fee share: ${formatINR(r.fees)} × ${pct(r.proportion)} = ${formatINR(Math.round((r.rawGuestShare - guestItems) * 100) / 100)}`)}
      {line(`${formatINR(guestItems)} + ${formatINR(Math.round((r.rawGuestShare - guestItems) * 100) / 100)} = ${formatINR(r.rawGuestShare)}, rounded to ${formatINR(r.guestShare)}`, !quote.edited)}
      {quote.edited && line(`Host set the share to ${formatINR(quote.guestShare)} (suggested ${formatINR(quote.suggestedGuestShare)})`, true)}
      {line(`Order total ${formatINR(quote.total)}: ${you ? 'you' : name} ${formatINR(quote.guestShare)} + host ${formatINR(quote.hostShare)}`)}
    </View>
  );
};

/** Receipt: item lines with prices, the host's own subtotal (what the split is based on), fees, total and the guest's share. */
export const QuoteReceipt: React.FC<{ quote: OrderQuote; guestName: string }> = ({ quote, guestName }) => {
  const { colors } = useTheme();
  const you = guestName === 'You';
  const itemsSum = Math.round(quote.lines.reduce((n, l) => n + l.lineTotal, 0) * 100) / 100;
  const rounding = Math.round((quote.total - (itemsSum + quote.hostItemsTotal + quote.deliveryFee + quote.platformFee)) * 100) / 100;
  return (
    <View style={{ gap: SP.xs }}>
      {quote.lines.map((l, i) => (
        <MoneyRow key={`${l.name}-${i}`} label={`${l.qty}× ${l.name}${l.note ? ` (${l.note})` : ''}`} sub={l.qty > 1 ? `${formatINR(l.unitPrice)} each` : undefined} value={l.lineTotal} />
      ))}
      <MoneyRow label={you ? 'Your items' : `${guestName}'s items`} value={itemsSum} muted />
      <MoneyRow label="Host's items subtotal" sub="The fees are split in proportion to the items each of you ordered" value={quote.hostItemsTotal} muted />
      <MoneyRow label="Delivery fee" value={quote.deliveryFee} muted />
      <MoneyRow label="Platform fee" value={quote.platformFee} muted />
      {rounding !== 0 && <MoneyRow label="Rounding" value={rounding} muted />}
      <Rule />
      <MoneyRow label="Order total" value={quote.total} muted />
      <View style={styles.shareBox}>
        <Text style={[styles.shareLabel, { color: colors.textSecondary }]}>{you ? 'Your share' : `${guestName} pays`}</Text>
        <Money value={quote.guestShare} style={styles.share} />
        {quote.edited && <Text style={[styles.note, { color: colors.textMuted }]}>Host adjusted this (suggested {formatINR(quote.suggestedGuestShare)})</Text>}
      </View>
      <Expandable label="How we calculated this">
        <QuoteMath quote={quote} you={you} name={guestName} />
      </Expandable>
    </View>
  );
};

/** Accept / Decline (with a reason) for the guest. Also used in the review sheet. */
export const QuoteAnswer: React.FC<{ onDone?: () => void }> = ({ onDone }) => {
  const { actions } = useOrderCtx();
  const { busy, error, run, retry } = useAct();
  const [declining, setDeclining] = useState(false);
  if (declining) {
    return (
      <ReasonBox
        placeholder="Why? e.g. price too high, wrong item"
        submitLabel="Decline quote"
        danger
        onCancel={() => setDeclining(false)}
        onSubmit={async (reason) => {
          const err = await actions.rejectQuote(reason);
          if (!err) onDone?.();
          return err;
        }}
      />
    );
  }
  return (
    <View style={{ gap: SP.sm }}>
      <InlineError text={error} onRetry={() => void retry()} />
      <OrderButton label="Accept" icon="checkmark" onPress={() => void run(async () => { const e = await actions.acceptQuote(); if (!e) onDone?.(); return e; })} loading={busy} />
      <OrderButton label="Decline" variant="outline" onPress={() => setDeclining(true)} disabled={busy} />
    </View>
  );
};

export const QuoteCard: React.FC<CardProps> = ({ message, mine }) => {
  const { colors } = useTheme();
  const ctx = useOrderCtx();
  const p = message.payload as unknown as OrderQuoteCardPayload;
  const order = ctx.order;
  const iAmGuest = order?.guestUserId === ctx.myId;
  const guestName = iAmGuest ? 'You' : ctx.partnerName;
  const live = p.state === 'pending' && order?.status === 'QUOTED' && order.chatRefs.quote === message.id;

  if (p.state === 'superseded') return <CompactLine icon="time-outline" iconColor={colors.textMuted} text="Earlier quote replaced" />;
  if (p.state === 'cancelled') return <CompactLine icon="close-circle-outline" iconColor={colors.textMuted} text="Quote cancelled" />;

  const chip =
    p.state === 'accepted' ? <StatePill label="Accepted" tone="good" /> :
    p.state === 'rejected' ? <StatePill label="Declined" tone="warn" /> :
    <StatePill label={iAmGuest ? 'Needs your answer' : 'Waiting'} tone="accent" />;

  return (
    <OrderCard message={message} mine={mine} title="Quote" icon="pricetag-outline" chip={chip} stateKey={p.state}>
      {!ctx.loaded && p.state === 'pending' ? (
        <CardSkeleton lines={4} />
      ) : p.state === 'pending' ? (
        <QuoteReceipt quote={p.quote} guestName={guestName} />
      ) : (
        <>
          <View style={styles.shareBox}>
            <Text style={[styles.shareLabel, { color: colors.textSecondary }]}>{iAmGuest ? 'Your share' : `${guestName} pays`}</Text>
            <Money value={p.quote.guestShare} style={styles.share} />
          </View>
          <Expandable label="Show receipt">
            <QuoteReceipt quote={p.quote} guestName={guestName} />
          </Expandable>
        </>
      )}
      {p.state === 'rejected' && !!p.rejectReason && <Text style={[styles.note, { color: colors.textSecondary }]}>Reason: {p.rejectReason}</Text>}
      {live && iAmGuest && !ctx.poolClosed && <QuoteAnswer />}
      {live && !iAmGuest && <WaitingRow text={`Waiting for ${ctx.partnerName} to answer`} />}
    </OrderCard>
  );
};

const styles = StyleSheet.create({
  shareBox: { gap: 2, paddingVertical: SP.xs },
  shareLabel: { fontSize: 12, fontWeight: '600' },
  share: { fontSize: 32, fontWeight: '800' },
  note: { fontSize: 12, lineHeight: 17 },
  math: { fontSize: 12, lineHeight: 18 },
});
