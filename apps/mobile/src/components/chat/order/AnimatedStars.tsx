import React, { useRef } from 'react';
import { Animated, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../context/ThemeContext';
import { MIN_TOUCH } from '../../../theme/spacing';

/** Five tappable stars. The tapped star pops with core Animated (no reanimated). */
export const AnimatedStars: React.FC<{ value: number; onChange: (n: number) => void; size?: number }> = ({ value, onChange, size = 36 }) => {
  const { colors } = useTheme();
  const scales = useRef([1, 2, 3, 4, 5].map(() => new Animated.Value(1))).current;
  const tap = (n: number) => {
    onChange(n);
    Animated.sequence([
      Animated.timing(scales[n - 1], { toValue: 1.35, duration: 110, useNativeDriver: true }),
      Animated.spring(scales[n - 1], { toValue: 1, friction: 4, useNativeDriver: true }),
    ]).start();
  };
  return (
    <View style={styles.row} accessibilityRole="adjustable" accessibilityLabel={`Rating ${value} of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <TouchableOpacity key={n} onPress={() => tap(n)} style={styles.hit} accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`}>
          <Animated.View style={{ transform: [{ scale: scales[n - 1] }] }}>
            <Ionicons name={n <= value ? 'star' : 'star-outline'} size={size} color={n <= value ? colors.primaryAccent : colors.textMuted} />
          </Animated.View>
        </TouchableOpacity>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: 2 },
  hit: { minWidth: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
});
