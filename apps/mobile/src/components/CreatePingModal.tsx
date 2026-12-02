import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform as RNPlatform,
} from 'react-native';
import { Platform, PLATFORMS, MatchMode } from '@bulkup/shared';
import { RADIUS, SPACING } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { LightningIcon } from './AppIcons';

interface CreatePingModalProps {
  visible: boolean;
  onClose: () => void;
  onSubmit: (data: {
    platform: Platform;
    cartShortageAmount?: number;
    currentCartAmount?: number;
    note?: string;
    durationMinutes?: number;
    matchMode?: MatchMode;
  }) => Promise<boolean>;
  initialRadius: number;
}

export const CreatePingModal: React.FC<CreatePingModalProps> = ({
  visible,
  onClose,
  onSubmit,
}) => {
  const { colors, isDark } = useTheme();
  const [platform, setPlatform] = useState<Platform>('blinkit');
  const [cartShortage, setCartShortage] = useState<string>('80');
  const [currentCart, setCurrentCart] = useState<string>('120');
  const [note, setNote] = useState<string>('');
  const [matchMode, setMatchMode] = useState<MatchMode>('manual');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const platforms: Platform[] = ['blinkit', 'zepto', 'zomato'];

  const handleSubmit = async () => {
    setIsSubmitting(true);
    const shortageNum = parseFloat(cartShortage) || undefined;
    const currentNum = parseFloat(currentCart) || undefined;

    const ok = await onSubmit({
      platform,
      cartShortageAmount: shortageNum,
      currentCartAmount: currentNum,
      note: note.trim() || undefined,
      matchMode,
      durationMinutes: 45,
    });

    setIsSubmitting(false);
    if (ok) {
      onClose();
    }
  };

  const currentMeta = PLATFORMS[platform];

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={RNPlatform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderColor: colors.surfaceBorder,
            },
          ]}
        >
          {/* Handle bar */}
          <View style={[styles.handleBar, { backgroundColor: colors.surfaceBorder }]} />

          <View style={styles.header}>
            <View>
              <Text style={[styles.sheetTitle, { color: colors.textPrimary }]}>
                Broadcast Order Ping
              </Text>
              <Text style={[styles.sheetSubtitle, { color: colors.textSecondary }]}>
                Notify nearby users ordering from the same app
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceLight }]}
            >
              <Text style={[styles.closeText, { color: colors.textSecondary }]}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
            {/* Step 1: Platform Selection */}
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>1. SELECT APP</Text>
            <View style={styles.platformsRow}>
              {platforms.map((p) => {
                const meta = PLATFORMS[p];
                const isSelected = platform === p;
                return (
                  <TouchableOpacity
                    key={p}
                    onPress={() => setPlatform(p)}
                    activeOpacity={0.8}
                    style={[
                      styles.platformCard,
                      { backgroundColor: colors.surfaceLight },
                      isSelected && {
                        borderColor: colors.primaryAccent,
                        backgroundColor: colors.sageSurface,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.indicatorDot,
                        { backgroundColor: isSelected ? colors.primaryAccent : colors.surfaceBorder },
                      ]}
                    />
                    <Text
                      style={[
                        styles.platformCardTitle,
                        { color: colors.textPrimary },
                        isSelected && { color: colors.primaryAccent, fontWeight: '800' },
                      ]}
                    >
                      {meta.name}
                    </Text>
                    <Text style={[styles.platformCardTagline, { color: colors.textMuted }]}>
                      Free threshold ~₹{meta.defaultFreeThreshold}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Step 2: Cart Values */}
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
              2. CART DETAILS (OPTIONAL)
            </Text>
            <View style={styles.inputsRow}>
              <View style={styles.inputCol}>
                <Text style={[styles.inputHint, { color: colors.textSecondary }]}>Short of (₹)</Text>
                <TextInput
                  style={[
                    styles.textInput,
                    {
                      backgroundColor: colors.surfaceLight,
                      color: colors.textPrimary,
                      borderColor: colors.surfaceBorder,
                    },
                  ]}
                  value={cartShortage}
                  onChangeText={setCartShortage}
                  placeholder="e.g. 80"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="numeric"
                />
              </View>

              <View style={styles.inputCol}>
                <Text style={[styles.inputHint, { color: colors.textSecondary }]}>
                  Current Cart (₹)
                </Text>
                <TextInput
                  style={[
                    styles.textInput,
                    {
                      backgroundColor: colors.surfaceLight,
                      color: colors.textPrimary,
                      borderColor: colors.surfaceBorder,
                    },
                  ]}
                  value={currentCart}
                  onChangeText={setCurrentCart}
                  placeholder="e.g. 120"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="numeric"
                />
              </View>
            </View>

            {/* Step 3: Note / Landmark */}
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
              3. QUICK NOTE / LANDMARK
            </Text>
            <TextInput
              style={[
                styles.textInput,
                styles.noteInput,
                {
                  backgroundColor: colors.surfaceLight,
                  color: colors.textPrimary,
                  borderColor: colors.surfaceBorder,
                },
              ]}
              value={note}
              onChangeText={setNote}
              placeholder="e.g. In Tower B. Ordering dairy & snacks."
              placeholderTextColor={colors.textMuted}
              multiline
              maxLength={120}
            />

            {/* Step 4: Match Mode Toggle */}
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
              4. PAIR MATCHING MODE
            </Text>
            <View style={styles.modeToggleRow}>
              <TouchableOpacity
                onPress={() => setMatchMode('manual')}
                style={[
                  styles.modeButton,
                  { backgroundColor: colors.surfaceLight },
                  matchMode === 'manual' && {
                    borderColor: colors.primaryAccent,
                    backgroundColor: colors.sageSurface,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.modeButtonTitle,
                    { color: colors.textSecondary },
                    matchMode === 'manual' && {
                      color: colors.primaryAccent,
                    },
                  ]}
                >
                  🤝 Manual Matching
                </Text>
                <Text style={[styles.modeButtonDesc, { color: colors.textMuted }]}>
                  Browse & choose who to pair with
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setMatchMode('auto')}
                style={[
                  styles.modeButton,
                  { backgroundColor: colors.surfaceLight },
                  matchMode === 'auto' && {
                    borderColor: colors.primaryAccent,
                    backgroundColor: colors.sageSurface,
                  },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <LightningIcon
                    size={14}
                    color={
                      matchMode === 'auto'
                        ? isDark
                          ? '#FFFFFF'
                          : colors.primaryAccent
                        : colors.textSecondary
                    }
                  />
                  <Text
                    style={[
                      styles.modeButtonTitle,
                      { color: colors.textSecondary },
                      matchMode === 'auto' && {
                        color: colors.primaryAccent,
                      },
                    ]}
                  >
                    Auto Matching
                  </Text>
                </View>
                <Text style={[styles.modeButtonDesc, { color: colors.textMuted }]}>
                  Instant pairing when someone matches
                </Text>
              </TouchableOpacity>
            </View>
          </ScrollView>

          {/* Action CTA */}
          <View style={styles.footer}>
            <TouchableOpacity
              onPress={handleSubmit}
              disabled={isSubmitting}
              style={[
                styles.submitBtn,
                { backgroundColor: colors.primaryAccent },
              ]}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.submitBtnText,
                  { color: colors.buttonText },
                ]}
              >
                {isSubmitting ? 'Broadcasting...' : `Ping ${currentMeta.name} Order`}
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
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.xl,
    maxHeight: '88%',
    borderWidth: 1,
  },
  handleBar: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginVertical: 10,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  sheetSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 14,
  },
  content: {
    marginBottom: SPACING.sm,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginTop: SPACING.sm,
    marginBottom: SPACING.xs,
  },
  platformsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  platformCard: {
    flex: 1,
    padding: 10,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  indicatorDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginBottom: 6,
  },
  platformCardTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  platformCardTagline: {
    fontSize: 9,
    marginTop: 3,
  },
  inputsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  inputCol: {
    flex: 1,
  },
  inputHint: {
    fontSize: 11,
    marginBottom: 4,
  },
  textInput: {
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    fontSize: 14,
  },
  noteInput: {
    height: 60,
    textAlignVertical: 'top',
  },
  modeToggleRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  modeButton: {
    flex: 1,
    padding: 10,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  modeButtonTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  modeButtonDesc: {
    fontSize: 10,
    marginTop: 3,
  },
  footer: {
    paddingTop: SPACING.sm,
  },
  submitBtn: {
    paddingVertical: 14,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
});
