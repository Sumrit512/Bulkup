import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { SplitPayload } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { CardProps, CardShell } from './CardShell';
import { formatINR } from '../utils';

export const SplitCard: React.FC<CardProps & { myId: string }> = ({ message, mine, myId }) => {
  const { colors } = useTheme();
  const p = message.payload as SplitPayload | null;
  if (!p) return null;
  return (
    <CardShell message={message} mine={mine} label="SPLIT BILL">
      {p.shares.map((s) => (
        <View key={s.userId} style={styles.row}>
          <Text style={[styles.name, { color: colors.textPrimary }]} numberOfLines={1}>
            {s.userId === myId ? 'You' : s.name || 'Partner'}
            <Text style={{ color: colors.textMuted }}>  items {formatINR(s.subtotal)}</Text>
          </Text>
          <Text style={[styles.amt, { color: colors.textPrimary }]}>{formatINR(s.total)}</Text>
        </View>
      ))}
      <View style={styles.row}>
        <Text style={[styles.fee, { color: colors.textMuted }]}>Handling fee {formatINR(p.handlingFee)}, shared equally</Text>
      </View>
      <View style={[styles.rule, { backgroundColor: colors.surfaceBorder }]} />
      <View style={styles.row}>
        <Text style={[styles.total, { color: colors.textPrimary }]}>Total</Text>
        <Text style={[styles.total, { color: colors.accentText }]}>{formatINR(p.total)}</Text>
      </View>
    </CardShell>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontSize: 14 },
  amt: { fontSize: 14, fontWeight: '600' },
  fee: { fontSize: 12 },
  rule: { height: StyleSheet.hairlineWidth },
  total: { fontSize: 15, fontWeight: '700' },
});
