import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text } from 'react-native';
import { useTheme } from '../../context/ThemeContext';

interface Props {
  message: string | null;
  onHide: () => void;
  duration?: number;
}

/** Small pill toast shown above the composer for 1.5s. */
export const Toast: React.FC<Props> = ({ message, onHide, duration = 1500 }) => {
  const { colors } = useTheme();
  const opacity = useRef(new Animated.Value(0)).current;
  const hideRef = useRef(onHide);
  hideRef.current = onHide;

  useEffect(() => {
    if (!message) return;
    Animated.timing(opacity, { toValue: 1, duration: 120, useNativeDriver: true }).start();
    const t = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 150, useNativeDriver: true }).start(() => hideRef.current());
    }, duration);
    return () => clearTimeout(t);
  }, [message, duration, opacity]);

  if (!message) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.toast, { opacity, backgroundColor: colors.surfaceElevated, borderColor: colors.surfaceBorder }]}
    >
      <Text style={[styles.text, { color: colors.textPrimary }]}>{message}</Text>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  toast: { position: 'absolute', alignSelf: 'center', bottom: 84, borderRadius: 999, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 8, elevation: 6 },
  text: { fontSize: 13, fontWeight: '600' },
});
