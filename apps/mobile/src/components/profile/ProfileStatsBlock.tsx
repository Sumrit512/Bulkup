import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ProfileStatsView } from '@bulkup/shared';
import { useTheme } from '../../context/ThemeContext';
import { R, SP, cardStyle } from '../../theme/spacing';
import { Stars } from '../chat/DoneSheet';
import { formatINR } from '../chat/utils';

const monthYear = (d: string | Date | null) => (d ? new Date(d).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : '-');

const Cell: React.FC<{ value: string; label: string }> = ({ value, label }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.cell} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.value, { color: colors.textPrimary }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text>
    </View>
  );
};

/** Order history numbers, the rating summary and the earned badges. Pure display: the numbers come from the server. */
export const ProfileStatsBlock: React.FC<{ stats: ProfileStatsView; showSavings?: boolean }> = ({ stats, showSavings = true }) => {
  const { colors } = useTheme();
  const r = stats.rating;
  return (
    <View style={styles.wrap}>
      <View style={[styles.card, cardStyle(colors)]}>
        <View style={styles.row}>
          <Cell value={String(stats.completedOrders)} label="Orders done" />
          <Cell value={String(stats.completedAsHost)} label="As host" />
          <Cell value={String(stats.completedAsGuest)} label="As guest" />
        </View>
        <View style={[styles.hair, { backgroundColor: colors.surfaceBorder }]} />
        <View style={styles.row}>
          {showSavings && <Cell value={formatINR(stats.totalSaved)} label="Est. saved" />}
          <Cell value={monthYear(stats.memberSince)} label="Member since" />
          <Cell value={stats.phoneVerified ? 'Verified' : 'No'} label="Phone" />
        </View>
      </View>

      <View style={[styles.card, cardStyle(colors)]} accessible accessibilityLabel={r.isNew ? 'New member, not enough ratings yet' : `Rated ${r.avg} out of 5 from ${r.count} ratings`}>
        <View style={styles.ratingHead}>
          {r.isNew ? (
            <View style={[styles.newPill, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}>
              <Text style={[styles.newText, { color: colors.textPrimary }]}>New</Text>
            </View>
          ) : (
            <Text style={[styles.avg, { color: colors.textPrimary }]}>{(r.avg ?? 0).toFixed(1)}</Text>
          )}
          <View style={{ flex: 1 }}>
            <Stars value={Math.round(r.avg ?? 0)} size={16} />
            <Text style={[styles.label, { color: colors.textMuted }]}>
              {r.count === 0 ? 'No ratings yet' : `${r.count} rating${r.count === 1 ? '' : 's'}${r.isNew ? ' · average shows after 3' : ''}`}
            </Text>
          </View>
        </View>

        {r.count > 0 && (
          <View style={styles.dist}>
            {r.distribution.map((d) => (
              <View key={d.stars} style={styles.distRow} accessible accessibilityLabel={`${d.stars} stars: ${d.count}`}>
                <Text style={[styles.distStar, { color: colors.textSecondary }]}>{d.stars}</Text>
                <Ionicons name="star" size={11} color={colors.accentText} />
                <View style={[styles.track, { backgroundColor: colors.surfaceLight }]}>
                  <View style={[styles.fill, { width: `${d.pct}%`, backgroundColor: colors.accentText }]} />
                </View>
                <Text style={[styles.distCount, { color: colors.textMuted }]}>{d.count}</Text>
              </View>
            ))}
          </View>
        )}

        {r.topTags.length > 0 && (
          <View style={styles.tags}>
            {r.topTags.map((t) => (
              <View key={t.tag} style={[styles.tag, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}>
                <Text style={[styles.tagText, { color: colors.textPrimary }]}>
                  {t.tag} · {t.count}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>

      {stats.badges.length > 0 && (
        <View style={styles.badges}>
          {stats.badges.map((b) => (
            <View key={b.key} style={[styles.badge, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]} accessible accessibilityLabel={`Badge: ${b.label}`}>
              <Ionicons name={b.kind === 'top_rated' ? 'ribbon' : 'medal'} size={13} color={colors.accentText} />
              <Text style={[styles.badgeText, { color: colors.textPrimary }]}>{b.label}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch', gap: SP.md, marginTop: SP.md },
  card: { padding: SP.md, gap: SP.md },
  row: { flexDirection: 'row' },
  cell: { flex: 1, alignItems: 'center', gap: 2 },
  value: { fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  label: { fontSize: 11 },
  hair: { height: StyleSheet.hairlineWidth },
  ratingHead: { flexDirection: 'row', alignItems: 'center', gap: SP.md },
  avg: { fontSize: 32, fontWeight: '800', fontVariant: ['tabular-nums'] },
  newPill: { borderRadius: R.pill, borderWidth: 1, paddingHorizontal: SP.md, paddingVertical: SP.xs },
  newText: { fontSize: 16, fontWeight: '800' },
  dist: { gap: 6 },
  distRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  distStar: { width: 10, fontSize: 12, textAlign: 'right', fontVariant: ['tabular-nums'] },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  distCount: { width: 24, fontSize: 11, textAlign: 'right', fontVariant: ['tabular-nums'] },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: SP.sm },
  tag: { borderRadius: R.pill, borderWidth: 1, paddingHorizontal: SP.md, paddingVertical: SP.xs },
  tagText: { fontSize: 12, fontWeight: '600' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: SP.sm },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: R.pill, borderWidth: 1, paddingHorizontal: SP.md, paddingVertical: 5 },
  badgeText: { fontSize: 12, fontWeight: '700' },
});
