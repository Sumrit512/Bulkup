import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import type { OrderQuote, OrderQuoteCardPayload } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { SP } from '../../../theme/spacing';
import { CardProps, CardShell } from '../cards/CardShell';
import { formatINR } from '../utils';
import { useOrderCtx } from './OrderContext';
import { MoneyRow, OrderButton, ReasonBox, StatePill } from './OrderUi';

/** Lines, fees and the guest's share. Used by the quote card and by the guest's review sheet. */
export const QuoteBody: React.FC<{ quote: OrderQuote; guestName: string }> = ({ quote, guestName }) => {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 4 }}>
      {quote.lines.map((l, i) => (
        <MoneyRow key={`${l.name}-${i}`} label={`${l.qty}× ${l.name}${l.note ? ` (${l.note})` : ''}`} value={l.lineTotal} />
      ))}
      {quote.hostItemsTotal > 0 && <MoneyRow label="Host's own items" value={quote.hostItemsTotal} muted />}
      <MoneyRow label="Delivery fee" value={quote.deliveryFee} muted />
      <MoneyRow label="Platform fee" value={quote.platformFee} muted />
      <View style={[styles.rule, { backgroundColor: colors.surfaceBorder }]} />
      <MoneyRow label="Order total" value={quote.total} muted />
      <MoneyRow label={`${guestName} pays`} value={quote.guestShare} bold />
      {quote.edited && (
        <Text style={[styles.note, { color: colors.textMuted }]}>Host adjusted the share (suggested {formatINR(quote.suggestedGuestShare)})</Text>
      )}
    </View>
  );
};

/** Answer buttons for the guest. Also reused inside the review sheet. */
export const QuoteAnswer: React.FC<{ onDone?: () => void; onInputFocus?: () => void }> = ({ onDone, onInputFocus }) => {
  const { actions, busy } = useOrderCtx();
  const [rejecting, setRejecting] = useState(false);
  const accept = async () => {
    const err = await actions.acceptQuote();
    if (err) Alert.alert('Could not accept', err);
    else onDone?.();
  };
  if (rejecting) {
    return (
      <ReasonBox
        placeholder="Why? e.g. price too high, wrong item"
        submitLabel="Reject quote"
        danger
        onInputFocus={onInputFocus}
        onCancel={() => setRejecting(false)}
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
      <OrderButton label="Accept quote" onPress={accept} loading={busy} />
      <OrderButton label="Reject" variant="outline" onPress={() => setRejecting(true)} disabled={busy} />
    </View>
  );
};

export const QuoteCard: React.FC<CardProps> = ({ message, mine }) => {
  const { colors } = useTheme();
  const ctx = useOrderCtx();
  const p = message.payload as unknown as OrderQuoteCardPayload;
  const order = ctx.order;
  const guestName = order?.guestUserId === ctx.myId ? 'You' : ctx.partnerName;
  const live = p.state === 'pending' && order?.status === 'QUOTED' && order.chatRefs.quote === message.id;
  const iAmGuest = order?.guestUserId === ctx.myId;

  const pill =
    p.state === 'accepted' ? <StatePill label="Accepted" tone="accent" /> : p.state === 'rejected' ? <StatePill label="Rejected" tone="warn" /> : p.state === 'superseded' ? <StatePill label="Replaced" /> : <StatePill label="Waiting" />;

  return (
    <CardShell message={message} mine={mine} label="QUOTE">
      <View style={styles.head}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>{formatINR(p.quote.guestShare)}</Text>
        {pill}
      </View>
      <QuoteBody quote={p.quote} guestName={guestName} />
      {p.state === 'rejected' && !!p.rejectReason && <Text style={[styles.note, { color: colors.textSecondary }]}>Reason: {p.rejectReason}</Text>}
      {live && iAmGuest && !ctx.poolClosed && <QuoteAnswer />}
      {live && !iAmGuest && <Text style={[styles.note, { color: colors.textSecondary }]}>Waiting for {ctx.partnerName} to answer</Text>}
    </CardShell>
  );
};

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 26, fontWeight: '700' },
  rule: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
  note: { fontSize: 12, fontStyle: 'italic' },
});
