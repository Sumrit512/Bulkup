import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { OrderItemsCardPayload } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { SP } from '../../../theme/spacing';
import type { CardProps } from '../cards/CardShell';
import { useOrderCtx } from './OrderContext';
import { EmptyNote, OrderButton, OrderCard, Rule, StatePill, TABULAR, WaitingRow } from './OrderUi';

/** The shopping list as a receipt: quantity column, item names, a count line, then the note. */
export const ItemsReceipt: React.FC<{ items: OrderItemsCardPayload['items']; note?: string | null }> = ({ items, note }) => {
  const { colors } = useTheme();
  const units = items.reduce((n, i) => n + i.qty, 0);
  if (!items.length) return <EmptyNote text="No items on this list yet." />;
  return (
    <View style={{ gap: SP.xs }}>
      {items.map((it, i) => (
        <View key={`${it.name}-${i}`} style={styles.line}>
          <Text style={[styles.qty, TABULAR, { color: colors.textSecondary }]}>{it.qty}×</Text>
          <View style={{ flex: 1 }}>
            <Text style={[styles.name, { color: colors.textPrimary }]}>{it.name}</Text>
            {!!it.note && <Text style={[styles.note, { color: colors.textMuted }]}>{it.note}</Text>}
          </View>
        </View>
      ))}
      <Rule />
      <Text style={[styles.count, TABULAR, { color: colors.textSecondary }]}>
        {items.length} item{items.length === 1 ? '' : 's'} · {units} in total
      </Text>
      {!!note && <Text style={[styles.note, { color: colors.textSecondary }]}>Note: {note}</Text>}
    </View>
  );
};

/** order_items: what the guest wants, as a receipt with a status chip. */
export const OrderItemsCard: React.FC<CardProps> = ({ message, mine }) => {
  const ctx = useOrderCtx();
  const p = message.payload as unknown as OrderItemsCardPayload;
  const order = ctx.order;
  const latest = !!order && order.chatRefs.items === message.id && !ctx.poolClosed;
  const iAmGuest = order?.guestUserId === ctx.myId;
  const chip =
    p.state === 'quoted' ? <StatePill label="Quoted" tone="accent" /> :
    p.state === 'rejected' ? <StatePill label="Declined" tone="warn" /> :
    p.state === 'superseded' ? <StatePill label="Updated" /> :
    p.state === 'cancelled' ? <StatePill label="Cancelled" /> :
    <StatePill label="Sent" tone="accent" />;
  const waiting = latest && p.state === 'sent' && order?.status === 'ITEMS_REQUESTED';
  return (
    <OrderCard message={message} mine={mine} title={p.round > 1 ? `Shopping list (v${p.round})` : 'Shopping list'} icon="receipt-outline" chip={chip} stateKey={p.state}>
      <ItemsReceipt items={p.items || []} note={p.note} />
      {waiting && (iAmGuest ? <WaitingRow text={`Waiting for ${ctx.partnerName} to send a quote`} /> : (
        <OrderButton label="Send quote" icon="pricetag-outline" onPress={() => ctx.openSheet('quote')} />
      ))}
    </OrderCard>
  );
};

const styles = StyleSheet.create({
  line: { flexDirection: 'row', gap: SP.sm, alignItems: 'flex-start' },
  qty: { width: 36, fontSize: 14, fontWeight: '700', textAlign: 'right' },
  name: { fontSize: 14, fontWeight: '600' },
  note: { fontSize: 12, lineHeight: 17 },
  count: { fontSize: 12 },
});
