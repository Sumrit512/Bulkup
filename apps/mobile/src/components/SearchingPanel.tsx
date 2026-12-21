import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Ping, SEARCHING_MESSAGES } from '@bulkup/shared';
import { useTheme } from '../context/ThemeContext';
import { api } from '../services/api';
import { MIN_TOUCH, R, SP } from '../theme/spacing';

const USE_NATIVE = false; // a plain JS-driven loop is plenty for one dot, and works on web too

const fmt = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

/** Seconds until `until`, ticking once a second (null when there is no deadline). */
function useSecondsLeft(until?: string | Date | null): number | null {
  const target = until ? new Date(until).getTime() : NaN;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!Number.isFinite(target)) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [target]);
  return Number.isFinite(target) ? Math.max(0, Math.round((target - now) / 1000)) : null;
}

/** "No match found": shown when the search window ended. Try again repeats the same request; Close dismisses it. */
export const NoMatchCard: React.FC<{ ping: Ping; onRetry: (ping: Ping) => Promise<boolean>; onClose: (ping: Ping) => Promise<void> }> = ({ ping, onRetry, onClose }) => {
  const { colors } = useTheme();
  const [busy, setBusy] = useState<'retry' | 'close' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const retry = async () => {
    setBusy('retry');
    setError(null);
    const ok = await onRetry(ping);
    setBusy(null);
    if (!ok) setError('Could not send the request again. Check your connection and try again.');
  };
  const close = async () => {
    setBusy('close');
    await onClose(ping);
    setBusy(null);
  };
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.status.pending }]} accessibilityRole="alert">
      <View style={styles.head}>
        <Ionicons name="search-outline" size={20} color={colors.status.pending} />
        <Text style={[styles.title, { color: colors.textPrimary }]}>No match found</Text>
      </View>
      <Text style={[styles.sub, { color: colors.textSecondary }]}>
        No neighbour near you was ordering on {ping.platform[0].toUpperCase() + ping.platform.slice(1)} just now. You can send the same request again.
      </Text>
      {!!error && <Text style={[styles.sub, { color: colors.status.declined }]}>{error}</Text>}
      <View style={styles.buttons}>
        <TouchableOpacity
          onPress={close}
          disabled={!!busy}
          style={[styles.btn, { borderColor: colors.surfaceBorder, borderWidth: 1.5 }, busy && { opacity: 0.6 }]}
          accessibilityRole="button"
          accessibilityLabel="Close"
        >
          {busy === 'close' ? <ActivityIndicator size="small" color={colors.textPrimary} /> : <Text style={[styles.btnText, { color: colors.textPrimary }]}>Close</Text>}
        </TouchableOpacity>
        <TouchableOpacity
          onPress={retry}
          disabled={!!busy}
          style={[styles.btn, { backgroundColor: colors.bubbleOwn }, busy && { opacity: 0.6 }]}
          accessibilityRole="button"
          accessibilityLabel="Try again"
        >
          {busy === 'retry' ? <ActivityIndicator size="small" color={colors.buttonText} /> : <Text style={[styles.btnText, { color: colors.buttonText }]}>Try again</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
};

/**
 * Shown under a request that is still waiting for a neighbour: a pulsing dot, the time left, and a message that changes every
 * 4 seconds. When the time runs out it turns into the "No match found" card without waiting for the server.
 */
export const SearchingPanel: React.FC<{
  ping: Ping;
  onRetry: (ping: Ping) => Promise<boolean>;
  onClose: (ping: Ping) => Promise<void>;
  onElapsed?: () => void;
}> = ({ ping, onRetry, onClose, onElapsed }) => {
  const { colors } = useTheme();
  const secs = useSecondsLeft(ping.searchExpiresAt);
  const [i, setI] = useState(0);
  const pulse = useRef(new Animated.Value(0.4)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const elapsedSent = useRef(false);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: USE_NATIVE }),
        Animated.timing(pulse, { toValue: 0.4, duration: 700, useNativeDriver: USE_NATIVE }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  useEffect(() => {
    const t = setInterval(() => {
      Animated.timing(fade, { toValue: 0, duration: 150, useNativeDriver: USE_NATIVE }).start(() => {
        setI((n) => (n + 1) % SEARCHING_MESSAGES.length);
        Animated.timing(fade, { toValue: 1, duration: 150, useNativeDriver: USE_NATIVE }).start();
      });
    }, 4000);
    return () => clearInterval(t);
  }, [fade]);

  useEffect(() => {
    if (secs === 0 && !elapsedSent.current) {
      elapsedSent.current = true;
      onElapsed?.();
    }
  }, [secs, onElapsed]);

  if (secs === 0) return <NoMatchCard ping={ping} onRetry={onRetry} onClose={onClose} />;

  return (
    <View style={[styles.card, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]} accessible accessibilityLiveRegion="polite" accessibilityLabel={`Searching for a neighbour. ${secs != null ? `${fmt(secs)} left.` : ''}`}>
      <View style={styles.head}>
        <Animated.View style={[styles.dot, { backgroundColor: colors.primaryAccent, opacity: pulse, transform: [{ scale: pulse.interpolate({ inputRange: [0.4, 1], outputRange: [0.8, 1.2] }) }] }]} />
        <Text style={[styles.title, { color: colors.textPrimary }]}>Searching for a neighbour</Text>
        {secs != null && <Text style={[styles.time, { color: colors.textSecondary }]}>{fmt(secs)}</Text>}
      </View>
      <Animated.Text style={[styles.sub, { color: colors.textSecondary, opacity: fade }]}>{SEARCHING_MESSAGES[i]}</Animated.Text>
    </View>
  );
};

/** The same request again: same platform, cart, note, place and mode. The old one is closed once the new one exists. */
export async function retryPing(ping: Ping, refresh: () => Promise<void>): Promise<boolean> {
  try {
    await api.createPing({
      platform: ping.platform,
      cartShortageAmount: ping.cartShortageAmount,
      currentCartAmount: ping.currentCartAmount,
      note: ping.note,
      latitude: ping.location.coordinates[1],
      longitude: ping.location.coordinates[0],
      addressName: ping.addressName,
      searchRadiusMeters: ping.searchRadiusMeters,
      matchMode: ping.matchMode,
      durationMinutes: 45,
    });
  } catch {
    return false;
  }
  await api.cancelPing(ping.id);
  await refresh();
  return true;
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: R.card, padding: SP.md, gap: SP.sm, marginTop: SP.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: SP.sm },
  dot: { width: 12, height: 12, borderRadius: 6 },
  title: { flex: 1, fontSize: 15, fontWeight: '700' },
  time: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  sub: { fontSize: 13, lineHeight: 18 },
  buttons: { flexDirection: 'row', gap: SP.sm },
  btn: { flex: 1, minHeight: MIN_TOUCH, borderRadius: R.lg, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 14, fontWeight: '700' },
});
