import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { buildOrderQuote } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { R, SP } from '../../../theme/spacing';
import { ChatSheet } from '../ChatSheet';
import { formatINR } from '../utils';
import { useOrderCtx } from './OrderContext';
import { InlineError, OrderButton } from './OrderUi';
import { QuoteAnswer, QuoteBody } from './QuoteCard';
import { FORM_SCROLL, useFieldFlow } from './useFieldFlow';

const toNum = (s: string): number => (s.trim() === '' ? NaN : Number(s));

type Flow = ReturnType<typeof useFieldFlow>;

const Field: React.FC<{ id: string; flow: Flow; label: string; value: string; onChange: (v: string) => void; hint?: string }> = ({ id, flow, label, value, onChange, hint }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.field} {...flow.row(id)}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.label, { color: colors.textPrimary }]}>{label}</Text>
        {!!hint && <Text style={[styles.hint, { color: colors.textMuted }]}>{hint}</Text>}
      </View>
      <TextInput
        value={value}
        onChangeText={(v) => onChange(v.replace(/[^0-9.]/g, ''))}
        keyboardType="decimal-pad"
        {...flow.input(id)}
        placeholder="0"
        placeholderTextColor={colors.textMuted}
        style={[styles.input, { color: colors.textPrimary, borderColor: colors.surfaceBorder, backgroundColor: colors.background }]}
      />
    </View>
  );
};

/**
 * Host: price every item, add the fees, see the guest's automatic share (and edit it).
 * Guest: read the quote and accept or reject it.
 */
