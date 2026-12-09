import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  SafeAreaView,
  StatusBar,
  Platform as RNPlatform,
  Alert,
} from 'react-native';
import { Ping, APP_CONFIG, PairRequest, PLATFORMS } from '@bulkup/shared';
import { RADIUS, SPACING } from '../theme/colors';
import { cardStyle, DOCK_BOTTOM, DOCK_CLEARANCE, DOCK_HEIGHT, MIN_TOUCH, R, SP } from '../theme/spacing';
import { useTheme } from '../context/ThemeContext';
import { usePings } from '../context/PingsContext';
import { useLocation } from '../context/LocationContext';
import { RadarScanner } from '../components/RadarScanner';
import { RadiusSlider } from '../components/RadiusSlider';
import { PlatformChips } from '../components/PlatformChips';
import { PingCard } from '../components/PingCard';
import { CreatePingModal } from '../components/CreatePingModal';
import { PairRequestModal } from '../components/PairRequestModal';
import { FreeMapView } from '../components/FreeMapView';
import { LocationPickerModal } from '../components/LocationPickerModal';
import { SettingsModal } from '../components/SettingsModal';
import { ProfileModal } from '../components/ProfileModal';
import { SettingsIcon, ChatIcon, LightningIcon } from '../components/AppIcons';
import { useAuth } from '../context/AuthContext';

