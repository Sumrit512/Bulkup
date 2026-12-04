import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ping, PLATFORMS } from '@bulkup/shared';
import { R, SP, TYPE } from '../theme/spacing';
import { PrimaryButton, Sheet, SheetInput, SheetLabel } from './Sheet';
import { useTheme } from '../context/ThemeContext';

interface PairRequestModalProps {
  visible: boolean;
  ping: Ping | null;
  onClose: () => void;
  onConfirm: (ping: Ping, message: string) => Promise<boolean>;
}

export const PairRequestModal: React.FC<PairRequestModalProps> = ({
  visible,
  ping,
  onClose,
  onConfirm,
}) => {
  const { colors } = useTheme();
  const [message, setMessage] = useState<string>(
    'Hey! Want to combine our orders and split delivery?'
  );
  const [isSending, setIsSending] = useState(false);

  if (!ping) return null;

  const meta = PLATFORMS[ping.platform] || PLATFORMS.blinkit;

  const handleSend = async () => {
    setIsSending(true);
    const ok = await onConfirm(ping, message);
    setIsSending(false);
    if (ok) {
      onClose();
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Combine Orders"
      subtitle={`Pair with ${ping.userName} on ${meta.name}`}
      footer={
        <PrimaryButton
          label={isSending ? 'Sending...' : 'Send Pair Request'}
          onPress={handleSend}
          disabled={isSending}
        />
      }
    >
      {/* Quick Info Badge */}
      <View
        style={[
          styles.infoBox,
          { backgroundColor: colors.surfaceLight, borderColor: colors.surfaceBorder },
        ]}
      >
        <Text style={[styles.infoText, { color: colors.accentText }]}>
          📍 Located ~{ping.distanceMeters || 50}m away from you
        </Text>
        {ping.cartShortageAmount && ping.cartShortageAmount > 0 ? (
          <Text style={[styles.shortageText, { color: colors.textSecondary }]}>
            They need ~₹{ping.cartShortageAmount} to reach free delivery
          </Text>
        ) : null}
      </View>

      <SheetLabel>Your message</SheetLabel>
      <SheetInput
        style={styles.input}
        value={message}
        onChangeText={setMessage}
        placeholder="Type a friendly message..."
        multiline
        numberOfLines={3}
      />
    </Sheet>
  );
};

const styles = StyleSheet.create({
  infoBox: {
    padding: SP.md,
    borderRadius: R.card,
    borderWidth: 1,
  },
  infoText: {
    ...TYPE.body,
    fontWeight: '600',
  },
  shortageText: {
    ...TYPE.caption,
    marginTop: SP.xs,
  },
  input: {
    minHeight: 84,
    textAlignVertical: 'top',
  },
});