export const QuoteSheet: React.FC<{ visible: boolean }> = ({ visible }) => {
  const { colors } = useTheme();
  const { order, view, myId, partnerName, actions, closeSheet, busy } = useOrderCtx();
  const isHost = !!order && order.hostUserId === myId;
  const [prices, setPrices] = useState<string[]>([]);
  const [delivery, setDelivery] = useState('');
  const [platform, setPlatform] = useState('');
  const [hostItems, setHostItems] = useState('');
  const [share, setShare] = useState('');
  const [error, setError] = useState<string | null>(null);
  const flow = useFieldFlow([...(order?.items || []).map((_, i) => `p${i}`), 'delivery', 'platform', 'hostItems', 'share']);

  useEffect(() => {
    if (!visible || !order) return;
    setError(null);
    const q = order.quote;
    setPrices(order.items.map((_, i) => (q?.lines[i] ? String(q.lines[i].unitPrice) : '')));
    setDelivery(q ? String(q.deliveryFee) : '');
    setPlatform(q ? String(q.platformFee) : '');
    const h = q ? q.hostItemsTotal : view?.hostItemsTotalSuggestion ?? 0;
    setHostItems(h ? String(h) : '');
    setShare(q?.edited ? String(q.guestShare) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const input = useMemo(
    () => ({
      items: order?.items || [],
      unitPrices: prices.map(toNum),
      deliveryFee: delivery.trim() === '' ? 0 : toNum(delivery),
      platformFee: platform.trim() === '' ? 0 : toNum(platform),
      hostItemsTotal: hostItems.trim() === '' ? 0 : toNum(hostItems),
      guestShare: share.trim() === '' ? undefined : toNum(share),
    }),
    [order?.items, prices, delivery, platform, hostItems, share]
  );
  const built = useMemo(() => buildOrderQuote(input), [input]);

  if (!order) return <ChatSheet visible={false} title="" onClose={closeSheet}>{null}</ChatSheet>;

  // ----- guest: review -----
  if (!isHost) {
    return (
      <ChatSheet visible={visible} title="Quote from the host" onClose={closeSheet}>
        <ScrollView ref={flow.scrollRef} {...FORM_SCROLL} style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ gap: SP.md, paddingBottom: SP.xl }}>
          {order.quote && order.status === 'QUOTED' ? (
            <>
              <QuoteBody quote={order.quote} guestName="You" />
              <QuoteAnswer onDone={closeSheet} onInputFocus={flow.scrollToEnd} />
            </>
          ) : (
            <Text style={[styles.hint, { color: colors.textSecondary }]}>
              {order.status === 'ITEMS_REQUESTED' ? `Waiting for ${partnerName} to send a quote.` : 'There is no open quote.'}
            </Text>
          )}
        </ScrollView>
      </ChatSheet>
    );
  }

  // ----- host: build the quote -----
  const send = async () => {
    if (!built.ok) return setError(built.error);
    setError(null);
    const err = await actions.sendQuote({
      unitPrices: input.unitPrices,
      deliveryFee: input.deliveryFee,
      platformFee: input.platformFee,
      hostItemsTotal: input.hostItemsTotal,
      ...(input.guestShare !== undefined ? { guestShare: input.guestShare } : {}),
    });
    if (err) setError(err);
    else closeSheet();
  };

  return (
    <ChatSheet
      visible={visible}
      title={order.quote ? 'Update quote' : 'Send quote'}
      onClose={closeSheet}
      footer={
        <View>
          <InlineError text={error} />
          <OrderButton label="Send quote" onPress={send} disabled={!built.ok} loading={busy} />
        </View>
      }
    >
      <ScrollView ref={flow.scrollRef} {...FORM_SCROLL} style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ gap: SP.xs, paddingBottom: SP.xl }}>
        <Text style={[styles.section, { color: colors.textMuted }]}>PRICE PER ITEM</Text>
        {order.items.map((it, i) => (
          <Field
            key={`${it.name}-${i}`}
            id={`p${i}`}
            flow={flow}
            label={`${it.qty}× ${it.name}`}
            hint={it.note}
            value={prices[i] ?? ''}
            onChange={(v) => setPrices((p) => p.map((x, j) => (j === i ? v : x)))}
          />
        ))}
        <Text style={[styles.section, { color: colors.textMuted }]}>FEES</Text>
        <Field id="delivery" flow={flow} label="Delivery fee" value={delivery} onChange={setDelivery} />
        <Field id="platform" flow={flow} label="Platform fee" value={platform} onChange={setPlatform} />
        <Field id="hostItems" flow={flow} label="Your own items" hint="Used to split the fees fairly" value={hostItems} onChange={setHostItems} />
        <View style={[styles.summary, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}>
          {built.ok ? (
            <>
              <Text style={[styles.hint, { color: colors.textMuted }]}>Order total {formatINR(built.quote.total)}</Text>
              <Text style={[styles.big, { color: colors.textPrimary }]}>
                {partnerName} pays {formatINR(built.quote.guestShare)}
              </Text>
              <Text style={[styles.hint, { color: colors.textMuted }]}>Suggested {formatINR(built.quote.suggestedGuestShare)}: their items plus a share of the fees in proportion.</Text>
            </>
          ) : (
            <Text style={[styles.hint, { color: colors.textSecondary }]}>{built.error}</Text>
          )}
        </View>
        <Field id="share" flow={flow} label={`Change ${partnerName}'s share`} hint="Leave empty to use the suggestion" value={share} onChange={setShare} />
      </ScrollView>
    </ChatSheet>
  );
};

const styles = StyleSheet.create({
  section: { fontSize: 11, fontWeight: '600', letterSpacing: 0.8, marginTop: SP.sm },
  field: { flexDirection: 'row', alignItems: 'center', gap: SP.md, minHeight: 48 },
  label: { fontSize: 14, fontWeight: '600' },
  hint: { fontSize: 12, lineHeight: 17 },
  input: { width: 104, minHeight: 44, borderWidth: 1, borderRadius: R.card, paddingHorizontal: SP.md, fontSize: 15, textAlign: 'right' },
  summary: { borderWidth: 1, borderRadius: R.lg, padding: SP.md, gap: 2, marginVertical: SP.sm },
  big: { fontSize: 20, fontWeight: '800' },
});
