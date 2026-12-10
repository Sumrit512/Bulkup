import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { StatusPayload } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { CardProps, CardShell } from './CardShell';
import { StageLine } from '../PoolProgress';
import { useChatActions } from '../ChatActionsContext';
import { MIN_TOUCH, R } from '../../../theme/spacing';

export const StatusCard: React.FC<CardProps> = ({ message, mine }) => {
  const { colors } = useTheme();
  const { canRate, openRate, partnerName } = useChatActions();
  const p = (message.payload || { stage: 'paired', text: message.text }) as StatusPayload;
  return (
    <CardShell message={message} mine={mine} label="ORDER UPDATE">
      <View style={styles.row}>
        <Ionicons name="checkmark-circle" size={22} color={colors.accentText} />
        <Text style={[styles.text, { color: colors.textPrimary }]}>{p.text}</Text>
      </View>
      <StageLine stage={p.stage} />
      {p.stage === 'delivered' && canRate && (
        <TouchableOpacity
          onPress={openRate}
          style={[styles.rate, { borderColor: colors.primaryAccent }]}
          accessibilityRole="button"
        >
          <Ionicons name="star-outline" size={16} color={colors.accentText} />
          <Text style={[styles.rateText, { color: colors.accentText }]}>Rate {partnerName}</Text>
        </TouchableOpacity>
      )}
    </CardShell>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  text: { flex: 1, fontSize: 14, fontWeight: '600' },
  rate: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: MIN_TOUCH, borderRadius: R.lg, borderWidth: 1.5 },
  rateText: { fontSize: 14, fontWeight: '700' },
});
