import React from 'react';
import { Alert, Linking, StyleSheet, Text, TouchableOpacity } from 'react-native';
import type { UpiPayload } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { MIN_TOUCH, R } from '../../../theme/spacing';
import { CardProps, CardShell } from './CardShell';
import { copyText, formatINR } from '../utils';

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
  const p = (message.payload || { amount: 0, upiId: '', payeeName: '' }) as UpiPayload;
  return (
    <CardShell message={message} mine={mine} label="PAYMENT REQUEST">
      <Text style={[styles.amount, { color: colors.textPrimary }]}>{formatINR(p.amount)}</Text>
      <Text style={[styles.sub, { color: colors.textMuted }]} numberOfLines={1}>
        {p.payeeName ? `${p.payeeName} · ` : ''}
        {p.upiId}
      </Text>
      {!mine && (
        <TouchableOpacity
          onPress={() => payViaUpi(p)}
          style={[styles.btn, { backgroundColor: colors.primaryAccent }]}
          accessibilityRole="button"
        >
          <Text style={[styles.btnText, { color: colors.buttonText }]}>Pay via UPI</Text>
        </TouchableOpacity>
      )}
    </CardShell>
  );
};

const styles = StyleSheet.create({
  amount: { fontSize: 30, fontWeight: '700' },
  sub: { fontSize: 12 },
  btn: { minHeight: MIN_TOUCH, borderRadius: R.lg, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 14, fontWeight: '700' },
});
