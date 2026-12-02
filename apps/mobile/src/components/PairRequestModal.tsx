import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform as RNPlatform,
} from 'react-native';
import { Ping, PLATFORMS } from '@bulkup/shared';
import { RADIUS, SPACING } from '../theme/colors';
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
  const { colors, isDark } = useTheme();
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
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={RNPlatform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <View
          style={[
            styles.dialog,
            {
              backgroundColor: colors.surface,
              borderColor: colors.surfaceBorder,
            },
          ]}
        >
          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={[styles.title, { color: colors.textPrimary }]}>Combine Orders</Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                Pair with {ping.userName} on {meta.name}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceLight }]}
            >
              <Text style={[styles.closeText, { color: colors.textSecondary }]}>✕</Text>
            </TouchableOpacity>
          </View>

          {/* Quick Info Badge */}
          <View
            style={[
              styles.infoBox,
              {
                backgroundColor: colors.surfaceLight,
                borderColor: colors.surfaceBorder,
              },
            ]}
          >
            <Text style={[styles.infoText, { color: colors.primaryAccent }]}>
              📍 Located ~{ping.distanceMeters || 50}m away from you
            </Text>
            {ping.cartShortageAmount && ping.cartShortageAmount > 0 ? (
              <Text style={[styles.shortageText, { color: colors.textSecondary }]}>
                They need ~₹{ping.cartShortageAmount} to reach free delivery
              </Text>
            ) : null}
          </View>

          {/* Note Input */}
          <Text style={[styles.inputLabel, { color: colors.textMuted }]}>YOUR MESSAGE</Text>
          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: colors.surfaceLight,
                color: colors.textPrimary,
                borderColor: colors.surfaceBorder,
              },
            ]}
            value={message}
            onChangeText={setMessage}
            placeholder="Type a friendly message..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
          />

          {/* Buttons */}
          <View style={styles.actions}>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.cancelBtn, { backgroundColor: colors.surfaceLight }]}
            >
              <Text style={[styles.cancelText, { color: colors.textSecondary }]}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleSend}
              disabled={isSending}
              style={[
                styles.sendBtn,
                { backgroundColor: colors.primaryAccent },
              ]}
              activeOpacity={0.8}
            >
              <Text style={[styles.sendText, { color: colors.buttonText }]}>
                {isSending ? 'Sending...' : 'Send Pair Request'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    padding: SPACING.md,
  },
  dialog: {
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 13,
  },
  infoBox: {
    padding: 10,
    borderRadius: RADIUS.md,
    marginVertical: 10,
    borderWidth: 1,
  },
  infoText: {
    fontSize: 12,
    fontWeight: '600',
  },
  shortageText: {
    fontSize: 11,
    marginTop: 4,
  },
  inputLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 6,
  },
  input: {
    borderRadius: RADIUS.md,
    padding: 10,
    borderWidth: 1,
    fontSize: 13,
    minHeight: 70,
    textAlignVertical: 'top',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: SPACING.md,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontWeight: '600',
  },
  sendBtn: {
    flex: 2,
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendText: {
    fontWeight: '800',
    fontSize: 13,
  },
});
