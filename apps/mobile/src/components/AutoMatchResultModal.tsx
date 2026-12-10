import React from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TouchableWithoutFeedback,
} from 'react-native';
import { AutoMatchResult, PairRequest, PLATFORMS } from '@bulkup/shared';
import { useTheme } from '../context/ThemeContext';
import { MIN_TOUCH, R, SCRIM, SP, TYPE, cardStyle } from '../theme/spacing';
import { LightningIcon } from './AppIcons';
import { PrimaryButton } from './Sheet';

interface AutoMatchResultModalProps {
  result: AutoMatchResult | null;
  onClose: () => void;
  onOpenChat: (pairRequest: PairRequest) => void;
  onViewActivity: () => void;
}

export const AutoMatchResultModal: React.FC<AutoMatchResultModalProps> = ({
  result,
  onClose,
  onOpenChat,
  onViewActivity,
}) => {
  const { colors, isDark } = useTheme();

  if (!result || !result.pairRequest) return null;

  const platform = result.platform || result.candidate?.platform || result.pairRequest.platform;
  const meta = PLATFORMS[platform] || PLATFORMS.blinkit;

  const partnerName =
    result.partnerName ||
    result.candidate?.userName ||
    result.pairRequest.targetUserName ||
    'Neighbor';

  const distance =
    result.distanceMeters !== undefined
      ? Math.round(result.distanceMeters)
      : Math.round(result.candidate?.distanceMeters ?? 0);

  const cartAmount =
    result.cartAmount !== undefined
      ? result.cartAmount
      : result.candidate?.currentCartAmount ?? 0;

  return (
    <Modal
      visible={!!result}
      animationType="fade"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <TouchableWithoutFeedback onPress={onClose}>
          <View style={StyleSheet.absoluteFill} />
        </TouchableWithoutFeedback>

        <View
          style={[
            styles.dialog,
            cardStyle(colors),
            {
              backgroundColor: colors.surface,
              borderColor: colors.primaryAccent,
            },
          ]}
        >
          {/* Header */}
          <View style={styles.headerRow}>
            <View
              style={[
                styles.iconBadge,
                { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder },
              ]}
            >
              <LightningIcon
                size={20}
                color={isDark ? colors.textPrimary : colors.accentText}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>
                {result.matched ? 'Eligible Match Found!' : 'Request Sent!'}
              </Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                {meta.name} • {result.matched ? 'Auto-matched & paired' : 'Waiting for acceptance'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeTouch}
              accessibilityLabel="Close"
            >
              <View style={[styles.closeCircle, { backgroundColor: colors.surfaceLight }]}>
                <Text style={[styles.closeText, { color: colors.textSecondary }]}>✕</Text>
              </View>
            </TouchableOpacity>
          </View>

          {/* Linear Row with 3 Details: User Name | Distance | Cart Amount */}
          <View
            style={[
              styles.linearRow,
              {
                backgroundColor: colors.surfaceLight,
                borderColor: colors.surfaceBorder,
              },
            ]}
          >
            <View style={styles.cell}>
              <Text style={[styles.cellLabel, { color: colors.textMuted }]}>USER NAME</Text>
              <Text style={[styles.cellValue, { color: colors.textPrimary }]} numberOfLines={1}>
                {partnerName}
              </Text>
            </View>

            <View style={[styles.divider, { backgroundColor: colors.surfaceBorder }]} />

            <View style={styles.cell}>
              <Text style={[styles.cellLabel, { color: colors.textMuted }]}>DISTANCE</Text>
              <Text style={[styles.cellValue, { color: colors.accentText }]} numberOfLines={1}>
                📍 {distance}m
              </Text>
            </View>

            <View style={[styles.divider, { backgroundColor: colors.surfaceBorder }]} />

            <View style={styles.cell}>
              <Text style={[styles.cellLabel, { color: colors.textMuted }]}>CART AMOUNT</Text>
              <Text style={[styles.cellValue, { color: colors.accentText }]} numberOfLines={1}>
                ₹{cartAmount}
              </Text>
            </View>
          </View>

          {/* Actions */}
          <View style={styles.actions}>
            {result.matched ? (
              <PrimaryButton
                label="Open Chat ➤"
                onPress={() => {
                  const pair = result.pairRequest!;
                  onClose();
                  onOpenChat(pair);
                }}
              />
            ) : (
              <PrimaryButton
                label="View Request ➤"
                onPress={() => {
                  onClose();
                  onViewActivity();
                }}
              />
            )}

            <TouchableOpacity onPress={onClose} style={styles.dismissBtn} activeOpacity={0.7}>
              <Text style={[styles.dismissText, { color: colors.textSecondary }]}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: SCRIM,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SP.lg,
  },
  dialog: {
    width: '100%',
    maxWidth: 420,
    borderRadius: R.lg,
    borderWidth: 1.5,
    padding: SP.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SP.md,
    marginBottom: SP.lg,
  },
  iconBadge: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    ...TYPE.caption,
    marginTop: 2,
  },
  closeTouch: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -SP.sm,
  },
  closeCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 13,
    fontWeight: '700',
  },
  linearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: R.card,
    borderWidth: 1,
    paddingVertical: SP.md,
    paddingHorizontal: SP.sm,
    marginBottom: SP.lg,
  },
  cell: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: SP.xs,
  },
  cellLabel: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  cellValue: {
    fontSize: 13,
    fontWeight: '800',
  },
  divider: {
    width: 1,
    height: 28,
  },
  actions: {
    gap: SP.sm,
  },
  dismissBtn: {
    minHeight: MIN_TOUCH - 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissText: {
    ...TYPE.body,
    fontWeight: '600',
  },
});
