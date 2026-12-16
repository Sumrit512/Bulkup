import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { USE_NATIVE_DRIVER, useSpringEntrance } from './motion';

const DOT = 7;

/** Partner-style bubble with three dots bouncing in turn (1.2s loop, 150ms stagger). */
export const TypingBubble: React.FC = () => {
  const { colors } = useTheme();
  const dots = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  const { opacity, translateY, scale } = useSpringEntrance(true, {
    offsetY: 10,
    initialScale: 0.85,
    friction: 6.5,
    tension: 110,
    duration: 160,
  });

  useEffect(() => {
    const loops = dots.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 140),
          Animated.timing(v, { toValue: 1, duration: 280, easing: Easing.inOut(Easing.sin), useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(v, { toValue: 0, duration: 280, easing: Easing.inOut(Easing.sin), useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.delay(1100 - 560 - i * 140),
        ])
      )
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [dots]);

  return (
    <Animated.View
      style={[styles.row, { opacity, transform: [{ translateY }, { scale }] }]}
      accessibilityLabel="Partner is typing"
    >
      <View style={[styles.bubble, { backgroundColor: colors.surface, borderColor: colors.surfaceBorder }]}>
        {dots.map((v, i) => (
          <Animated.View
            key={i}
            style={[
              styles.dot,
              {
                backgroundColor: colors.textMuted,
                opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }),
                transform: [
                  { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) },
                  { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.15] }) },
                ],
              },
            ]}
          />
        ))}
      </View>
    </Animated.View>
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
