import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useLocation } from '../../context/LocationContext';
import { MIN_TOUCH, SP } from '../../theme/spacing';
import { PrimaryButton, SheetInput, SheetLabel } from '../Sheet';
import type { SendInput } from '../../hooks/useChat';
import { CHAT_LIMITS } from '@bulkup/shared';
import { formatINR } from './utils';
import { SheetModal } from './SheetModal';

type Step = 'grid' | 'items' | 'location' | 'upi';
type IconName = React.ComponentProps<typeof Ionicons>['name'];

interface Props {
  visible: boolean;
  onClose: () => void;
  onSend: (input: SendInput) => void;
  myName: string;
  myUpiId?: string;
}

interface Row {
  name: string;
  qty: string;
  price: string;
}

const TILES: Array<{ id: string; icon: IconName; label: string; disabled?: boolean }> = [
  { id: 'items', icon: 'cart-outline', label: 'Add items' },
  { id: 'location', icon: 'location-outline', label: 'Drop location' },
  { id: 'upi', icon: 'card-outline', label: 'Share UPI' },
  { id: 'split', icon: 'calculator-outline', label: 'Split bill' },
  { id: 'ordered', icon: 'bag-check-outline', label: 'Order placed' },
  { id: 'photo', icon: 'image-outline', label: 'Photo, soon', disabled: true },
];

const emptyRow = (): Row => ({ name: '', qty: '1', price: '' });

