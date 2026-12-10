import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { MIN_TOUCH, SP } from '../../theme/spacing';

export const BlockedBanner: React.FC<{ name: string; onUnblock: () => void }> = ({ name, onUnblock }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.wrap, { backgroundColor: colors.surface, borderTopColor: colors.surfaceBorder }]}>
      <Text style={[styles.text, { color: colors.textSecondary }]} numberOfLines={2}>
        You blocked {name}.
      </Text>
      <TouchableOpacity onPress={onUnblock} style={styles.btn} accessibilityRole="button" accessibilityLabel={`Unblock ${name}`}>
        <Text style={[styles.btnText, { color: colors.accentText }]}>Unblock</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SP.sm, minHeight: 56, paddingHorizontal: SP.lg, borderTopWidth: StyleSheet.hairlineWidth },
  text: { fontSize: 14, flexShrink: 1 },
  btn: { minHeight: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: SP.sm },
  btnText: { fontSize: 14, fontWeight: '700' },
});
