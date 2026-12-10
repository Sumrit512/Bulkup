import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { MIN_TOUCH, SP } from '../../theme/spacing';

/** Banner for an expired pool (above the composer) or a cancelled one (replaces the composer). */
export const PoolNotice: React.FC<{ kind: 'expired' | 'cancelled'; text: string }> = ({ kind, text }) => {
  const { colors } = useTheme();
  const cancelled = kind === 'cancelled';
  return (
    <View
      style={[
        styles.wrap,
        cancelled
          ? { backgroundColor: colors.surface, borderTopColor: colors.surfaceBorder, borderTopWidth: StyleSheet.hairlineWidth }
          : { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder, borderWidth: 1, marginHorizontal: SP.md, marginBottom: SP.xs, borderRadius: 12 },
      ]}
    >
      <Ionicons name={cancelled ? 'close-circle-outline' : 'time-outline'} size={18} color={cancelled ? colors.textMuted : colors.accentText} />
      <Text style={[styles.text, { color: colors.textSecondary }]}>{text}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SP.sm, minHeight: MIN_TOUCH, paddingHorizontal: SP.lg },
  text: { fontSize: 14, flexShrink: 1 },
});
