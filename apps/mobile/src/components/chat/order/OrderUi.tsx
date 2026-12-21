import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, StyleSheet, Text, TextStyle, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../context/ThemeContext';
import { MIN_TOUCH, R, SP } from '../../../theme/spacing';
import { USE_NATIVE_DRIVER } from '../motion';
import { MessageTicks } from '../MessageTicks';
import type { UiMessage } from '../../../hooks/useChat';
import { formatINR, formatTime } from '../utils';
import { FormInput } from './KeyboardSheetBody';

/**
 * Building blocks of the order flow (cards, sheets, bar). Rules:
 *  - colours come from the theme tokens only (primaryAccent, accentText, buttonText, sageSurface, sageBorder, surface, status, online);
 *  - spacing from SP (4, 8, 12, 16, 24), card radius R.card, every tap target at least MIN_TOUCH (44);
 *  - motion is core Animated only (fade / scale), nothing from reanimated or gesture-handler;
 *  - money is always `₹` + tabular numbers, so columns of amounts line up.
 */

export const TABULAR: TextStyle = { fontVariant: ['tabular-nums'] };

// ---------- motion ----------

/** Fades and scales its children in. Pass a changing `trigger` to replay it when the state of a card changes. */
export const FadeIn: React.FC<{ trigger?: string | number; children: React.ReactNode; style?: object }> = ({ trigger, children, style }) => {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 180, useNativeDriver: USE_NATIVE_DRIVER }).start();
  }, [trigger, v]);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }] }]}>{children}</Animated.View>
  );
};

/** Gentle pulse for "waiting" and "loading" placeholders. */
const usePulse = () => {
  const v = useRef(new Animated.Value(0.45)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 700, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(v, { toValue: 0.45, duration: 700, useNativeDriver: USE_NATIVE_DRIVER }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return v;
};

// ---------- actions with their own busy / error state ----------

/** Runs an order action and keeps its busy flag and error message next to the card that started it (no Alert popups). */
export function useAct() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const last = useRef<(() => Promise<string | null>) | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const run = useCallback(async (fn: () => Promise<string | null>) => {
    last.current = fn;
    setBusy(true);
    setError(null);
    const err = await fn();
    if (alive.current) {
      setBusy(false);
      setError(err);
    }
    return err;
  }, []);
  const retry = useCallback(() => (last.current ? run(last.current) : Promise.resolve(null)), [run]);
  return { busy, error, run, retry, clear: () => setError(null) };
}

/** Seconds left until `until` (a Date or ISO string), ticking once a second. null when there is no deadline. */
export function useCountdown(until: string | Date | null | undefined, active = true): number | null {
  const target = until ? new Date(until).getTime() : NaN;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active || !Number.isFinite(target)) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [target, active]);
  return Number.isFinite(target) ? Math.max(0, Math.round((target - now) / 1000)) : null;
}
export const formatCountdown = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

// ---------- buttons, chips, money ----------

