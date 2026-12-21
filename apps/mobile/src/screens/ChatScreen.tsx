import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  BackHandler,
  KeyboardAvoidingView,
  Platform as RNPlatform,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ItemsPayload, PLATFORMS, PairRequest, derivePoolStage, getQuickReplies } from '@bulkup/shared';
import { MIN_TOUCH, R, SP } from '../theme/spacing';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { usePings } from '../context/PingsContext';
import { UiMessage, useChat } from '../hooks/useChat';
import { ChatHeader } from '../components/chat/ChatHeader';
import { PoolProgress } from '../components/chat/PoolProgress';
import { MessageList, MessageListHandle } from '../components/chat/MessageList';
import { Composer } from '../components/chat/Composer';
import { ShareSheet } from '../components/chat/ShareSheet';
import { CartSheet } from '../components/chat/CartSheet';
import { QuickActions, QuickChip } from '../components/chat/QuickActions';
import { ChatActionsProvider } from '../components/chat/ChatActionsContext';
import { DoneSheet } from '../components/chat/DoneSheet';
import { ProfileSheet } from '../components/chat/ProfileSheet';
import { PoolNotice } from '../components/chat/PoolNotice';
import { OrderProvider } from '../components/chat/order/OrderProvider';
import { OrderBar } from '../components/chat/order/OrderBar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MessageActionMenu } from '../components/chat/MessageActionMenu';
import { Toast } from '../components/chat/Toast';
import { ChatMoreSheet } from '../components/chat/ChatMoreSheet';
import { BlockedBanner } from '../components/chat/BlockedBanner';
import { api } from '../services/api';
import { setActiveChatForNotifications } from '../services/push';
import { copyText, messageToPlainText, previewText, useKeyboardVisible } from '../components/chat/utils';
import { useSpringEntrance } from '../components/chat/motion';

interface ChatScreenProps {
  pairRequest: PairRequest;
  onBack: () => void;
}

