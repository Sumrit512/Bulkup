import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CART_LIMITS, CartItem, PairCartState } from '@bulkup/shared';
import { useTheme } from '../../context/ThemeContext';
import { MIN_TOUCH, R, SP } from '../../theme/spacing';
import { PrimaryButton, SheetInput } from '../Sheet';
import { SheetModal } from './SheetModal';
import { formatINR } from './utils';

interface Row {
  key: string;
  id?: string;
  name: string;
  qty: string;
  price: string;
}

interface Props {
  visible: boolean;
  onClose: () => void;
  cart: PairCartState | null;
  myId: string;
  partnerId: string;
  partnerName: string;
  onSave: (items: CartItem[]) => Promise<{ error?: string }>;
  onSaved: (message: string) => void;
}

let rowSeq = 0;
const newKey = () => `r${Date.now().toString(36)}${rowSeq++}`;
const toRows = (items: CartItem[]): Row[] =>
  items.map((i) => ({ key: newKey(), id: i.id, name: i.name, qty: String(i.qty), price: String(i.price) }));

/** Shared cart: my editable list, the partner's read-only list, combined total and free-delivery progress. */
export const CartSheet: React.FC<Props> = ({ visible, onClose, cart, myId, partnerId, partnerName, onSave, onSaved }) => {
  const { colors } = useTheme();
  const locked = Boolean(cart?.locked);
  const mine = useMemo(() => cart?.carts.find((c) => c.userId === myId)?.items ?? [], [cart, myId]);
  const theirs = useMemo(() => cart?.carts.find((c) => c.userId === partnerId)?.items ?? [], [cart, partnerId]);
  const calc = cart?.calc;
  const mySubtotal = calc?.perUser.find((u) => u.userId === myId)?.subtotal ?? 0;
  const theirSubtotal = calc?.perUser.find((u) => u.userId === partnerId)?.subtotal ?? 0;

  const [rows, setRows] = useState<Row[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kbOpen, setKbOpen] = useState(false);

  const scrollRef = useRef<ScrollView>(null);
  const rowY = useRef<Record<string, number>>({});
  const inputs = useRef<Record<string, TextInput | null>>({});

  // fresh draft each time the sheet opens
  useEffect(() => {
    if (visible) {
      setRows(toRows(mine));
      setDirty(false);
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  // pick up server changes (another device) while there is no unsaved edit
  const mineKey = JSON.stringify(mine);
  useEffect(() => {
    if (visible && !dirty) setRows(toRows(mine));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mineKey]);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKbOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKbOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const update = (key: string, patch: Partial<Row>) => {
    setDirty(true);
    setError(null);
    setRows((p) => p.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };
  const addRow = () => {
    const key = newKey();
    setDirty(true);
    setRows((p) => [...p, { key, name: '', qty: '1', price: '' }]);
    setTimeout(() => {
      inputs.current[`n:${key}`]?.focus();
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 120);
  };
  const removeRow = (key: string) => {
    setDirty(true);
    setError(null);
    setRows((p) => p.filter((r) => r.key !== key));
  };
  const focusNext = (id: string) => inputs.current[id]?.focus();

  const draftTotal = rows.reduce((a, r) => a + (parseInt(r.qty, 10) || 0) * (parseFloat(r.price) || 0), 0);

  const save = async () => {
    const items: CartItem[] = [];
    for (const r of rows) {
      const name = r.name.trim();
      const blank = !name && !r.price.trim();
      if (blank) continue;
      const qty = parseInt(r.qty, 10);
      const price = parseFloat(r.price);
      if (!name) return setError('Give every item a name.');
      if (name.length > CART_LIMITS.maxNameLength) return setError(`Names can be up to ${CART_LIMITS.maxNameLength} characters.`);
      if (!(qty >= CART_LIMITS.minQty && qty <= CART_LIMITS.maxQty)) return setError('Quantity must be 1 to 99.');
      if (!(price >= 0 && price <= CART_LIMITS.maxPrice)) return setError('Enter a price for every item.');
      items.push({ id: r.id || r.key, name, qty, price });
    }
    setSaving(true);
    const res = await onSave(items);
    setSaving(false);
    if (res.error) return setError(res.error);
    setDirty(false);
    onSaved(items.length ? 'Items saved' : 'Your items were cleared');
    onClose();
  };

  const free = calc?.isFree;
  const footer = (
    <View>
      {!kbOpen && calc && (
        <View style={[styles.summary, { borderTopColor: colors.surfaceBorder }]}>
          <View style={styles.sumRow}>
            <Text style={[styles.sumLabel, { color: colors.textSecondary }]}>Combined total</Text>
            <Text style={[styles.sumValue, { color: colors.textPrimary }]}>{formatINR(calc.total)}</Text>
          </View>
          <View style={[styles.bar, { backgroundColor: colors.surfaceBorder }]}>
            <View style={[styles.barFill, { width: `${Math.round(calc.freeProgress * 100)}%`, backgroundColor: colors.primaryAccent }]} />
          </View>
          <Text style={[styles.hint, { color: free ? colors.accentText : colors.textMuted }]}>
            {free ? 'Free delivery unlocked' : `${formatINR(calc.remainingForFree)} more for free delivery (from ${formatINR(calc.freeThreshold)})`}
          </Text>
          <Text style={[styles.hint, { color: colors.textMuted }]}>
            Handling fee {formatINR(calc.handlingFee)}, {formatINR(calc.handlingShare)} each
          </Text>
        </View>
      )}
      {error ? <Text style={[styles.error, { color: colors.status.declined }]}>{error}</Text> : null}
      {locked ? (
        <View style={[styles.lockedBar, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}>
          <Ionicons name="lock-closed" size={16} color={colors.accentText} />
          <Text style={[styles.lockedText, { color: colors.textPrimary }]}>Order placed, cart locked</Text>
        </View>
      ) : (
        <PrimaryButton label={dirty ? `Save items (${formatINR(draftTotal)})` : 'Save items'} onPress={save} disabled={!dirty} loading={saving} />
      )}
    </View>
  );

  return (
    <SheetModal visible={visible} onClose={onClose} footer={footer}>
      <View style={styles.titleRow}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Shared cart</Text>
        {locked && <Ionicons name="lock-closed" size={16} color={colors.textMuted} style={{ marginLeft: 8 }} />}
      </View>

      <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" style={styles.body} contentContainerStyle={{ paddingBottom: SP.md }}>
        <View style={styles.sectionHead}>
          <Text style={[styles.sectionTitle, { color: colors.accentText }]}>YOUR ITEMS</Text>
          <Text style={[styles.sectionTotal, { color: colors.textSecondary }]}>{formatINR(dirty ? draftTotal : mySubtotal)}</Text>
        </View>

        {rows.length === 0 && (
          <Text style={[styles.empty, { color: colors.textMuted }]}>
            {locked ? 'You added no items.' : 'No items yet. Add what you want to order.'}
          </Text>
        )}

        {rows.map((r, i) => (
          <View key={r.key} style={styles.itemRow} onLayout={(e) => { rowY.current[r.key] = e.nativeEvent.layout.y; }}>
            <SheetInput
              ref={(el) => { inputs.current[`n:${r.key}`] = el; }}
              style={{ flex: 1 }}
              placeholder="Item"
              value={r.name}
              editable={!locked}
              maxLength={CART_LIMITS.maxNameLength}
              returnKeyType="next"
              blurOnSubmit={false}
              onFocus={() => scrollRef.current?.scrollTo({ y: Math.max(0, (rowY.current[r.key] ?? 0) - 8), animated: true })}
              onSubmitEditing={() => focusNext(`q:${r.key}`)}
              onChangeText={(v) => update(r.key, { name: v })}
            />
            <SheetInput
              ref={(el) => { inputs.current[`q:${r.key}`] = el; }}
              style={{ width: 56, textAlign: 'center' }}
              placeholder="Qty"
              value={r.qty}
              editable={!locked}
              keyboardType="numeric"
              maxLength={2}
              returnKeyType="next"
              blurOnSubmit={false}
              onSubmitEditing={() => focusNext(`p:${r.key}`)}
              onChangeText={(v) => update(r.key, { qty: v.replace(/\D/g, '') })}
            />
            <SheetInput
              ref={(el) => { inputs.current[`p:${r.key}`] = el; }}
              style={{ width: 76 }}
              placeholder="₹ each"
              value={r.price}
              editable={!locked}
              keyboardType="decimal-pad"
              maxLength={8}
              returnKeyType={i < rows.length - 1 ? 'next' : 'done'}
              blurOnSubmit={i >= rows.length - 1}
              onSubmitEditing={() => {
                if (i < rows.length - 1) focusNext(`n:${rows[i + 1].key}`);
              }}
              onChangeText={(v) => update(r.key, { price: v.replace(/[^0-9.]/g, '') })}
            />
            {!locked && (
              <TouchableOpacity onPress={() => removeRow(r.key)} style={styles.rowDel} accessibilityLabel="Remove item" accessibilityRole="button">
                <Ionicons name="trash-outline" size={20} color={colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>
        ))}

        {!locked && rows.length < CART_LIMITS.maxItems && (
          <TouchableOpacity onPress={addRow} style={styles.addRow} accessibilityRole="button">
            <Ionicons name="add-circle-outline" size={20} color={colors.accentText} />
            <Text style={[styles.addText, { color: colors.accentText }]}>Add item</Text>
          </TouchableOpacity>
        )}

        <View style={[styles.sectionHead, { marginTop: SP.lg }]}>
          <Text style={[styles.sectionTitle, { color: colors.accentText }]} numberOfLines={1}>
            {partnerName.toUpperCase()}'S ITEMS
          </Text>
          <Text style={[styles.sectionTotal, { color: colors.textSecondary }]}>{formatINR(theirSubtotal)}</Text>
        </View>
        {theirs.length === 0 ? (
          <Text style={[styles.empty, { color: colors.textMuted }]}>No items yet.</Text>
        ) : (
          theirs.map((it) => (
            <View key={it.id} style={[styles.readRow, { borderBottomColor: colors.surfaceBorder }]}>
              <Text style={[styles.readName, { color: colors.textPrimary }]} numberOfLines={1}>
                {it.qty} × {it.name}
              </Text>
              <Text style={[styles.readPrice, { color: colors.textSecondary }]}>{formatINR(it.qty * it.price)}</Text>
            </View>
          ))
        )}
      </ScrollView>
    </SheetModal>
  );
};

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', minHeight: MIN_TOUCH },
  title: { fontSize: 18, fontWeight: '700' },
  body: { flexGrow: 0, flexShrink: 1 },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SP.sm, gap: SP.sm },
  sectionTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, flexShrink: 1 },
  sectionTotal: { fontSize: 14, fontWeight: '700' },
  empty: { fontSize: 13, paddingVertical: SP.sm },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: SP.sm, marginBottom: SP.sm },
  rowDel: { width: 36, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: MIN_TOUCH },
  addText: { fontSize: 14, fontWeight: '600' },
  readRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: SP.sm, borderBottomWidth: StyleSheet.hairlineWidth, gap: SP.sm },
  readName: { fontSize: 14, flex: 1 },
  readPrice: { fontSize: 14, fontWeight: '600' },
  summary: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: SP.sm, marginBottom: SP.sm, gap: 4 },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sumLabel: { fontSize: 14 },
  sumValue: { fontSize: 20, fontWeight: '700' },
  bar: { height: 6, borderRadius: R.sm, overflow: 'hidden', marginTop: 4 },
  barFill: { height: 6, borderRadius: R.sm },
  hint: { fontSize: 12 },
  error: { fontSize: 13, marginBottom: SP.sm },
  lockedBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: MIN_TOUCH, borderRadius: R.card, borderWidth: 1 },
  lockedText: { fontSize: 14, fontWeight: '600' },
});
