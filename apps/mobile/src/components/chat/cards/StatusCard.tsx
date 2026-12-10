import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { StatusPayload } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { CardProps, CardShell } from './CardShell';
import { StageLine } from '../PoolProgress';

export const StatusCard: React.FC<CardProps> = ({ message, mine }) => {
  const { colors } = useTheme();
  const p = (message.payload || { stage: 'paired', text: message.text }) as StatusPayload;
  return (
    <CardShell message={message} mine={mine} label="ORDER UPDATE">
      <View style={styles.row}>
        <Ionicons name="checkmark-circle" size={22} color={colors.accentText} />
        <Text style={[styles.text, { color: colors.textPrimary }]}>{p.text}</Text>
      </View>
      <StageLine stage={p.stage} />
    </CardShell>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  text: { flex: 1, fontSize: 14, fontWeight: '600' },
});
