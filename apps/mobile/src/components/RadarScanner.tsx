import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated, Easing, TouchableOpacity, useWindowDimensions } from 'react-native';
import { Ping, PLATFORMS } from '@bulkup/shared';
import { RADIUS } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

interface RadarScannerProps {
  radiusMeters: number;
  pings: Ping[];
  onSelectPing?: (ping: Ping) => void;
}

export const RadarScanner: React.FC<RadarScannerProps> = ({
  radiusMeters,
  pings,
  onSelectPing,
}) => {
  const { colors } = useTheme();
  // Pulse animations
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Smooth infinite radar sweep
    const sweep = Animated.loop(
      Animated.timing(rotateAnim, {
        toValue: 1,
        duration: 3500,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    sweep.start();

    // Subtle breathing pulse for center
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.7,
          duration: 1200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    pulse.start();

    return () => {
      sweep.stop();
      pulse.stop();
    };
  }, []);

  const spin = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  // The radar is the visual centre of the screen: fill the available width (capped).
  const { width: windowWidth } = useWindowDimensions();
  const radarSize = Math.min(Math.max(windowWidth - 48, 240), 340);
  const center = radarSize / 2;

  const crosshairBg = colors.surfaceBorder;

  return (
    <View style={styles.container}>
      {/* Subtitle tag */}
      <View style={styles.statsRow}>
        <View style={[styles.activeIndicator, { backgroundColor: colors.status.active }]} />
        <Text style={[styles.radarCaption, { color: colors.textSecondary }]}>
          Scanning <Text style={[styles.highlightText, { color: colors.textPrimary }]}>{radiusMeters}m</Text> zone •{' '}
          <Text style={[styles.highlightText, { color: colors.textPrimary }]}>{pings.length}</Text> cart-poolers nearby
        </Text>
      </View>
      <View
        style={[
          styles.radarCircle,
          {
            width: radarSize,
            height: radarSize,
            backgroundColor: colors.surface,
            borderColor: colors.sageBorder,
          },
        ]}
      >
        {/* Concentric distance rings */}
        <View
          style={[
            styles.ring,
            {
              width: radarSize,
              height: radarSize,
              borderColor: colors.sageBorder,
            },
          ]}
        />
        <View
          style={[
            styles.ring,
            {
              width: radarSize * 0.72,
              height: radarSize * 0.72,
              borderColor: colors.sageBorder,
            },
          ]}
        />
        <View
          style={[
            styles.ring,
            {
              width: radarSize * 0.42,
              height: radarSize * 0.42,
              borderColor: colors.sageBorder,
            },
          ]}
        />

        {/* Crosshair lines */}
        <View style={[styles.crosshair, styles.crosshairH, { backgroundColor: crosshairBg }]} />
        <View style={[styles.crosshair, styles.crosshairV, { backgroundColor: crosshairBg }]} />

        {/* Rotating sweep line */}
        <Animated.View
          style={[
            styles.sweepLineContainer,
            {
              width: radarSize,
              height: radarSize,
              transform: [{ rotate: spin }],
            },
          ]}
        >
          <View
            style={[
              styles.sweepLine,
              {
                backgroundColor: colors.accentGlow,
                shadowColor: colors.primaryAccent,
              },
            ]}
          />
        </Animated.View>

        {/* User center pulse dot */}
        <Animated.View
          style={[
            styles.centerGlow,
            {
              backgroundColor: colors.accentGlow,
              opacity: pulseAnim.interpolate({ inputRange: [1, 1.7], outputRange: [1, 0.25] }),
              transform: [{ scale: pulseAnim }],
            },
          ]}
        />
        <View
          style={[
            styles.centerDot,
            {
              backgroundColor: colors.primaryAccent,
              shadowColor: colors.primaryAccent,
            },
          ]}
        />

        {/* Active Ping blips placed pseudo-geometrically around center */}
        {pings.map((ping, idx) => {
          const dist = ping.distanceMeters || 40;
          // Scale distance relative to selected radius (max at 85% of radius)
          const normDist = Math.min(dist / Math.max(radiusMeters, 1), 1);
          const pixelDist = normDist * (radarSize / 2 - 20) + 16;

          // Stable angle distribution for items
          const angle = (idx * (360 / Math.max(pings.length, 1)) + 45) * (Math.PI / 180);
          const x = center + pixelDist * Math.cos(angle) - 8;
          const y = center + pixelDist * Math.sin(angle) - 8;

          const meta = PLATFORMS[ping.platform] || PLATFORMS.blinkit;

          return (
            <TouchableOpacity
              key={ping.id}
              activeOpacity={0.8}
              onPress={() => onSelectPing && onSelectPing(ping)}
              style={[
                styles.blip,
                {
                  left: x,
                  top: y,
                  backgroundColor: colors.primaryAccent,
                  shadowColor: colors.primaryAccent,
                },
              ]}
            >
              <View
                style={[
                  styles.blipPulse,
                  { backgroundColor: colors.primaryAccent },
                ]}
              />
            </TouchableOpacity>
          );
        })}
      </View>

    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    marginVertical: 12,
  },
  radarCircle: {
    borderRadius: RADIUS.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  ring: {
    position: 'absolute',
    borderRadius: RADIUS.full,
    borderWidth: 1.5,
  },
  crosshair: {
    position: 'absolute',
  },
  crosshairH: {
    width: '100%',
    height: 1,
  },
  crosshairV: {
    height: '100%',
    width: 1,
  },
  sweepLineContainer: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  sweepLine: {
    width: 2,
    height: '50%',
    shadowOpacity: 0.8,
    shadowRadius: 8,
  },
  centerGlow: {
    width: 28,
    height: 28,
    borderRadius: 14,
    position: 'absolute',
  },
  centerDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    position: 'absolute',
    shadowOpacity: 1,
    shadowRadius: 6,
  },
  blip: {
    width: 16,
    height: 16,
    borderRadius: 8,
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.9,
    shadowRadius: 8,
    elevation: 4,
    zIndex: 10,
  },
  blipPulse: {
    width: 6,
    height: 6,
    borderRadius: 3,
    opacity: 0.9,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    gap: 6,
    paddingHorizontal: 16,
  },
  activeIndicator: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  radarCaption: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
  highlightText: {
    fontWeight: '700',
  },
});