export const OrderButton: React.FC<{
  label: string;
  onPress: () => void;
  variant?: 'solid' | 'outline' | 'danger' | 'ghost';
  disabled?: boolean;
  loading?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  hint?: string;
}> = ({ label, onPress, variant = 'solid', disabled, loading, icon, hint }) => {
  const { colors } = useTheme();
  const solid = variant === 'solid';
  const danger = variant === 'danger';
  const ghost = variant === 'ghost';
  // Solid buttons use bubbleOwn (= primaryAccent, except Zomato where it is darker so buttonText stays readable). Outline and ghost
  // labels are textPrimary: accentText is 4.4:1 on the light sage tint of the order bar, textPrimary is far above 4.5.
  const fg = solid ? colors.buttonText : danger ? colors.status.declined : colors.textPrimary;
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      style={[
        styles.btn,
        solid && { backgroundColor: colors.bubbleOwn },
        !solid && !ghost && { borderWidth: 1.5, borderColor: danger ? colors.status.declined : colors.primaryAccent },
        (disabled || loading) && { opacity: 0.6 },
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <View style={styles.btnInner}>
          {!!icon && <Ionicons name={icon} size={18} color={fg} />}
          <Text style={[styles.btnText, { color: fg }]}>{label}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
};

export const StatePill: React.FC<{ label: string; tone?: 'accent' | 'muted' | 'warn' | 'good' | 'amber' }> = ({ label, tone = 'muted' }) => {
  const { colors } = useTheme();
  const t =
    tone === 'accent'
      ? { bg: 'transparent', fg: colors.accentText, border: colors.sageBorder }
      : tone === 'good'
      ? { bg: 'transparent', fg: colors.online, border: colors.online }
      : tone === 'amber'
      ? { bg: 'transparent', fg: colors.textSecondary, border: colors.status.pending }
      : tone === 'warn'
      ? { bg: 'transparent', fg: colors.status.declined, border: colors.status.declined }
      : { bg: 'transparent', fg: colors.textMuted, border: colors.surfaceBorder };
  return (
    <View style={[styles.pill, { backgroundColor: t.bg, borderColor: t.border }]} accessible accessibilityLabel={label}>
      <Text style={[styles.pillText, { color: t.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
};

/** An amount: rupee sign, tabular numbers. */
export const Money: React.FC<{ value: number; style?: TextStyle | TextStyle[]; color?: string }> = ({ value, style, color }) => {
  const { colors } = useTheme();
  return <Text style={[TABULAR, { color: color ?? colors.textPrimary }, style]}>{formatINR(value)}</Text>;
};

export const MoneyRow: React.FC<{ label: string; value: number; bold?: boolean; muted?: boolean; sub?: string }> = ({ label, value, bold, muted, sub }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.moneyRow}>
      <View style={{ flexShrink: 1 }}>
        <Text
          style={[styles.moneyLabel, { color: muted ? colors.textMuted : colors.textSecondary }, bold && { color: colors.textPrimary, fontWeight: '700' }]}
          numberOfLines={2}
        >
          {label}
        </Text>
        {!!sub && <Text style={[styles.sub, { color: colors.textMuted }]}>{sub}</Text>}
      </View>
      <Money value={value} style={[styles.moneyValue, muted && { color: colors.textMuted }, bold && { fontWeight: '800' }] as TextStyle[]} color={muted ? colors.textMuted : colors.textPrimary} />
    </View>
  );
};

export const Rule: React.FC = () => {
  const { colors } = useTheme();
  return <View style={[styles.rule, { backgroundColor: colors.surfaceBorder }]} />;
};

// ---------- messages: error, waiting, loading, empty ----------

export const InlineError: React.FC<{ text: string | null; onRetry?: () => void }> = ({ text, onRetry }) => {
  const { colors } = useTheme();
  if (!text) return null;
  return (
    <View style={styles.errorRow} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Ionicons name="alert-circle-outline" size={16} color={colors.status.declined} />
      <Text style={[styles.error, { color: colors.status.declined }]}>{text}</Text>
      {!!onRetry && (
        <TouchableOpacity onPress={onRetry} style={styles.retry} accessibilityRole="button" accessibilityLabel="Try again">
          <Text style={[styles.retryText, { color: colors.accentText }]}>Try again</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

/** "Waiting for Rehat to ..." with a softly pulsing dot. */
export const WaitingRow: React.FC<{ text: string; trailing?: string }> = ({ text, trailing }) => {
  const { colors } = useTheme();
  const pulse = usePulse();
  return (
    <View style={styles.waiting} accessible accessibilityLabel={text} accessibilityLiveRegion="polite">
      <Animated.View style={[styles.dot, { backgroundColor: colors.accentText, opacity: pulse }]} />
      <Text style={[styles.waitingText, { color: colors.textSecondary }]}>{text}</Text>
      {!!trailing && <Text style={[styles.waitingText, TABULAR, { color: colors.textSecondary }]}>{trailing}</Text>}
    </View>
  );
};

/** Placeholder lines while the order is loading. */
export const CardSkeleton: React.FC<{ lines?: number }> = ({ lines = 2 }) => {
  const { colors } = useTheme();
  const pulse = usePulse();
  return (
    <View style={{ gap: SP.sm }} accessible accessibilityLabel="Loading order">
      {Array.from({ length: lines }).map((_, i) => (
        <Animated.View key={i} style={[styles.skel, { backgroundColor: colors.surfaceBorder, opacity: pulse, width: i === lines - 1 ? '60%' : '100%' }]} />
      ))}
    </View>
  );
};

export const EmptyNote: React.FC<{ icon?: keyof typeof Ionicons.glyphMap; text: string }> = ({ icon = 'information-circle-outline', text }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.emptyRow}>
      <Ionicons name={icon} size={18} color={colors.textMuted} />
      <Text style={[styles.sub, { color: colors.textMuted, flex: 1 }]}>{text}</Text>
    </View>
  );
};

// ---------- cards ----------

/**
 * Frame of every order card in the chat stream. Neutral surface whoever sent it (like a WhatsApp system card), a title row with
 * an icon and a status chip, and the time at the bottom. `compact` renders a one-line version for finished steps.
 */
export const OrderCard: React.FC<{
  message: UiMessage;
  mine: boolean;
  title: string;
  icon?: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
  chip?: React.ReactNode;
  accent?: 'good' | 'amber' | 'none';
  /** Replays the entrance animation when the card changes state. */
  stateKey?: string;
  children?: React.ReactNode;
}> = ({ message, mine, title, icon, iconColor, chip, accent = 'none', stateKey, children }) => {
  const { colors } = useTheme();
  const edge = accent === 'good' ? colors.online : accent === 'amber' ? colors.status.pending : colors.surfaceBorder;
  return (
    <FadeIn trigger={stateKey} style={[styles.card, { backgroundColor: colors.surface, borderColor: edge }]}>
      <View style={styles.cardHead}>
        {!!icon && <Ionicons name={icon} size={20} color={iconColor ?? colors.accentText} />}
        <Text style={[styles.cardTitle, { color: colors.textPrimary }]} numberOfLines={2} accessibilityRole="header">
          {title}
        </Text>
        {chip}
      </View>
      {children}
      <View style={styles.cardFoot}>
        <Text style={[styles.time, { color: colors.textMuted }]}>{formatTime(message.createdAt)}</Text>
        {mine && <MessageTicks status={message.status} variant="card" />}
      </View>
    </FadeIn>
  );
};

/** One-line card for a step that is finished: "Triman Kaur is hosting". */
export const CompactLine: React.FC<{
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
  iconColor?: string;
  action?: { label: string; onPress: () => void };
}> = ({ icon, text, iconColor, action }) => {
  const { colors } = useTheme();
  return (
    <FadeIn style={[styles.compact, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}>
      <Ionicons name={icon} size={18} color={iconColor ?? colors.accentText} />
      <Text style={[styles.compactText, { color: colors.textPrimary }]} numberOfLines={2}>
        {text}
      </Text>
      {!!action && (
        <TouchableOpacity onPress={action.onPress} style={styles.compactAction} accessibilityRole="button" accessibilityLabel={action.label}>
          <Text style={[styles.retryText, { color: colors.textPrimary }]}>{action.label}</Text>
        </TouchableOpacity>
      )}
    </FadeIn>
  );
};

/** Round initial, the same look as the chat header avatar. */
export const Avatar: React.FC<{ name: string; size?: number }> = ({ name, size = 40 }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.bubbleOwn }]} accessible={false}>
      <Text style={[styles.avatarText, { color: colors.buttonText, fontSize: size * 0.42 }]}>{(name || '?')[0].toUpperCase()}</Text>
    </View>
  );
};

/** Large selectable tile: avatar or icon, title, one line below, a check mark when selected. */
export const OptionTile: React.FC<{
  title: string;
  sub: string;
  selected: boolean;
  onPress?: () => void;
  disabled?: boolean;
  leading: React.ReactNode;
  /** 'good' draws the border and check in the guarantee green. */
  tone?: 'accent' | 'good';
  badge?: string;
}> = ({ title, sub, selected, onPress, disabled, leading, tone = 'accent', badge }) => {
  const { colors } = useTheme();
  const scale = useRef(new Animated.Value(selected ? 1 : 0.98)).current;
  useEffect(() => {
    Animated.spring(scale, { toValue: selected ? 1 : 0.98, friction: 7, tension: 120, useNativeDriver: USE_NATIVE_DRIVER }).start();
  }, [selected, scale]);
  const edge = tone === 'good' ? colors.online : colors.primaryAccent;
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <TouchableOpacity
        onPress={onPress}
        disabled={disabled || !onPress}
        activeOpacity={0.85}
        accessibilityRole="radio"
        accessibilityLabel={`${title}. ${sub}`}
        accessibilityState={{ selected, disabled: !!(disabled || !onPress) }}
        style={[
          styles.tile,
          { borderColor: selected ? edge : colors.surfaceBorder, backgroundColor: selected ? colors.sageSurface : colors.background },
          disabled && { opacity: 0.7 },
        ]}
      >
        {leading}
        <View style={{ flex: 1, gap: 2 }}>
          <View style={styles.tileTitleRow}>
            <Text style={[styles.tileTitle, { color: colors.textPrimary }]} numberOfLines={2}>
              {title}
            </Text>
            {!!badge && <StatePill label={badge} tone={tone === 'good' ? 'good' : 'accent'} />}
          </View>
          <Text style={[styles.sub, { color: colors.textSecondary }]}>{sub}</Text>
        </View>
        <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={selected ? edge : colors.textMuted} />
      </TouchableOpacity>
    </Animated.View>
  );
};

/** A row that opens and closes: "Why guarantee?", "How we calculated this". */
export const Expandable: React.FC<{ label: string; children: React.ReactNode; initiallyOpen?: boolean }> = ({ label, children, initiallyOpen }) => {
  const { colors } = useTheme();
  const [open, setOpen] = useState(!!initiallyOpen);
  return (
    <View>
      <TouchableOpacity
        onPress={() => setOpen((o) => !o)}
        style={styles.expHead}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
      >
        <Text style={[styles.expLabel, { color: colors.accentText }]}>{label}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.accentText} />
      </TouchableOpacity>
      {open && <FadeIn style={{ gap: SP.xs, paddingBottom: SP.sm }}>{children}</FadeIn>}
    </View>
  );
};

/** Inline "type a reason, then send" box used for declining a quote and reporting a problem. */
export const ReasonBox: React.FC<{
  placeholder: string;
  submitLabel: string;
  danger?: boolean;
  onSubmit: (reason: string) => Promise<string | null>;
  onCancel: () => void;
}> = ({ placeholder, submitLabel, danger, onSubmit, onCancel }) => {
  const { colors } = useTheme();
  const [text, setText] = useState('');
  const { busy, error, run } = useAct();
  const send = async () => {
    const err = await run(() => onSubmit(text.trim()));
    if (!err) onCancel();
  };
  return (
    <View style={{ gap: SP.sm }}>
      <FormInput
        value={text}
        onChangeText={setText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        maxLength={200}
        multiline
        accessibilityLabel={placeholder}
        style={[styles.reason, { color: colors.textPrimary, borderColor: colors.surfaceBorder, backgroundColor: colors.background }]}
      />
      <InlineError text={error} />
      <View style={{ flexDirection: 'row', gap: SP.sm }}>
        <View style={{ flex: 1 }}>
          <OrderButton label="Cancel" variant="outline" onPress={onCancel} />
        </View>
        <View style={{ flex: 1 }}>
          <OrderButton label={submitLabel} variant={danger ? 'danger' : 'solid'} onPress={send} disabled={!text.trim()} loading={busy} />
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  btn: { minHeight: MIN_TOUCH, borderRadius: R.lg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SP.md },
  btnInner: { flexDirection: 'row', alignItems: 'center', gap: SP.sm },
  btnText: { fontSize: 14, fontWeight: '700' },
  pill: { borderWidth: 1, borderRadius: R.pill, paddingHorizontal: SP.sm, paddingVertical: SP.xs - 1, maxWidth: 190 },
  pillText: { fontSize: 11, fontWeight: '700' },
  moneyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SP.sm },
  moneyLabel: { fontSize: 13, flexShrink: 1 },
  moneyValue: { fontSize: 13, fontWeight: '600' },
  sub: { fontSize: 12, lineHeight: 17 },
  rule: { height: StyleSheet.hairlineWidth, marginVertical: SP.xs },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: SP.xs, flexWrap: 'wrap' },
  error: { fontSize: 13, flexShrink: 1 },
  retry: { minHeight: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: SP.xs },
  retryText: { fontSize: 13, fontWeight: '700' },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: SP.sm, minHeight: 32 },
  waitingText: { fontSize: 13, flexShrink: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  skel: { height: 14, borderRadius: R.sm },
  emptyRow: { flexDirection: 'row', alignItems: 'center', gap: SP.sm },
  card: { width: 280, maxWidth: '100%', borderRadius: R.card, borderWidth: 1, padding: SP.md, gap: SP.sm },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: SP.sm },
  cardTitle: { flex: 1, fontSize: 15, fontWeight: '700' },
  cardFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: SP.xs },
  time: { fontSize: 10 },
  compact: { flexDirection: 'row', alignItems: 'center', gap: SP.sm, width: 280, maxWidth: '100%', borderRadius: R.card, borderWidth: 1, paddingHorizontal: SP.md, minHeight: MIN_TOUCH },
  compactText: { flex: 1, fontSize: 13, fontWeight: '600' },
  compactAction: { minHeight: MIN_TOUCH, justifyContent: 'center' },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontWeight: '700' },
  tile: { flexDirection: 'row', alignItems: 'center', gap: SP.md, borderWidth: 1.5, borderRadius: R.lg, padding: SP.md, minHeight: 64 },
  tileTitleRow: { flexDirection: 'row', alignItems: 'center', gap: SP.sm, flexWrap: 'wrap' },
  tileTitle: { fontSize: 15, fontWeight: '700', flexShrink: 1 },
  expHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: MIN_TOUCH },
  expLabel: { fontSize: 13, fontWeight: '700' },
  reason: { minHeight: 64, borderWidth: 1, borderRadius: R.card, padding: SP.md, fontSize: 14, textAlignVertical: 'top' },
});
