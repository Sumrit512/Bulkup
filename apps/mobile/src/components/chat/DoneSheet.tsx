import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RATING_LIMITS, UserSavings } from '@bulkup/shared';
import { useTheme } from '../../context/ThemeContext';
import { MIN_TOUCH, R, SP } from '../../theme/spacing';
import { PrimaryButton, SheetInput } from '../Sheet';
import { SheetModal } from './SheetModal';
import { formatINR } from './utils';

interface Props {
  visible: boolean;
  partnerName: string;
  savings: UserSavings | null;
  /** Resolves to an error message, or null on success. */
  onSubmit: (stars: number, comment: string) => Promise<string | null>;
  onSkip: () => void;
}

export const Stars: React.FC<{ value: number; onChange?: (n: number) => void; size?: number }> = ({ value, onChange, size = 32 }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.stars}>
      {[1, 2, 3, 4, 5].map((n) => (
        <TouchableOpacity
          key={n}
          disabled={!onChange}
          onPress={() => onChange?.(n)}
          style={onChange ? styles.starBtn : undefined}
          accessibilityRole="button"
          accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`}
        >
          <Ionicons name={n <= value ? 'star' : 'star-outline'} size={size} color={n <= value ? colors.primaryAccent : colors.textMuted} />
        </TouchableOpacity>
      ))}
    </View>
  );
};

/** "Order done" sheet: delivered, estimated saving, and a 1 to 5 star rating of the partner. */
export const DoneSheet: React.FC<Props> = ({ visible, partnerName, savings, onSubmit, onSkip }) => {
  const { colors } = useTheme();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setStars(0);
      setComment('');
      setError(null);
    }
  }, [visible]);

  const submit = async () => {
    setBusy(true);
    const err = await onSubmit(stars, comment.trim());
    setBusy(false);
    if (err) setError(err);
  };

  const footer = (
    <View>
      {error ? <Text style={[styles.error, { color: colors.status.declined }]}>{error}</Text> : null}
      <PrimaryButton label="Submit" onPress={submit} disabled={stars === 0} loading={busy} />
      <TouchableOpacity onPress={onSkip} style={styles.skip} accessibilityRole="button">
        <Text style={[styles.skipText, { color: colors.textSecondary }]}>Skip</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <SheetModal visible={visible} onClose={onSkip} footer={footer}>
      <ScrollView keyboardShouldPersistTaps="handled" style={styles.body} contentContainerStyle={{ alignItems: 'center', paddingBottom: SP.md }}>
        <View style={[styles.check, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}>
          <Ionicons name="checkmark" size={44} color={colors.accentText} />
        </View>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Delivered</Text>

        {savings && savings.total > 0 ? (
          <View style={styles.saving}>
            <Text style={[styles.savingLabel, { color: colors.textMuted }]}>Estimated saving</Text>
            <Text style={[styles.savingValue, { color: colors.accentText }]}>{formatINR(savings.total)}</Text>
            {savings.deliverySaved > 0 && (
              <Text style={[styles.line, { color: colors.textSecondary }]}>Delivery fee avoided {formatINR(savings.deliverySaved)}</Text>
            )}
            {savings.handlingSaved > 0 && (
              <Text style={[styles.line, { color: colors.textSecondary }]}>Handling fee shared {formatINR(savings.handlingSaved)}</Text>
            )}
          </View>
        ) : (
          <Text style={[styles.line, { color: colors.textMuted, marginTop: SP.sm }]}>Thanks for pooling with {partnerName}.</Text>
        )}

        <Text style={[styles.rateTitle, { color: colors.textPrimary }]}>Rate {partnerName}</Text>
        <Stars value={stars} onChange={setStars} />
        <View style={{ alignSelf: 'stretch', marginTop: SP.md }}>
          <SheetInput
            placeholder="Add a comment (optional)"
            value={comment}
            onChangeText={setComment}
            maxLength={RATING_LIMITS.maxComment}
            multiline
            style={{ minHeight: 64, textAlignVertical: 'top' }}
          />
          <Text style={[styles.count, { color: colors.textMuted }]}>
            {comment.length}/{RATING_LIMITS.maxComment}
          </Text>
        </View>
      </ScrollView>
    </SheetModal>
  );
};

const styles = StyleSheet.create({
  body: { flexGrow: 0, flexShrink: 1 },
  check: { width: 84, height: 84, borderRadius: 42, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginTop: SP.sm },
  title: { fontSize: 22, fontWeight: '700', marginTop: SP.md },
  saving: { alignItems: 'center', marginTop: SP.md, gap: 2 },
  savingLabel: { fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
  savingValue: { fontSize: 40, fontWeight: '800' },
  line: { fontSize: 13 },
  rateTitle: { fontSize: 16, fontWeight: '600', marginTop: SP.lg },
  stars: { flexDirection: 'row', gap: 2, marginTop: SP.xs },
  starBtn: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  count: { alignSelf: 'flex-end', fontSize: 11, marginTop: 2 },
  skip: { minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: R.lg },
  skipText: { fontSize: 14, fontWeight: '600' },
  error: { fontSize: 13, marginBottom: SP.sm },
});
