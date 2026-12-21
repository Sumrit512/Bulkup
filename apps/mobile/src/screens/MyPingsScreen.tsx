import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  Platform as RNPlatform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PLATFORMS, PairRequest, PairSummary, ReportReason } from '@bulkup/shared';
import { MIN_TOUCH, R, SP, TYPE, cardStyle } from '../theme/spacing';
import { useTheme } from '../context/ThemeContext';
import { usePings } from '../context/PingsContext';
import { PingCard } from '../components/PingCard';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { ChatMoreSheet } from '../components/chat/ChatMoreSheet';
import { Toast } from '../components/chat/Toast';
import { NoMatchCard, SearchingPanel, retryPing } from '../components/SearchingPanel';
import { useRequestExpired } from '../hooks/useRequestExpired';

interface MyPingsScreenProps {
  onBack: () => void;
  onOpenChat: (pairRequest: PairRequest) => void;
}

const LIGHT_AVATARS = [
  { bg: '#F2DCDB', fg: '#9B2235' },
  { bg: '#DCE8DF', fg: '#325A3E' },
  { bg: '#EFE3CC', fg: '#7D531B' },
  { bg: '#DDE3EA', fg: '#394D63' },
];

const DARK_AVATARS = [
  { bg: 'rgba(208, 140, 130, 0.22)', fg: '#E6A89E' },
  { bg: 'rgba(132, 169, 140, 0.22)', fg: '#A3C4AA' },
  { bg: 'rgba(212, 163, 115, 0.22)', fg: '#E3B98E' },
  { bg: 'rgba(107, 144, 128, 0.24)', fg: '#9CC0B1' },
];

function getAvatarTone(seed: string, isDark: boolean) {
  const palette = isDark ? DARK_AVATARS : LIGHT_AVATARS;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return palette[hash % palette.length];
}

function formatWhatsAppTime(value?: string | Date): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfDay) / 86_400_000);

  if (diffDays === 0) {
    const h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, '0');
    const h12 = h % 12 || 12;
    const period = h >= 12 ? 'pm' : 'am';
    return `${h12}:${m} ${period}`;
  }
  if (diffDays === 1) {
    return 'Yesterday';
  }
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = String(d.getFullYear()).slice(-2);
  return `${day}/${month}/${year}`;
}

