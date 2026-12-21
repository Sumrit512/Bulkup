import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { buildOrderQuote, computeGuestShare, isShareOverrideFar } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { MIN_TOUCH, R, SP } from '../../../theme/spacing';
import { ChatSheet } from '../ChatSheet';
import { formatINR } from '../utils';
import { useOrderCtx } from './OrderContext';
import { EmptyNote, InlineError, Money, MoneyRow, OrderButton, Rule, TABULAR, WaitingRow, useAct } from './OrderUi';
import { QuoteAnswer, QuoteReceipt } from './QuoteCard';
import { FormInput, KeyboardSheetBody } from './KeyboardSheetBody';
import { OrderFormPage } from './OrderFormPage';

const toNum = (s: string): number => (s.trim() === '' ? NaN : Number(s));

const Field: React.FC<{ id: string; label: string; value: string; onChange: (v: string) => void; hint?: string }> = ({ id, label, value, onChange, hint }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.label, { color: colors.textPrimary }]}>{label}</Text>
        {!!hint && <Text style={[styles.hint, { color: colors.textMuted }]}>{hint}</Text>}
      </View>
      <View style={[styles.inputWrap, { borderColor: colors.surfaceBorder, backgroundColor: colors.background }]}>
        <Text style={[styles.rupee, { color: colors.textMuted }]}>₹</Text>
        <FormInput
          fieldId={id}
          value={value}
          onChangeText={(v) => onChange(v.replace(/[^0-9.]/g, ''))}
          keyboardType="decimal-pad"
          placeholder="0"
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={label}
          style={[styles.input, TABULAR, { color: colors.textPrimary }]}
        />
      </View>
    </View>
  );
};

/**
 * Host: price every item, add the fees and the host's own subtotal, see the live split (and optionally override it).
 * Guest: read the quote as a receipt and accept or decline it.
 */
