import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NO_GUARANTEE_NOTICE } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { SP } from '../../../theme/spacing';

/** Always visible in a "Without app" chat: we do not guarantee this order. */
export const NoGuaranteeBanner: React.FC = () => {
  const { colors } = useTheme();
  return (
    <View style={[styles.wrap, { backgroundColor: colors.surface, borderColor: colors.surfaceBorder }]} accessibilityRole="alert">
      <Ionicons name="warning-outline" size={16} color={colors.status.pending} />
      <Text style={[styles.text, { color: colors.textSecondary }]}>{NO_GUARANTEE_NOTICE}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: SP.sm, borderWidth: 1, borderRadius: 12, marginHorizontal: SP.md, marginTop: SP.xs, paddingHorizontal: SP.md, paddingVertical: SP.sm },
  text: { flex: 1, fontSize: 12, lineHeight: 16 },
});
