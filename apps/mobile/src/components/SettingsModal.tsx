import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { usePings } from '../context/PingsContext';
import { useLocation } from '../context/LocationContext';
import { useAuth } from '../context/AuthContext';
import { DARK_COLORS, LIGHT_COLORS } from '../theme/colors';
import { MIN_TOUCH, R, SP, TYPE, cardStyle } from '../theme/spacing';
import { Sheet, SheetLabel } from './Sheet';
import { SettingsIcon, LightningIcon } from './AppIcons';
import { API_BASE_URL } from '../services/api';

interface SettingsModalProps {
  visible: boolean;
  onClose: () => void;
  onOpenLocationPicker: () => void;
  onOpenProfile: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  visible,
  onClose,
  onOpenLocationPicker,
  onOpenProfile,
}) => {
  const { themeMode, setThemeMode, colors, isDark } = useTheme();
  const { seedDemo, refreshPings, pings } = usePings();
  const { addressName, refreshLocation } = useLocation();
  const { user, hasName, signOut } = useAuth();

  const handleSeed = async () => {
    await seedDemo();
    onClose();
  };

  const handleRefreshGps = async () => {
    await refreshLocation();
    await refreshPings();
    onClose();
  };

  const renderThemeCard = (mode: 'dark' | 'light') => {
    const selected = themeMode === mode;
    const base = mode === 'dark' ? DARK_COLORS : LIGHT_COLORS;
    return (
      <TouchableOpacity
        style={[
          styles.themeCard,
          {
            backgroundColor: selected ? colors.sageSurface : colors.surfaceLight,
            borderColor: selected ? colors.primaryAccent : colors.surfaceBorder,
          },
        ]}
        onPress={() => setThemeMode(mode)}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityState={{ selected }}
      >
        <View style={styles.themeHeader}>
          <Text style={styles.themeEmoji}>{mode === 'dark' ? '🌙' : '☀️'}</Text>
          {selected && (
            <View style={[styles.activeCheck, { backgroundColor: colors.primaryAccent }]}>
              <Text style={[styles.activeCheckText, { color: colors.buttonText }]}>✓</Text>
            </View>
          )}
        </View>
        <Text style={[styles.themeTitle, { color: colors.textPrimary }]}>
          {mode === 'dark' ? 'Dark' : 'Light'}
        </Text>
        <View style={styles.palettePreview}>
          {[base.background, base.surface, base.primaryAccent].map((c, i) => (
            <View key={i} style={[styles.colorDot, { backgroundColor: c, borderColor: colors.surfaceBorder }]} />
          ))}
        </View>
      </TouchableOpacity>
    );
  };

  const renderAction = (
    icon: React.ReactNode,
    title: string,
    desc: string,
    cta: string,
    onPress: () => void
  ) => (
    <TouchableOpacity
      style={[styles.actionCard, { backgroundColor: colors.surfaceLight, borderColor: colors.surfaceBorder }]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View style={[styles.actionIconCircle, { backgroundColor: colors.sageSurface }]}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.actionTitle, { color: colors.textPrimary }]}>{title}</Text>
        <Text style={[styles.actionDesc, { color: colors.textSecondary }]}>{desc}</Text>
      </View>
      <Text style={[styles.actionArrow, { color: colors.accentText }]}>{cta}</Text>
    </TouchableOpacity>
  );

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Settings"
      subtitle="Account, theme, test carts and location"
      titleIcon={<SettingsIcon size={20} color={isDark ? colors.textPrimary : colors.accentText} />}
    >
      <SheetLabel first>Account &amp; profile</SheetLabel>
      <TouchableOpacity
        style={[styles.actionCard, { backgroundColor: colors.surfaceLight, borderColor: colors.surfaceBorder }]}
        onPress={() => {
          onClose();
          onOpenProfile();
        }}
        activeOpacity={0.75}
      >
        {user?.avatar ? (
          <Image source={{ uri: user.avatar }} style={styles.profileThumb} />
        ) : (
          <View style={[styles.actionIconCircle, { backgroundColor: colors.sageSurface }]}>
            <Text style={[styles.profileInitials, { color: colors.accentText }]}>
              {(user?.name?.trim()?.[0] || 'C').toUpperCase()}
            </Text>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={[styles.actionTitle, { color: colors.textPrimary }]}>
            {hasName ? user?.name : 'Add your name (required to ping)'}
          </Text>
          <Text style={[styles.actionDesc, { color: colors.textSecondary }]}>
            +{user?.phone || ''}
            {user?.upiId ? ` • UPI: ${user.upiId}` : ' • Photo & UPI optional'}
          </Text>
        </View>
        <Text style={[styles.actionArrow, { color: colors.accentText }]}>Edit ➤</Text>
      </TouchableOpacity>

      <SheetLabel>Appearance</SheetLabel>
      <View style={styles.themeRow}>
        {renderThemeCard('dark')}
        {renderThemeCard('light')}
      </View>

      <SheetLabel>Testing &amp; demo controls</SheetLabel>
      {renderAction(
        <LightningIcon size={18} color={isDark ? colors.textPrimary : colors.accentText} />,
        'Seed 6 test carts nearby',
        'Populate Blinkit, Zepto, and Zomato orders around your coordinates (45m - 750m)',
        'Run ➤',
        handleSeed
      )}
      {renderAction(
        <Text style={styles.actionIcon}>🛰️</Text>,
        'Re-fetch live device GPS',
        `Currently: ${addressName}`,
        'Sync ➤',
        handleRefreshGps
      )}
      {renderAction(
        <Text style={styles.actionIcon}>📍</Text>,
        'Change search location',
        'Search any neighborhood or choose popular city hubs',
        'Edit ➤',
        () => {
          onClose();
          onOpenLocationPicker();
        }
      )}

      {/* App Info */}
      <View style={[styles.infoBox, cardStyle(colors)]}>
        <Text style={[styles.infoTitle, { color: colors.accentText }]}>
          🛒 CartPool • Hyperlocal Cart-Pooling
        </Text>
        <Text style={[styles.infoDesc, { color: colors.textSecondary }]}>
          Combined quick-commerce order pooling for Blinkit, Zepto, and Zomato.
          Active nearby carts: {pings.length}
          {'\n'}Backend: {API_BASE_URL}
        </Text>
      </View>

      <TouchableOpacity
        style={[
          styles.signOutBtn,
          { borderColor: colors.surfaceBorder, backgroundColor: colors.surfaceLight },
        ]}
        onPress={async () => {
          onClose();
          await signOut();
        }}
        activeOpacity={0.75}
      >
        <Text style={[styles.signOutText, { color: colors.status.declined }]}>
          Sign Out (+{user?.phone || ''})
        </Text>
      </TouchableOpacity>
    </Sheet>
  );
};