export const QuoteSheet: React.FC<{ visible: boolean }> = ({ visible }) => {
  const { colors } = useTheme();
  const { order, view, myId, partnerName, loaded, actions, closeSheet } = useOrderCtx();
  const isHost = !!order && order.hostUserId === myId;
  const [prices, setPrices] = useState<string[]>([]);
  const [delivery, setDelivery] = useState('');
  const [platform, setPlatform] = useState('');
  const [hostItems, setHostItems] = useState('');
  const [share, setShare] = useState('');
  const { busy, error, run, retry, clear } = useAct();
  const fields = [...(order?.items || []).map((_, i) => `p${i}`), 'delivery', 'platform', 'hostItems', 'share'];

  useEffect(() => {
    if (!visible || !order) return;
    clear();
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
      <ChatSheet visible={visible} title="Quote from the host" onClose={closeSheet} keyboardManaged>
        <KeyboardSheetBody gap={SP.md}>
          {!loaded ? (
            <WaitingRow text="Loading quote" />
          ) : order.quote && order.status === 'QUOTED' ? (
            <>
              <QuoteReceipt quote={order.quote} guestName="You" />
              <QuoteAnswer onDone={closeSheet} />
            </>
          ) : order.status === 'ITEMS_REQUESTED' ? (
            <WaitingRow text={`Waiting for ${partnerName} to send a quote`} />
          ) : (
            <EmptyNote text="There is no open quote." />
          )}
        </KeyboardSheetBody>
      </ChatSheet>
    );
  }

  // ----- host: build the quote -----
  const send = () =>
    run(async () => {
      if (!built.ok) return built.error;
      const err = await actions.sendQuote({
        unitPrices: input.unitPrices,
        deliveryFee: input.deliveryFee,
        platformFee: input.platformFee,
        hostItemsTotal: input.hostItemsTotal,
        ...(input.guestShare !== undefined ? { guestShare: input.guestShare } : {}),
      });
      if (!err) closeSheet();
      return err;
    });

  // Same function as the quote card, the QR and the payout.
  const guestItems = built.ok ? Math.round(built.quote.lines.reduce((n, l) => n + l.lineTotal, 0) * 100) / 100 : 0;
  const split = built.ok ? computeGuestShare(guestItems, built.quote.hostItemsTotal, built.quote.deliveryFee, built.quote.platformFee) : null;
  const far = built.ok && built.quote.edited && isShareOverrideFar(built.quote.suggestedGuestShare, built.quote.guestShare);
  const delta = built.ok ? built.quote.guestShare - built.quote.suggestedGuestShare : 0;

  return (
    // Long form: a full-screen page (title bar, scrolling body, pinned button) instead of a bottom sheet.
    <OrderFormPage
      visible={visible}
      title={order.quote ? 'Update quote' : 'Send quote'}
      onClose={closeSheet}
      fields={fields}
      footer={
        <View>
          <InlineError text={error} onRetry={() => void retry()} />
          <OrderButton label="Send quote" onPress={() => void send()} disabled={!built.ok} loading={busy} />
        </View>
      }
    >
      <Text style={[styles.section, { color: colors.textMuted }]}>PRICE PER ITEM</Text>
      {order.items.map((it, i) => (
        <Field
          key={`${it.name}-${i}`}
          id={`p${i}`}
          label={`${it.qty}× ${it.name}`}
          hint={it.note}
          value={prices[i] ?? ''}
          onChange={(v) => setPrices((p) => p.map((x, j) => (j === i ? v : x)))}
        />
      ))}
      <Text style={[styles.section, { color: colors.textMuted }]}>FEES</Text>
      <Field id="delivery" label="Delivery fee" value={delivery} onChange={setDelivery} />
      <Field id="platform" label="Platform fee" value={platform} onChange={setPlatform} />
      <Text style={[styles.section, { color: colors.textMuted }]}>HOW TO SPLIT THE FEES</Text>
      <Field
        id="hostItems"
        label="Host's own items subtotal"
        hint="What you are buying for yourself in this order. We use it to split the fees fairly: whoever buys more pays more of them."
        value={hostItems}
        onChange={setHostItems}
      />

      {/* live preview */}
      <View style={[styles.summary, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]} accessibilityLiveRegion="polite">
        <Text style={[styles.section, { color: colors.textSecondary, marginTop: 0 }]}>PREVIEW</Text>
        {built.ok && split ? (
          <>
            <Text style={[styles.hint, { color: colors.textSecondary }]}>{partnerName} pays</Text>
            <Money value={built.quote.guestShare} style={styles.big} />
            <MoneyRow label={`${partnerName}'s items`} value={guestItems} />
            <MoneyRow label="Your items" value={built.quote.hostItemsTotal} />
            <MoneyRow label="Delivery + platform fees" value={split.fees} />
            <Rule />
            <MoneyRow label="Order total" value={built.quote.total} />
            <MoneyRow label={`${partnerName} pays`} value={built.quote.guestShare} bold />
            <MoneyRow label="You pay" value={built.quote.hostShare} bold />
            <Text style={[styles.hint, { color: colors.textSecondary }]}>
              Suggested {formatINR(built.quote.suggestedGuestShare)} = their items + fees × {formatINR(guestItems)} ÷ {formatINR(guestItems + built.quote.hostItemsTotal)}. Whole rupees, so the two shares always add up to the total.
            </Text>
          </>
        ) : (
          <View style={styles.errorRow}>
            <Ionicons name="information-circle-outline" size={18} color={colors.textMuted} />
            <Text style={[styles.hint, { color: colors.textSecondary, flex: 1 }]}>{built.ok ? '' : built.error}</Text>
          </View>
        )}
      </View>

      <Text style={[styles.section, { color: colors.textMuted }]}>OPTIONAL</Text>
      <Field
        id="share"
        label={`Change ${partnerName}'s share`}
        hint={built.ok ? `Leave empty to use the suggestion of ${formatINR(built.quote.suggestedGuestShare)}` : 'Leave empty to use the suggestion'}
        value={share}
        onChange={setShare}
      />
      {far && (
        <View style={[styles.warn, { borderColor: colors.status.pending, backgroundColor: colors.background }]} accessibilityRole="alert">
          <Ionicons name="warning-outline" size={18} color={colors.status.pending} />
          <Text style={[styles.hint, { color: colors.textSecondary, flex: 1 }]}>
            That is {formatINR(Math.abs(delta))} {delta > 0 ? 'more' : 'less'} than the suggested {formatINR(built.ok ? built.quote.suggestedGuestShare : 0)}. {partnerName} will see that you changed it.
          </Text>
        </View>
      )}
    </OrderFormPage>
  );
};

const styles = StyleSheet.create({
  section: { fontSize: 11, fontWeight: '600', letterSpacing: 0.8, marginTop: SP.sm },
  field: { flexDirection: 'row', alignItems: 'center', gap: SP.md, minHeight: 48 },
  label: { fontSize: 14, fontWeight: '600' },
  hint: { fontSize: 12, lineHeight: 17 },
  inputWrap: { flexDirection: 'row', alignItems: 'center', width: 116, minHeight: MIN_TOUCH, borderWidth: 1, borderRadius: R.card, paddingHorizontal: SP.md },
  rupee: { fontSize: 15 },
  input: { flex: 1, minHeight: MIN_TOUCH, fontSize: 15, textAlign: 'right' },
  summary: { borderWidth: 1, borderRadius: R.lg, padding: SP.md, gap: SP.xs, marginVertical: SP.sm },
  big: { fontSize: 32, fontWeight: '800' },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: SP.sm },
  warn: { flexDirection: 'row', alignItems: 'center', gap: SP.sm, borderWidth: 1, borderRadius: R.card, padding: SP.md },
});
