import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableWithoutFeedback, ScrollView, Animated } from 'react-native';
import { Platform, PLATFORMS } from '@bulkup/shared';
import { useTheme } from '../context/ThemeContext';
import { MIN_TOUCH, R, SP } from '../theme/spacing';

interface PlatformChipsProps {
  selectedPlatform: Platform | null;
  onSelectPlatform: (platform: Platform | null) => void;
  pingsCountByPlatform?: Record<string, number>;
}

/** Single chip with a short press scale + opacity animation (native driver). */
const Chip: React.FC<{
  label: string;
  count: number;
  selected: boolean;
  onPress: () => void;
  onLayout: (x: number, width: number) => void;
}> = ({ label, count, selected, onPress, onLayout }) => {
  const { colors } = useTheme();
  const anim = useRef(new Animated.Value(0)).current;

  const animateTo = (toValue: number) =>
    Animated.timing(anim, { toValue, duration: 90, useNativeDriver: true }).start();

  const scale = anim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.94] });
  const opacity = anim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.8] });
  const textColor = selected ? colors.buttonText : colors.textSecondary;

  return (
    <TouchableWithoutFeedback
      onPressIn={() => animateTo(1)}
      onPressOut={() => animateTo(0)}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
    >
      <Animated.View
        onLayout={(e) => onLayout(e.nativeEvent.layout.x, e.nativeEvent.layout.width)}
        style={[
          styles.chip,
          selected
            ? { backgroundColor: colors.primaryAccent, borderColor: colors.primaryAccent }
            : { backgroundColor: colors.surface, borderColor: colors.surfaceBorder },
          { opacity, transform: [{ scale }] },
        ]}
      >
        <Text style={[styles.label, { color: textColor }, selected && styles.labelSelected]}>
          {label}
        </Text>
        {count > 0 && (
          <View
            style={[
              styles.countBadge,
              selected ? styles.countBadgeSelected : { backgroundColor: colors.surfaceLight },
            ]}
          >
            <Text style={[styles.count, { color: textColor }, selected && styles.labelSelected]}>
              {count}
            </Text>
          </View>
        )}
      </Animated.View>
    </TouchableWithoutFeedback>
  );
};

export const PlatformChips: React.FC<PlatformChipsProps> = ({
  selectedPlatform,
  onSelectPlatform,
  pingsCountByPlatform = {},
}) => {
  const platformsList: (Platform | null)[] = [null, 'blinkit', 'zepto', 'zomato'];
  const scrollRef = useRef<ScrollView>(null);
  const viewportWidth = useRef(0);
  const layouts = useRef<Record<string, { x: number; width: number }>>({});

  const scrollToSelected = () => {
    const l = layouts.current[selectedPlatform || 'all'];
    if (!l || !viewportWidth.current) return;
    scrollRef.current?.scrollTo({
      x: Math.max(l.x - (viewportWidth.current - l.width) / 2, 0),
      animated: true,
    });
  };

  useEffect(scrollToSelected, [selectedPlatform]);

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      onLayout={(e) => {
        viewportWidth.current = e.nativeEvent.layout.width;
        scrollToSelected();
      }}
      contentContainerStyle={styles.container}
    >
      {platformsList.map((platformKey) => {
        const isAll = platformKey === null;
        const label = isAll ? 'All Delivery' : PLATFORMS[platformKey]?.name || '';
        const count = isAll
          ? Object.values(pingsCountByPlatform).reduce((a, b) => a + b, 0)
          : pingsCountByPlatform[platformKey || ''] || 0;

        return (
          <Chip
            key={platformKey || 'all'}
            label={label}
            count={count}
            selected={selectedPlatform === platformKey}
            onPress={() => onSelectPlatform(platformKey)}
            onLayout={(x, width) => {
              layouts.current[platformKey || 'all'] = { x, width };
            }}
          />
        );
      })}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SP.sm,
    paddingVertical: SP.xs,
    paddingRight: SP.lg, // keeps the last chip clear of the right edge
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: MIN_TOUCH,
    paddingHorizontal: SP.lg,
    borderRadius: R.pill,
    borderWidth: 1,
    gap: SP.sm,
  },
  label: { fontSize: 14, fontWeight: '400' },
  labelSelected: { fontWeight: '700' },
  countBadge: {
    minWidth: 20,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: R.pill,
    alignItems: 'center',
  },
  countBadgeSelected: { backgroundColor: 'transparent', paddingHorizontal: 0 },
  count: { fontSize: 12, fontWeight: '400' },
});
