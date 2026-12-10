import React from 'react';
import { Platform, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Platform as PlatformId } from '@bulkup/shared';
import { useTheme } from '../../context/ThemeContext';
import { MIN_TOUCH, SP } from '../../theme/spacing';
import { formatLastSeen } from './utils';

// Same approach as HomeScreen/MyPingsScreen: iOS is handled by SafeAreaView, Android needs the status bar height.
const TOP_INSET = Platform.OS === 'android' ? StatusBar.currentHeight || 28 : 0;

interface Props {
  name: string;
  platform: PlatformId;
  online: boolean;
  typing: boolean;
  lastSeenAt?: string | Date | null;
  onBack: () => void;
  onMore: () => void;
  /** Tapping the avatar or name opens the neighbour profile. */
  onProfile?: () => void;
}

export const ChatHeader: React.FC<Props> = ({ name, platform, online, typing, lastSeenAt, onBack, onMore, onProfile }) => {
  const { colors } = useTheme();
  const brand = colors[platform];

  let status = formatLastSeen(lastSeenAt);
  let statusColor = colors.textMuted;
  if (typing) {
    status = 'typing...';
    statusColor = colors.accentText;
  } else if (online) {
    status = 'online';
    statusColor = colors.online;
  }

  return (
    <View style={[styles.header, { paddingTop: TOP_INSET + 8, borderBottomColor: colors.surfaceBorder, backgroundColor: colors.background }]}>
      <TouchableOpacity onPress={onBack} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel="Back">
        <Ionicons name="chevron-back" size={26} color={colors.textPrimary} />
      </TouchableOpacity>

      <TouchableOpacity activeOpacity={0.7} onPress={onProfile} disabled={!onProfile} style={styles.profileTap} accessibilityRole="button" accessibilityLabel={`View ${name}'s profile`}>
      <View style={styles.avatarWrap}>
        <View style={[styles.avatar, { backgroundColor: brand.primary }]}>
          <Text style={[styles.avatarText, { color: brand.textColor }]}>{(name || '?')[0].toUpperCase()}</Text>
        </View>
        {online && <View style={[styles.dot, { backgroundColor: colors.online, borderColor: colors.background }]} />}
      </View>

      <View style={styles.center}>
        <Text style={[styles.name, { color: colors.textPrimary }]} numberOfLines={1}>
          {name}
        </Text>
        {!!status && (
          <Text style={[styles.status, { color: statusColor }]} numberOfLines={1}>
            {status}
          </Text>
        )}
      </View>
      </TouchableOpacity>

      <TouchableOpacity onPress={onMore} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel="More options">
        <Ionicons name="ellipsis-vertical" size={22} color={colors.textPrimary} />
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SP.xs,
    minHeight: 56,
    paddingBottom: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconBtn: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  profileTap: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: MIN_TOUCH },
  avatarWrap: { marginRight: SP.md },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 16, fontWeight: '700' },
  dot: { position: 'absolute', right: -1, bottom: -1, width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
  center: { flex: 1 },
  name: { fontSize: 16, fontWeight: '600' },
  status: { fontSize: 12, marginTop: 1 },
});
