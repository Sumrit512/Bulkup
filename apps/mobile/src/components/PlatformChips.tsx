import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { Platform, PLATFORMS } from '@bulkup/shared';
import { RADIUS, SPACING } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

interface PlatformChipsProps {
  selectedPlatform: Platform | null;
  onSelectPlatform: (platform: Platform | null) => void;
  pingsCountByPlatform?: Record<string, number>;
}

export const PlatformChips: React.FC<PlatformChipsProps> = ({
  selectedPlatform,
  onSelectPlatform,
  pingsCountByPlatform = {},
}) => {
  const { colors, isDark } = useTheme();
  const platformsList: (Platform | null)[] = [null, 'blinkit', 'zepto', 'zomato'];

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.container}
    >
      {platformsList.map((platformKey) => {
        const isAll = platformKey === null;
        const isSelected = selectedPlatform === platformKey;
        const meta = platformKey ? PLATFORMS[platformKey] : null;

        const label = isAll ? 'All Delivery' : meta?.name || '';
        const count = isAll
          ? Object.values(pingsCountByPlatform).reduce((a, b) => a + b, 0)
          : pingsCountByPlatform[platformKey || ''] || 0;

        const activeBg = colors.sageSurface;
        const activeBorder = colors.sageBorder;
        const activeText = colors.primaryAccent;

        return (
          <TouchableOpacity
            key={platformKey || 'all'}
            onPress={() => onSelectPlatform(platformKey)}
            activeOpacity={0.7}
            style={[
              styles.chip,
              {
                backgroundColor: colors.surface,
                borderColor: colors.surfaceBorder,
              },
              isSelected && {
                backgroundColor: activeBg,
                borderColor: activeBorder,
              },
            ]}
          >
            {/* Monocolor point for platform as per theme */}
            {!isAll && (
              <View
                style={[
                  styles.dot,
                  { backgroundColor: colors.primaryAccent },
                ]}
              />
            )}
            <Text
              style={[
                styles.chipLabel,
                { color: colors.textSecondary },
                isSelected && { color: activeText, fontWeight: '700' },
              ]}
            >
              {label}
            </Text>

            {count > 0 && (
              <View
                style={[
                  styles.countBadge,
                  { backgroundColor: colors.surfaceLight },
                  isSelected && {
                    backgroundColor: colors.primaryAccent,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.countText,
                    { color: colors.textSecondary },
                    isSelected && { color: colors.buttonText, fontWeight: '800' },
                  ]}
                >
                  {count}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    gap: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    gap: 6,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  chipLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  countBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
  },
  countText: {
    fontSize: 10,
    fontWeight: '600',
  },
});
