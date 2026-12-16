import React, { useEffect, useRef } from 'react';
import {
  AccessibilityRole,
  Animated,
  Platform,
  Pressable,
  StyleProp,
  ViewStyle,
} from 'react-native';

export const USE_NATIVE_DRIVER = Platform.OS !== 'web';

interface SpringEntranceOptions {
  offsetY?: number;
  initialScale?: number;
  friction?: number;
  tension?: number;
  duration?: number;
}

/** Smooth spring + fade entrance hook for bubbles, chips, banners, and panels. */
export function useSpringEntrance(
  active = true,
  opts: SpringEntranceOptions = {}
) {
  const {
    offsetY = 14,
    initialScale = 0.94,
    friction = 7,
    tension = 95,
    duration = 170,
  } = opts;

  const progress = useRef(new Animated.Value(active ? 0 : 1)).current;
  const opacity = useRef(new Animated.Value(active ? 0 : 1)).current;

  useEffect(() => {
    if (!active) return;
    progress.setValue(0);
    opacity.setValue(0);

    Animated.parallel([
      Animated.spring(progress, {
        toValue: 1,
        friction,
        tension,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start();
  }, [active, progress, opacity, friction, tension, duration]);

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [offsetY, 0],
  });

  const scale = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [initialScale, 1],
  });

  return { opacity, translateY, scale, progress };
}

interface SpringPressableProps {
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  pressScale?: number;
  hitSlop?: { top?: number; bottom?: number; left?: number; right?: number };
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
  accessibilityState?: { disabled?: boolean; selected?: boolean };
  children: React.ReactNode;
}

/** Tactile button with gentle spring squish & rebound on press. */
export const SpringPressable: React.FC<SpringPressableProps> = ({
  onPress,
  onLongPress,
  disabled,
  pressScale = 0.94,
  hitSlop,
  style,
  contentStyle,
  accessibilityRole = 'button',
  accessibilityLabel,
  accessibilityState,
  children,
}) => {
  const scale = useRef(new Animated.Value(1)).current;

  const springTo = (toValue: number, friction = 6, tension = 150) => {
    Animated.spring(scale, {
      toValue,
      friction,
      tension,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  };

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      hitSlop={hitSlop}
      onPressIn={() => {
        if (!disabled) springTo(pressScale, 7, 220);
      }}
      onPressOut={() => {
        springTo(1, 5, 130);
      }}
      style={style}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
    >
      <Animated.View style={[contentStyle, { transform: [{ scale }] }]}>
        {children}
      </Animated.View>
    </Pressable>
  );
};
