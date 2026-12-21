import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NO_GUARANTEE_NOTICE } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { R, SP } from '../../../theme/spacing';

/** Always visible in a chat-only order: the amber "No guarantee" notice. */
export const NoGuaranteeBanner: React.FC<{ standalone?: boolean }> = ({ standalone = true }) => {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.wrap, { backgroundColor: colors.surface, borderColor: colors.status.pending }, standalone && styles.standalone]}
      accessibilityRole="alert"
      accessibilityLabel={NO_GUARANTEE_NOTICE}
    >
      <Ionicons name="warning-outline" size={16} color={colors.status.pending} />
      <Text style={[styles.text, { color: colors.textSecondary }]}>{NO_GUARANTEE_NOTICE}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: SP.sm, borderWidth: 1, borderRadius: R.card, paddingHorizontal: SP.md, paddingVertical: SP.sm },
  standalone: { marginHorizontal: SP.md, marginTop: SP.xs },
  text: { flex: 1, fontSize: 12, lineHeight: 16 },
});
