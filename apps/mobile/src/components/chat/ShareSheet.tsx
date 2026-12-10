import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useLocation } from '../../context/LocationContext';
import { MIN_TOUCH, SP } from '../../theme/spacing';
import { PrimaryButton, SheetInput, SheetLabel } from '../Sheet';
import type { SendInput } from '../../hooks/useChat';
import { CHAT_LIMITS } from '@bulkup/shared';
import { SheetModal } from './SheetModal';

type Step = 'grid' | 'location' | 'upi';
type IconName = React.ComponentProps<typeof Ionicons>['name'];

interface Props {
  visible: boolean;
  onClose: () => void;
  onSend: (input: SendInput) => void;
  /** Opens the shared cart editor (the only place items are managed). */
  onOpenCart: () => void;
  /** Which step to open on (used by the action chips). */
  initialStep?: 'grid' | 'location' | 'upi';
  myName: string;
  myUpiId?: string;
}

const TILES: Array<{ id: string; icon: IconName; label: string; disabled?: boolean }> = [
  { id: 'items', icon: 'cart-outline', label: 'Add items' },
  { id: 'location', icon: 'location-outline', label: 'Drop location' },
  { id: 'upi', icon: 'card-outline', label: 'Share UPI' },
  { id: 'split', icon: 'calculator-outline', label: 'Split bill' },
  { id: 'ordered', icon: 'bag-check-outline', label: 'Order placed' },
  { id: 'photo', icon: 'image-outline', label: 'Photo, soon', disabled: true },
];

export const ShareSheet: React.FC<Props> = ({ visible, onClose, onSend, onOpenCart, initialStep, myName, myUpiId }) => {
  const { colors } = useTheme();
  const loc = useLocation();
  const [step, setStep] = useState<Step>('grid');
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [upiId, setUpiId] = useState(myUpiId || '');


  useEffect(() => {
    if (visible) {
      setStep(initialStep && initialStep !== 'grid' ? initialStep : 'grid');
      setLabel(initialStep === 'location' ? loc.addressName || '' : '');
      setAmount('');
      setUpiId(myUpiId || '');
    }
  }, [visible, myUpiId]);

  const amountNum = parseFloat(amount);
  const upiValid = /^[\w.\-]{2,64}@[\w.\-]{2,64}$/.test(upiId.trim());

  const post = (input: SendInput) => {
    onSend(input);
    onClose();
  };

  const onTile = (id: string) => {
    if (id === 'items') {
      // one place to manage items: the shared cart editor
      onClose();
      onOpenCart();
    } else if (id === 'location' || id === 'upi') {
      if (id === 'location') setLabel(loc.addressName || '');
      setStep(id);
    } else if (id === 'split') {
      post({ type: 'split' });
    } else if (id === 'ordered') {
      post({ type: 'status', payload: { stage: 'ordered', text: 'Order placed' } });
    }
  };

  const inputRefs = useRef<Record<string, TextInput | null>>({});
  const focusNext = (key: string) => inputRefs.current[key]?.focus();

  const footer =
    step === 'location' ? (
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

  const title = step === 'grid' ? 'Share' : step === 'location' ? 'Drop location' : 'Share UPI';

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
  hint: { fontSize: 12, marginVertical: SP.sm },
});
