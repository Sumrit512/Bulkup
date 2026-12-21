import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ORDER_LIMITS, OrderItem } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { MIN_TOUCH, R, SP } from '../../../theme/spacing';
import { ChatSheet } from '../ChatSheet';
import { useOrderCtx } from './OrderContext';
import { InlineError, OrderButton, TABULAR, useAct } from './OrderUi';
import { FormInput, KeyboardFormHandle, KeyboardSheetBody } from './KeyboardSheetBody';

interface Row {
  key: number;
  name: string;
  qty: number;
  /** Notes written on an earlier version of the list are kept as they were. */
  note: string;
}
let rowKey = 1;
const blank = (): Row => ({ key: rowKey++, name: '', qty: 1, note: '' });

/**
 * Guest: the shopping list. One row per item (name, quantity stepper, delete), an "Add item" row, a running count, one optional
 * note for the whole list and a "Send list" button that stays above the keyboard. Can be sent again after a declined quote.
 */
export const ItemsRequestSheet: React.FC<{ visible: boolean }> = ({ visible }) => {
  const { colors } = useTheme();
  const { order, partnerName, actions, closeSheet } = useOrderCtx();
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [note, setNote] = useState('');
  const { busy, error, run, retry, clear } = useAct();
  const form = useRef<KeyboardFormHandle>(null);
  const fields = [...rows.map((r) => `n:${r.key}`), 'note'];

  useEffect(() => {
    if (!visible) return;
    clear();
    const prev = order?.items || [];
    setRows(prev.length ? prev.map((i) => ({ key: rowKey++, name: i.name, qty: i.qty, note: i.note || '' })) : [blank()]);
    setNote(order?.itemsNote || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const set = (key: number, patch: Partial<Row>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const valid = rows.filter((r) => r.name.trim());
  const units = valid.reduce((n, r) => n + r.qty, 0);
  const remove = (key: number) => setRows((x) => (x.length > 1 ? x.filter((y) => y.key !== key) : [{ ...blank() }]));
  const submit = () =>
    run(async () => {
      const items: OrderItem[] = valid.map((r) => ({ name: r.name.trim(), qty: r.qty, ...(r.note.trim() ? { note: r.note.trim() } : {}) }));
      const err = await actions.sendItems(items, note.trim() || undefined);
      if (!err) closeSheet();
      return err;
    });

  return (
    <ChatSheet visible={visible} title="Your shopping list" onClose={closeSheet} keyboardManaged>
      <KeyboardSheetBody
        ref={form}
        fields={fields}
        footer={
          <View style={{ gap: SP.xs }}>
            <InlineError text={error} onRetry={() => void retry()} />
            <OrderButton
              label={valid.length ? `Send list (${valid.length} item${valid.length === 1 ? '' : 's'})` : 'Send list'}
              icon="send"
              onPress={() => void submit()}
              disabled={!valid.length}
              loading={busy}
              hint={`Sends your list to ${partnerName}`}
            />
          </View>
        }
      >
        {!!order?.rejectReason && (
          <View style={[styles.notice, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}>
            <Text style={[styles.small, { color: colors.textSecondary }]}>Your last quote was declined: {order.rejectReason}</Text>
          </View>
        )}
        <View style={styles.countRow}>
          <Text style={[styles.small, { color: colors.textMuted, flex: 1 }]}>{partnerName} will reply with a price for each item.</Text>
          <Text style={[styles.count, TABULAR, { color: colors.textSecondary }]} accessibilityLiveRegion="polite">
            {valid.length} item{valid.length === 1 ? '' : 's'} · {units} in total
          </Text>
        </View>

        {rows.map((r, i) => (
          <View key={r.key} style={[styles.row, { borderColor: colors.surfaceBorder, backgroundColor: colors.background }]}>
            <FormInput
              fieldId={`n:${r.key}`}
              value={r.name}
              onChangeText={(v) => set(r.key, { name: v })}
              placeholder={`Item ${i + 1}`}
              placeholderTextColor={colors.textMuted}
              maxLength={ORDER_LIMITS.maxItemName}
              accessibilityLabel={`Item ${i + 1} name`}
              style={[styles.name, { color: colors.textPrimary }]}
            />
            <View style={styles.stepper}>
              <TouchableOpacity onPress={() => set(r.key, { qty: Math.max(1, r.qty - 1) })} disabled={r.qty <= 1} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={`Less ${r.name || `item ${i + 1}`}`}>
                <Ionicons name="remove" size={20} color={r.qty <= 1 ? colors.textMuted : colors.textPrimary} />
              </TouchableOpacity>
              <Text style={[styles.qty, TABULAR, { color: colors.textPrimary }]} accessibilityLabel={`Quantity ${r.qty}`}>
                {r.qty}
              </Text>
              <TouchableOpacity onPress={() => set(r.key, { qty: Math.min(ORDER_LIMITS.maxQty, r.qty + 1) })} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={`More ${r.name || `item ${i + 1}`}`}>
                <Ionicons name="add" size={20} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>
            <TouchableOpacity onPress={() => remove(r.key)} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={`Delete ${r.name || `item ${i + 1}`}`}>
              <Ionicons name="trash-outline" size={20} color={colors.status.declined} />
            </TouchableOpacity>
          </View>
        ))}

        {rows.length < ORDER_LIMITS.maxItems && (
          <TouchableOpacity
            onPress={() => {
              const nb = blank();
              setRows((x) => [...x, nb]);
              form.current?.focus(`n:${nb.key}`);
              form.current?.scrollToEnd();
            }}
            style={[styles.add, { borderColor: colors.sageBorder }]}
            accessibilityRole="button"
            accessibilityLabel="Add item"
          >
            <Ionicons name="add-circle-outline" size={20} color={colors.accentText} />
            <Text style={[styles.addText, { color: colors.accentText }]}>Add item</Text>
          </TouchableOpacity>
        )}

        <FormInput
          fieldId="note"
          value={note}
          onChangeText={setNote}
          placeholder="Note for the host (optional): brand, size, deliver after 6"
          placeholderTextColor={colors.textMuted}
          maxLength={ORDER_LIMITS.maxNote}
          multiline
          accessibilityLabel="Note for the host, optional"
          style={[styles.noteInput, { color: colors.textPrimary, borderColor: colors.surfaceBorder, backgroundColor: colors.background }]}
        />
      </KeyboardSheetBody>
    </ChatSheet>
  );
};

const styles = StyleSheet.create({
  small: { fontSize: 12, lineHeight: 17 },
  notice: { borderWidth: 1, borderRadius: R.card, padding: SP.md },
  countRow: { flexDirection: 'row', alignItems: 'center', gap: SP.sm },
  count: { fontSize: 12, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: R.card, paddingLeft: SP.md, minHeight: MIN_TOUCH + SP.xs },
  name: { flex: 1, fontSize: 15, minHeight: MIN_TOUCH, paddingVertical: SP.sm },
  stepper: { flexDirection: 'row', alignItems: 'center' },
  stepBtn: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  qty: { minWidth: 24, textAlign: 'center', fontSize: 15, fontWeight: '700' },
  add: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SP.sm, minHeight: MIN_TOUCH, borderWidth: 1.5, borderStyle: 'dashed', borderRadius: R.card },
  addText: { fontSize: 14, fontWeight: '700' },
  noteInput: { minHeight: 64, borderWidth: 1, borderRadius: R.card, padding: SP.md, fontSize: 14, textAlignVertical: 'top' },
});