export const ShareSheet: React.FC<Props> = ({ visible, onClose, onSend, myName, myUpiId }) => {
  const { colors } = useTheme();
  const loc = useLocation();
  const [step, setStep] = useState<Step>('grid');
  const [rows, setRows] = useState<Row[]>([emptyRow()]);
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [upiId, setUpiId] = useState(myUpiId || '');


  useEffect(() => {
    if (visible) {
      setStep('grid');
      setRows([emptyRow()]);
      setLabel('');
      setAmount('');
      setUpiId(myUpiId || '');
    }
  }, [visible, myUpiId]);

  const parsed = rows
    .map((r) => ({ name: r.name.trim(), qty: parseInt(r.qty, 10), price: parseFloat(r.price) }))
    .filter((r) => r.name && r.qty >= 1 && r.price >= 0);
  const total = parsed.reduce((a, r) => a + r.qty * r.price, 0);
  const amountNum = parseFloat(amount);
  const upiValid = /^[\w.\-]{2,64}@[\w.\-]{2,64}$/.test(upiId.trim());

  const post = (input: SendInput) => {
    onSend(input);
    onClose();
  };

  const onTile = (id: string) => {
    if (id === 'items' || id === 'location' || id === 'upi') {
      if (id === 'location') setLabel(loc.addressName || '');
      setStep(id);
    } else if (id === 'split') {
      post({ type: 'split' });
    } else if (id === 'ordered') {
      post({ type: 'status', payload: { stage: 'ordered', text: 'Order placed' } });
    }
  };

  const scrollRef = useRef<ScrollView>(null);
  const rowY = useRef<Record<number, number>>({});
  const inputRefs = useRef<Record<string, TextInput | null>>({});
  const focusNext = (key: string) => inputRefs.current[key]?.focus();
  const scrollToRow = (i: number) => scrollRef.current?.scrollTo({ y: Math.max(0, (rowY.current[i] ?? 0) - 8), animated: true });

  const footer =
    step === 'items' ? (
      <PrimaryButton label="Send items" disabled={parsed.length === 0} onPress={() => post({ type: 'items', payload: { items: parsed, total } })} />
    ) : step === 'location' ? (
      <PrimaryButton
        label="Send location"
        disabled={!label.trim()}
        onPress={() => post({ type: 'location', payload: { label: label.trim(), lat: loc.latitude, lng: loc.longitude } })}
      />
    ) : step === 'upi' ? (
      <PrimaryButton
        label="Send payment request"
        disabled={!(amountNum > 0) || !upiValid}
        onPress={() => post({ type: 'upi', payload: { amount: amountNum, upiId: upiId.trim(), payeeName: myName } })}
      />
    ) : undefined;

  const title = step === 'grid' ? 'Share' : step === 'items' ? 'Add items' : step === 'location' ? 'Drop location' : 'Share UPI';

  return (
    <SheetModal visible={visible} onClose={onClose} footer={footer}>
          <View style={styles.titleRow}>
            {step !== 'grid' ? (
              <TouchableOpacity onPress={() => setStep('grid')} style={styles.back} accessibilityLabel="Back to share options">
                <Ionicons name="chevron-back" size={22} color={colors.textPrimary} />
              </TouchableOpacity>
            ) : null}
            <Text style={[styles.title, { color: colors.textPrimary }]}>{title}</Text>
          </View>

          {step === 'grid' && (
            <View style={styles.grid}>
              {TILES.map((t) => (
                <TouchableOpacity
                  key={t.id}
                  style={[styles.tileWrap, t.disabled && { opacity: 0.45 }]}
                  disabled={t.disabled}
                  onPress={() => onTile(t.id)}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !!t.disabled }}
                >
                  <View style={[styles.tile, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}>
                    <Ionicons name={t.icon} size={26} color={colors.accentText} />
                  </View>
                  <Text style={[styles.tileLabel, { color: colors.textSecondary }]} numberOfLines={1}>
                    {t.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {step === 'items' && (
            <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" style={styles.form} contentContainerStyle={{ paddingBottom: SP.lg }}>
              {rows.map((r, i) => (
                <View key={i} style={styles.itemRow} onLayout={(e) => { rowY.current[i] = e.nativeEvent.layout.y; }}>
                  <SheetInput
                    ref={(el) => { inputRefs.current[`n${i}`] = el; }}
                    style={{ flex: 1 }}
                    returnKeyType="next"
                    blurOnSubmit={false}
                    onFocus={() => scrollToRow(i)}
                    onSubmitEditing={() => focusNext(`q${i}`)}
                    placeholder="Item"
                    value={r.name}
                    maxLength={CHAT_LIMITS.maxItemNameLength}
                    onChangeText={(v) => setRows((p) => p.map((x, j) => (j === i ? { ...x, name: v } : x)))}
                  />
                  <SheetInput
                    ref={(el) => { inputRefs.current[`q${i}`] = el; }}
                    style={{ width: 56, textAlign: 'center' }}
                    placeholder="Qty"
                    returnKeyType="next"
                    blurOnSubmit={false}
                    onFocus={() => scrollToRow(i)}
                    onSubmitEditing={() => focusNext(`p${i}`)}
                    keyboardType="numeric"
                    value={r.qty}
                    maxLength={3}
                    onChangeText={(v) => setRows((p) => p.map((x, j) => (j === i ? { ...x, qty: v.replace(/\D/g, '') } : x)))}
                  />
                  <SheetInput
                    style={{ width: 76 }}
                    placeholder="₹ each"
                    keyboardType="decimal-pad"
                    value={r.price}
                    maxLength={8}
                    onChangeText={(v) => setRows((p) => p.map((x, j) => (j === i ? { ...x, price: v.replace(/[^0-9.]/g, '') } : x)))}
                  />
                  {rows.length > 1 && (
                    <TouchableOpacity
                      onPress={() => setRows((p) => p.filter((_, j) => j !== i))}
                      style={styles.rowDel}
                      accessibilityLabel="Remove item"
                    >
                      <Ionicons name="close-circle" size={22} color={colors.textMuted} />
                    </TouchableOpacity>
                  )}
                </View>
              ))}
              {rows.length < CHAT_LIMITS.maxItems && (
                <TouchableOpacity onPress={() => setRows((p) => [...p, emptyRow()])} style={styles.addRow} accessibilityRole="button">
                  <Ionicons name="add-circle-outline" size={20} color={colors.accentText} />
                  <Text style={[styles.addText, { color: colors.accentText }]}>Add another item</Text>
                </TouchableOpacity>
              )}
              <View style={styles.totalRow}>
                <Text style={[styles.totalLabel, { color: colors.textSecondary }]}>Total</Text>
                <Text style={[styles.totalValue, { color: colors.textPrimary }]}>{formatINR(total)}</Text>
              </View>
            </ScrollView>
          )}

          {step === 'location' && (
            <ScrollView keyboardShouldPersistTaps="handled" style={styles.form} contentContainerStyle={{ paddingBottom: SP.lg }}>
              <SheetLabel first>Where should it be dropped?</SheetLabel>
              <SheetInput
                returnKeyType="done"
                placeholder="Tower B, Flat 402"
                value={label}
                maxLength={CHAT_LIMITS.maxLabelLength}
                onChangeText={setLabel}
              />
              <Text style={[styles.hint, { color: colors.textMuted }]}>
                Uses your current location: {loc.latitude.toFixed(4)}, {loc.longitude.toFixed(4)}
              </Text>
            </ScrollView>
          )}

          {step === 'upi' && (
            <ScrollView keyboardShouldPersistTaps="handled" style={styles.form} contentContainerStyle={{ paddingBottom: SP.lg }}>
              <SheetLabel first>Amount (₹)</SheetLabel>
              <SheetInput ref={(el) => { inputRefs.current.amt = el; }} returnKeyType="next" blurOnSubmit={false} onSubmitEditing={() => focusNext('upi')} placeholder="0" keyboardType="decimal-pad" value={amount} maxLength={8} onChangeText={(v) => setAmount(v.replace(/[^0-9.]/g, ''))} />
              <SheetLabel>Your UPI id</SheetLabel>
              <SheetInput ref={(el) => { inputRefs.current.upi = el; }} returnKeyType="done" placeholder="name@bank" autoCapitalize="none" autoCorrect={false} value={upiId} onChangeText={setUpiId} />
            </ScrollView>
          )}
    </SheetModal>
  );
};

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', minHeight: MIN_TOUCH },
  back: { width: MIN_TOUCH, height: MIN_TOUCH, marginLeft: -SP.sm, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingVertical: SP.sm },
  tileWrap: { width: '33.33%', alignItems: 'center', paddingVertical: SP.md, minHeight: MIN_TOUCH },
  tile: { width: 60, height: 60, borderRadius: 30, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  tileLabel: { fontSize: 12, marginTop: 8, fontWeight: '500' },
  form: { marginTop: SP.sm, flexGrow: 0, flexShrink: 1 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: SP.sm, marginBottom: SP.sm },
  rowDel: { width: 32, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: MIN_TOUCH },
  addText: { fontSize: 14, fontWeight: '600' },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: SP.md },
  totalLabel: { fontSize: 14 },
  totalValue: { fontSize: 20, fontWeight: '700' },
  hint: { fontSize: 12, marginVertical: SP.sm },
});