export const MyPingsScreen: React.FC<MyPingsScreenProps> = ({ onBack, onOpenChat }) => {
  const { colors, isDark } = useTheme();
  const { user } = useAuth();
  const {
    myPings,
    pairRequests,
    cancelPing,
    refreshPings,
    respondPair,
    getPlatformRestrictionReason,
    deletePairChat,
    leavePairCart,
    setIsMyPingsOpen,
    markRequestsSeen,
  } = usePings();
  const [deletingPairId, setDeletingPairId] = useState<string | null>(null);
  const [actionPair, setActionPair] = useState<PairRequest | null>(null);
  const [actionSummary, setActionSummary] = useState<PairSummary | null>(null);
  const [actionSummaryLoading, setActionSummaryLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    setIsMyPingsOpen(true);
    markRequestsSeen();
    return () => {
      setIsMyPingsOpen(false);
    };
  }, [setIsMyPingsOpen, markRequestsSeen]);

  useEffect(() => {
    if (!actionPair) {
      setActionSummary(null);
      setActionSummaryLoading(false);
      return;
    }
    let active = true;
    setActionSummaryLoading(true);
    api.getSummary(actionPair.id).then((sum) => {
      if (!active) return;
      setActionSummary(sum);
      setActionSummaryLoading(false);
    });
    return () => {
      active = false;
    };
  }, [actionPair?.id]);

  const sortedRequests = useMemo(() => {
    return [...pairRequests].sort((a, b) => {
      const ta = new Date(a.lastMessageAt || a.updatedAt || a.createdAt).getTime();
      const tb = new Date(b.lastMessageAt || b.updatedAt || b.createdAt).getTime();
      return tb - ta;
    });
  }, [pairRequests]);

  const activeMyPings = myPings.filter((p) => p.status === 'active');
  // Requests that searched for a neighbour and found none (last 24 h). "Close" cancels them, so they leave this list.
  const noMatchPings = myPings.filter(
    (p) => p.status === 'expired' && p.searchExpiresAt && Date.now() - new Date(p.searchExpiresAt).getTime() < 24 * 3600_000
  );
  useRequestExpired(() => void refreshPings());

  const confirmDestructive = (
    title: string,
    body: string,
    confirmLabel: string,
    onConfirm: () => Promise<void> | void
  ) => {
    if (RNPlatform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(`${title}\n\n${body}`)) void onConfirm();
      return;
    }
    Alert.alert(title, body, [
      { text: 'Cancel', style: 'cancel' },
      { text: confirmLabel, style: 'destructive', onPress: () => void onConfirm() },
    ]);
  };

  const showError = (title: string, message: string) => {
    if (RNPlatform.OS === 'web' && typeof window !== 'undefined') window.alert(message);
    else Alert.alert(title, message);
  };

  const confirmDeleteChat = (pairId: string, partnerName: string) => {
    confirmDestructive(
      `Delete chat with ${partnerName}?`,
      'This removes this chat from your list. Your order savings and ratings are kept.',
      'Delete',
      async () => {
        setDeletingPairId(pairId);
        const err = await deletePairChat(pairId);
        setDeletingPairId(null);
        if (err) showError('Could not delete chat', err);
        else setToast('Chat deleted');
      }
    );
  };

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
        <Text style={[styles.title, { color: colors.textPrimary }]}>Chats &amp; Activity</Text>
        <View style={{ width: 50 }} />
      </View>

      <ScrollView style={styles.content} contentContainerStyle={styles.contentInner}>
        {/* Section 1: WhatsApp-style Chats & Pair Requests List */}
        <View style={[styles.sectionHeader, styles.sectionPad]}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            CHATS &amp; REQUESTS ({sortedRequests.length})
          </Text>
        </View>

        {sortedRequests.length === 0 ? (
          <View style={styles.sectionPad}>
            <View style={[styles.emptyCard, cardStyle(colors)]}>
              <Text style={styles.emptyIcon}>🤝</Text>
              <Text style={[styles.emptyText, { color: colors.textPrimary }]}>
                No chats or requests yet.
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
          </View>
        ) : (
          <View
            style={[
              styles.waListContainer,
              {
                backgroundColor: colors.surface,
                borderTopColor: colors.surfaceBorder,
                borderBottomColor: colors.surfaceBorder,
              },
            ]}
          >
            {sortedRequests.map((req, index) => {
              const meta = PLATFORMS[req.platform] || PLATFORMS.blinkit;
              const isCompleted = req.status === 'completed' || Boolean(req.deliveredAt);
              const isCancelledOrDeclined =
                !isCompleted && (req.status === 'declined' || Boolean(req.cancelledAt));
              const isExpired =
                !isCompleted &&
                !isCancelledOrDeclined &&
                !req.cartLocked &&
                Boolean(req.expiresAt) &&
                Date.now() >= new Date(req.expiresAt as string | Date).getTime();
              const isPending =
                !isCompleted && !isCancelledOrDeclined && !isExpired && req.status === 'pending';
              const isAccepted =
                !isCompleted && !isCancelledOrDeclined && !isExpired && req.status === 'accepted';
              const acceptRestriction = isPending
                ? getPlatformRestrictionReason(req.platform, 'accept')
                : null;
              const canDeleteRow = isCompleted || isCancelledOrDeclined || isExpired;
              const isMeRequester = req.requesterId === user?.id;
              const partnerName =
                (isMeRequester ? req.targetUserName || 'Neighbor' : req.requesterName) || 'Neighbor';
              const initial = partnerName.trim().charAt(0).toUpperCase() || '?';
              const avatarTone = getAvatarTone(partnerName + req.id, isDark);
              const isDemoBot = Boolean(req.isDemo || req.targetUserId.startsWith('user_'));

              const msgUnread = req.unseenMessageCount || 0;
              const unreadCount =
                msgUnread > 0
                  ? msgUnread
                  : !isCompleted && !isCancelledOrDeclined && !isExpired && req.isRequestSeen === false
                  ? 1
                  : 0;
              const hasUnread = unreadCount > 0;
              const canOpenChat = isAccepted || isCompleted || isExpired || Boolean(req.cancelledAt);
              const timeLabel = formatWhatsAppTime(
                req.lastMessageAt || req.updatedAt || req.createdAt
              );

              let previewText = req.lastMessageText || req.message || 'Tap to start chatting';
              if (isCompleted) {
                previewText = req.lastMessageText
                  ? `Completed · ${req.lastMessageText}`
                  : 'Order completed · Tap to view';
              } else if (isCancelledOrDeclined) {
                previewText = req.cancelledAt ? 'Pool cancelled' : 'Request declined';
              } else if (isExpired) {
                previewText = 'Pool expired';
              } else if (isPending) {
                if (!isMeRequester) {
                  previewText = req.message || 'Wants to combine orders with you';
                } else if (isDemoBot) {
                  previewText = 'Tap Accept below to test chat';
                } else {
                  previewText = `Waiting for ${partnerName} to accept...`;
                }
              }

              const showBottomDivider = index < sortedRequests.length - 1;

              return (
                <View key={req.id}>
                  <TouchableOpacity
                    style={styles.waRow}
                    onPress={() => {
                      if (canOpenChat) onOpenChat(req);
                    }}
                    onLongPress={() => setActionPair(req)}
                    delayLongPress={320}
                    activeOpacity={canOpenChat ? 0.72 : 0.92}
                    accessibilityRole={canOpenChat ? 'button' : 'none'}
                  >
                    {/* Left: Circular Initial Avatar */}
                    <View style={[styles.waAvatar, { backgroundColor: avatarTone.bg }]}>
                      <Text style={[styles.waAvatarText, { color: avatarTone.fg }]}>{initial}</Text>
                    </View>

                    {/* Right: Two-line WhatsApp Content */}
                    <View style={styles.waContent}>
                      {/* Line 1: Partner Name + subtle platform tag + Time */}
                      <View style={styles.waTopLine}>
                        <View style={styles.waNameGroup}>
                          <Text
                            style={[styles.waName, { color: colors.textPrimary }]}
                            numberOfLines={1}
                          >
                            {partnerName}
                          </Text>
                          <View
                            style={[
                              styles.waPlatformChip,
                              { backgroundColor: colors.sageSurface },
                            ]}
                          >
                            <Text style={[styles.waPlatformText, { color: colors.accentText }]}>
                              {meta.name}
                            </Text>
                          </View>
                        </View>
                        <Text
                          style={[
                            styles.waTime,
                            { color: hasUnread ? colors.accentText : colors.textMuted },
                            hasUnread && { fontWeight: '600' },
                          ]}
                        >
                          {timeLabel}
                        </Text>
                      </View>

                      {/* Line 2: Preview + Unread / Completed Delete */}
                      <View style={styles.waBottomLine}>
                        <View style={styles.waPreviewGroup}>
                          {isCompleted ? (
                            <Ionicons
                              name="checkmark-done"
                              size={16}
                              color={colors.status.active}
                            />
                          ) : isCancelledOrDeclined ? (
                            <Ionicons
                              name="close-circle-outline"
                              size={15}
                              color={colors.textMuted}
                            />
                          ) : isExpired ? (
                            <Ionicons
                              name="time-outline"
                              size={15}
                              color={colors.textMuted}
                            />
                          ) : isPending ? (
                            <Ionicons
                              name="time-outline"
                              size={15}
                              color={colors.status.pending}
                            />
                          ) : req.lastMessageSenderId === user?.id ? (
                            <Ionicons
                              name="checkmark-done"
                              size={16}
                              color={colors.accentText}
                            />
                          ) : (
                            <Ionicons name="cart-outline" size={14} color={colors.textMuted} />
                          )}
                          <Text
                            style={[
                              styles.waPreview,
                              { color: hasUnread ? colors.textPrimary : colors.textSecondary },
                              hasUnread && { fontWeight: '500' },
                            ]}
                            numberOfLines={1}
                          >
                            {previewText}
                          </Text>
                        </View>

                        <View style={styles.waTrailing}>
                          {hasUnread && (
                            <View
                              style={[styles.waUnreadBadge, { backgroundColor: colors.primaryAccent }]}
                            >
                              <Text style={[styles.waUnreadText, { color: colors.buttonText }]}>
                                {unreadCount}
                              </Text>
                            </View>
                          )}

                          {canDeleteRow && (
                            <TouchableOpacity
                              style={styles.waDeleteBtn}
                              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                              onPress={(e) => {
                                e?.stopPropagation?.();
                                confirmDeleteChat(req.id, partnerName);
                              }}
                              disabled={deletingPairId === req.id}
                              activeOpacity={0.7}
                              accessibilityRole="button"
                              accessibilityLabel={`Delete chat with ${partnerName}`}
                            >
                              {deletingPairId === req.id ? (
                                <ActivityIndicator size="small" color={colors.status.declined} />
                              ) : (
                                <Ionicons
                                  name="trash-outline"
                                  size={18}
                                  color={colors.status.declined}
                                />
                              )}
                            </TouchableOpacity>
                          )}
                        </View>
                      </View>

                      {/* Inline compact actions when pending and actionable */}
                      {isPending && !isMeRequester && (
                        <View style={styles.waInlineActions}>
                          <TouchableOpacity
                            style={[styles.waPillBtn, { borderColor: colors.surfaceBorder }]}
                            onPress={() => respondPair(req.id, 'declined')}
                            activeOpacity={0.75}
                          >
                            <Text style={[styles.waPillText, { color: colors.textSecondary }]}>
                              Decline
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[
                              styles.waPillBtn,
                              acceptRestriction
                                ? {
                                    backgroundColor: colors.surfaceLight,
                                    borderColor: colors.surfaceBorder,
                                  }
                                : {
                                    backgroundColor: colors.primaryAccent,
                                    borderColor: colors.primaryAccent,
                                  },
                            ]}
                            onPress={async () => {
                              if (acceptRestriction) {
                                showError('Same App Orders Only', acceptRestriction);
                                return;
                              }
                              const ok = await respondPair(req.id, 'accepted');
                              if (ok) onOpenChat({ ...req, status: 'accepted' });
                            }}
                            activeOpacity={0.8}
                          >
                            <Text
                              style={[
                                styles.waPillText,
                                { color: acceptRestriction ? colors.textMuted : colors.buttonText },
                              ]}
                            >
                              Accept &amp; Chat
                            </Text>
                          </TouchableOpacity>
                        </View>
                      )}

                      {isPending && isMeRequester && isDemoBot && (
                        <View style={styles.waInlineActions}>
                          <TouchableOpacity
                            style={[
                              styles.waPillBtn,
                              acceptRestriction
                                ? {
                                    backgroundColor: colors.surfaceLight,
                                    borderColor: colors.surfaceBorder,
                                  }
                                : {
                                    backgroundColor: colors.primaryAccent,
                                    borderColor: colors.primaryAccent,
                                  },
                            ]}
                            onPress={async () => {
                              if (acceptRestriction) {
                                showError('Same App Orders Only', acceptRestriction);
                                return;
                              }
                              const ok = await respondPair(req.id, 'accepted');
                              if (ok) onOpenChat({ ...req, status: 'accepted' });
                            }}
                            activeOpacity={0.8}
                          >
                            <Text
                              style={[
                                styles.waPillText,
                                { color: acceptRestriction ? colors.textMuted : colors.buttonText },
                              ]}
                            >
                              Accept &amp; Start Chat
                            </Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  </TouchableOpacity>

                  {showBottomDivider && (
                    <View
                      style={[styles.waDivider, { backgroundColor: colors.surfaceBorder }]}
                    />
                  )}
                </View>
              );
            })}
          </View>
        )}

        {/* Section 2: My Active Pings */}
        <View style={[styles.sectionHeader, styles.sectionPad, { marginTop: SP.xl }]}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            MY ACTIVE PINGS ({activeMyPings.length})
          </Text>
        </View>

        <View style={styles.sectionPad}>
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
                <Text style={[styles.emptyActionText, { color: colors.buttonText }]}>
                  Back to radar
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            activeMyPings.map((ping) => (
              <View key={ping.id}>
                <PingCard ping={ping} isOwnPing onCancel={cancelPing} onRequestPair={() => {}} />
                {!!ping.searchExpiresAt && (
                  <SearchingPanel
                    ping={ping}
                    onRetry={(p) => retryPing(p, refreshPings)}
                    onClose={async (p) => void (await cancelPing(p.id))}
                    onElapsed={() => void refreshPings()}
                  />
                )}
              </View>
            ))
          )}
          {noMatchPings.map((ping) => (
            <NoMatchCard key={ping.id} ping={ping} onRetry={(p) => retryPing(p, refreshPings)} onClose={async (p) => void (await cancelPing(p.id))} />
          ))}
        </View>
      </ScrollView>

      {actionPair && (() => {
        const livePair = pairRequests.find((r) => r.id === actionPair.id) || actionPair;
        const isMeReq = livePair.requesterId === user?.id;
        const partnerId = isMeReq ? livePair.targetUserId : livePair.requesterId;
        const partnerName =
          (isMeReq ? livePair.targetUserName || 'Neighbor' : livePair.requesterName) || 'Neighbor';
        const stage = actionSummary?.stage;
        const isCancelled = Boolean(
          livePair.cancelledAt || actionSummary?.cancelledAt || livePair.status === 'declined'
        );
        const isCompleted =
          livePair.status === 'completed' ||
          Boolean(livePair.deliveredAt) ||
          stage === 'delivered';
        const orderInitiated =
          Boolean(livePair.cartLocked) || stage === 'ordered' || stage === 'delivered';
        const effectiveExpiry = actionSummary?.expiresAt || livePair.expiresAt;
        const isExpired =
          !isCancelled &&
          !isCompleted &&
          !orderInitiated &&
          Boolean(effectiveExpiry) &&
          Date.now() >= new Date(effectiveExpiry as string | Date).getTime();
        const canLeaveCart =
          livePair.status === 'accepted' && !isCancelled && !isCompleted && !isExpired && !orderInitiated;
        const isBlocked = Boolean(actionSummary?.blockedByMe);

        const handleToggleBlock = () => {
          const next = !isBlocked;
          const runBlock = async () => {
            const ok = await api.setBlocked(partnerId, next);
            setToast(
              ok
                ? next
                  ? `${partnerName} blocked`
                  : `${partnerName} unblocked`
                : 'Something went wrong'
            );
          };
          if (!next) {
            void runBlock();
            return;
          }
          confirmDestructive(
            `Block ${partnerName}?`,
            "You won't receive their messages, and they won't see when you're online.",
            'Block',
            runBlock
          );
        };

        const handleReport = async (reason: ReportReason, note: string): Promise<boolean> => {
          const err = await api.reportPair(livePair.id, reason, note);
          setToast(err ? err : 'Report sent. Thank you.');
          return !err;
        };

        return (
          <ChatMoreSheet
            visible={Boolean(actionPair)}
            onClose={() => setActionPair(null)}
            partnerName={partnerName}
            platform={livePair.platform}
            pairStatus={livePair.status}
            blocked={isBlocked}
            blockLoading={actionSummaryLoading && !actionSummary}
            showPoolInfo={false}
            leaveLabel="Leave cart"
            onToggleBlock={handleToggleBlock}
            onReport={handleReport}
            onLeave={
              canLeaveCart
                ? async () => {
                    const err = await leavePairCart(livePair.id);
                    if (!err) setToast('Left cart');
                    return err;
                  }
                : undefined
            }
            onDeleteChat={async () => {
              const err = await deletePairChat(livePair.id);
              if (!err) setToast('Chat deleted');
              return err;
            }}
          />
        );
      })()}

      <Toast message={toast} onHide={() => setToast(null)} />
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
    paddingTop: SP.lg,
    paddingBottom: 40,
  },
  sectionPad: {
    paddingHorizontal: SP.lg,
  },
  sectionHeader: {
    marginBottom: SP.sm,
  },
  sectionTitle: {
    ...TYPE.section,
  },
  waListContainer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  waRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SP.lg,
    paddingVertical: SP.md + 2,
  },
  waAvatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waAvatarText: {
    fontSize: 19,
    fontWeight: '700',
  },
  waContent: {
    flex: 1,
    marginLeft: SP.md,
  },
  waTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  waNameGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginRight: SP.sm,
  },
  waName: {
    fontSize: 16,
    fontWeight: '600',
    flexShrink: 1,
  },
  waPlatformChip: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: R.pill,
  },
  waPlatformText: {
    fontSize: 10,
    fontWeight: '700',
  },
  waTime: {
    fontSize: 12,
  },
  waBottomLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  waPreviewGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginRight: SP.sm,
  },
  waPreview: {
    fontSize: 14,
    flexShrink: 1,
  },
  waTrailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  waUnreadBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waUnreadText: {
    fontSize: 11,
    fontWeight: '700',
  },
  waDeleteBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waInlineActions: {
    flexDirection: 'row',
    gap: SP.sm,
    marginTop: SP.sm,
  },
  waPillBtn: {
    height: 32,
    paddingHorizontal: SP.md,
    borderRadius: R.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  waDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: SP.lg + 50 + SP.md,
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
});
