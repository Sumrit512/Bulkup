import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, cancelAnimation, interpolate, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useTheme } from '../../context/ThemeContext';

const DOT = 7;

const Dot: React.FC<{ index: number; color: string }> = ({ index, color }) => {
  const v = useSharedValue(0);
  useEffect(() => {
    // 1.2s loop, 150ms stagger between dots
    v.value = withRepeat(
      withSequence(
        withDelay(index * 150, withTiming(1, { duration: 300, easing: Easing.out(Easing.quad) })),
        withTiming(0, { duration: 300, easing: Easing.in(Easing.quad) }),
        withDelay(0, withTiming(0, { duration: 1200 - 600 - index * 150 }))
      ),
      -1
    );
    return () => cancelAnimation(v);
  }, [index, v]);
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(v.value, [0, 1], [0.4, 1]),
    transform: [{ translateY: interpolate(v.value, [0, 1], [0, -4]) }],
  }));
  return <Animated.View style={[styles.dot, { backgroundColor: color }, style]} />;
};

/** Partner-style bubble with three dots bouncing in turn. */
export const TypingBubble: React.FC = () => {
  const { colors } = useTheme();
  return (
    <View style={styles.row} accessibilityLabel="Partner is typing">
      <View style={[styles.bubble, { backgroundColor: colors.surface, borderColor: colors.surfaceBorder }]}>
        {[0, 1, 2].map((i) => (
          <Dot key={i} index={i} color={colors.textMuted} />
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  row: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 2, alignItems: 'flex-start' },
  bubble: {
    flexDirection: 'row',
    gap: 5,
    alignItems: 'center',
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderBottomLeftRadius: 4,
    borderWidth: 1,
  },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2 },
});
