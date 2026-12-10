import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import type { UiStatus } from '../../hooks/useChat';

interface Props {
  status: UiStatus;
  /** 'bubble': drawn on an accent bubble. 'card': drawn on a neutral card surface. */
  variant?: 'bubble' | 'card';
  size?: number;
}

/** sending = faded clock, sent = one tick, delivered = two grey ticks, read = two blue ticks. */
export const MessageTicks: React.FC<Props> = ({ status, variant = 'bubble', size = 15 }) => {
  const { colors } = useTheme();
  const grey = variant === 'bubble' ? colors.buttonText : colors.textMuted;
  const faded = variant === 'bubble' ? 0.55 : 1;

  if (status === 'failed') return <Ionicons name="alert-circle" size={size} color={colors.status.declined} />;
  if (status === 'sending') return <Ionicons name="time-outline" size={size - 1} color={grey} style={{ opacity: variant === 'bubble' ? 0.55 : 0.7 }} />;
  if (status === 'sent') return <Ionicons name="checkmark" size={size} color={grey} style={{ opacity: faded }} />;
  if (status === 'delivered') return <Ionicons name="checkmark-done" size={size} color={grey} style={{ opacity: faded }} />;
  return (
    <Ionicons
      name="checkmark-done"
      size={size}
      color={variant === 'bubble' ? colors.tickRead : colors.tickReadCard}
    />
  );
};
