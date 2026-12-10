import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PLATFORMS, Platform as PlatformId, PoolStage } from '@bulkup/shared';
import { useTheme } from '../../context/ThemeContext';
import { R, SP, cardStyle } from '../../theme/spacing';
import { formatINR } from './utils';

const STAGES: Array<{ id: PoolStage; label: string }> = [
  { id: 'paired', label: 'Paired' },
  { id: 'items', label: 'Items' },
  { id: 'ordered', label: 'Ordered' },
  { id: 'delivered', label: 'Delivered' },
];

interface Props {
  platform: PlatformId;
  stage: PoolStage;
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
          <View
            key={s.id}
            style={[styles.segment, { height, backgroundColor: i <= idx ? colors.primaryAccent : colors.surfaceBorder }]}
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

export const PoolProgress: React.FC<Props> = ({ platform, stage, cartTotal, itemCount, locked, timeLeft, onPress, compact }) => {
  const { colors } = useTheme();
  const meta = PLATFORMS[platform];
  const brand = colors[platform];
  const free = cartTotal >= meta.defaultFreeThreshold;

  if (compact) {
    return (
      <View style={styles.compact}>
        <StageLine stage={stage} height={3} />
      </View>
    );
  }

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel="Open shared cart"
      style={[styles.card, cardStyle(colors)]}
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
          <View style={[styles.pill, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}>
            <Text style={[styles.pillText, { color: colors.accentText }]}>Free delivery</Text>
          </View>
        )}
        {onPress && <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />}
      </View>
      <StageLine stage={stage} labels />
    </TouchableOpacity>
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
