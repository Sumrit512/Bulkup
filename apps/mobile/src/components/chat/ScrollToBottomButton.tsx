import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { MIN_TOUCH } from '../../theme/spacing';
import { SpringPressable, USE_NATIVE_DRIVER } from './motion';

interface Props {
  visible?: boolean;
  unread: number;
  onPress: () => void;
}

export const ScrollToBottomButton: React.FC<Props> = ({ visible = true, unread, onPress }) => {
  const { colors } = useTheme();
  const anim = useRef(new Animated.Value(visible ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(anim, {
      toValue: visible ? 1 : 0,
      friction: 6.5,
      tension: 120,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [visible, anim]);

  return (
    <Animated.View
      pointerEvents={visible ? 'box-none' : 'none'}
      style={[
        styles.pos,
        {
          opacity: anim.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
          transform: [
            { translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) },
            { scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) },
          ],
        },
      ]}
    >
      <SpringPressable
        onPress={onPress}
        pressScale={0.9}
        contentStyle={[styles.btn, { backgroundColor: colors.surface, borderColor: colors.surfaceBorder }]}
        accessibilityRole="button"
        accessibilityLabel={unread > 0 ? `Scroll to latest, ${unread} new messages` : 'Scroll to latest'}
      >
        <Ionicons name="chevron-down" size={24} color={colors.textPrimary} />
        {unread > 0 && (
          <View style={[styles.badge, { backgroundColor: colors.primaryAccent }]}>
            <Text style={[styles.badgeText, { color: colors.buttonText }]}>{unread > 99 ? '99+' : unread}</Text>
          </View>
        )}
      </SpringPressable>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  pos: {
    position: 'absolute',
    right: 14,
    bottom: 12,
  },
  btn: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    borderRadius: MIN_TOUCH / 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -4,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, fontWeight: '700' },
});
