import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';

export interface AppIconProps {
  size?: number;
  color?: string;
  onAccent?: boolean;
}

/**
 * Settings Icon
 * Light mode: Just filled with sage green color (#4D7858)
 * Dark mode: Contrast color (#FFFFFF on stone surface, #181A18 on sage accent)
 */
export const SettingsIcon: React.FC<AppIconProps> = ({ size = 22, color, onAccent = false }) => {
  const { colors, isDark } = useTheme();
  const iconColor =
    color ||
    (onAccent
      ? isDark
        ? '#181A18'
        : '#FFFFFF'
      : isDark
      ? '#FFFFFF'
      : colors.primaryAccent);

  return <Ionicons name="settings" size={size} color={iconColor} />;
};

/**
 * Chat Icon
 * Light mode: Just filled with sage green color (#4D7858)
 * Dark mode: Contrast color (#FFFFFF on stone surface, #181A18 on sage accent)
 */
export const ChatIcon: React.FC<AppIconProps> = ({ size = 20, color, onAccent = false }) => {
  const { colors, isDark } = useTheme();
  const iconColor =
    color ||
    (onAccent
      ? isDark
        ? '#181A18'
        : '#FFFFFF'
      : isDark
      ? '#FFFFFF'
      : colors.primaryAccent);

  return <Ionicons name="chatbubble" size={size} color={iconColor} />;
};

/**
 * Lightning Icon
 * Light mode: Just filled with sage green color (#4D7858)
 * Dark mode: Contrast color (#FFFFFF on stone surface, #181A18 on sage accent)
 */
export const LightningIcon: React.FC<AppIconProps> = ({ size = 18, color, onAccent = false }) => {
  const { colors, isDark } = useTheme();
  const iconColor =
    color ||
    (onAccent
      ? isDark
        ? '#181A18'
        : '#FFFFFF'
      : isDark
      ? '#FFFFFF'
      : colors.primaryAccent);

  return <Ionicons name="flash" size={size} color={iconColor} />;
};
