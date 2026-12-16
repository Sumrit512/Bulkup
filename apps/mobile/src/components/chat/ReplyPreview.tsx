import React from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { MIN_TOUCH, SP } from '../../theme/spacing';
import { SpringPressable, useSpringEntrance } from './motion';

interface Props {
  name: string;
  preview: string;
  onCancel: () => void;
}

/** Shown above the composer while replying. */
export const ReplyPreview: React.FC<Props> = ({ name, preview, onCancel }) => {
  const { colors } = useTheme();
  const { opacity, translateY, scale } = useSpringEntrance(true, {
    offsetY: 12,
    initialScale: 0.96,
    friction: 7,
    tension: 110,
    duration: 150,
  });
  return (
    <Animated.View
      style={[
        styles.wrap,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.surfaceBorder,
          opacity,
          transform: [{ translateY }, { scale }],
        },
      ]}
    >
      <View style={[styles.bar, { backgroundColor: colors.primaryAccent }]} />
      <View style={styles.text}>
        <Text style={[styles.name, { color: colors.accentText }]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[styles.preview, { color: colors.textSecondary }]} numberOfLines={1}>
          {preview}
        </Text>
      </View>
      <SpringPressable onPress={onCancel} contentStyle={styles.close} accessibilityRole="button" accessibilityLabel="Cancel reply">
        <Ionicons name="close" size={20} color={colors.textMuted} />
      </SpringPressable>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', paddingLeft: SP.md, borderTopWidth: StyleSheet.hairlineWidth },
  bar: { width: 3, alignSelf: 'stretch', marginVertical: SP.sm, borderRadius: 2 },
  text: { flex: 1, paddingHorizontal: SP.sm, paddingVertical: SP.sm },
  name: { fontSize: 12, fontWeight: '600' },
  preview: { fontSize: 13, marginTop: 1 },
  close: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
});
