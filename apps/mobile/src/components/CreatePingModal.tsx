import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Platform, PLATFORMS, MatchMode } from '@bulkup/shared';
import { MIN_TOUCH, R, SP, TYPE } from '../theme/spacing';
import { PrimaryButton, Sheet, SheetInput, SheetLabel } from './Sheet';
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
  const { colors } = useTheme();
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
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Broadcast Order Ping"
      subtitle="Notify nearby users ordering from the same app"
      footer={
        <PrimaryButton
          label={isSubmitting ? 'Broadcasting...' : `Ping ${currentMeta.name} Order`}
          onPress={handleSubmit}
          disabled={isSubmitting}
        />
      }
    >
      {/* Step 1: Platform Selection */}
      <SheetLabel first>1. Select app</SheetLabel>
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
                styles.optionCard,
                { backgroundColor: colors.surfaceLight, borderColor: colors.surfaceBorder },
                isSelected && { borderColor: colors.primaryAccent, backgroundColor: colors.sageSurface },
              ]}
            >
              <Text
                style={[
                  styles.optionTitle,
                  { color: colors.textPrimary },
                  isSelected && { color: colors.accentText, fontWeight: '700' },
                ]}
              >
                {meta.name}
              </Text>
              <Text style={[styles.optionDesc, { color: colors.textMuted }]}>
                Free ~₹{meta.defaultFreeThreshold}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Step 2: Cart Values */}
      <SheetLabel>2. Cart details (optional)</SheetLabel>
      <View style={styles.inputsRow}>
        <View style={styles.inputCol}>
          <Text style={[styles.inputHint, { color: colors.textSecondary }]}>Short of (₹)</Text>
          <SheetInput
            value={cartShortage}
            onChangeText={setCartShortage}
            placeholder="e.g. 80"
            keyboardType="numeric"
          />
        </View>
        <View style={styles.inputCol}>
          <Text style={[styles.inputHint, { color: colors.textSecondary }]}>Current cart (₹)</Text>
          <SheetInput
            value={currentCart}
            onChangeText={setCurrentCart}
            placeholder="e.g. 120"
            keyboardType="numeric"
          />
        </View>
      </View>

      {/* Step 3: Note / Landmark */}
      <SheetLabel>3. Quick note / landmark</SheetLabel>
      <SheetInput
        style={styles.noteInput}
        value={note}
        onChangeText={setNote}
        placeholder="e.g. In Tower B. Ordering dairy & snacks."
        multiline
        maxLength={120}
      />

      {/* Step 4: Match Mode Toggle */}
      <SheetLabel>4. Pair matching mode</SheetLabel>
      <View style={styles.platformsRow}>
        <TouchableOpacity
          onPress={() => setMatchMode('manual')}
          style={[
            styles.optionCard,
            { backgroundColor: colors.surfaceLight, borderColor: colors.surfaceBorder },
            matchMode === 'manual' && { borderColor: colors.primaryAccent, backgroundColor: colors.sageSurface },
          ]}
        >
          <Text
            style={[
              styles.optionTitle,
              { color: colors.textSecondary },
              matchMode === 'manual' && { color: colors.accentText, fontWeight: '700' },
            ]}
          >
            🤝 Manual
          </Text>
          <Text style={[styles.optionDesc, { color: colors.textMuted }]}>
            Browse & choose who to pair with
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setMatchMode('auto')}
          style={[
            styles.optionCard,
            { backgroundColor: colors.surfaceLight, borderColor: colors.surfaceBorder },
            matchMode === 'auto' && { borderColor: colors.primaryAccent, backgroundColor: colors.sageSurface },
          ]}
        >
          <View style={styles.autoTitleRow}>
            <LightningIcon
              size={14}
              color={matchMode === 'auto' ? colors.accentText : colors.textSecondary}
            />
            <Text
              style={[
                styles.optionTitle,
                { color: colors.textSecondary },
                matchMode === 'auto' && { color: colors.accentText, fontWeight: '700' },
              ]}
            >
              Auto
            </Text>
          </View>
          <Text style={[styles.optionDesc, { color: colors.textMuted }]}>
            Instant pairing when someone matches
          </Text>
        </TouchableOpacity>
      </View>
    </Sheet>
  );
};

const styles = StyleSheet.create({
  platformsRow: {
    flexDirection: 'row',
    gap: SP.sm,
  },
  optionCard: {
    flex: 1,
    minHeight: MIN_TOUCH,
    padding: SP.md,
    borderRadius: R.card,
    borderWidth: 1,
    justifyContent: 'center',
  },
  optionTitle: {
    ...TYPE.body,
    fontWeight: '600',
  },
  optionDesc: {
    ...TYPE.caption,
    marginTop: 2,
  },
  autoTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SP.xs,
  },
  inputsRow: {
    flexDirection: 'row',
    gap: SP.md,
  },
  inputCol: {
    flex: 1,
  },
  inputHint: {
    ...TYPE.caption,
    marginBottom: SP.xs,
  },
  noteInput: {
    minHeight: 64,
    textAlignVertical: 'top',
  },
});
