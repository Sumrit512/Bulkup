import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { R, SP } from '../../../theme/spacing';
import { MessageTicks } from '../MessageTicks';
import { formatTime } from '../utils';
import type { UiMessage } from '../../../hooks/useChat';

export interface CardProps {
  message: UiMessage;
  mine: boolean;
}

interface ShellProps extends CardProps {
  label: string;
  children: React.ReactNode;
}

/** Shared frame: surface (partner) or sageSurface (own), border, radius 16, label and time/ticks footer. */
export const CardShell: React.FC<ShellProps> = ({ message, mine, label, children }) => {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: mine ? colors.sageSurface : colors.surface,
          borderColor: mine ? colors.sageBorder : colors.surfaceBorder,
        },
      ]}
    >
      <Text style={[styles.label, { color: colors.accentText }]}>{label}</Text>
      {children}
      <CardFooter message={message} mine={mine} />
    </View>
  );
};

export const CardFooter: React.FC<CardProps> = ({ message, mine }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.footer}>
      <Text style={[styles.time, { color: colors.textMuted }]}>{formatTime(message.createdAt)}</Text>
      {mine && <MessageTicks status={message.status} variant="card" />}
    </View>
  );
};

export const styles = StyleSheet.create({
  card: {
    width: 280,
    maxWidth: '100%',
    borderRadius: R.lg,
    borderWidth: 1,
    padding: SP.md,
    gap: SP.sm,
  },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  time: { fontSize: 10 },
});