const styles = StyleSheet.create({
  themeRow: {
    flexDirection: 'row',
    gap: SP.md,
  },
  themeCard: {
    flex: 1,
    minHeight: MIN_TOUCH,
    padding: SP.md,
    borderRadius: R.card,
    borderWidth: 1,
  },
  themeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SP.sm,
  },
  themeEmoji: { fontSize: 22 },
  activeCheck: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeCheckText: { fontSize: 11, fontWeight: '700' },
  themeTitle: { ...TYPE.body, fontWeight: '700' },
  palettePreview: {
    flexDirection: 'row',
    gap: SP.sm,
    marginTop: SP.md,
  },
  colorDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1,
  },
  actionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: MIN_TOUCH,
    padding: SP.md,
    borderRadius: R.card,
    borderWidth: 1,
    gap: SP.md,
    marginBottom: SP.sm,
  },
  actionIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionIcon: { fontSize: 18 },
  actionTitle: { ...TYPE.body, fontWeight: '600' },
  actionDesc: { ...TYPE.caption, marginTop: 2 },
  actionArrow: { ...TYPE.caption, fontWeight: '700' },
  infoBox: {
    padding: SP.lg,
    marginTop: SP.sm,
  },
  infoTitle: { ...TYPE.body, fontWeight: '700' },
  infoDesc: { ...TYPE.caption, marginTop: SP.xs, lineHeight: 18 },
  profileThumb: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  profileInitials: {
    fontSize: 16,
    fontWeight: '800',
  },
  signOutBtn: {
    minHeight: MIN_TOUCH,
    marginTop: SP.md,
    borderRadius: R.card,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signOutText: {
    ...TYPE.body,
    fontWeight: '700',
  },
});
