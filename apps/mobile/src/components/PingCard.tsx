import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ping, PLATFORMS } from '@bulkup/shared';
import { RADIUS, SPACING } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { LightningIcon } from './AppIcons';

interface PingCardProps {
  ping: Ping;
  onRequestPair: (ping: Ping) => void;
  isOwnPing?: boolean;
  onCancel?: (pingId: string) => void;
}

export const PingCard: React.FC<PingCardProps> = ({
  ping,
  onRequestPair,
  isOwnPing = false,
  onCancel,
}) => {
  const { colors, isDark } = useTheme();
  const meta = PLATFORMS[ping.platform] || PLATFORMS.blinkit;
  const dist = ping.distanceMeters !== undefined ? ping.distanceMeters : 50;

  // Calculate remaining minutes
  const expires = new Date(ping.expiresAt).getTime();
  const minsLeft = Math.max(Math.round((expires - Date.now()) / (1000 * 60)), 1);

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
      {/* Top row: Platform & Distance badge */}
      <View style={styles.topRow}>
        <View
          style={[
            styles.platformBadge,
            { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder },
          ]}
        >
          <View style={[styles.dot, { backgroundColor: colors.primaryAccent }]} />
          <Text style={[styles.platformName, { color: colors.primaryAccent }]}>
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

        {/* Shortage pill if user provided shortage amount */}
        {ping.cartShortageAmount && ping.cartShortageAmount > 0 ? (
          <View
            style={[
              styles.shortageBox,
              { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder },
            ]}
          >
            <Text style={[styles.shortageLabel, { color: colors.textMuted }]}>Short of</Text>
            <Text style={[styles.shortageValue, { color: colors.primaryAccent }]}>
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
              <LightningIcon size={11} color={isDark ? '#FFFFFF' : colors.primaryAccent} />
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
            style={styles.cancelBtn}
            onPress={() => onCancel && onCancel(ping.id)}
            activeOpacity={0.7}
          >
            <Text style={styles.cancelBtnText}>Cancel Ping</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.pairBtn, { backgroundColor: colors.primaryAccent }]}
            onPress={() => onRequestPair(ping)}
            activeOpacity={0.8}
          >
            <Text style={[styles.pairBtnText, { color: colors.buttonText }]}>
              Combine Cart
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    marginBottom: SPACING.sm,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  platformBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  platformName: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  distanceBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
  },
  distanceText: {
    fontSize: 11,
    fontWeight: '600',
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
    fontSize: 15,
    fontWeight: '700',
  },
  timeTicker: {
    fontSize: 11,
    marginTop: 2,
  },
  shortageBox: {
    alignItems: 'flex-end',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  shortageLabel: {
    fontSize: 10,
    fontWeight: '500',
  },
  shortageValue: {
    fontSize: 14,
    fontWeight: '800',
  },
  noteBox: {
    padding: 8,
    borderRadius: RADIUS.sm,
    marginTop: 8,
  },
  noteText: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
  },
  modeTag: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modeText: {
    fontSize: 11,
    fontWeight: '500',
  },
  pairBtn: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: RADIUS.md,
    shadowOpacity: 0.3,
    shadowRadius: 4,
  },
  pairBtnText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  cancelBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
  },
  cancelBtnText: {
    color: '#EF4444',
    fontSize: 11,
    fontWeight: '600',
  },
});
