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
import { MIN_TOUCH, R, SP, TYPE, cardStyle } from '../theme/spacing';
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

const THUMB = 24;
const THUMB_RING = 36;

export const RadiusSlider: React.FC<RadiusSliderProps> = ({
  radiusMeters,
  onChangeRadius,
}) => {
  const { colors } = useTheme();
  const [trackWidth, setTrackWidth] = useState<number>(300);
  const [showPresets, setShowPresets] = useState(false);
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
    <View style={[styles.card, cardStyle(colors)]}>
      {/* Row 1: label + stepper */}
      <View style={styles.headerRow}>
        <Text style={[TYPE.section, { color: colors.textSecondary }]}>Search radius</Text>

        <View style={styles.stepperContainer}>
          <TouchableOpacity
            style={[styles.stepBtn, { backgroundColor: colors.surfaceLight, borderColor: colors.surfaceBorder }]}
            onPress={() => handleStep(-25)}
            activeOpacity={0.7}
            accessibilityLabel="Decrease radius"
          >
            <Text style={[styles.stepBtnText, { color: colors.textPrimary }]}>−</Text>
          </TouchableOpacity>

          <View style={[styles.valueBadge, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}>
            <Text style={[styles.valueNumber, { color: colors.accentText }]}>
              {radiusMeters >= 1000 ? `${(radiusMeters / 1000).toFixed(1)} km` : `${radiusMeters}m`}
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.stepBtn, { backgroundColor: colors.surfaceLight, borderColor: colors.surfaceBorder }]}
            onPress={() => handleStep(25)}
            activeOpacity={0.7}
            accessibilityLabel="Increase radius"
          >
            <Text style={[styles.stepBtnText, { color: colors.textPrimary }]}>+</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Row 2: slider + presets toggle */}
      <View style={styles.sliderRow}>
        <View
          style={styles.touchArea}
          onLayout={(e) => {
            const width = e.nativeEvent.layout.width;
            if (width > 0) setTrackWidth(width);
          }}
          {...panResponder.panHandlers}
        >
          <View style={[styles.trackBackground, { backgroundColor: colors.surfaceBorder }]}>
            <View
              style={[
                styles.trackFill,
                { width: `${percentage}%`, backgroundColor: colors.primaryAccent },
              ]}
            />
          </View>
          {/* Thumb: 24px knob with an accentGlow ring */}
          <View
            pointerEvents="none"
            style={[
              styles.thumbRing,
              {
                left: `${percentage}%`,
                transform: [{ translateX: -THUMB_RING / 2 }],
                backgroundColor: colors.accentGlow,
              },
            ]}
          >
            <View
              style={[
                styles.thumb,
                { backgroundColor: colors.surface, borderColor: colors.primaryAccent },
              ]}
            >
              <View style={[styles.thumbCenterDot, { backgroundColor: colors.primaryAccent }]} />
            </View>
          </View>
        </View>

        <TouchableOpacity
          onPress={() => setShowPresets((v) => !v)}
          style={styles.presetsToggle}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityState={{ expanded: showPresets }}
        >
          <Text style={[styles.presetsToggleText, { color: colors.accentText }]}>
            Presets {showPresets ? '▴' : '▾'}
          </Text>
        </TouchableOpacity>
      </View>

      {showPresets && (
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
                  isSelected && { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder },
                ]}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.presetText,
                    { color: colors.textSecondary },
                    isSelected && { color: colors.accentText, fontWeight: '700' },
                  ]}
                >
                  {p.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    padding: SP.md,
    marginVertical: SP.xs,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  stepperContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SP.sm,
  },
  stepBtn: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    borderRadius: R.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: {
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 20,
  },
  valueBadge: {
    minWidth: 64,
    alignItems: 'center',
    paddingHorizontal: SP.md,
    paddingVertical: SP.sm,
    borderRadius: R.sm,
    borderWidth: 1,
  },
  valueNumber: {
    fontSize: 14,
    fontWeight: '700',
  },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SP.md,
  },
  touchArea: {
    flex: 1,
    height: MIN_TOUCH,
    justifyContent: 'center',
    position: 'relative',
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
  },
  thumbRing: {
    position: 'absolute',
    width: THUMB_RING,
    height: THUMB_RING,
    borderRadius: THUMB_RING / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbCenterDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  presetsToggle: {
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    justifyContent: 'center',
    alignItems: 'center',
  },
  presetsToggleText: {
    fontSize: 12,
    fontWeight: '600',
  },
  presetRow: {
    flexDirection: 'row',
    gap: SP.xs,
    marginTop: SP.xs,
  },
  presetChip: {
    flex: 1,
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    borderRadius: R.sm,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
  },
  presetText: {
    fontSize: 12,
    fontWeight: '400',
  },
});
