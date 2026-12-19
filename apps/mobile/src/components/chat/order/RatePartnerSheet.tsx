import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ORDER_RATING_TAGS, PendingOrderPrompt } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { R, SP } from '../../../theme/spacing';
import { ChatSheet } from '../ChatSheet';
import { AnimatedStars } from './AnimatedStars';
import { FormInput, KeyboardSheetBody } from './KeyboardSheetBody';
import { InlineError, OrderButton } from './OrderUi';

/** Popup 1: rate the fellow customer. Saved through the existing rating service (same ratings the profile shows). */
export const RatePartnerSheet: React.FC<{
  visible: boolean;
  prompt: PendingOrderPrompt | null;
  onSubmit: (stars: number, comment: string, tags: string[]) => Promise<string | null>;
  onSkip: () => void;
}> = ({ visible, prompt, onSubmit, onSkip }) => {
  const { colors } = useTheme();
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = prompt?.orderId;
  const last = useRef<string | undefined>();

  useEffect(() => {
    if (key !== last.current) {
      last.current = key;
      setStars(0);
      setTags([]);
      setComment('');
      setError(null);
    }
  }, [key]);

  if (!prompt) return null;
  // The tags describe the person being rated: I am the guest, so I rate the host.
  const options = prompt.role === 'guest' ? ORDER_RATING_TAGS.host : ORDER_RATING_TAGS.guest;
  const toggle = (t: string) => setTags((x) => (x.includes(t) ? x.filter((y) => y !== t) : x.length >= 3 ? x : [...x, t]));
  const submit = async () => {
    setBusy(true);
    setError(null);
    const err = await onSubmit(stars, comment.trim(), tags);
    setBusy(false);
    if (err) setError(err);
  };

  return (
    <ChatSheet visible={visible} title={`How was ${prompt.partnerName}?`} onClose={onSkip} keyboardManaged>
      <KeyboardSheetBody
        fields={['comment']}
        gap={SP.md}
        footer={
          <View style={{ gap: SP.sm }}>
            <InlineError text={error} />
            <OrderButton label="Submit" onPress={submit} disabled={stars < 1} loading={busy} />
            <OrderButton label="Skip" variant="outline" onPress={onSkip} disabled={busy} />
          </View>
        }
      >
        <View style={styles.who}>
          <View style={[styles.avatar, { backgroundColor: colors.primaryAccent }]}>
            <Text style={[styles.avatarText, { color: colors.buttonText }]}>{(prompt.partnerName || '?')[0].toUpperCase()}</Text>
          </View>
          <Text style={[styles.sub, { color: colors.textMuted }]}>Your order together is complete. Your rating helps other neighbours.</Text>
        </View>
        <AnimatedStars value={stars} onChange={setStars} />
        <View style={styles.tags}>
          {options.map((t) => {
            const on = tags.includes(t);
            return (
              <TouchableOpacity
                key={t}
                onPress={() => toggle(t)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[styles.tag, { borderColor: on ? colors.primaryAccent : colors.surfaceBorder, backgroundColor: on ? colors.sageSurface : 'transparent' }]}
              >
                <Text style={[styles.tagText, { color: on ? colors.accentText : colors.textSecondary }]}>{t}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <FormInput
          fieldId="comment"
          value={comment}
          onChangeText={setComment}
          placeholder="Add a comment (optional)"
          placeholderTextColor={colors.textMuted}
          maxLength={200}
          multiline
          style={[styles.comment, { color: colors.textPrimary, borderColor: colors.surfaceBorder, backgroundColor: colors.background }]}
        />
      </KeyboardSheetBody>
    </ChatSheet>
  );
};

const styles = StyleSheet.create({
  who: { alignItems: 'center', gap: SP.sm },
  avatar: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 26, fontWeight: '700' },
  sub: { fontSize: 12, lineHeight: 17, textAlign: 'center' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: SP.sm },
  tag: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  tagText: { fontSize: 13, fontWeight: '600' },
  comment: { minHeight: 64, borderWidth: 1, borderRadius: R.card, padding: SP.md, fontSize: 14, textAlignVertical: 'top' },
});
