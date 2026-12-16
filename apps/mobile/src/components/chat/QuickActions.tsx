import React from 'react';
import { Animated, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { MIN_TOUCH, R, SP } from '../../theme/spacing';
import { SpringPressable, useSpringEntrance } from './motion';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export interface QuickChip {
  id: string;
  label: string;
  icon: IconName;
}

interface Props {
  replies: string[];
  actions: QuickChip[];
  onReply: (text: string) => void;
  onAction: (id: string) => void;
}

/** Horizontally scrollable row above the composer: suggested replies first, then action chips. */
export const QuickActions: React.FC<Props> = ({ replies, actions, onReply, onAction }) => {
  const { colors } = useTheme();
  const visible = replies.length > 0 || actions.length > 0;
  const { opacity, translateY } = useSpringEntrance(visible, {
    offsetY: 10,
    initialScale: 0.98,
    friction: 7.5,
    tension: 105,
    duration: 160,
  });
  if (!visible) return null;
  return (
    <Animated.View style={{ backgroundColor: colors.background, opacity, transform: [{ translateY }] }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.row}>
        {replies.map((r) => (
          <SpringPressable
            key={`r:${r}`}
            onPress={() => onReply(r)}
            pressScale={0.93}
            contentStyle={[styles.chip, { backgroundColor: colors.surface, borderColor: colors.surfaceBorder }]}
            accessibilityRole="button"
            accessibilityLabel={`Send: ${r}`}
          >
            <Text style={[styles.text, { color: colors.textPrimary }]}>{r}</Text>
          </SpringPressable>
        ))}
        {replies.length > 0 && actions.length > 0 && <View style={[styles.divider, { backgroundColor: colors.surfaceBorder }]} />}
        {actions.map((a) => (
          <SpringPressable
            key={`a:${a.id}`}
            onPress={() => onAction(a.id)}
            pressScale={0.93}
            contentStyle={[styles.chip, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}
            accessibilityRole="button"
          >
            <Ionicons name={a.icon} size={16} color={colors.accentText} />
            <Text style={[styles.text, { color: colors.accentText, fontWeight: '600' }]}>{a.label}</Text>
          </SpringPressable>
        ))}
      </ScrollView>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  row: { paddingHorizontal: SP.md, paddingVertical: SP.xs, gap: SP.sm, alignItems: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: MIN_TOUCH, paddingHorizontal: 14, borderRadius: R.pill, borderWidth: 1 },
  text: { fontSize: 13 },
  divider: { width: 1, height: 24, marginHorizontal: 2 },
});
