import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  Platform as RNPlatform,
} from 'react-native';
import { PLATFORMS, PairRequest } from '@bulkup/shared';
import { RADIUS, SPACING } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { usePings } from '../context/PingsContext';
import { PingCard } from '../components/PingCard';
import { ChatIcon, LightningIcon } from '../components/AppIcons';
import { CURRENT_USER } from '../services/api';

interface MyPingsScreenProps {
  onBack: () => void;
  onOpenChat: (pairRequest: PairRequest) => void;
}

export const MyPingsScreen: React.FC<MyPingsScreenProps> = ({ onBack, onOpenChat }) => {
  const { colors, isDark } = useTheme();
  const { myPings, pairRequests, cancelPing, respondPair } = usePings();

  const activeMyPings = myPings.filter((p) => p.status === 'active');

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
      />

      {/* Header */}
      <View style={[styles.header, { borderBottomColor: colors.surfaceBorder }]}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn} activeOpacity={0.7}>
          <Text style={[styles.backText, { color: colors.primaryAccent }]}>← Back</Text>
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.textPrimary }]}>My Activity & Pairs</Text>
        <View style={{ width: 50 }} />
      </View>

      <ScrollView style={styles.content} contentContainerStyle={styles.contentInner}>
        {/* Section 1: Incoming & Outgoing Pair Requests */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>
            PAIR REQUESTS & CHATS ({pairRequests.length})
          </Text>
        </View>

        {pairRequests.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.surfaceBorder,
              },
            ]}
          >
            <Text style={[styles.emptyText, { color: colors.textPrimary }]}>
              No pair requests yet.
            </Text>
            <Text style={[styles.emptySubtext, { color: colors.textSecondary }]}>
              When someone nearby wants to combine cart with you, it will appear here!
            </Text>
          </View>
        ) : (
          pairRequests.map((req) => {
            const meta = PLATFORMS[req.platform] || PLATFORMS.blinkit;
            const isPending = req.status === 'pending';
            const isAccepted = req.status === 'accepted';
            const isMeRequester = req.requesterId === CURRENT_USER.id;
            const partnerName = isMeRequester
              ? req.targetUserName || 'Neighbor'
              : req.requesterName;

            return (
              <View
                key={req.id}
                style={[
                  styles.requestCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.surfaceBorder,
                  },
                ]}
              >
                <View style={styles.reqTop}>
                  <View style={styles.reqPlatformRow}>
                    <View
                      style={[
                        styles.platformDot,
                        { backgroundColor: colors.primaryAccent },
                      ]}
                    />
                    <Text style={[styles.platformName, { color: colors.primaryAccent }]}>
                      {meta.name}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusPill,
                      isAccepted
                        ? { backgroundColor: 'rgba(16, 185, 129, 0.15)' }
                        : isPending
                        ? { backgroundColor: 'rgba(245, 158, 11, 0.15)' }
                        : { backgroundColor: 'rgba(239, 68, 68, 0.15)' },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusPillText,
                        isAccepted
                          ? { color: colors.status.active }
                          : isPending
                          ? { color: colors.status.pending }
                          : { color: colors.status.declined },
                      ]}
                    >
                      {req.status.toUpperCase()}
                    </Text>
                  </View>
                </View>

                <View style={styles.partnerInfoRow}>
                  <Text style={[styles.requesterName, { color: colors.textPrimary }]}>
                    {partnerName}
                  </Text>
                  <Text style={[styles.directionTag, { color: colors.textMuted }]}>
                    {isMeRequester ? 'Sent by you' : 'Received'}
                  </Text>
                </View>

                {req.message ? (
                  <View
                    style={[
                      styles.messageBox,
                      {
                        backgroundColor: isDark
                          ? 'rgba(0,0,0,0.25)'
                          : colors.surfaceLight,
                      },
                    ]}
                  >
                    <Text style={[styles.messageText, { color: colors.textSecondary }]}>
                      "{req.message}"
                    </Text>
                  </View>
                ) : null}

                {/* Actions if pending received */}
                {isPending && !isMeRequester && (
                  <View style={styles.reqActions}>
                    <TouchableOpacity
                      style={[styles.declineBtn, { backgroundColor: colors.surfaceLight }]}
                      onPress={() => respondPair(req.id, 'declined')}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.declineText, { color: colors.textSecondary }]}>
                        Decline
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.acceptBtn, { backgroundColor: colors.primaryAccent }]}
                      onPress={async () => {
                        await respondPair(req.id, 'accepted');
                        onOpenChat(req);
                      }}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.acceptText, { color: colors.buttonText }]}>
                        Accept & Open Chat
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {/* If pending sent by me to demo neighbor: instant test accept */}
                {isPending && isMeRequester && (
                  <View style={styles.reqActions}>
                    <TouchableOpacity
                      style={[
                        styles.demoAcceptBtn,
                        {
                          backgroundColor: colors.sageSurface,
                          borderColor: colors.sageBorder,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                        },
                      ]}
                      onPress={async () => {
                        await respondPair(req.id, 'accepted');
                        onOpenChat({ ...req, status: 'accepted' });
                      }}
                      activeOpacity={0.8}
                    >
                      <LightningIcon size={14} color={isDark ? '#FFFFFF' : colors.primaryAccent} />
                      <Text style={[styles.demoAcceptText, { color: colors.primaryAccent }]}>
                        Accept & Start Chat
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {/* If accepted, prominent Chat button */}
                {isAccepted && (
                  <View style={styles.chatSection}>
                    <TouchableOpacity
                      style={[
                        styles.openChatBtn,
                        {
                          backgroundColor: colors.primaryAccent,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                        },
                      ]}
                      onPress={() => onOpenChat(req)}
                      activeOpacity={0.8}
                    >
                      <ChatIcon size={15} color={colors.buttonText} />
                      <Text
                        style={[
                          styles.openChatBtnText,
                          { color: colors.buttonText },
                        ]}
                      >
                        Chat with {partnerName}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            );
          })
        )}

        {/* Section 2: My Active Pings */}
        <View style={[styles.sectionHeader, { marginTop: SPACING.lg }]}>
          <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>
            MY ACTIVE PINGS ({activeMyPings.length})
          </Text>
        </View>

        {activeMyPings.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.surfaceBorder,
              },
            ]}
          >
            <Text style={[styles.emptyText, { color: colors.textPrimary }]}>
              You haven't broadcasted any active ping.
            </Text>
            <Text style={[styles.emptySubtext, { color: colors.textSecondary }]}>
              Tap "Ping My Order" on the home radar to alert neighbors you're ordering!
            </Text>
          </View>
        ) : (
          activeMyPings.map((ping) => (
            <PingCard
              key={ping.id}
              ping={ping}
              isOwnPing
              onCancel={cancelPing}
              onRequestPair={() => {}}
            />
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    paddingTop: RNPlatform.OS === 'android' ? (StatusBar.currentHeight || 28) + 12 : 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingTop: 6,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
  },
  backBtn: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  backText: {
    fontSize: 14,
    fontWeight: '700',
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
  },
  content: {
    flex: 1,
  },
  contentInner: {
    padding: SPACING.md,
    paddingBottom: 40,
  },
  sectionHeader: {
    marginBottom: SPACING.xs,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  emptyCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13,
    fontWeight: '600',
  },
  emptySubtext: {
    fontSize: 11,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 16,
  },
  requestCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    marginBottom: SPACING.sm,
  },
  reqTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  reqPlatformRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  platformDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  platformName: {
    fontSize: 12,
    fontWeight: '700',
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
  },
  statusPillText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  partnerInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  requesterName: {
    fontSize: 15,
    fontWeight: '700',
  },
  directionTag: {
    fontSize: 10,
    fontWeight: '600',
  },
  messageBox: {
    padding: 8,
    borderRadius: RADIUS.sm,
    marginTop: 6,
  },
  messageText: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  reqActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  declineBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
  },
  declineText: {
    fontSize: 12,
    fontWeight: '600',
  },
  acceptBtn: {
    flex: 2,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
  },
  acceptText: {
    fontSize: 12,
    fontWeight: '800',
  },
  demoAcceptBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    alignItems: 'center',
  },
  demoAcceptText: {
    fontSize: 12,
    fontWeight: '700',
  },
  chatSection: {
    marginTop: 10,
  },
  openChatBtn: {
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 3,
  },
  openChatBtnText: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
});
