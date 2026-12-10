import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ItemsPayload } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { CardProps, CardShell } from './CardShell';
import { formatINR } from '../utils';

export const ItemsCard: React.FC<CardProps> = ({ message, mine }) => {
  const { colors } = useTheme();
  const p = (message.payload || { items: [], total: 0 }) as ItemsPayload;
  return (
    <CardShell message={message} mine={mine} label="ITEMS ADDED">
      <View style={{ gap: 6 }}>
        {p.items.map((it, i) => (
          <View key={`${it.name}_${i}`} style={styles.row}>
            <Text style={[styles.name, { color: colors.textPrimary }]} numberOfLines={1}>
              {it.name}
              <Text style={{ color: colors.textMuted }}>  ×{it.qty}</Text>
            </Text>
            <Text style={[styles.price, { color: colors.textSecondary }]}>{formatINR(it.qty * it.price)}</Text>
          </View>
        ))}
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
  price: { fontSize: 14 },
  rule: { height: StyleSheet.hairlineWidth },
  total: { fontSize: 15, fontWeight: '700' },
});
