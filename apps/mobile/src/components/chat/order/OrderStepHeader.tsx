import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ORDER_STEPS } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { SP } from '../../../theme/spacing';

const SIZE = 18;

/**
 * Slim progress header of the order area: Host, Order type, Items, Quote, Pay, Delivery.
 * Steps before `step` show a tick, `step` is highlighted, later ones are quiet. A step change animates (core Animated).
 */
export const OrderStepHeader: React.FC<{ step: number }> = ({ step }) => {
  const { colors } = useTheme();
  const progress = useRef(new Animated.Value(step)).current;
  useEffect(() => {
    Animated.timing(progress, { toValue: step, duration: 260, useNativeDriver: false }).start();
  }, [step, progress]);
  const count = ORDER_STEPS.length;
  const current = Math.min(step, count - 1);

  return (
    <View
      style={styles.row}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Order progress: ${step >= count ? 'all steps done' : `step ${step + 1} of ${count}, ${ORDER_STEPS[current]}`}`}
      accessibilityValue={{ min: 0, max: count, now: Math.min(step, count) }}
    >
      {ORDER_STEPS.map((label, i) => {
        const done = i < step;
        const isCurrent = i === step;
        const fill = progress.interpolate({ inputRange: [i, i + 1], outputRange: [0, 1], extrapolate: 'clamp' });
        const pulse = progress.interpolate({ inputRange: [i - 1, i, i + 1], outputRange: [0, 1, 0], extrapolate: 'clamp' });
        return (
          <View key={label} style={styles.col}>
            {i < count - 1 && (
              <View style={[styles.track, { backgroundColor: colors.surfaceBorder }]}>
                <Animated.View style={[styles.trackFill, { backgroundColor: colors.primaryAccent, width: fill.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} />
              </View>
            )}
            <View style={[styles.dot, { backgroundColor: colors.background, borderColor: isCurrent ? colors.primaryAccent : colors.surfaceBorder }]}>
              <Animated.View
                style={[styles.fill, { backgroundColor: colors.bubbleOwn, opacity: fill, transform: [{ scale: fill.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }]}
              >
                <Ionicons name="checkmark" size={12} color={colors.buttonText} />
              </Animated.View>
              <Animated.View
                style={[styles.core, { backgroundColor: colors.primaryAccent, opacity: pulse, transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }] }]}
              />
            </View>
            <Text
              style={[styles.label, { color: isCurrent ? colors.textPrimary : done ? colors.textSecondary : colors.textMuted }, isCurrent && { fontWeight: '800' }]}
              numberOfLines={1}
            >
              {label}
            </Text>
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', paddingTop: SP.sm },
  col: { flex: 1, alignItems: 'center', gap: SP.xs },
  track: { position: 'absolute', top: SIZE / 2 - 1, left: '50%', right: '-50%', height: 2, overflow: 'hidden' },
  trackFill: { height: 2 },
  dot: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: 2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  fill: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  core: { width: 6, height: 6, borderRadius: 3 },
  label: { fontSize: 10, fontWeight: '600' },
});
