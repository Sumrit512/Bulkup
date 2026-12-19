import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { R, SP } from '../../../theme/spacing';
import { ChatSheet } from '../ChatSheet';
import { AnimatedStars } from './AnimatedStars';
import { FormInput, KeyboardSheetBody } from './KeyboardSheetBody';
import { InlineError, OrderButton } from './OrderUi';

/** Popup 2: rate the app. The server decides whether it is shown (14-day gap, once per order). */
export const RateAppSheet: React.FC<{
  visible: boolean;
  orderKey?: string;
  onSubmit: (stars: number, comment: string) => Promise<string | null>;
  onLater: () => void;
}> = ({ visible, orderKey, onSubmit, onLater }) => {
  const { colors } = useTheme();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setStars(0);
    setComment('');
    setError(null);
  }, [orderKey]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const err = await onSubmit(stars, comment.trim());
    setBusy(false);
    if (err) setError(err);
  };

  return (
    <ChatSheet visible={visible} title="Enjoying BulkUp?" onClose={onLater} keyboardManaged>
      <KeyboardSheetBody
        fields={['comment']}
        gap={SP.md}
        footer={
          <View style={{ gap: SP.sm }}>
            <InlineError text={error} />
            <OrderButton label="Submit" onPress={submit} disabled={stars < 1} loading={busy} />
            <OrderButton label="Maybe later" variant="outline" onPress={onLater} disabled={busy} />
          </View>
        }
      >
        <Text style={[styles.sub, { color: colors.textMuted }]}>How would you rate the app after this order?</Text>
        <AnimatedStars value={stars} onChange={setStars} />
        <FormInput
          fieldId="comment"
          value={comment}
          onChangeText={setComment}
          placeholder="Tell us what to improve (optional)"
          placeholderTextColor={colors.textMuted}
          maxLength={300}
          multiline
          style={[styles.comment, { color: colors.textPrimary, borderColor: colors.surfaceBorder, backgroundColor: colors.background }]}
        />
      </KeyboardSheetBody>
    </ChatSheet>
  );
};

const styles = StyleSheet.create({
  sub: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
  comment: { minHeight: 64, borderWidth: 1, borderRadius: R.card, padding: SP.md, fontSize: 14, textAlignVertical: 'top' },
});
