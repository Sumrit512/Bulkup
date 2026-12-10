import React, { useState } from 'react';
import { ActivityIndicator, Alert, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { UpiPayload, UpiPaymentStatus } from '@bulkup/shared';
import { useChatActions } from '../ChatActionsContext';
import { useTheme } from '../../../context/ThemeContext';
import { MIN_TOUCH, R } from '../../../theme/spacing';
import { CardProps, CardShell } from './CardShell';
import { copyText, formatINR, formatTime } from '../utils';

export async function payViaUpi(p: UpiPayload) {
  const url =
    `upi://pay?pa=${encodeURIComponent(p.upiId)}&pn=${encodeURIComponent(p.payeeName || 'CartPool')}` +
    `&am=${encodeURIComponent(String(p.amount))}&cu=INR&tn=${encodeURIComponent('CartPool split')}`;
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('No UPI app found', `Install a UPI app, or pay manually to ${p.upiId}.`, [
      { text: 'Copy UPI id', onPress: () => void copyText(p.upiId) },
      { text: 'OK', style: 'cancel' },
    ]);
  }
}

export const UpiCard: React.FC<CardProps> = ({ message, mine }) => {
  const { colors } = useTheme();
  const { updateUpi, partnerName } = useChatActions();
  const p = (message.payload || { amount: 0, upiId: '', payeeName: '' }) as UpiPayload;
  const status: UpiPaymentStatus = p.status || 'pending';
  const [busy, setBusy] = useState(false);
  const isPayee = mine; // whoever posted the card is the payee
  const real = !message.id.startsWith('local_');

  const move = async (next: 'paid' | 'received') => {
    setBusy(true);
    const err = await updateUpi(message.id, next);
    setBusy(false);
    if (err) Alert.alert('Could not update', err);
  };

  const pill =
    status === 'received'
      ? { label: 'Received', bg: colors.primaryAccent, fg: colors.buttonText, border: colors.primaryAccent }
      : status === 'paid'
      ? { label: 'Paid', bg: colors.sageSurface, fg: colors.accentText, border: colors.sageBorder }
      : { label: 'Pending', bg: 'transparent', fg: colors.textMuted, border: colors.surfaceBorder };

  return (
    <CardShell message={message} mine={mine} label="PAYMENT REQUEST">
      <View style={styles.amountRow}>
        <Text style={[styles.amount, { color: colors.textPrimary }]}>{formatINR(p.amount)}</Text>
        <View style={[styles.pill, { backgroundColor: pill.bg, borderColor: pill.border }]}>
          <Text style={[styles.pillText, { color: pill.fg }]}>{pill.label}</Text>
        </View>
      </View>
      <Text style={[styles.sub, { color: colors.textMuted }]} numberOfLines={1}>
        {p.payeeName ? `${p.payeeName} · ` : ''}
        {p.upiId}
      </Text>
      {(p.paidAt || p.receivedAt) && (
        <Text style={[styles.sub, { color: colors.textMuted }]}>
          {p.paidAt ? `Paid ${formatTime(p.paidAt)}` : ''}
          {p.paidAt && p.receivedAt ? ' · ' : ''}
          {p.receivedAt ? `Received ${formatTime(p.receivedAt)}` : ''}
        </Text>
      )}

      {/* payer */}
      {!isPayee && status === 'pending' && (
        <>
          <TouchableOpacity onPress={() => payViaUpi(p)} style={[styles.btn, { backgroundColor: colors.primaryAccent }]} accessibilityRole="button">
            <Text style={[styles.btnText, { color: colors.buttonText }]}>Pay via UPI</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => move('paid')}
            disabled={busy || !real}
            style={[styles.btn, styles.btnOutline, { borderColor: colors.primaryAccent }]}
            accessibilityRole="button"
          >
            {busy ? <ActivityIndicator size="small" color={colors.accentText} /> : <Text style={[styles.btnText, { color: colors.accentText }]}>I've paid</Text>}
          </TouchableOpacity>
        </>
      )}
      {!isPayee && status === 'paid' && <Text style={[styles.note, { color: colors.textSecondary }]}>Waiting for {partnerName} to confirm</Text>}

      {/* payee */}
      {isPayee && status === 'pending' && <Text style={[styles.note, { color: colors.textSecondary }]}>Waiting for payment</Text>}
      {isPayee && status === 'paid' && (
        <TouchableOpacity
          onPress={() => move('received')}
          disabled={busy || !real}
          style={[styles.btn, { backgroundColor: colors.primaryAccent }]}
          accessibilityRole="button"
        >
          {busy ? <ActivityIndicator size="small" color={colors.buttonText} /> : <Text style={[styles.btnText, { color: colors.buttonText }]}>Mark received</Text>}
        </TouchableOpacity>
      )}
    </CardShell>
  );
};

const styles = StyleSheet.create({
  amountRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  pillText: { fontSize: 11, fontWeight: '700' },
  note: { fontSize: 12, fontStyle: 'italic' },
  btnOutline: { borderWidth: 1.5 },
  amount: { fontSize: 30, fontWeight: '700' },
  sub: { fontSize: 12 },
  btn: { minHeight: MIN_TOUCH, borderRadius: R.lg, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 14, fontWeight: '700' },
});
