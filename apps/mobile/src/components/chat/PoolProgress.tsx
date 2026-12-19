import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PLATFORMS, PairRequest, Platform as PlatformId, PoolStage, getPoolStage } from '@bulkup/shared';
import { useTheme } from '../../context/ThemeContext';
import { R, SP, cardStyle } from '../../theme/spacing';
import { formatINR } from './utils';
import { SpringPressable, USE_NATIVE_DRIVER, useSpringEntrance } from './motion';
import { useOrderCtx } from './order/OrderContext';

const STAGES: Array<{ id: PoolStage; label: string }> = [
  { id: 'paired', label: 'Paired' },
  { id: 'items', label: 'Items' },
  { id: 'ordered', label: 'Ordered' },
  { id: 'delivered', label: 'Delivered' },
];

interface Props {
  platform: PlatformId;
  /** What the bar showed before orders: the fallback when there is no order (or the chat is Without app). */
  stage: PoolStage;
  /** With `pair`, the shown stage comes from getPoolStage (pair + live order + delivery). */
  pair?: Pick<PairRequest, 'status' | 'deliveredAt' | 'cartLocked'>;
  delivery?: { stage?: string | null } | null;
  cartTotal: number;
  itemCount?: number;
  locked?: boolean;
  /** e.g. '38 min left'. Hidden once the order is placed or the pool expired. */
  timeLeft?: string | null;
  /** Tapping the strip opens the shared cart. */
  onPress?: () => void;
  /** One-row version shown while the keyboard is open: only the thin progress line. */
  compact?: boolean;
}

const StageSegment: React.FC<{ active: boolean; height: number; activeColor: string; idleColor: string }> = ({
  active,
  height,
  activeColor,
  idleColor,
}) => {
  const scaleY = useRef(new Animated.Value(1)).current;
  const prevActive = useRef(active);
  useEffect(() => {
    if (active && !prevActive.current) {
      scaleY.setValue(1.65);
      Animated.spring(scaleY, {
        toValue: 1,
        friction: 5,
        tension: 120,
        useNativeDriver: USE_NATIVE_DRIVER,
      }).start();
    }
    prevActive.current = active;
  }, [active, scaleY]);
  return (
    <Animated.View
      style={[
        styles.segment,
        { height, backgroundColor: active ? activeColor : idleColor, transform: [{ scaleY }] },
      ]}
    />
  );
};

export const StageLine: React.FC<{ stage: PoolStage; height?: number; labels?: boolean }> = ({
  stage,
  height = 4,
  labels,
}) => {
  const { colors } = useTheme();
  const idx = STAGES.findIndex((s) => s.id === stage);
  return (
    <View>
      <View style={styles.segments}>
        {STAGES.map((s, i) => (
          <StageSegment
            key={s.id}
            active={i <= idx}
            height={height}
            activeColor={colors.primaryAccent}
            idleColor={colors.surfaceBorder}
          />
        ))}
      </View>
      {labels && (
        <View style={styles.segments}>
          {STAGES.map((s, i) => (
            <Text
              key={s.id}
              numberOfLines={1}
              style={[styles.label, { color: i <= idx ? colors.accentText : colors.textMuted }]}
            >
              {s.label}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
};

export const PoolProgress: React.FC<Props> = ({ platform, stage: legacyStage, pair, delivery, cartTotal, itemCount, locked, timeLeft, onPress, compact }) => {
  const { colors } = useTheme();
  const { order } = useOrderCtx(); // live: updates whenever the order changes
  const stage = pair ? getPoolStage(pair, order, delivery, legacyStage) : legacyStage;
  const meta = PLATFORMS[platform];
  const brand = colors[platform];
  const free = cartTotal >= meta.defaultFreeThreshold;
  const freeScale = useRef(new Animated.Value(free ? 1 : 0.7)).current;
  const { opacity, translateY } = useSpringEntrance(!compact, {
    offsetY: -8,
    initialScale: 0.97,
    friction: 7.5,
    tension: 100,
    duration: 170,
  });

  useEffect(() => {
    if (free) {
      freeScale.setValue(0.75);
      Animated.spring(freeScale, {
        toValue: 1,
        friction: 5,
        tension: 130,
        useNativeDriver: USE_NATIVE_DRIVER,
      }).start();
    }
  }, [free, freeScale]);

  if (compact) {
    return (
      <View style={styles.compact}>
        <StageLine stage={stage} height={3} />
      </View>
    );
  }

  return (
    <Animated.View style={{ opacity, transform: [{ translateY }] }}>
      <SpringPressable
        onPress={onPress}
        disabled={!onPress}
        pressScale={0.98}
        accessibilityRole="button"
        accessibilityLabel="Open shared cart"
        contentStyle={[styles.card, cardStyle(colors)]}
      >
        <View style={styles.top}>
          <View style={[styles.avatar, { backgroundColor: brand.primary }]}>
            <Text style={[styles.avatarText, { color: brand.textColor }]}>{meta.name[0]}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: colors.textPrimary }]}>{meta.name} pool</Text>
            <Text numberOfLines={1} style={[styles.total, { color: colors.textSecondary }]}>Cart {formatINR(cartTotal)}{itemCount ? ` · ${itemCount} item${itemCount === 1 ? '' : 's'}` : ''}{locked ? ' · locked' : ''}{timeLeft ? ` · ${timeLeft}` : ''}</Text>
          </View>
          {free && (
            <Animated.View
              style={[
                styles.pill,
                { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder, transform: [{ scale: freeScale }] },
              ]}
            >
              <Text style={[styles.pillText, { color: colors.accentText }]}>Free delivery</Text>
            </Animated.View>
          )}
          {onPress && <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />}
        </View>
        <StageLine stage={stage} labels />
      </SpringPressable>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  card: { marginHorizontal: SP.md, marginTop: SP.sm, paddingHorizontal: SP.md, paddingVertical: SP.sm + 2, gap: SP.sm },
  compact: { paddingHorizontal: SP.md, paddingVertical: SP.xs + 2 },
  top: { flexDirection: 'row', alignItems: 'center', gap: SP.sm },
  avatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 14, fontWeight: '700' },
  title: { fontSize: 14, fontWeight: '600' },
  total: { fontSize: 12, marginTop: 1 },
  pill: { borderRadius: R.pill, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 11, fontWeight: '600' },
  segments: { flexDirection: 'row', gap: 4 },
  segment: { flex: 1, borderRadius: 2 },
  label: { flex: 1, fontSize: 10, marginTop: 4, textAlign: 'center' },
});
