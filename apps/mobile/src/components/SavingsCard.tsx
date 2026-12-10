import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { UserStats } from '@bulkup/shared';
import { useTheme } from '../context/ThemeContext';
import { SP, cardStyle } from '../theme/spacing';
import { api } from '../services/api';
import { formatINR } from './chat/utils';

/** "Your savings": estimated amounts from delivered pools, pools completed and your own rating. */
export const SavingsCard: React.FC<{ active: boolean }> = ({ active }) => {
  const { colors } = useTheme();
  const [stats, setStats] = useState<UserStats | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    setLoading(true);
    api.getMyStats().then((s) => {
      if (!alive) return;
      setStats(s);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [active]);

  return (
    <View style={[styles.card, cardStyle(colors)]}>
      <View style={styles.head}>
        <Ionicons name="wallet-outline" size={18} color={colors.accentText} />
        <Text style={[styles.title, { color: colors.textPrimary }]}>Your savings</Text>
        <Text style={[styles.est, { color: colors.textMuted }]}>estimated</Text>
      </View>

      {loading && !stats ? (
        <ActivityIndicator color={colors.primaryAccent} />
      ) : !stats || stats.pairsCompleted === 0 ? (
        <Text style={[styles.empty, { color: colors.textMuted }]}>Complete your first pool to see your savings.</Text>
      ) : (
        <>
          <View style={styles.row}>
            <View style={styles.cell}>
              <Text style={[styles.value, { color: colors.accentText }]}>{formatINR(stats.savedThisMonth)}</Text>
              <Text style={[styles.label, { color: colors.textMuted }]}>Saved this month</Text>
            </View>
            <View style={styles.cell}>
              <Text style={[styles.value, { color: colors.textPrimary }]}>{formatINR(stats.totalSaved)}</Text>
              <Text style={[styles.label, { color: colors.textMuted }]}>Total saved</Text>
            </View>
          </View>
          <View style={styles.row}>
            <View style={styles.cell}>
              <Text style={[styles.value, { color: colors.textPrimary }]}>{stats.pairsCompleted}</Text>
              <Text style={[styles.label, { color: colors.textMuted }]}>Pools completed</Text>
            </View>
            <View style={styles.cell}>
              <Text style={[styles.value, { color: colors.textPrimary }]}>
                {stats.ratingCount > 0 ? `${stats.ratingAvg.toFixed(1)} ★` : '-'}
              </Text>
              <Text style={[styles.label, { color: colors.textMuted }]}>
                {stats.ratingCount > 0 ? `Your rating (${stats.ratingCount})` : 'No ratings yet'}
              </Text>
            </View>
          </View>
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { padding: SP.md, gap: SP.sm, marginBottom: SP.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 15, fontWeight: '700', flex: 1 },
  est: { fontSize: 11 },
  empty: { fontSize: 13, paddingVertical: SP.xs },
  row: { flexDirection: 'row', gap: SP.md },
  cell: { flex: 1 },
  value: { fontSize: 20, fontWeight: '700' },
  label: { fontSize: 11, marginTop: 1 },
});
