import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ORDER_LIMITS, OrderItem } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { MIN_TOUCH, R, SP } from '../../../theme/spacing';
import { ChatSheet } from '../ChatSheet';
import { useOrderCtx } from './OrderContext';
import { InlineError, OrderButton } from './OrderUi';
import { FORM_SCROLL, useFieldFlow } from './useFieldFlow';

interface Row {
  key: number;
  name: string;
  qty: number;
  note: string;
}
let rowKey = 1;
const blank = (): Row => ({ key: rowKey++, name: '', qty: 1, note: '' });

/** Guest: what do you want, how many, any notes. Can be sent again after a rejected quote. */
export const ItemsRequestSheet: React.FC<{ visible: boolean }> = ({ visible }) => {
  const { colors } = useTheme();
  const { order, partnerName, actions, closeSheet, busy } = useOrderCtx();
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [error, setError] = useState<string | null>(null);
  const flow = useFieldFlow(rows.flatMap((r) => [`n:${r.key}`, `t:${r.key}`]));

  useEffect(() => {
    if (!visible) return;
    setError(null);
    const prev = order?.items || [];
    setRows(prev.length ? prev.map((i) => ({ key: rowKey++, name: i.name, qty: i.qty, note: i.note || '' })) : [blank()]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const set = (key: number, patch: Partial<Row>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const valid = rows.filter((r) => r.name.trim());
  const submit = async () => {
    setError(null);
    const items: OrderItem[] = valid.map((r) => ({ name: r.name.trim(), qty: r.qty, ...(r.note.trim() ? { note: r.note.trim() } : {}) }));
    const err = await actions.sendItems(items);
    if (err) setError(err);
    else closeSheet();
  };

  return (
    <ChatSheet
      visible={visible}
      title="What do you need?"
      onClose={closeSheet}
      footer={
        <View>
          <InlineError text={error} />
          <OrderButton label={order?.items.length ? 'Send updated items' : 'Send to host'} onPress={submit} disabled={!valid.length} loading={busy} />
        </View>
      }
    >
      <ScrollView ref={flow.scrollRef} {...FORM_SCROLL} style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ gap: SP.sm, paddingBottom: SP.xl }}>
        {!!order?.rejectReason && (
          <View style={[styles.notice, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}>
            <Text style={[styles.small, { color: colors.textSecondary }]}>Your last quote was rejected: {order.rejectReason}</Text>
          </View>
        )}
        <Text style={[styles.small, { color: colors.textMuted }]}>{partnerName} will reply with a price for each item.</Text>
        {rows.map((r, i) => (
          <View key={r.key} {...flow.row(`n:${r.key}`)} style={[styles.row, { borderColor: colors.surfaceBorder, backgroundColor: colors.background }]}>
            <View style={styles.line}>
              <TextInput
                value={r.name}
                onChangeText={(v) => set(r.key, { name: v })}
                placeholder={`Item ${i + 1}`}
                placeholderTextColor={colors.textMuted}
                maxLength={ORDER_LIMITS.maxItemName}
                {...flow.input(`n:${r.key}`)}
                style={[styles.name, { color: colors.textPrimary }]}
              />
              <View style={styles.stepper}>
                <TouchableOpacity onPress={() => set(r.key, { qty: Math.max(1, r.qty - 1) })} style={styles.stepBtn} accessibilityLabel="Less">
                  <Ionicons name="remove" size={18} color={colors.textPrimary} />
                </TouchableOpacity>
                <Text style={[styles.qty, { color: colors.textPrimary }]}>{r.qty}</Text>
                <TouchableOpacity onPress={() => set(r.key, { qty: Math.min(ORDER_LIMITS.maxQty, r.qty + 1) })} style={styles.stepBtn} accessibilityLabel="More">
                  <Ionicons name="add" size={18} color={colors.textPrimary} />
                </TouchableOpacity>
              </View>
              {rows.length > 1 && (
                <TouchableOpacity onPress={() => setRows((x) => x.filter((y) => y.key !== r.key))} style={styles.stepBtn} accessibilityLabel="Remove item">
                  <Ionicons name="close" size={18} color={colors.textMuted} />
                </TouchableOpacity>
              )}
            </View>
            <TextInput
              value={r.note}
              onChangeText={(v) => set(r.key, { note: v })}
              placeholder="Note (optional): brand, size, ripeness"
              placeholderTextColor={colors.textMuted}
              maxLength={ORDER_LIMITS.maxNote}
              {...flow.input(`t:${r.key}`, `n:${r.key}`)}
              style={[styles.note, { color: colors.textSecondary, borderTopColor: colors.surfaceBorder }]}
            />
          </View>
        ))}
        {rows.length < ORDER_LIMITS.maxItems && (
          <TouchableOpacity
            onPress={() => {
              const nb = blank();
              setRows((x) => [...x, nb]);
              flow.focus(`n:${nb.key}`);
              flow.scrollToEnd();
            }}
            style={styles.add} accessibilityRole="button">
            <Ionicons name="add-circle-outline" size={20} color={colors.accentText} />
            <Text style={[styles.addText, { color: colors.accentText }]}>Add another item</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </ChatSheet>
  );
};

const styles = StyleSheet.create({
  small: { fontSize: 12, lineHeight: 17 },
  notice: { borderWidth: 1, borderRadius: R.card, padding: SP.md },
  row: { borderWidth: 1, borderRadius: R.card, overflow: 'hidden' },
  line: { flexDirection: 'row', alignItems: 'center', paddingLeft: SP.md, minHeight: MIN_TOUCH },
  name: { flex: 1, fontSize: 15, paddingVertical: SP.sm },
  stepper: { flexDirection: 'row', alignItems: 'center' },
  stepBtn: { width: 36, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  qty: { minWidth: 22, textAlign: 'center', fontSize: 15, fontWeight: '700' },
  note: { fontSize: 13, paddingHorizontal: SP.md, paddingVertical: SP.sm, borderTopWidth: StyleSheet.hairlineWidth },
  add: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: MIN_TOUCH },
  addText: { fontSize: 14, fontWeight: '600' },
});