export const HomeScreen: React.FC<{
  onNavigateToMyPings: () => void;
  onOpenChat?: (pairRequest: PairRequest) => void;
}> = ({ onNavigateToMyPings, onOpenChat }) => {
  const { colors, isDark } = useTheme();
  const { user, hasName } = useAuth();
  const { addressName, latitude, longitude, setManualLocation, refreshLocation } = useLocation();
  const {
    pings,
    radiusMeters,
    setRadiusMeters,
    selectedPlatform,
    setSelectedPlatform,
    matchMode,
    setMatchMode,
    refreshPings,
    isRefreshing,
    isLoading,
    createPing,
    requestPair,
    triggerAutoMatch,
    seedDemo,
    pairRequests,
  } = usePings();

  const [viewMode, setViewMode] = useState<'radar' | 'map'>('radar');
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [locationModalVisible, setLocationModalVisible] = useState(false);
  const [settingsModalVisible, setSettingsModalVisible] = useState(false);
  const [profileModalVisible, setProfileModalVisible] = useState(false);
  const [profileRequireMsg, setProfileRequireMsg] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<'create' | 'autoMatch' | { type: 'pair'; ping: Ping } | null>(null);
  const [selectedPingForPair, setSelectedPingForPair] = useState<Ping | null>(null);
  const [isAutoMatching, setIsAutoMatching] = useState(false);

  const runOrRequireName = (
    action: 'create' | 'autoMatch' | { type: 'pair'; ping: Ping },
    exec: () => void
  ) => {
    if (!hasName) {
      setPendingAction(action);
      setProfileRequireMsg(
        'Add your name first so neighbors know who is ordering. Photo and UPI details can be added later.'
      );
      setProfileModalVisible(true);
      return;
    }
    exec();
  };

  const handleRunAutoMatch = async () => {
    setIsAutoMatching(true);
    try {
      const result = await triggerAutoMatch();
      if (result.matched && result.pairRequest) {
        Alert.alert(
          '⚡ Instant Match Found!',
          result.message || 'You have been paired! Starting your chat now.',
          [
            {
              text: 'Open Chat',
              onPress: () => {
                if (onOpenChat && result.pairRequest) {
                  onOpenChat(result.pairRequest);
                }
              },
            },
            { text: 'Later', style: 'cancel' },
          ]
        );
      } else {
        Alert.alert(
          'No Match Found Yet',
          result.message || 'No carts found nearby. Try increasing the search radius or seeding demo pings!'
        );
      }
    } catch (err: any) {
      Alert.alert('Auto-Match Error', err.message || 'Failed to auto-match');
    } finally {
      setIsAutoMatching(false);
    }
  };

  // Group counts by platform
  const countsByPlatform: Record<string, number> = {};
  pings.forEach((p) => {
    countsByPlatform[p.platform] = (countsByPlatform[p.platform] || 0) + 1;
  });

  const pendingRequestsCount = pairRequests.filter((r) => r.status === 'pending').length;

  return (
    <SafeAreaView
      style={[
        styles.safeArea,
        { backgroundColor: colors.background },
      ]}
    >
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
      />

      {/* Top App Header */}
      <View style={[styles.topBar, { borderBottomColor: colors.surfaceBorder }]}>
        <View>
          <View style={styles.brandRow}>
            <Text style={[styles.appTitle, { color: colors.textPrimary }]}>
              {APP_CONFIG.appName}
            </Text>
            <View style={[styles.livePill, { backgroundColor: colors.sageSurface }]}>
              <View style={[styles.livePillDot, { backgroundColor: colors.status.active }]} />
              <Text style={[styles.livePillText, { color: colors.status.active }]}>LIVE</Text>
            </View>
          </View>
          <TouchableOpacity
            style={styles.locationSelector}
            hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
            onPress={() => setLocationModalVisible(true)}
            activeOpacity={0.7}
          >
            <Text style={[styles.locationSubtitle, { color: colors.textSecondary }]} numberOfLines={1}>
              📍 {addressName}
            </Text>
            <View
              style={[
                styles.changeLocBadge,
                { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder },
              ]}
            >
              <Text style={[styles.changeLocBadgeText, { color: colors.accentText }]}>
                Change ▾
              </Text>
            </View>
          </TouchableOpacity>
        </View>

        <View style={styles.topActions}>
          {/* Quick Seed Button for instant testing (dev builds only) */}
          {__DEV__ && (
          <TouchableOpacity
            style={[
              styles.seedBtn,
              { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder },
            ]}
            onPress={seedDemo}
            activeOpacity={0.7}
          >
            <LightningIcon size={13} color={isDark ? colors.textPrimary : colors.accentText} />
            <Text style={[styles.seedBtnText, { color: colors.accentText }]}>Seed Pings</Text>
          </TouchableOpacity>
          )}

          {/* Quick Settings Icon in top bar */}
          <TouchableOpacity
            style={[
              styles.iconBtn,
              { backgroundColor: colors.surface, borderColor: colors.surfaceBorder },
            ]}
            onPress={() => setSettingsModalVisible(true)}
            activeOpacity={0.7}
          >
            <SettingsIcon size={18} color={isDark ? colors.textPrimary : colors.accentText} />
          </TouchableOpacity>
        </View>
      </View>

      {!hasName && (
        <TouchableOpacity
          style={[
            styles.namePromptBanner,
            { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder },
          ]}
          onPress={() => {
            setPendingAction(null);
            setProfileRequireMsg(null);
            setProfileModalVisible(true);
          }}
          activeOpacity={0.8}
        >
          <Text style={[styles.namePromptText, { color: colors.accentText }]} numberOfLines={1}>
            👋 Add your name to start creating pings &amp; pair requests
          </Text>
          <Text style={[styles.namePromptCta, { color: colors.accentText }]}>Add Name ›</Text>
        </TouchableOpacity>
      )}

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={refreshPings}
            tintColor={colors.primaryAccent}
          />
        }
      >
        {/* Match Mode Selector Card */}
        <View style={styles.modeBar}>
          <View
            style={[
              styles.modeToggleGroup,
              { backgroundColor: colors.surface, borderColor: colors.surfaceBorder },
            ]}
          >
            <TouchableOpacity
              onPress={() => setMatchMode('manual')}
              style={[
                styles.modeTab,
                matchMode === 'manual' && [styles.modeTabActive, { backgroundColor: colors.surfaceLight }],
              ]}
            >
              <Text
                style={[
                  styles.modeTabText,
                  { color: matchMode === 'manual' ? colors.textPrimary : colors.textMuted },
                  matchMode === 'manual' && { fontWeight: '700' },
                ]}
              >
                Manual Search
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setMatchMode('auto')}
              style={[
                styles.modeTab,
                matchMode === 'auto' && [styles.modeTabActive, { backgroundColor: colors.surfaceLight }],
              ]}
            >
              <LightningIcon
                size={12}
                color={matchMode === 'auto' ? (isDark ? colors.textPrimary : colors.accentText) : colors.textMuted}
              />
              <Text
                style={[
                  styles.modeTabText,
                  { color: matchMode === 'auto' ? colors.textPrimary : colors.textMuted },
                  matchMode === 'auto' && { fontWeight: '700' },
                ]}
              >
                Auto-Match
              </Text>
            </TouchableOpacity>
          </View>

          {/* Toggle between Radar and Free Map */}
          <TouchableOpacity
            onPress={() => setViewMode(viewMode === 'radar' ? 'map' : 'radar')}
            style={[
              styles.viewToggleBtn,
              { backgroundColor: colors.surface, borderColor: colors.surfaceBorder },
            ]}
          >
            <Text style={[styles.viewToggleText, { color: colors.textSecondary }]}>
              {viewMode === 'radar' ? '🗺️ Map' : '📡 Radar'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Auto-Match Engine Active Banner / Action */}
        {matchMode === 'auto' && (
          <View
            style={[
              styles.autoMatchEngineCard,
              { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder },
            ]}
          >
            <View style={styles.autoMatchEngineHeader}>
              <View
                style={[
                  styles.autoMatchIconWrap,
                  { backgroundColor: colors.surface },
                ]}
              >
                <LightningIcon size={18} color={isDark ? colors.textPrimary : colors.accentText} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.autoMatchTitle, { color: colors.textPrimary }]}>
                  ⚡ Auto-Match Engine Active
                </Text>
                <Text style={[styles.autoMatchSubtitle, { color: colors.textSecondary }]}>
                  Automatically scans & pairs with the nearest cart on {selectedPlatform ? selectedPlatform.toUpperCase() : 'any app'} within {radiusMeters}m
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={[styles.autoMatchScanBtn, { backgroundColor: colors.primaryAccent }]}
              onPress={() => runOrRequireName('autoMatch', handleRunAutoMatch)}
              activeOpacity={0.85}
              disabled={isAutoMatching}
            >
              {isAutoMatching ? (
                <ActivityIndicator size="small" color={colors.buttonText} />
              ) : (
                <>
                  <LightningIcon size={14} color={colors.buttonText} />
                  <Text style={[styles.autoMatchScanBtnText, { color: colors.buttonText }]}>
                    Scan & Auto-Match Now
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        )}

        {/* Active Paired Order Banner (Quick 1-tap Chat Access) */}
        {pairRequests
          .filter((r) => r.status === 'accepted')
          .slice(0, 1)
          .map((pair) => {
            const isMe = pair.requesterId === user?.id;
            const partner = isMe ? pair.targetUserName || 'Neighbor' : pair.requesterName;
            const meta = PLATFORMS[pair.platform] || PLATFORMS.blinkit;

            return (
              <TouchableOpacity
                key={pair.id}
                style={[
                  styles.activeChatBanner,
                  { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder },
                ]}
                onPress={() => onOpenChat && onOpenChat(pair)}
                activeOpacity={0.8}
              >
                <View style={styles.chatBannerLeft}>
                  <View style={[styles.liveChatPulse, { backgroundColor: colors.status.active }]} />
                  <ChatIcon size={16} color={isDark ? colors.textPrimary : colors.accentText} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.chatBannerTitle, { color: colors.textPrimary }]}>
                      Paired with {partner}
                    </Text>
                    <Text style={[styles.chatBannerSub, { color: colors.textSecondary }]} numberOfLines={1}>
                      {meta.name} cart combined • Tap to chat
                    </Text>
                  </View>
                </View>
                <View style={[styles.chatBtnPill, { backgroundColor: colors.primaryAccent }]}>
                  <Text style={[styles.chatBtnPillText, { color: colors.buttonText }]}>
                    Chat ➤
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}

        {/* Search Radius Slider (10m - 1000m) */}
        <RadiusSlider
          radiusMeters={radiusMeters}
          onChangeRadius={setRadiusMeters}
        />

        {/* Platform Selector Chips (Blinkit, Zepto, Zomato) */}
        <View style={styles.platformSection}>
          <PlatformChips
            selectedPlatform={selectedPlatform}
            onSelectPlatform={setSelectedPlatform}
            pingsCountByPlatform={countsByPlatform}
          />
        </View>

        {/* Radar Scanner or Free OpenStreetMap */}
        {viewMode === 'radar' ? (
          <RadarScanner
            radiusMeters={radiusMeters}
            pings={pings}
            onSelectPing={(ping) =>
              runOrRequireName({ type: 'pair', ping }, () => setSelectedPingForPair(ping))
            }
          />
        ) : (
          <FreeMapView
            latitude={latitude}
            longitude={longitude}
            radiusMeters={radiusMeters}
            pings={pings}
            onSelectPing={(ping) =>
              runOrRequireName({ type: 'pair', ping }, () => setSelectedPingForPair(ping))
            }
          />
        )}

        {/* Active Pings Feed Header */}
        <View style={styles.feedHeader}>
          <Text style={[styles.feedTitle, { color: colors.textMuted }]}>
            ACTIVE CARTS ({pings.length})
          </Text>
          <Text style={[styles.feedSubtitle, { color: colors.textSecondary }]}>
            Within {radiusMeters}m
          </Text>
        </View>

        {/* Feed List */}
        {isLoading && pings.length === 0 ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="small" color={colors.accentText} />
            <Text style={[styles.loadingText, { color: colors.textMuted }]}>Scanning nearby carts...</Text>
          </View>
        ) : pings.length === 0 ? (
          <View style={[styles.emptyState, cardStyle(colors)]}>
            <Text style={styles.emptyEmoji}>📡</Text>
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
              No carts active within {radiusMeters}m
            </Text>
            <Text style={[styles.emptyDesc, { color: colors.textSecondary }]}>
              Increase your search radius up to 1 km, or be the first to broadcast a ping!
            </Text>
            <TouchableOpacity
              style={[
                styles.emptyActionBtn,
                { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder },
              ]}
              onPress={seedDemo}
              activeOpacity={0.7}
            >
              <Text style={[styles.emptyActionText, { color: colors.accentText }]}>
                Generate Demo Pings
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          pings.map((ping) => (
            <PingCard
              key={ping.id}
              ping={ping}
              onRequestPair={(p) =>
                runOrRequireName({ type: 'pair', ping: p }, () => setSelectedPingForPair(p))
              }
            />
          ))
        )}
      </ScrollView>

      {/* Unified Bottom Floating Dock: Settings Circle + Ping My Order + Chats Circle */}
      <View style={styles.bottomDockContainer}>
        {/* Left Circle: Settings & Themes */}
        <TouchableOpacity
          style={[
            styles.dockCircleBtn,
            {
              backgroundColor: colors.surface,
              borderColor: colors.sageBorder,
              shadowColor: colors.primaryAccent,
            },
          ]}
          onPress={() => setSettingsModalVisible(true)}
          activeOpacity={0.8}
        >
          <SettingsIcon size={22} color={isDark ? colors.textPrimary : colors.accentText} />
        </TouchableOpacity>

        {/* Center Pill: Ping My Order */}
        <TouchableOpacity
          style={[
            styles.fab,
            isDark
              ? {
                  backgroundColor: colors.primaryAccent,
                  shadowColor: colors.primaryAccent,
                  borderColor: colors.primaryAccent,
                }
              : {
                  backgroundColor: colors.surface,
                  borderColor: colors.primaryAccent,
                  borderWidth: 1.5,
                  shadowColor: colors.primaryAccent,
                },
          ]}
          onPress={() => runOrRequireName('create', () => setCreateModalVisible(true))}
          activeOpacity={0.85}
        >
          <LightningIcon
            size={18}
            color={isDark ? colors.buttonText : colors.accentText}
          />
          <Text
            style={[
              styles.fabText,
              { color: isDark ? colors.buttonText : colors.accentText },
            ]}
          >
            Ping My Order
          </Text>
        </TouchableOpacity>

        {/* Right Circle: User Chats */}
        <TouchableOpacity
          style={[
            styles.dockCircleBtn,
            {
              backgroundColor: colors.surface,
              borderColor: colors.sageBorder,
              shadowColor: colors.primaryAccent,
            },
          ]}
          onPress={onNavigateToMyPings}
          activeOpacity={0.8}
        >
          <ChatIcon size={20} color={isDark ? colors.textPrimary : colors.accentText} />
          {pairRequests.length > 0 && (
            <View style={[styles.dockBadge, { backgroundColor: colors.primaryAccent }]}>
              <Text style={[styles.dockBadgeText, { color: colors.buttonText }]}>
                {pairRequests.length}
              </Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {/* Modal: Broadcast Ping */}
      <CreatePingModal
        visible={createModalVisible}
        onClose={() => setCreateModalVisible(false)}
        onSubmit={createPing}
        initialRadius={radiusMeters}
      />

      {/* Modal: Request Pair */}
      <PairRequestModal
        visible={!!selectedPingForPair}
        ping={selectedPingForPair}
        onClose={() => setSelectedPingForPair(null)}
        onConfirm={async (ping, msg) => {
          return await requestPair(ping, msg);
        }}
      />

      {/* Modal: Change Location */}
      <LocationPickerModal
        visible={locationModalVisible}
        onClose={() => setLocationModalVisible(false)}
        currentAddress={addressName}
        onSelectLocation={(lat, lng, name) => {
          setManualLocation(lat, lng, name);
        }}
        onUseCurrentGps={refreshLocation}
      />

      {/* Modal: Settings & Theme Switcher */}
      <SettingsModal
        visible={settingsModalVisible}
        onClose={() => setSettingsModalVisible(false)}
        onOpenLocationPicker={() => setLocationModalVisible(true)}
        onOpenProfile={() => {
          setPendingAction(null);
          setProfileRequireMsg(null);
          setProfileModalVisible(true);
        }}
      />

      {/* Modal: Complete / Edit Profile */}
      <ProfileModal
        visible={profileModalVisible}
        onClose={() => {
          setProfileModalVisible(false);
          setProfileRequireMsg(null);
          setPendingAction(null);
        }}
        requireNameMessage={profileRequireMsg}
        onSaved={() => {
          const action = pendingAction;
          setProfileRequireMsg(null);
          setPendingAction(null);
          if (action === 'create') {
            setCreateModalVisible(true);
          } else if (action === 'autoMatch') {
            handleRunAutoMatch();
          } else if (action && typeof action === 'object' && action.type === 'pair') {
            setSelectedPingForPair(action.ping);
          }
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    paddingTop: RNPlatform.OS === 'android' ? (StatusBar.currentHeight || 28) + 12 : 12,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingTop: SP.xs,
    paddingBottom: SP.md,
    borderBottomWidth: 1,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SP.sm,
  },
  appTitle: {
    fontSize: 22,
    fontWeight: '700',
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SP.sm,
    paddingVertical: 2,
    borderRadius: 999,
    gap: SP.xs,
  },
  livePillDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  livePillText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.8,
  },
  locationSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SP.sm,
    marginTop: 2,
  },
  locationSubtitle: {
    fontSize: 12,
    maxWidth: 170,
  },
  changeLocBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  changeLocBadgeText: {
    fontSize: 9,
    fontWeight: '700',
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  seedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  seedBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  iconBtn: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    borderRadius: MIN_TOUCH / 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topIconText: {
    fontSize: 16,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: SPACING.md,
    paddingBottom: DOCK_CLEARANCE + 8,
  },
  modeBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  activeChatBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: R.card,
    padding: SP.lg,
    borderWidth: 1,
    marginBottom: SP.md,
  },
  chatBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 10,
  },
  liveChatPulse: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  chatBannerTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  chatBannerSub: {
    fontSize: 12,
    marginTop: 2,
  },
  chatBtnPill: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingHorizontal: SP.lg,
    borderRadius: R.pill,
  },
  chatBtnPillText: {
    fontSize: 14,
    fontWeight: '700',
  },
  modeToggleGroup: {
    flexDirection: 'row',
    borderRadius: RADIUS.full,
    padding: 0,
    borderWidth: 1,
  },
  modeTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: SP.md,
    minHeight: MIN_TOUCH,
    borderRadius: RADIUS.full,
  },
  modeTabActive: {},
  modeTabText: {
    fontSize: 11,
    fontWeight: '600',
  },
  viewToggleBtn: {
    paddingHorizontal: SP.md,
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  viewToggleText: {
    fontSize: 12,
    fontWeight: '600',
  },
  platformSection: {
    marginVertical: 4,
  },
  feedHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.md,
    marginBottom: SPACING.sm,
  },
  feedTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  feedSubtitle: {
    fontSize: 11,
  },
  loadingContainer: {
    alignItems: 'center',
    paddingVertical: 32,
    gap: 8,
  },
  loadingText: {
    fontSize: 12,
  },
  emptyState: {
    padding: SP.xl,
    alignItems: 'center',
    marginTop: SP.sm,
  },
  emptyEmoji: {
    fontSize: 36,
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyDesc: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  emptyActionBtn: {
    marginTop: SP.lg,
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingHorizontal: SP.lg,
    borderRadius: R.card,
    borderWidth: 1,
  },
  emptyActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  bottomDockContainer: {
    position: 'absolute',
    bottom: DOCK_BOTTOM,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: SPACING.md,
  },
  dockCircleBtn: {
    width: DOCK_HEIGHT,
    height: DOCK_HEIGHT,
    borderRadius: DOCK_HEIGHT / 2,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
    position: 'relative',
  },
  dockCircleIcon: {
    fontSize: 22,
  },
  dockBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  dockBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  fab: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 22,
    height: DOCK_HEIGHT,
    borderRadius: RADIUS.full,
    shadowOpacity: 0.5,
    shadowRadius: 12,
    elevation: 8,
    gap: 8,
  },
  fabIcon: {
    fontSize: 18,
    fontWeight: '900',
  },
  fabText: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  autoMatchEngineCard: {
    marginHorizontal: SPACING.md,
    marginTop: 8,
    marginBottom: 6,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1.5,
    gap: 12,
  },
  autoMatchEngineHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  autoMatchIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  autoMatchTitle: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  autoMatchSubtitle: {
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2,
  },
  autoMatchScanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
  },
  namePromptBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: SPACING.md,
    marginTop: SP.sm,
    paddingHorizontal: SP.md,
    paddingVertical: SP.sm,
    borderRadius: R.card,
    borderWidth: 1,
    gap: SP.sm,
  },
  namePromptText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  namePromptCta: {
    fontSize: 12,
    fontWeight: '800',
  },
  autoMatchScanBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
});
