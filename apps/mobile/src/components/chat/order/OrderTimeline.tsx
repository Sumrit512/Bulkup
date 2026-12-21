import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Order } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { SP } from '../../../theme/spacing';
import { formatTime } from '../utils';
import { TABULAR } from './OrderUi';

export interface TimelineRow {
  key: string;
  label: string;
  at: string | Date | null | undefined;
}

/** Paid, Ordered, Received (host), Received (you), Released: each with the time it happened. Worded for whoever is looking. */
export function buildTimeline(order: Order, viewerId: string, partnerName: string): TimelineRow[] {
  const iAmHost = order.hostUserId === viewerId;
  return [
    { key: 'paid', label: 'Paid', at: order.payment?.paidAt },
    { key: 'ordered', label: 'Ordered', at: order.placedAt },
    { key: 'rcv-host', label: iAmHost ? 'Received (you)' : 'Received (host)', at: order.hostReceivedAt },
    { key: 'rcv-guest', label: iAmHost ? `Received (${partnerName})` : 'Received (you)', at: order.guestReceivedAt },
    { key: 'released', label: 'Released', at: order.payment?.releasedAt },
  ];
}

export const OrderTimeline: React.FC<{ rows: TimelineRow[] }> = ({ rows }) => {
  const { colors } = useTheme();
  const firstOpen = rows.findIndex((r) => !r.at);
  return (
    <View accessibilityRole="list" style={{ gap: SP.xs }}>
      {rows.map((r, i) => {
        const done = !!r.at;
        const current = i === firstOpen;
        return (
          <View key={r.key} style={styles.row} accessible accessibilityLabel={`${r.label}: ${done ? `done at ${formatTime(r.at!)}` : current ? 'next' : 'not yet'}`}>
            <View style={styles.rail}>
              <View
                style={[
                  styles.dot,
                  done
                    ? { backgroundColor: colors.bubbleOwn, borderColor: colors.bubbleOwn }
                    : { backgroundColor: 'transparent', borderColor: current ? colors.primaryAccent : colors.surfaceBorder },
                ]}
              >
                {done && <Ionicons name="checkmark" size={12} color={colors.buttonText} />}
              </View>
              {i < rows.length - 1 && <View style={[styles.line, { backgroundColor: done ? colors.primaryAccent : colors.surfaceBorder }]} />}
            </View>
            <Text style={[styles.label, { color: done ? colors.textPrimary : current ? colors.textSecondary : colors.textMuted }, done && { fontWeight: '700' }]}>{r.label}</Text>
            <Text style={[styles.time, TABULAR, { color: colors.textMuted }]}>{done ? formatTime(r.at!) : current ? 'Next' : ''}</Text>
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: SP.sm, minHeight: 28 },
  rail: { width: 18, alignItems: 'center' },
  dot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  line: { width: 2, height: 10, marginTop: 1 },
  label: { flex: 1, fontSize: 13, lineHeight: 18 },
  time: { fontSize: 12, lineHeight: 18 },
});
