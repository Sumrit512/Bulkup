import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { ReviewEntry } from '@bulkup/shared';
import { useTheme } from '../../context/ThemeContext';
import { MIN_TOUCH, R, SP } from '../../theme/spacing';
import { api } from '../../services/api';
import { Stars } from '../chat/DoneSheet';

const dateText = (d: string | Date) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** Reviews of a user, newest first, 5 at a time ("Show more"). `userId` 'me' = my own. */
export const ReviewsList: React.FC<{ userId: string | 'me'; active: boolean }> = ({ userId, active }) => {
  const { colors } = useTheme();
  const [items, setItems] = useState<ReviewEntry[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(
    async (from: string | null) => {
      setLoading(true);
      setFailed(false);
      const page = await api.getReviews(userId, from);
      if (!page) setFailed(true);
      else {
        setItems((prev) => (from ? [...prev, ...page.items] : page.items));
        setCursor(page.nextCursor);
        setTotal(page.total);
      }
      setLoaded(true);
      setLoading(false);
    },
    [userId]
  );

  useEffect(() => {
    if (!active) return;
    setItems([]);
    setCursor(null);
    setLoaded(false);
    void load(null);
  }, [active, load]);

  return (
    <View style={styles.wrap}>
      <Text style={[styles.section, { color: colors.accentText }]}>REVIEWS{total ? ` (${total})` : ''}</Text>
      {items.map((r) => (
        <View key={r.id || `${r.raterFirstName}-${r.createdAt}`} style={[styles.item, { borderColor: colors.surfaceBorder }]} accessible accessibilityLabel={`${r.stars} stars from ${r.raterFirstName}. ${r.comment}`}>
          <View style={styles.top}>
            <Stars value={r.stars} size={13} />
            <Text style={[styles.meta, { color: colors.textMuted }]}>
              {r.raterFirstName} · {dateText(r.createdAt)}
            </Text>
          </View>
          {r.tags.length > 0 && (
            <View style={styles.tags}>
              {r.tags.map((t) => (
                <View key={t} style={[styles.tag, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}>
                  <Text style={[styles.tagText, { color: colors.textPrimary }]}>{t}</Text>
                </View>
              ))}
            </View>
          )}
          {!!r.comment && <Text style={[styles.comment, { color: colors.textPrimary }]}>{r.comment}</Text>}
        </View>
      ))}
      {loading && <ActivityIndicator color={colors.primaryAccent} style={{ marginVertical: SP.md }} />}
      {loaded && !loading && failed && (
        <TouchableOpacity onPress={() => void load(cursor)} style={styles.more} accessibilityRole="button" accessibilityLabel="Reviews could not load. Retry">
          <Text style={[styles.moreText, { color: colors.textPrimary }]}>Could not load reviews. Retry</Text>
        </TouchableOpacity>
      )}
      {loaded && !loading && !failed && items.length === 0 && <Text style={[styles.empty, { color: colors.textMuted }]}>No reviews yet.</Text>}
      {!loading && !failed && cursor && (
        <TouchableOpacity onPress={() => void load(cursor)} style={[styles.more, { borderColor: colors.surfaceBorder }]} accessibilityRole="button" accessibilityLabel="Show more reviews">
          <Text style={[styles.moreText, { color: colors.textPrimary }]}>Show more</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch', marginTop: SP.lg },
  section: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, marginBottom: SP.sm },
  item: { borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: SP.md, gap: SP.xs },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SP.sm },
  meta: { fontSize: 12 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { borderRadius: R.pill, borderWidth: 1, paddingHorizontal: SP.sm, paddingVertical: 2 },
  tagText: { fontSize: 11, fontWeight: '600' },
  comment: { fontSize: 14 },
  empty: { fontSize: 13, paddingVertical: SP.md },
  more: { minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: R.lg, borderWidth: 1, marginTop: SP.sm },
  moreText: { fontSize: 14, fontWeight: '700' },
});
