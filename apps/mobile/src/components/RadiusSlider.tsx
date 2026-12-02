import React, { useRef, useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  PanResponder,
  GestureResponderEvent,
  PanResponderGestureState,
} from 'react-native';
import { RADIUS, SPACING } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

interface RadiusSliderProps {
  radiusMeters: number;
  onChangeRadius: (val: number) => void;
}

const PRESETS = [
  { label: '25m', value: 25 },
  { label: '50m', value: 50 },
  { label: '100m', value: 100 },
  { label: '250m', value: 250 },
  { label: '500m', value: 500 },
  { label: '1 km', value: 1000 },
];

export const RadiusSlider: React.FC<RadiusSliderProps> = ({
  radiusMeters,
  onChangeRadius,
}) => {
  const { colors, isDark } = useTheme();
  const [trackWidth, setTrackWidth] = useState<number>(300);
  const startRadiusRef = useRef<number>(radiusMeters);

  const handleStep = (delta: number) => {
    let next = radiusMeters + delta;
    if (next < 10) next = 10;
    if (next > 1000) next = 1000;
    onChangeRadius(next);
  };

  const calculateRadiusFromX = (touchX: number) => {
    if (trackWidth <= 0) return radiusMeters;
    const clampedX = Math.min(Math.max(touchX, 0), trackWidth);
    const ratio = clampedX / trackWidth;
    let raw = 10 + ratio * (1000 - 10);
    let snapped = Math.round(raw / 10) * 10;
    if (snapped < 10) snapped = 10;
    if (snapped > 1000) snapped = 1000;
    return snapped;
  };

  // PanResponder to make the slider draggable and touch-interactive
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt: GestureResponderEvent) => {
          const tapRadius = calculateRadiusFromX(evt.nativeEvent.locationX);
          startRadiusRef.current = tapRadius;
          onChangeRadius(tapRadius);
        },
        onPanResponderMove: (_evt: GestureResponderEvent, gestureState: PanResponderGestureState) => {
          if (trackWidth <= 0) return;
          const deltaRadius = (gestureState.dx / trackWidth) * (1000 - 10);
          let next = Math.round((startRadiusRef.current + deltaRadius) / 10) * 10;
          if (next < 10) next = 10;
          if (next > 1000) next = 1000;
          onChangeRadius(next);
        },
      }),
    [trackWidth, onChangeRadius]
  );

  // Percentage for the minimal track visualization (10m = 0%, 1000m = 100%)
  const percentage = Math.min(Math.max(((radiusMeters - 10) / (1000 - 10)) * 100, 0), 100);

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.surfaceBorder,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <View>
          <Text style={[styles.title, { color: colors.primaryAccent }]}>SEARCH RADIUS</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Slide or tap to adjust zone
          </Text>
        </View>

        <View style={styles.stepperContainer}>
          <TouchableOpacity
            style={[
              styles.stepBtn,
              {
                backgroundColor: colors.surfaceLight,
                borderColor: colors.surfaceBorder,
              },
            ]}
            onPress={() => handleStep(-25)}
            activeOpacity={0.7}
          >
            <Text style={[styles.stepBtnText, { color: colors.textPrimary }]}>−</Text>
          </TouchableOpacity>

          <View
            style={[
              styles.valueBadge,
              {
                backgroundColor: colors.sageSurface,
                borderColor: colors.sageBorder,
              },
            ]}
          >
            <Text style={[styles.valueNumber, { color: colors.primaryAccent }]}>
              {radiusMeters >= 1000 ? `${(radiusMeters / 1000).toFixed(1)} km` : `${radiusMeters}m`}
            </Text>
          </View>

          <TouchableOpacity
            style={[
              styles.stepBtn,
              {
                backgroundColor: colors.surfaceLight,
                borderColor: colors.surfaceBorder,
              },
            ]}
            onPress={() => handleStep(25)}
            activeOpacity={0.7}
          >
            <Text style={[styles.stepBtnText, { color: colors.textPrimary }]}>+</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Draggable & touch-interactive slider track */}
      <View
        style={styles.touchArea}
        onLayout={(e) => {
          const width = e.nativeEvent.layout.width;
          if (width > 0) setTrackWidth(width);
        }}
        {...panResponder.panHandlers}
      >
        <View style={[styles.trackBackground, { backgroundColor: colors.surfaceLight }]}>
          <View
            style={[
              styles.trackFill,
              {
                width: `${percentage}%`,
                backgroundColor: colors.primaryAccent,
                shadowColor: colors.primaryAccent,
              },
            ]}
          />
        </View>
        <View
          style={[
            styles.thumbIndicator,
            {
              left: `${percentage}%`,
              transform: [{ translateX: -10 }],
              backgroundColor: isDark ? '#FFFFFF' : colors.surface,
              borderColor: colors.primaryAccent,
              shadowColor: colors.primaryAccent,
            },
          ]}
        >
          <View style={[styles.thumbCenterDot, { backgroundColor: colors.primaryAccent }]} />
        </View>
      </View>

      {/* Quick preset chips */}
      <View style={styles.presetRow}>
        {PRESETS.map((p) => {
          const isSelected = radiusMeters === p.value;
          return (
            <TouchableOpacity
              key={p.value}
              onPress={() => onChangeRadius(p.value)}
              style={[
                styles.presetChip,
                { backgroundColor: colors.surfaceLight },
                isSelected && {
                  backgroundColor: colors.sageSurface,
                  borderColor: colors.sageBorder,
                },
              ]}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.presetText,
                  { color: colors.textMuted },
                  isSelected && {
                    color: colors.primaryAccent,
                    fontWeight: '700',
                  },
                ]}
              >
                {p.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    marginVertical: SPACING.xs,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.xs,
  },
  title: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  stepperContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepBtn: {
    width: 30,
    height: 30,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 18,
  },
  valueBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  valueNumber: {
    fontSize: 13,
    fontWeight: '700',
  },
  touchArea: {
    height: 38,
    justifyContent: 'center',
    position: 'relative',
    marginVertical: 4,
  },
  trackBackground: {
    height: 6,
    borderRadius: 3,
    width: '100%',
    overflow: 'hidden',
  },
  trackFill: {
    height: 6,
    borderRadius: 3,
    shadowOpacity: 0.8,
    shadowRadius: 6,
  },
  thumbIndicator: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 1,
    shadowRadius: 8,
    elevation: 4,
  },
  thumbCenterDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  presetRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 4,
    marginTop: 6,
  },
  presetChip: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
  },
  presetText: {
    fontSize: 11,
    fontWeight: '600',
  },
});
