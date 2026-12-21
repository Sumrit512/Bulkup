import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NeighbourProfile, PLATFORMS, Platform as PlatformId } from '@bulkup/shared';
import { useTheme } from '../../context/ThemeContext';
import { R, SP, cardStyle } from '../../theme/spacing';
import { api } from '../../services/api';
import { SheetModal } from './SheetModal';
import { Stars } from './DoneSheet';
import { ProfileStatsBlock } from '../profile/ProfileStatsBlock';
import { ReviewsList } from '../profile/ReviewsList';

interface Props {
  visible: boolean;
  onClose: () => void;
  userId: string;
  name: string;
  platform: PlatformId;
}

const monthYear = (d: string | Date | null) =>
  d ? new Date(d).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : '';

/** Neighbour profile: platform avatar, rating, pools completed, verified badge and latest comments. */
export const ProfileSheet: React.FC<Props> = ({ visible, onClose, userId, name, platform }) => {
  const { colors } = useTheme();
  const brand = colors[platform];
  const [profile, setProfile] = useState<NeighbourProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    setLoading(true);
    setFailed(false);
    api.getNeighbourProfile(userId).then((p) => {
      if (!alive) return;
      setProfile(p);
      setFailed(!p);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [visible, userId]);

  const shownName = profile?.name || name;
  return (
    <SheetModal visible={visible} onClose={onClose}>
      <ScrollView style={styles.body} contentContainerStyle={{ alignItems: 'center', paddingBottom: SP.md }}>
        <View style={[styles.avatar, { backgroundColor: brand.primary }]}>
          <Text style={[styles.avatarText, { color: brand.textColor }]}>{(shownName || '?')[0].toUpperCase()}</Text>
        </View>
        <Text style={[styles.name, { color: colors.textPrimary }]}>{shownName}</Text>
        <Text style={[styles.sub, { color: colors.textMuted }]}>{PLATFORMS[platform].name} pool</Text>

        {loading && <ActivityIndicator color={colors.primaryAccent} style={{ marginTop: SP.lg }} />}
        {failed && !loading && <Text style={[styles.sub, { color: colors.textMuted, marginTop: SP.lg }]}>Could not load this profile.</Text>}

        {profile && (
          <>
            <View style={styles.ratingRow}>
              <Stars value={Math.round(profile.ratingAvg)} size={20} />
              <Text style={[styles.ratingText, { color: colors.textSecondary }]}>
                {profile.ratingCount > 0 ? `${profile.ratingAvg.toFixed(1)} (${profile.ratingCount})` : 'No ratings yet'}
              </Text>
            </View>

            <View style={[styles.badge, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}>
              <Ionicons name="shield-checkmark" size={16} color={colors.accentText} />
              <Text style={[styles.badgeText, { color: colors.accentText }]}>{profile.phoneVerified ? 'Phone verified' : 'Not verified'}</Text>
            </View>

            <View style={[styles.facts, cardStyle(colors)]}>
              <View style={styles.fact}>
                <Text style={[styles.factValue, { color: colors.textPrimary }]}>{profile.pairsCompleted}</Text>
                <Text style={[styles.factLabel, { color: colors.textMuted }]}>Pools completed</Text>
              </View>
              <View style={[styles.sep, { backgroundColor: colors.surfaceBorder }]} />
              <View style={styles.fact}>
                <Text style={[styles.factValue, { color: colors.textPrimary }]}>{monthYear(profile.memberSince) || '-'}</Text>
                <Text style={[styles.factLabel, { color: colors.textMuted }]}>Member since</Text>
              </View>
            </View>

            {profile.stats && <ProfileStatsBlock stats={profile.stats} />}
            <ReviewsList userId={userId} active={visible} />

            {!profile.stats && profile.recentRatings.length > 0 && (
              <View style={{ alignSelf: 'stretch', marginTop: SP.md }}>
                <Text style={[styles.section, { color: colors.accentText }]}>WHAT NEIGHBOURS SAY</Text>
                {profile.recentRatings.map((r, i) => (
                  <View key={i} style={[styles.comment, { borderColor: colors.surfaceBorder }]}>
                    <Stars value={r.stars} size={14} />
                    <Text style={[styles.commentText, { color: colors.textPrimary }]}>{r.comment}</Text>
                    <Text style={[styles.commentBy, { color: colors.textMuted }]}>{r.raterFirstName}</Text>
                  </View>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SheetModal>
  );
};

const styles = StyleSheet.create({
  body: { flexGrow: 0, flexShrink: 1 },
  avatar: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', marginTop: SP.xs },
  avatarText: { fontSize: 30, fontWeight: '700' },
  name: { fontSize: 20, fontWeight: '700', marginTop: SP.sm },
  sub: { fontSize: 13, marginTop: 2 },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: SP.sm, marginTop: SP.md },
  ratingText: { fontSize: 14, fontWeight: '600' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: R.pill, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6, marginTop: SP.md },
  badgeText: { fontSize: 12, fontWeight: '700' },
  facts: { flexDirection: 'row', alignSelf: 'stretch', marginTop: SP.md, paddingVertical: SP.md },
  fact: { flex: 1, alignItems: 'center', gap: 2 },
  factValue: { fontSize: 16, fontWeight: '700' },
  factLabel: { fontSize: 11 },
  sep: { width: StyleSheet.hairlineWidth },
  section: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, marginBottom: SP.sm },
  comment: { borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: SP.sm, gap: 2 },
  commentText: { fontSize: 14 },
  commentBy: { fontSize: 12 },
});