export const ChatScreen: React.FC<ChatScreenProps> = ({ pairRequest, onBack }) => {
  const { colors, isDark } = useTheme();
  const { user } = useAuth();
  const { setActiveChatPairId, markChatSeen, deletePairChat } = usePings();

  const myId = user?.id || '';
  const isRequester = pairRequest.requesterId === myId;
  const partnerId = isRequester ? pairRequest.targetUserId : pairRequest.requesterId;
  const partnerName = (isRequester ? pairRequest.targetUserName : pairRequest.requesterName) || 'Partner';
  const meta = PLATFORMS[pairRequest.platform] || PLATFORMS.blinkit;

  const chat = useChat({ pairId: pairRequest.id, myId, myName: user?.name || 'You', partnerId });
  const screenMotion = useSpringEntrance(true, {
    offsetY: 16,
    initialScale: 0.985,
    friction: 8,
    tension: 95,
    duration: 190,
  });

  const listRef = useRef<MessageListHandle>(null);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<UiMessage | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [menuMsg, setMenuMsg] = useState<UiMessage | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false);
  const [shareStep, setShareStep] = useState<'grid' | 'location' | 'upi' | 'photo'>('grid');
  const anySheetOpen = shareOpen || moreOpen || cartOpen || profileOpen || doneOpen || Boolean(menuMsg);
  const keyboardOpen = useKeyboardVisible(anySheetOpen);
  const { height: windowHeight } = useWindowDimensions();
  const [toast, setToast] = useState<string | null>(null);

  // Keep the Home unread badge cleared while this chat is open.
  useEffect(() => {
    setActiveChatPairId(pairRequest.id);
    setActiveChatForNotifications(pairRequest.id);
    markChatSeen(pairRequest.id);
    return () => {
      setActiveChatPairId(null);
      setActiveChatForNotifications(null);
    };
  }, [pairRequest.id, setActiveChatPairId, markChatSeen]);

  // Android back closes the emoji panel first.
  useEffect(() => {
    if (!emojiOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setEmojiOpen(false);
      return true;
    });
    return () => sub.remove();
  }, [emojiOpen]);

  // Totals come from the server summary (full history); the loaded page is only the fallback.
  const localStage = useMemo(() => derivePoolStage(chat.messages), [chat.messages]);
  const localTotal = useMemo(
    () =>
      chat.messages.reduce(
        (sum, m) => (m.type === 'items' && !m.deletedAt ? sum + ((m.payload as ItemsPayload | null)?.total || 0) : sum),
        0
      ),
    [chat.messages]
  );
  const stage = chat.summary?.stage ?? localStage;
  const cartTotal = chat.summary?.cartTotal ?? localTotal;
  const blocked = Boolean(chat.summary?.blockedByMe);
  const muted = Boolean(chat.summary?.muted);

  const sendAndScroll = useCallback(
    (input: Parameters<typeof chat.send>[0]) => {
      chat.send({ ...input, replyTo: replyTo?.id && !replyTo.id.startsWith('local_') ? replyTo.id : null });
      setReplyTo(null);
      setTimeout(() => listRef.current?.scrollToBottom(), 50);
    },
    [chat, replyTo]
  );

  const openShare = (step: 'grid' | 'location' | 'upi' | 'photo' = 'grid') => {
    setShareStep(step);
    setShareOpen(true);
  };

  // Pool timer: re-evaluated every 30 seconds. An order placed (or delivered) pool never expires.
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const expiresAt = chat.summary?.expiresAt ? new Date(chat.summary.expiresAt).getTime() : null;
  const cancelled = Boolean(chat.summary?.cancelledAt);
  const isCompleted = stage === 'delivered' || pairRequest.status === 'completed' || Boolean(pairRequest.deliveredAt);
  const orderPlaced = stage === 'ordered' || stage === 'delivered';
  const expired = !cancelled && !orderPlaced && expiresAt != null && now >= expiresAt;
  const timeLeft =
    !cancelled && !orderPlaced && expiresAt != null && now < expiresAt
      ? `${Math.max(1, Math.ceil((expiresAt - now) / 60_000))} min left`
      : null;
  const poolClosed = expired || cancelled;
  const quickReplies = useMemo(
    () => getQuickReplies(stage, chat.messages.filter((m) => !m.deletedAt && m.type === 'text').map((m) => m.text || '')),
    [stage, chat.messages]
  );
  const quickActions: QuickChip[] = [
    { id: 'items', label: 'Add items', icon: 'cart-outline' },
    { id: 'location', label: 'Drop location', icon: 'location-outline' },
    { id: 'upi', label: 'Share UPI', icon: 'card-outline' },
    ...(stage === 'paired' || stage === 'items' ? [{ id: 'ordered', label: 'Order placed', icon: 'bag-check-outline' } as QuickChip] : []),
    ...(stage === 'ordered' ? [{ id: 'delivered', label: 'Mark delivered', icon: 'checkmark-done-outline' } as QuickChip] : []),
  ];
  const onQuickAction = (id: string) => {
    if (id === 'items') setCartOpen(true);
    else if (id === 'location') openShare('location');
    else if (id === 'upi') openShare('upi');
    else if (id === 'ordered') sendAndScroll({ type: 'status', payload: { stage: 'ordered', text: 'Order placed' } });
    else if (id === 'delivered') markDelivered();
  };
  const leavePool = async () => {
    const err = await api.leavePool(pairRequest.id);
    if (!err) {
      chat.patchSummary({ cancelledAt: new Date().toISOString() as any });
      void chat.refreshSummary();
    }
    return err;
  };
  const markDelivered = () => sendAndScroll({ type: 'status', payload: { stage: 'delivered', text: 'Delivered' } });
  const handleDeleteChat = async (): Promise<string | null> => {
    const err = await deletePairChat(pairRequest.id);
    if (!err) {
      setMoreOpen(false);
      onBack();
    }
    return err;
  };

  // "Order done" sheet: once per user per pool, and reopenable from the Rate button until rated.
  const canRate = stage === 'delivered' && chat.summary != null && !chat.summary.ratedByMe;
  const doneKey = `@cartpool_done_${pairRequest.id}_${myId}`;
  useEffect(() => {
    if (!canRate) return;
    let alive = true;
    AsyncStorage.getItem(doneKey)
      .then((v) => {
        if (!alive || v) return;
        setDoneOpen(true);
        AsyncStorage.setItem(doneKey, '1').catch(() => {});
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [canRate, doneKey]);
  const submitRating = async (stars: number, comment: string) => {
    const err = await api.submitRating(pairRequest.id, stars, comment);
    if (err) return err;
    setDoneOpen(false);
    chat.patchSummary({ ratedByMe: true });
    setToast('Thanks for rating');
    return null;
  };

  const showQuick =
    text.trim().length === 0 && !emojiOpen && !poolClosed && !(keyboardOpen && windowHeight < 600);

  const handleSend = () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    sendAndScroll({ type: 'text', text: t });
  };

  const handleChangeText = (t: string) => {
    setText(t);
    chat.notifyTyping(t);
  };

  const onLongPress = useCallback((m: UiMessage) => setMenuMsg(m), []);
  const onReply = useCallback((m: UiMessage) => setReplyTo(m), []);
  const onRetry = useCallback((m: UiMessage) => m.clientId && chat.retry(m.clientId), [chat]);

  const confirmDelete = (m: UiMessage) => {
    if (m.status === 'failed' && m.clientId) return chat.discardFailed(m.clientId);
    Alert.alert('Delete message?', 'It will show as deleted for both of you.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void chat.remove(m.id) },
    ]);
  };

  const toggleMute = async (next: boolean) => {
    chat.patchSummary({ muted: next });
    if (!(await api.setMuted(pairRequest.id, next))) {
      chat.patchSummary({ muted: !next });
      setToast('Could not update mute');
    } else {
      setToast(next ? 'Notifications muted' : 'Notifications on');
    }
  };

  const toggleBlock = () => {
    const next = !blocked;
    const run = async () => {
      chat.patchSummary({ blockedByMe: next });
      if (await api.setBlocked(partnerId, next)) setToast(next ? `${partnerName} blocked` : `${partnerName} unblocked`);
      else {
        chat.patchSummary({ blockedByMe: !next });
        setToast('Something went wrong');
      }
    };
    if (!next) return void run();
    Alert.alert(`Block ${partnerName}?`, "You won't receive their messages, and they won't see when you're online.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Block', style: 'destructive', onPress: () => void run() },
    ]);
  };

  const sendReport = async (reason: Parameters<typeof api.reportPair>[1], note: string) => {
    const err = await api.reportPair(pairRequest.id, reason, note);
    setToast(err ? err : 'Report sent. Thank you.');
    return !err;
  };

  const replyInfo = replyTo
    ? { name: replyTo.senderId === myId ? 'You' : partnerName, preview: previewText(replyTo) }
    : null;
  const isEmpty = !chat.loading && chat.messages.length === 0;

  const chatActions = useMemo(
    () => ({ partnerName, updateUpi: chat.updateUpi, canRate, openRate: () => setDoneOpen(true) }),
    [partnerName, chat.updateUpi, canRate]
  );

  return (
    <ChatActionsProvider value={chatActions}>
    <OrderProvider
      pairId={pairRequest.id}
      myId={myId}
      partnerId={partnerId}
      partnerName={partnerName}
      messages={chat.messages}
      defaultHostId={pairRequest.targetUserId}
      poolClosed={poolClosed}
    >
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
      <ChatHeader
        name={partnerName}
        platform={pairRequest.platform}
        online={chat.partnerOnline}
        typing={chat.partnerTyping}
        lastSeenAt={chat.partnerLastSeenAt}
        onBack={onBack}
        onMore={() => setMoreOpen(true)}
        onProfile={() => setProfileOpen(true)}
      />
      <Animated.View
        style={[
          styles.flex,
          {
            opacity: screenMotion.opacity,
            transform: [{ translateY: screenMotion.translateY }, { scale: screenMotion.scale }],
          },
        ]}
      >
      <KeyboardAvoidingView style={styles.flex} enabled={!anySheetOpen} behavior={RNPlatform.OS === 'ios' ? 'padding' : undefined}>
        <PoolProgress
          platform={pairRequest.platform}
          stage={stage}
          pair={pairRequest}
          cartTotal={cartTotal}
          itemCount={chat.summary?.itemCount}
          locked={chat.cart?.locked}
          timeLeft={timeLeft}
          onPress={() => setCartOpen(true)}
          compact={keyboardOpen || emojiOpen}
        />
        <OrderBar hideEntry={isCompleted} compact={keyboardOpen || emojiOpen} />

        <View style={styles.flex}>
          {chat.loading ? (
            <View style={styles.center}>
              <ActivityIndicator color={colors.primaryAccent} />
            </View>
          ) : isEmpty ? (
            <View style={styles.center}>
              <View style={[styles.emptyIcon, { backgroundColor: colors.sageSurface }]}>
                <Ionicons name="chatbubbles-outline" size={34} color={colors.accentText} />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>Say hi to {partnerName}</Text>
              <Text style={[styles.emptySub, { color: colors.textMuted }]}>
                Share your items, drop-off spot or a payment request.
              </Text>
              <TouchableOpacity
                onPress={() => openShare('grid')}
                style={[styles.emptyBtn, { backgroundColor: colors.primaryAccent }]}
                accessibilityRole="button"
              >
                <Text style={[styles.emptyBtnText, { color: colors.buttonText }]}>Share something</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <MessageList
              ref={listRef}
              messages={chat.messages}
              myId={myId}
              partnerName={partnerName}
              partnerTyping={chat.partnerTyping}
              loading={chat.loading}
              loadingOlder={chat.loadingOlder}
              onLoadOlder={chat.loadOlder}
              onReply={onReply}
              onLongPress={onLongPress}
              onRetry={onRetry}
            />
          )}
        </View>

        {showQuick && !blocked && (
          <QuickActions
            replies={quickReplies}
            actions={quickActions}
            onReply={(r) => sendAndScroll({ type: 'text', text: r })}
            onAction={onQuickAction}
          />
        )}

        {expired && !blocked && <PoolNotice kind="expired" text="This pool expired" />}

        {cancelled ? (
          <PoolNotice kind="cancelled" text="This pool was cancelled" />
        ) : blocked ? (
          <BlockedBanner name={partnerName} onUnblock={toggleBlock} />
        ) : (
        <Composer
          value={text}
          onChangeText={handleChangeText}
          onSend={handleSend}
          onPlus={() => openShare('grid')}
          onPhoto={() => openShare('photo')}
          onBlur={chat.stopTyping}
          emojiOpen={emojiOpen}
          onEmojiOpenChange={setEmojiOpen}
          reply={replyInfo}
          onCancelReply={() => setReplyTo(null)}
        />
        )}
      </KeyboardAvoidingView>
      </Animated.View>

      <Toast message={toast} onHide={() => setToast(null)} />
      <ChatMoreSheet
        visible={moreOpen}
        onClose={() => setMoreOpen(false)}
        partnerName={partnerName}
        platform={pairRequest.platform}
        pairStatus={pairRequest.status}
        muted={muted}
        blocked={blocked}
        onToggleMute={toggleMute}
        onToggleBlock={toggleBlock}
        onReport={sendReport}
        onMarkDelivered={stage === 'ordered' && !cancelled ? markDelivered : undefined}
        onLeave={cancelled || isCompleted || expired || orderPlaced || pairRequest.cartLocked ? undefined : leavePool}
        onDeleteChat={isCompleted || cancelled || expired || pairRequest.status === 'declined' ? handleDeleteChat : undefined}
      />
      <CartSheet
        visible={cartOpen}
        onClose={() => setCartOpen(false)}
        cart={chat.cart}
        myId={myId}
        partnerId={partnerId}
        partnerName={partnerName}
        onSave={chat.saveCart}
        onSaved={setToast}
      />
      <ProfileSheet
        visible={profileOpen}
        onClose={() => setProfileOpen(false)}
        userId={partnerId}
        name={partnerName}
        platform={pairRequest.platform}
      />
      <DoneSheet
        visible={doneOpen}
        partnerName={partnerName}
        savings={chat.summary?.mySavings ?? null}
        onSubmit={submitRating}
        onSkip={() => setDoneOpen(false)}
      />
      <ShareSheet
        visible={shareOpen}
        onClose={() => setShareOpen(false)}
        onSend={sendAndScroll}
        onOpenCart={() => setCartOpen(true)}
        initialStep={shareStep}
        myName={user?.name || 'You'}
        myUpiId={user?.upiId}
      />
      <MessageActionMenu
        message={menuMsg}
        mine={menuMsg?.senderId === myId}
        onClose={() => setMenuMsg(null)}
        onReply={onReply}
        onCopy={(m) => void copyText(messageToPlainText(m)).then(() => setToast('Copied'))}
        onDelete={confirmDelete}
      />
    </SafeAreaView>
    </OrderProvider>
    </ChatActionsProvider>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SP.xl },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', marginBottom: SP.lg },
  emptyTitle: { fontSize: 18, fontWeight: '700' },
  emptySub: { fontSize: 14, textAlign: 'center', marginTop: SP.sm, marginBottom: SP.lg },
  emptyBtn: { minHeight: MIN_TOUCH, paddingHorizontal: SP.xl, borderRadius: R.lg, alignItems: 'center', justifyContent: 'center' },
  emptyBtnText: { fontSize: 15, fontWeight: '700' },
});
