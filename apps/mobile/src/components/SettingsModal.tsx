import React from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform as RNPlatform,
} from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { usePings } from '../context/PingsContext';
import { useLocation } from '../context/LocationContext';
import { RADIUS, SPACING } from '../theme/colors';
import { SettingsIcon, LightningIcon } from './AppIcons';
import { API_BASE_URL } from '../services/api';

interface SettingsModalProps {
  visible: boolean;
  onClose: () => void;
  onOpenLocationPicker: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  visible,
  onClose,
  onOpenLocationPicker,
}) => {
  const { themeMode, setThemeMode, colors, isDark } = useTheme();
  const { seedDemo, refreshPings, pings } = usePings();
  const { addressName, refreshLocation } = useLocation();

  const handleSeed = async () => {
    await seedDemo();
    onClose();
  };

  const handleRefreshGps = async () => {
    await refreshLocation();
    await refreshPings();
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={RNPlatform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.surfaceBorder }]}>
          <View style={[styles.handleBar, { backgroundColor: colors.surfaceBorder }]} />

          {/* Header */}
          <View style={styles.header}>
            <View>
              <View style={styles.sheetTitleRow}>
                <SettingsIcon size={20} color={isDark ? '#FFFFFF' : colors.primaryAccent} />
                <Text style={[styles.sheetTitle, { color: colors.textPrimary }]}>
                  Settings & Controls
                </Text>
              </View>
              <Text style={[styles.sheetSubtitle, { color: colors.textSecondary }]}>
                Customize theme, seed test carts, and manage app
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceLight }]}
            >
              <Text style={[styles.closeText, { color: colors.textSecondary }]}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} style={styles.content}>
            {/* 1. Theme Mode: Sage & Stone */}
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
              THEME APPEARANCE (SAGE & STONE)
            </Text>
            <View style={styles.themeRow}>
              {/* Dark Theme Option */}
              <TouchableOpacity
                style={[
                  styles.themeCard,
                  { backgroundColor: colors.surfaceLight, borderColor: isDark ? colors.primaryAccent : 'transparent' },
                  isDark && { borderWidth: 2, backgroundColor: colors.sageSurface },
                ]}
                onPress={() => setThemeMode('dark')}
                activeOpacity={0.8}
              >
                <View style={styles.themeHeader}>
                  <Text style={styles.themeEmoji}>🌙</Text>
                  {isDark && (
                    <View style={[styles.activeCheck, { backgroundColor: colors.primaryAccent }]}>
                      <Text style={[styles.activeCheckText, { color: colors.buttonText }]}>✓</Text>
                    </View>
                  )}
                </View>
                <Text style={[styles.themeTitle, { color: colors.textPrimary }]}>Sage Dark</Text>
                <Text style={[styles.themeDesc, { color: colors.textSecondary }]}>
                  Volcanic basalt stone & glowing herbal sage
                </Text>
                <View style={styles.palettePreview}>
                  <View style={[styles.colorDot, { backgroundColor: '#181A18' }]} />
                  <View style={[styles.colorDot, { backgroundColor: '#222521' }]} />
                  <View style={[styles.colorDot, { backgroundColor: '#84A98C' }]} />
                </View>
              </TouchableOpacity>

              {/* Light Theme Option */}
              <TouchableOpacity
                style={[
                  styles.themeCard,
                  { backgroundColor: colors.surfaceLight, borderColor: !isDark ? colors.primaryAccent : 'transparent' },
                  !isDark && { borderWidth: 2, backgroundColor: colors.sageSurface },
                ]}
                onPress={() => setThemeMode('light')}
                activeOpacity={0.8}
              >
                <View style={styles.themeHeader}>
                  <Text style={styles.themeEmoji}>☀️</Text>
                  {!isDark && (
                    <View style={[styles.activeCheck, { backgroundColor: colors.primaryAccent }]}>
                      <Text style={[styles.activeCheckText, { color: colors.buttonText }]}>✓</Text>
                    </View>
                  )}
                </View>
                <Text style={[styles.themeTitle, { color: colors.textPrimary }]}>Sage Light</Text>
                <Text style={[styles.themeDesc, { color: colors.textSecondary }]}>
                  Warm limestone alabaster & deep forest sage
                </Text>
                <View style={styles.palettePreview}>
                  <View style={[styles.colorDot, { backgroundColor: '#F5F6F2' }]} />
                  <View style={[styles.colorDot, { backgroundColor: '#FFFFFF' }]} />
                  <View style={[styles.colorDot, { backgroundColor: '#4D7858' }]} />
                </View>
              </TouchableOpacity>
            </View>

            {/* 2. Instant Demo Controls */}
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
              TESTING & DEMO CONTROLS
            </Text>
            <TouchableOpacity
              style={[styles.actionCard, { backgroundColor: colors.surfaceLight, borderColor: colors.surfaceBorder }]}
              onPress={handleSeed}
              activeOpacity={0.7}
            >
              <View style={[styles.actionIconCircle, { backgroundColor: colors.sageSurface }]}>
                <LightningIcon size={18} color={isDark ? '#FFFFFF' : colors.primaryAccent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.actionTitle, { color: colors.textPrimary }]}>
                  Seed 6 Test Carts Nearby
                </Text>
                <Text style={[styles.actionDesc, { color: colors.textSecondary }]}>
                  Populate Blinkit, Zepto, and Zomato orders around your coordinates (45m - 750m)
                </Text>
              </View>
              <Text style={[styles.actionArrow, { color: colors.primaryAccent }]}>Run ➤</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionCard, { backgroundColor: colors.surfaceLight, borderColor: colors.surfaceBorder }]}
              onPress={handleRefreshGps}
              activeOpacity={0.7}
            >
              <View style={[styles.actionIconCircle, { backgroundColor: colors.sageSurface }]}>
                <Text style={styles.actionIcon}>🛰️</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.actionTitle, { color: colors.textPrimary }]}>
                  Re-fetch Live Device GPS
                </Text>
                <Text style={[styles.actionDesc, { color: colors.textSecondary }]}>
                  Currently: {addressName}
                </Text>
              </View>
              <Text style={[styles.actionArrow, { color: colors.primaryAccent }]}>Sync ➤</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionCard, { backgroundColor: colors.surfaceLight, borderColor: colors.surfaceBorder }]}
              onPress={() => {
                onClose();
                onOpenLocationPicker();
              }}
              activeOpacity={0.7}
            >
              <View style={[styles.actionIconCircle, { backgroundColor: colors.sageSurface }]}>
                <Text style={styles.actionIcon}>📍</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.actionTitle, { color: colors.textPrimary }]}>
                  Change Search Location
                </Text>
                <Text style={[styles.actionDesc, { color: colors.textSecondary }]}>
                  Search any neighborhood or choose popular city hubs
                </Text>
              </View>
              <Text style={[styles.actionArrow, { color: colors.primaryAccent }]}>Edit ➤</Text>
            </TouchableOpacity>

            {/* 3. App Info */}
            <View style={[styles.infoBox, { backgroundColor: colors.surfaceLight, borderColor: colors.surfaceBorder }]}>
              <Text style={[styles.infoTitle, { color: colors.primaryAccent }]}>
                🛒 CartPool • Hyperlocal Cart-Pooling
              </Text>
              <Text style={[styles.infoDesc, { color: colors.textSecondary }]}>
                Combined quick-commerce order pooling for Blinkit, Zepto, and Zomato.
                Active nearby carts: {pings.length}{'\n'}
                Backend: {API_BASE_URL}
              </Text>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.xl,
    maxHeight: '85%',
    borderWidth: 1,
  },
  handleBar: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginVertical: 10,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  sheetTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  sheetSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 14,
  },
  content: {
    marginBottom: SPACING.sm,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginTop: SPACING.md,
    marginBottom: SPACING.xs + 2,
  },
  themeRow: {
    flexDirection: 'row',
    gap: 10,
  },
  themeCard: {
    flex: 1,
    padding: 12,
    borderRadius: RADIUS.lg,
    borderWidth: 1.5,
  },
  themeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  themeEmoji: {
    fontSize: 22,
  },
  activeCheck: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeCheckText: {
    fontSize: 11,
    fontWeight: '900',
  },
  themeTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  themeDesc: {
    fontSize: 11,
    marginTop: 3,
    lineHeight: 15,
  },
  palettePreview: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 10,
  },
  colorDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  actionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    gap: 12,
    marginBottom: 8,
  },
  actionIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionIcon: {
    fontSize: 18,
  },
  actionTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  actionDesc: {
    fontSize: 11,
    marginTop: 2,
  },
  actionArrow: {
    fontSize: 11,
    fontWeight: '800',
  },
  infoBox: {
    padding: 12,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    marginTop: 8,
    marginBottom: 16,
  },
  infoTitle: {
    fontSize: 12,
    fontWeight: '800',
  },
  infoDesc: {
    fontSize: 11,
    marginTop: 4,
    lineHeight: 16,
  },
});
