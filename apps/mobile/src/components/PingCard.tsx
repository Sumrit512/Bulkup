import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ping, PLATFORMS } from '@bulkup/shared';
import { MIN_TOUCH, R, SP, TYPE, cardStyle } from '../theme/spacing';
import { useTheme } from '../context/ThemeContext';
import { LightningIcon } from './AppIcons';

interface PingCardProps {
  ping: Ping;
  onRequestPair: (ping: Ping) => void;
  isOwnPing?: boolean;
  onCancel?: (pingId: string) => void;
  restrictionReason?: string | null;
}

export const PingCard: React.FC<PingCardProps> = ({
  ping,
  onRequestPair,
  isOwnPing = false,
  onCancel,
  restrictionReason,
}) => {
  const { colors, isDark } = useTheme();
  const meta = PLATFORMS[ping.platform] || PLATFORMS.blinkit;
  const dist = ping.distanceMeters !== undefined ? ping.distanceMeters : 50;

  // Calculate remaining minutes
  const expires = new Date(ping.expiresAt).getTime();
  const minsLeft = Math.max(Math.round((expires - Date.now()) / (1000 * 60)), 1);

  return (
    <View style={[styles.card, cardStyle(colors)]}>
      {/* Top row: Platform & Distance badge */}
      <View style={styles.topRow}>
        <View
          style={[
            styles.platformBadge,
            { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder },
          ]}
        >
          <View style={[styles.dot, { backgroundColor: colors.primaryAccent }]} />
          <Text style={[styles.platformName, { color: colors.accentText }]}>
            {meta.name}
          </Text>
        </View>

        <View style={[styles.distanceBadge, { backgroundColor: colors.surfaceLight }]}>
          <Text style={[styles.distanceText, { color: colors.textSecondary }]}>📍 {dist}m away</Text>
        </View>
      </View>

      {/* User and cart details */}
      <View style={styles.bodyRow}>
        <View style={styles.userSection}>
          <Text style={[styles.userName, { color: colors.textPrimary }]}>{ping.userName}</Text>
          <Text style={[styles.timeTicker, { color: colors.textMuted }]}>
            Active for ~{minsLeft} mins
          </Text>
        </View>

        {/* Cart amount pill */}
        {ping.currentCartAmount && ping.currentCartAmount > 0 ? (
          <View
            style={[
              styles.shortageBox,
              { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder },
            ]}
          >
            <Text style={[styles.shortageLabel, { color: colors.textMuted }]}>Cart</Text>
            <Text style={[styles.shortageValue, { color: colors.accentText }]}>
              ₹{ping.currentCartAmount}
            </Text>
          </View>
        ) : ping.cartShortageAmount && ping.cartShortageAmount > 0 ? (
          <View
            style={[
              styles.shortageBox,
              { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder },
            ]}
          >
            <Text style={[styles.shortageLabel, { color: colors.textMuted }]}>Short of</Text>
            <Text style={[styles.shortageValue, { color: colors.accentText }]}>
              ₹{ping.cartShortageAmount}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Note / description */}
      {ping.note ? (
        <View style={[styles.noteBox, { backgroundColor: colors.surfaceLight }]}>
          <Text style={[styles.noteText, { color: colors.textSecondary }]}>"{ping.note}"</Text>
        </View>
      ) : null}

      {/* Action Footer */}
      <View style={[styles.footerRow, { borderTopColor: colors.surfaceBorder }]}>
        <View style={styles.modeTag}>
          {ping.matchMode === 'auto' ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <LightningIcon size={11} color={isDark ? colors.textPrimary : colors.accentText} />
              <Text style={[styles.modeText, { color: colors.textMuted }]}>
                Auto-match ready
              </Text>
            </View>
          ) : (
            <Text style={[styles.modeText, { color: colors.textMuted }]}>
              🤝 Manual match
            </Text>
          )}
        </View>

        {isOwnPing ? (
          <TouchableOpacity
            style={[styles.outlineBtn, { borderColor: colors.status.declined }]}
            onPress={() => onCancel && onCancel(ping.id)}
            activeOpacity={0.7}
          >
            <Text style={[styles.outlineBtnText, { color: colors.status.declined }]}>Cancel Ping</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[
              styles.pairBtn,
              restrictionReason
                ? {
                    backgroundColor: colors.surfaceLight,
                    borderColor: colors.surfaceBorder,
                    borderWidth: 1,
                  }
                : { backgroundColor: colors.primaryAccent },
            ]}
            onPress={() => onRequestPair(ping)}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.pairBtnText,
                { color: restrictionReason ? colors.textMuted : colors.buttonText },
              ]}
            >
              {restrictionReason ? 'Same app only' : 'Combine Cart'}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    padding: SP.lg,
    marginBottom: SP.md,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SP.md,
  },
  platformBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SP.md,
    paddingVertical: SP.xs,
    borderRadius: R.pill,
    borderWidth: 1,
    gap: SP.sm,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  platformName: {
    ...TYPE.caption,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  distanceBadge: {
    paddingHorizontal: SP.sm,
    paddingVertical: SP.xs,
    borderRadius: R.sm,
  },
  distanceText: {
    ...TYPE.caption,
  },
  bodyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  userSection: {
    flex: 1,
  },
  userName: {
    fontSize: 16,
    fontWeight: '700',
  },
  timeTicker: {
    ...TYPE.caption,
    marginTop: 2,
  },
  shortageBox: {
    alignItems: 'flex-end',
    paddingHorizontal: SP.md,
    paddingVertical: SP.xs,
    borderRadius: R.sm,
    borderWidth: 1,
  },
  shortageLabel: {
    ...TYPE.caption,
  },
  shortageValue: {
    fontSize: 14,
    fontWeight: '700',
  },
  noteBox: {
    padding: SP.md,
    borderRadius: R.sm,
    marginTop: SP.md,
  },
  noteText: {
    ...TYPE.caption,
    fontStyle: 'italic',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SP.md,
    paddingTop: SP.md,
    borderTopWidth: 1,
  },
  modeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },
  modeText: {
    ...TYPE.caption,
  },
  pairBtn: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: SP.lg,
    justifyContent: 'center',
    borderRadius: R.card,
  },
  pairBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  outlineBtn: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: SP.lg,
    justifyContent: 'center',
    borderRadius: R.card,
    borderWidth: 1,
  },
  outlineBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
