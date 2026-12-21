import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ReviewCardPayload } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { R, SP } from '../../../theme/spacing';
import { CardProps, CardShell } from './CardShell';
import { Stars } from '../DoneSheet';

/** "Bala rated you": only the rated person gets this card (the server never sends it to the reviewer). */
export const ReviewCard: React.FC<CardProps> = ({ message, mine }) => {
  const { colors } = useTheme();
  const p = (message.payload || {}) as Partial<ReviewCardPayload>;
  const stars = typeof p.stars === 'number' ? p.stars : 0;
  return (
    <CardShell message={message} mine={mine} label="NEW REVIEW">
      <Text style={[styles.title, { color: colors.textPrimary }]}>{p.raterName ? `${p.raterName} rated you` : message.text}</Text>
      <Stars value={stars} size={20} />
      {!!p.tags?.length && (
        <View style={styles.tags}>
          {p.tags.map((t) => (
            <View key={t} style={[styles.tag, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}>
              <Text style={[styles.tagText, { color: colors.textPrimary }]}>{t}</Text>
            </View>
          ))}
        </View>
      )}
      {!!p.comment && <Text style={[styles.comment, { color: colors.textPrimary }]}>{p.comment}</Text>}
    </CardShell>
  );
};

const styles = StyleSheet.create({
  title: { fontSize: 14, fontWeight: '700' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { borderRadius: R.pill, borderWidth: 1, paddingHorizontal: SP.sm, paddingVertical: 2 },
  tagText: { fontSize: 11, fontWeight: '600' },
  comment: { fontSize: 14 },
});
