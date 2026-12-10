import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { MIN_TOUCH } from '../../theme/spacing';

interface Props {
  unread: number;
  onPress: () => void;
}

export const ScrollToBottomButton: React.FC<Props> = ({ unread, onPress }) => {
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={[styles.btn, { backgroundColor: colors.surface, borderColor: colors.surfaceBorder }]}
      accessibilityRole="button"
      accessibilityLabel={unread > 0 ? `Scroll to latest, ${unread} new messages` : 'Scroll to latest'}
    >
      <Ionicons name="chevron-down" size={24} color={colors.textPrimary} />
      {unread > 0 && (
        <View style={[styles.badge, { backgroundColor: colors.primaryAccent }]}>
          <Text style={[styles.badgeText, { color: colors.buttonText }]}>{unread > 99 ? '99+' : unread}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  btn: {
    position: 'absolute',
    right: 14,
    bottom: 12,
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    borderRadius: MIN_TOUCH / 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -4,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, fontWeight: '700' },
});
