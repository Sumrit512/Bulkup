import React, { useEffect } from 'react';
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
import { MIN_TOUCH, R, SP, TYPE, cardStyle } from '../theme/spacing';
import { useTheme } from '../context/ThemeContext';
import { usePings } from '../context/PingsContext';
import { PingCard } from '../components/PingCard';
import { ChatIcon, LightningIcon } from '../components/AppIcons';
import { useAuth } from '../context/AuthContext';

interface MyPingsScreenProps {
  onBack: () => void;
  onOpenChat: (pairRequest: PairRequest) => void;
}

export const MyPingsScreen: React.FC<MyPingsScreenProps> = ({ onBack, onOpenChat }) => {
  const { colors, isDark } = useTheme();
  const { user } = useAuth();
  const {
    myPings,
    pairRequests,
    cancelPing,
    respondPair,
    setIsMyPingsOpen,
    markRequestsSeen,
  } = usePings();

  useEffect(() => {
    setIsMyPingsOpen(true);
    markRequestsSeen();
    return () => {
      setIsMyPingsOpen(false);
    };
  }, [setIsMyPingsOpen, markRequestsSeen]);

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
          <Text style={[styles.backText, { color: colors.accentText }]}>← Back</Text>
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.textPrimary }]}>My Activity & Pairs</Text>
        <View style={{ width: 50 }} />
      </View>

      <ScrollView style={styles.content} contentContainerStyle={styles.contentInner}>
        {/* Section 1: Incoming & Outgoing Pair Requests */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            PAIR REQUESTS & CHATS ({pairRequests.length})
          </Text>
        </View>

        {pairRequests.length === 0 ? (
          <View style={[styles.emptyCard, cardStyle(colors)]}>
            <Text style={styles.emptyIcon}>🤝</Text>
            <Text style={[styles.emptyText, { color: colors.textPrimary }]}>
              No pair requests yet.
            </Text>
            <Text style={[styles.emptySubtext, { color: colors.textSecondary }]}>
              When someone nearby wants to combine cart with you, it will appear here!
            </Text>
            <TouchableOpacity
              style={[styles.emptyAction, { backgroundColor: colors.primaryAccent }]}
              onPress={onBack}
              activeOpacity={0.8}
            >
              <Text style={[styles.emptyActionText, { color: colors.buttonText }]}>Back to radar</Text>
            </TouchableOpacity>
          </View>
        ) : (
          pairRequests.map((req) => {
            const meta = PLATFORMS[req.platform] || PLATFORMS.blinkit;
            const isPending = req.status === 'pending';
            const isAccepted = req.status === 'accepted';
            const isMeRequester = req.requesterId === user?.id;
            const partnerName = isMeRequester
              ? req.targetUserName || 'Neighbor'
              : req.requesterName;

            return (
              <View
                key={req.id}
                style={[styles.requestCard, cardStyle(colors)]}
              >
                <View style={styles.reqTop}>
                  <View style={styles.reqPlatformRow}>
                    <View
                      style={[
                        styles.platformDot,
                        { backgroundColor: colors.primaryAccent },
                      ]}
                    />
                    <Text style={[styles.platformName, { color: colors.accentText }]}>
                      {meta.name}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusPill,
                      { borderColor: isAccepted ? colors.sageBorder : colors.surfaceBorder },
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
                      { backgroundColor: colors.surfaceLight },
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
                      style={[styles.declineBtn, { borderColor: colors.surfaceBorder }]}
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
                        onOpenChat({ ...req, status: 'accepted' });
                      }}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.acceptText, { color: colors.buttonText }]}>
                        Accept & Open Chat
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {/* If pending sent by me: instant test button for demo bots, waiting status for real users */}
                {isPending && isMeRequester && (
                  (req.isDemo || req.targetUserId.startsWith('user_')) ? (
                    <View style={styles.reqActions}>
                      <TouchableOpacity
                        style={[
                          styles.demoAcceptBtn,
                          {
                            backgroundColor: colors.primaryAccent,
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
                        <LightningIcon size={14} color={colors.buttonText} />
                        <Text style={[styles.demoAcceptText, { color: colors.buttonText }]}>
                          Accept & Start Chat
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <Text style={[styles.waitingText, { color: colors.textMuted }]}>
                      ⏳ Waiting for {partnerName} to accept...
                    </Text>
                  )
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
                        {(req.unseenMessageCount || 0) > 0 ? ` (${req.unseenMessageCount} new)` : ''}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            );
          })
        )}

        {/* Section 2: My Active Pings */}
        <View style={[styles.sectionHeader, { marginTop: SP.xl }]}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            MY ACTIVE PINGS ({activeMyPings.length})
          </Text>
        </View>

        {activeMyPings.length === 0 ? (
          <View style={[styles.emptyCard, cardStyle(colors)]}>
            <Text style={styles.emptyIcon}>📡</Text>
            <Text style={[styles.emptyText, { color: colors.textPrimary }]}>
              You haven't broadcasted any active ping.
            </Text>
            <Text style={[styles.emptySubtext, { color: colors.textSecondary }]}>
              Tap "Ping My Order" on the home radar to alert neighbors you're ordering!
            </Text>
            <TouchableOpacity
              style={[styles.emptyAction, { backgroundColor: colors.primaryAccent }]}
              onPress={onBack}
              activeOpacity={0.8}
            >
              <Text style={[styles.emptyActionText, { color: colors.buttonText }]}>Back to radar</Text>
            </TouchableOpacity>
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
    paddingHorizontal: SP.lg,
    paddingBottom: SP.md,
    borderBottomWidth: 1,
  },
  backBtn: {
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    justifyContent: 'center',
  },
  backText: {
    fontSize: 14,
    fontWeight: '700',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  content: {
    flex: 1,
  },
  contentInner: {
    padding: SP.lg,
    paddingBottom: 40,
  },
  sectionHeader: {
    marginBottom: SP.sm,
  },
  sectionTitle: {
    ...TYPE.section,
  },
  emptyCard: {
    padding: SP.xl,
    alignItems: 'center',
  },
  emptyIcon: {
    fontSize: 32,
    marginBottom: SP.sm,
  },
  emptyText: {
    ...TYPE.body,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptySubtext: {
    ...TYPE.caption,
    textAlign: 'center',
    marginTop: SP.xs,
    lineHeight: 18,
  },
  waitingText: {
    ...TYPE.caption,
    fontWeight: '600',
    marginTop: SP.md,
  },
  emptyAction: {
    marginTop: SP.lg,
    minHeight: MIN_TOUCH,
    paddingHorizontal: SP.lg,
    justifyContent: 'center',
    borderRadius: R.card,
  },
  emptyActionText: {
    fontSize: 14,
    fontWeight: '700',
  },
  requestCard: {
    padding: SP.lg,
    marginBottom: SP.md,
  },
  reqTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  reqPlatformRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SP.sm,
  },
  platformDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  platformName: {
    ...TYPE.caption,
    fontWeight: '700',
  },
  statusPill: {
    borderWidth: 1,
    paddingHorizontal: SP.sm,
    paddingVertical: SP.xs,
    borderRadius: R.pill,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.8,
  },
  partnerInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SP.sm,
  },
  requesterName: {
    fontSize: 16,
    fontWeight: '700',
  },
  directionTag: {
    ...TYPE.caption,
  },
  messageBox: {
    padding: SP.md,
    borderRadius: R.sm,
    marginTop: SP.sm,
  },
  messageText: {
    ...TYPE.caption,
    fontStyle: 'italic',
  },
  reqActions: {
    flexDirection: 'row',
    gap: SP.sm,
    marginTop: SP.md,
  },
  declineBtn: {
    flex: 1,
    minHeight: MIN_TOUCH,
    borderRadius: R.card,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  declineText: {
    fontSize: 14,
    fontWeight: '600',
  },
  acceptBtn: {
    flex: 2,
    minHeight: MIN_TOUCH,
    borderRadius: R.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptText: {
    fontSize: 14,
    fontWeight: '700',
  },
  demoAcceptBtn: {
    flex: 1,
    minHeight: MIN_TOUCH,
    borderRadius: R.card,
    alignItems: 'center',
  },
  demoAcceptText: {
    fontSize: 14,
    fontWeight: '700',
  },
  chatSection: {
    marginTop: SP.md,
  },
  openChatBtn: {
    minHeight: MIN_TOUCH,
    borderRadius: R.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  openChatBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
