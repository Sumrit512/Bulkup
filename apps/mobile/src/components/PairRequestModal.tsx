import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Ping, PLATFORMS } from '@bulkup/shared';
import { useTheme } from '../context/ThemeContext';
import { R, SP, TYPE } from '../theme/spacing';
import { PrimaryButton, Sheet, SheetInput, SheetLabel } from './Sheet';

interface PairRequestModalProps {
  visible: boolean;
  ping: Ping | null;
  onClose: () => void;
  onConfirm: (ping: Ping, message: string) => Promise<boolean>;
  restrictionReason?: string | null;
}

const DEFAULT_MESSAGE = 'Hey! Want to combine our orders and split delivery?';

function formatDistanceLabel(distanceMeters?: number): string {
  const meters = distanceMeters !== undefined ? Math.max(1, Math.round(distanceMeters)) : 50;
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)}km away`;
  }
  return `${meters}m away`;
}

function formatLocationDetails(ping: Ping): {
  primary: string;
  secondary: string;
  badgeText?: string;
} {
  const distLabel = formatDistanceLabel(ping.distanceMeters);
  const rawAddress = (ping.addressName || '').trim();
  const normalized = rawAddress.toLowerCase();
  const hasSpecificAddress =
    rawAddress.length > 0 &&
    normalized !== 'nearby location' &&
    normalized !== 'current location' &&
    !normalized.includes('away from you');

  if (hasSpecificAddress) {
    return {
      primary: rawAddress,
      secondary: 'Within your search radius',
      badgeText: distLabel,
    };
  }

  return {
    primary: distLabel,
    secondary: 'Within your search radius',
  };
}

export const PairRequestModal: React.FC<PairRequestModalProps> = ({
  visible,
  ping,
  onClose,
  onConfirm,
  restrictionReason,
}) => {
  const { colors } = useTheme();
  const [message, setMessage] = useState<string>(DEFAULT_MESSAGE);
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    if (visible && ping) {
      setMessage(DEFAULT_MESSAGE);
      setIsSending(false);
    }
  }, [visible, ping?.id]);

  if (!ping) return null;

  const meta = PLATFORMS[ping.platform] || PLATFORMS.blinkit;
  const displayName = (ping.userName || 'Neighbor').trim() || 'Neighbor';
  const initial = displayName.charAt(0).toUpperCase();
  const locationDetails = formatLocationDetails(ping);
  const noteText = ping.note?.trim();

  const hasCartValue = Boolean(ping.currentCartAmount && ping.currentCartAmount > 0);
  const hasShortage = !hasCartValue && Boolean(ping.cartShortageAmount && ping.cartShortageAmount > 0);

  const handleSend = async () => {
    setIsSending(true);
    const finalMessage = message.trim() || DEFAULT_MESSAGE;
    const ok = await onConfirm(ping, finalMessage);
    setIsSending(false);
    if (ok) {
      onClose();
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={displayName}
      subtitle={`Combine ${meta.name} orders`}
      titleIcon={
        <View
          style={[
            styles.avatarBadge,
            { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder },
          ]}
        >
          <Text style={[styles.avatarInitial, { color: colors.accentText }]}>{initial}</Text>
        </View>
      }
      footer={
        <PrimaryButton
          label={isSending ? 'Sending...' : restrictionReason ? 'Same App Ping Active' : 'Send Combine Request'}
          onPress={handleSend}
          disabled={isSending || Boolean(restrictionReason)}
          loading={isSending}
        />
      }
    >
      {/* Order Summary Card: Cart Value & Location */}
      <View
        style={[
          styles.summaryCard,
          { backgroundColor: colors.surfaceLight, borderColor: colors.surfaceBorder },
        ]}
      >
        {/* 1. Cart Value */}
        <View style={styles.detailRow}>
          <View style={[styles.iconBox, { backgroundColor: colors.sageSurface }]}>
            <Ionicons name="cart-outline" size={18} color={colors.accentText} />
          </View>
          <View style={styles.detailContent}>
            <Text style={[TYPE.section, { color: colors.textMuted }]}>Cart value</Text>
            <Text style={[TYPE.caption, styles.detailSub, { color: colors.textSecondary }]}>
              {hasCartValue
                ? `Ordering on ${meta.name}`
                : hasShortage
                ? `Needs ₹${ping.cartShortageAmount} on ${meta.name}`
                : `${meta.name} order`}
            </Text>
          </View>
          <Text
            style={[
              styles.cartAmountValue,
              !hasCartValue && styles.cartAmountFallback,
              { color: hasCartValue || hasShortage ? colors.accentText : colors.textSecondary },
            ]}
            numberOfLines={1}
          >
            {hasCartValue
              ? `₹${ping.currentCartAmount}`
              : hasShortage
              ? `Need ₹${ping.cartShortageAmount}`
              : 'Not shared'}
          </Text>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.surfaceBorder }]} />

        {/* 2. Location */}
        <View style={styles.detailRow}>
          <View style={[styles.iconBox, { backgroundColor: colors.sageSurface }]}>
            <Ionicons name="location-outline" size={18} color={colors.accentText} />
          </View>
          <View style={styles.detailContent}>
            <Text style={[TYPE.section, { color: colors.textMuted }]}>Location</Text>
            <Text
              style={[styles.locationPrimary, { color: colors.textPrimary }]}
              numberOfLines={2}
            >
              {locationDetails.primary}
            </Text>
            <Text style={[TYPE.caption, { color: colors.textSecondary }]}>
              {locationDetails.secondary}
            </Text>
          </View>
          {locationDetails.badgeText ? (
            <View
              style={[
                styles.distancePill,
                { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder },
              ]}
            >
              <Text style={[styles.distancePillText, { color: colors.accentText }]}>
                {locationDetails.badgeText}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Optional Neighbor Note */}
        {noteText ? (
          <>
            <View style={[styles.divider, { backgroundColor: colors.surfaceBorder }]} />
            <View style={styles.detailRow}>
              <View style={[styles.iconBox, { backgroundColor: colors.sageSurface }]}>
                <Ionicons
                  name="chatbubble-ellipses-outline"
                  size={17}
                  color={colors.accentText}
                />
              </View>
              <View style={styles.detailContent}>
                <Text style={[TYPE.section, { color: colors.textMuted }]}>Note</Text>
                <Text style={[TYPE.body, styles.noteText, { color: colors.textPrimary }]}>
                  "{noteText}"
                </Text>
              </View>
            </View>
          </>
        ) : null}
      </View>

      {restrictionReason ? (
        <View
          style={[
            styles.restrictionBanner,
            { backgroundColor: colors.surfaceLight, borderColor: colors.status.declined },
          ]}
        >
          <Ionicons name="alert-circle-outline" size={18} color={colors.status.declined} />
          <Text style={[TYPE.caption, { color: colors.textPrimary, flex: 1 }]}>
            {restrictionReason}
          </Text>
        </View>
      ) : null}

      {/* 3. Your Message Section */}
      <SheetLabel>Your message</SheetLabel>
      <SheetInput
        style={styles.input}
        value={message}
        onChangeText={setMessage}
        placeholder="Say hello or mention what you're ordering..."
        multiline
        numberOfLines={3}
        maxLength={180}
      />
    </Sheet>
  );
};

const styles = StyleSheet.create({
  avatarBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontSize: 13,
    fontWeight: '700',
  },
  summaryCard: {
    borderRadius: R.card,
    borderWidth: 1,
    overflow: 'hidden',
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: SP.md,
    gap: SP.md,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: R.sm + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailContent: {
    flex: 1,
  },
  detailSub: {
    marginTop: 2,
  },
  cartAmountValue: {
    fontSize: 18,
    fontWeight: '700',
  },
  cartAmountFallback: {
    fontSize: 15,
  },
  locationPrimary: {
    fontSize: 15,
    fontWeight: '600',
    marginTop: 2,
  },
  distancePill: {
    paddingHorizontal: SP.sm + 2,
    paddingVertical: SP.xs + 1,
    borderRadius: R.pill,
    borderWidth: 1,
  },
  distancePillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  noteText: {
    marginTop: 2,
    fontStyle: 'italic',
  },
  divider: {
    height: 1,
    marginHorizontal: SP.md,
  },
  restrictionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SP.sm,
    marginTop: SP.md,
    padding: SP.md,
    borderRadius: R.card,
    borderWidth: 1,
  },
  input: {
    minHeight: 84,
    textAlignVertical: 'top',
  },
});
