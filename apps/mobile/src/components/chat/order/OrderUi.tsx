import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { MIN_TOUCH, R, SP } from '../../../theme/spacing';
import { formatINR } from '../utils';

/** Small shared pieces for the order cards and sheets. Colours come from the theme tokens only. */

export const OrderButton: React.FC<{
  label: string;
  onPress: () => void;
  variant?: 'solid' | 'outline' | 'danger';
  disabled?: boolean;
  loading?: boolean;
}> = ({ label, onPress, variant = 'solid', disabled, loading }) => {
  const { colors } = useTheme();
  const solid = variant === 'solid';
  const danger = variant === 'danger';
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.8}
      accessibilityRole="button"
      style={[
        styles.btn,
        solid ? { backgroundColor: colors.primaryAccent } : { borderWidth: 1.5, borderColor: danger ? colors.status.declined : colors.primaryAccent },
        (disabled || loading) && { opacity: 0.6 },
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={solid ? colors.buttonText : colors.accentText} />
      ) : (
        <Text style={[styles.btnText, { color: solid ? colors.buttonText : danger ? colors.status.declined : colors.accentText }]}>{label}</Text>
      )}
    </TouchableOpacity>
  );
};

export const StatePill: React.FC<{ label: string; tone?: 'accent' | 'muted' | 'warn' }> = ({ label, tone = 'muted' }) => {
  const { colors } = useTheme();
  const t =
    tone === 'accent'
      ? { bg: colors.sageSurface, fg: colors.accentText, border: colors.sageBorder }
      : tone === 'warn'
      ? { bg: 'transparent', fg: colors.status.declined, border: colors.status.declined }
      : { bg: 'transparent', fg: colors.textMuted, border: colors.surfaceBorder };
  return (
    <View style={[styles.pill, { backgroundColor: t.bg, borderColor: t.border }]}>
      <Text style={[styles.pillText, { color: t.fg }]}>{label}</Text>
    </View>
  );
};

export const MoneyRow: React.FC<{ label: string; value: number; bold?: boolean; muted?: boolean }> = ({ label, value, bold, muted }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.moneyRow}>
      <Text style={[styles.moneyLabel, { color: muted ? colors.textMuted : colors.textSecondary }, bold && { color: colors.textPrimary, fontWeight: '700' }]} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[styles.moneyValue, { color: muted ? colors.textMuted : colors.textPrimary }, bold && { fontWeight: '800' }]}>{formatINR(value)}</Text>
    </View>
  );
};

export const InlineError: React.FC<{ text: string | null }> = ({ text }) => {
  const { colors } = useTheme();
  return text ? <Text style={[styles.error, { color: colors.status.declined }]}>{text}</Text> : null;
};

const styles = StyleSheet.create({
  btn: { minHeight: MIN_TOUCH, borderRadius: R.lg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SP.md },
  btnText: { fontSize: 14, fontWeight: '700' },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  pillText: { fontSize: 11, fontWeight: '700' },
  moneyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SP.sm },
  moneyLabel: { fontSize: 13, flexShrink: 1 },
  moneyValue: { fontSize: 13, fontWeight: '600' },
  error: { fontSize: 13, marginBottom: SP.sm },
  reason: { minHeight: 64, borderWidth: 1, borderRadius: R.card, padding: SP.md, fontSize: 14, textAlignVertical: 'top' },
});

/** Inline "type a reason, then send" box used for rejecting a quote and reporting a problem. */
export const ReasonBox: React.FC<{
  placeholder: string;
  submitLabel: string;
  danger?: boolean;
  onInputFocus?: () => void;
  onSubmit: (reason: string) => Promise<string | null>;
  onCancel: () => void;
}> = ({ placeholder, submitLabel, danger, onInputFocus, onSubmit, onCancel }) => {
  const { colors } = useTheme();
  const [text, setText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const send = async () => {
    setBusy(true);
    const err = await onSubmit(text.trim());
    setBusy(false);
    if (err) setError(err);
    else onCancel();
  };
  return (
    <View style={{ gap: SP.sm }}>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        maxLength={200}
        multiline
        onFocus={onInputFocus}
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
