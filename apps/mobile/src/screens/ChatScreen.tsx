import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  FlatList,
  KeyboardAvoidingView,
  Platform as RNPlatform,
  SafeAreaView,
  StatusBar,
  ActivityIndicator,
} from 'react-native';
import { PairRequest, ChatMessage, PLATFORMS } from '@bulkup/shared';
import { MIN_TOUCH, R, SP, TYPE, cardStyle } from '../theme/spacing';
import { useTheme } from '../context/ThemeContext';
import { ChatIcon } from '../components/AppIcons';
import { api } from '../services/api';
import { getSocket } from '../services/socket';
import { useAuth } from '../context/AuthContext';
import { usePings } from '../context/PingsContext';

interface ChatScreenProps {
  pairRequest: PairRequest;
  onBack: () => void;
}

const QUICK_ACTIONS = [
  { label: '🛒 Add items', template: 'Can you add this to the cart: ' },
  { label: '📍 Drop location', template: 'Please drop at Flat/Door: ' },
  { label: '💳 Share UPI', template: 'My UPI ID for splitting: ' },
  { label: '✅ Order placed?', template: 'Have you placed the combined order?' },
];

export const ChatScreen: React.FC<ChatScreenProps> = ({ pairRequest, onBack }) => {
  const { colors, isDark } = useTheme();
  const { user } = useAuth();
  const { setActiveChatPairId, markChatSeen } = usePings();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const flatListRef = useRef<FlatList>(null);

  const isRequester = pairRequest.requesterId === user?.id;
  const partnerName = isRequester
    ? pairRequest.targetUserName || 'Partner'
    : pairRequest.requesterName;
  const meta = PLATFORMS[pairRequest.platform] || PLATFORMS.blinkit;

  // Track currently open chat so incoming messages are immediately seen & cleared from Home badge
  useEffect(() => {
    setActiveChatPairId(pairRequest.id);
    markChatSeen(pairRequest.id);
    return () => {
      setActiveChatPairId(null);
    };
  }, [pairRequest.id, setActiveChatPairId, markChatSeen]);

  // Initial load + instant Socket.io messages + 10s resilience sync
  useEffect(() => {
    let isMounted = true;

    const fetchMsgs = async () => {
      const data = await api.getMessages(pairRequest.id);
      if (isMounted) {
        setMessages((prev) => {
          if (JSON.stringify(prev) !== JSON.stringify(data)) {
            return data;
          }
          return prev;
        });
        setIsLoading(false);
        markChatSeen(pairRequest.id);
      }
    };

    fetchMsgs();

    const socket = getSocket();
    const handleIncomingMessage = (msg: ChatMessage) => {
      if (msg.pairRequestId !== pairRequest.id || !isMounted) return;
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        // Replace matching optimistic temp message from the same sender
        const filtered = prev.filter(
          (m) =>
            !(
              m.id.startsWith('temp_') &&
              m.senderId === msg.senderId &&
              m.text === msg.text
            )
        );
        return [...filtered, msg];
      });
      setIsLoading(false);
    };

    const handleSocketConnect = () => {
      socket?.emit('pair:join', pairRequest.id);
      fetchMsgs();
    };

    if (socket) {
      socket.emit('pair:join', pairRequest.id);
      socket.on('chat:message', handleIncomingMessage);
      socket.on('connect', handleSocketConnect);
    }

    const interval = setInterval(fetchMsgs, 10000);

    return () => {
      isMounted = false;
      clearInterval(interval);
      if (socket) {
        socket.emit('pair:leave', pairRequest.id);
        socket.off('chat:message', handleIncomingMessage);
        socket.off('connect', handleSocketConnect);
      }
    };
  }, [pairRequest.id]);

  // Scroll to bottom when messages update
  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 150);
    }
  }, [messages.length]);

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputText).trim();
    if (!text || isSending) return;

    setInputText('');
    setIsSending(true);

    // Optimistic UI update
    const optimisticMsg: ChatMessage = {
      id: `temp_${Date.now()}`,
      pairRequestId: pairRequest.id,
      senderId: user?.id || '',
      senderName: user?.name || 'You',
      text,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticMsg]);

    const sent = await api.sendMessage(pairRequest.id, text);
    if (sent) {
      setMessages((prev) => {
        if (prev.some((m) => m.id === sent.id)) {
          return prev.filter((m) => m.id !== optimisticMsg.id);
        }
        return prev.map((m) => (m.id === optimisticMsg.id ? sent : m));
      });
    } else {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticMsg.id));
    }

    setIsSending(false);
  };

  const handleQuickChip = (template: string) => {
    setInputText(template);
  };

  const formatTime = (dateInput: string | Date) => {
    try {
      const d = new Date(dateInput);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const renderMessageItem = ({ item }: { item: ChatMessage }) => {
    const isMe = item.senderId === user?.id;

    return (
      <View
        style={[
          styles.messageRow,
          isMe ? styles.messageRowMe : styles.messageRowPartner,
        ]}
      >
        <View
          style={[
            styles.messageBubble,
            isMe
              ? [
                  styles.bubbleMe,
                  {
                    backgroundColor: colors.primaryAccent,
                    borderColor: colors.primaryAccent,
                  },
                ]
              : [
                  styles.bubblePartner,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.surfaceBorder,
                  },
                ],
          ]}
        >
          {!isMe && (
            <Text style={[styles.senderHeader, { color: colors.accentText }]}>
              {item.senderName}
            </Text>
          )}
          <Text
            style={[
              styles.messageText,
              isMe
                ? { color: colors.buttonText }
                : { color: colors.textPrimary },
            ]}
          >
            {item.text}
          </Text>
          <Text
            style={[
              styles.timeText,
              isMe
                ? { color: colors.buttonText, opacity: 0.85 }
                : { color: colors.textMuted },
            ]}
          >
            {formatTime(item.createdAt)}
          </Text>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
      />

      {/* Top Header */}
      <View style={[styles.header, { borderBottomColor: colors.surfaceBorder }]}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn} activeOpacity={0.7}>
          <Text style={[styles.backText, { color: colors.accentText }]}>← Back</Text>
        </TouchableOpacity>

        <View style={styles.headerCenter}>
          <View style={styles.partnerRow}>
            <Text style={[styles.partnerTitle, { color: colors.textPrimary }]}>{partnerName}</Text>
            <View
              style={[
                styles.activeDot,
                {
                  backgroundColor:
                    pairRequest.status === 'accepted'
                      ? colors.status.active
                      : pairRequest.status === 'pending'
                      ? colors.status.pending
                      : colors.status.declined,
                },
              ]}
            />
          </View>
          <View style={styles.platformBadge}>
            <View style={[styles.platformDot, { backgroundColor: colors.primaryAccent }]} />
            <Text style={[styles.platformName, { color: colors.accentText }]}>
              {meta.name} Pool •{' '}
              {pairRequest.status === 'accepted'
                ? 'Active'
                : pairRequest.status.charAt(0).toUpperCase() + pairRequest.status.slice(1)}
            </Text>
          </View>
        </View>

        <View style={{ width: MIN_TOUCH + SP.sm }} />
      </View>

      {/* Cart-Pooling Synergy Card */}
      <View style={[styles.synergyCard, cardStyle(colors)]}>
        <View style={styles.synergyLeft}>
          <Text style={[styles.synergyTitle, { color: colors.accentText }]}>
            🤝 Order Pool Active
          </Text>
          <Text style={[styles.synergySubtitle, { color: colors.textSecondary }]}>
            Coordinate your items, split delivery, and exchange drop-off location.
          </Text>
        </View>
        <View
          style={[
            styles.platformLogoBadge,
            {
              backgroundColor: colors.sageSurface,
              borderColor: colors.sageBorder,
              borderWidth: 1,
            },
          ]}
        >
          <Text style={[styles.platformLogoText, { color: colors.accentText }]}>
            {meta.name[0]}
          </Text>
        </View>
      </View>

      {/* Quick Suggestion Chips */}
      <View style={styles.chipsContainer}>
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={QUICK_ACTIONS}
          keyExtractor={(item) => item.label}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[
                styles.chip,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.sageBorder,
                },
              ]}
              onPress={() => handleQuickChip(item.template)}
              activeOpacity={0.7}
            >
              <Text style={[styles.chipText, { color: colors.textSecondary }]}>{item.label}</Text>
            </TouchableOpacity>
          )}
          contentContainerStyle={{ paddingHorizontal: SP.lg, gap: SP.sm }}
        />
      </View>

      {/* Messages Thread */}
      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior={RNPlatform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={RNPlatform.OS === 'ios' ? 90 : 0}
      >
        {isLoading && messages.length === 0 ? (
          <View style={styles.centerContainer}>
            <ActivityIndicator size="small" color={colors.accentText} />
            <Text style={[styles.loadingText, { color: colors.textMuted }]}>
              Opening cart pool chat...
            </Text>
          </View>
        ) : messages.length === 0 ? (
          <View style={styles.emptyContainer}>
            <View style={{ marginBottom: 12 }}>
              <ChatIcon size={44} color={isDark ? colors.textPrimary : colors.accentText} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
              Chat started with {partnerName}!
            </Text>
            <Text style={[styles.emptyDesc, { color: colors.textSecondary }]}>
              Tell them what items to add from {meta.name} or share your drop details.
            </Text>
            <TouchableOpacity
              style={[styles.emptyAction, { backgroundColor: colors.primaryAccent }]}
              onPress={() => handleQuickChip('Hi! Want to combine our orders?')}
              activeOpacity={0.8}
            >
              <Text style={[styles.emptyActionText, { color: colors.buttonText }]}>Say hello</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            ref={flatListRef}
            data={messages}
            keyExtractor={(item) => item.id}
            renderItem={renderMessageItem}
            contentContainerStyle={styles.messagesList}
            showsVerticalScrollIndicator={false}
          />
        )}

        {/* Input Bar */}
        <View
          style={[
            styles.inputContainer,
            {
              backgroundColor: colors.surface,
              borderTopColor: colors.surfaceBorder,
            },
          ]}
        >
          <TextInput
            style={[
              styles.textInput,
              {
                backgroundColor: colors.surfaceLight,
                color: colors.textPrimary,
                borderColor: colors.surfaceBorder,
              },
            ]}
            value={inputText}
            onChangeText={setInputText}
            placeholder="Type items to add, drop flat, or UPI..."
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={300}
            returnKeyType="send"
            onSubmitEditing={() => handleSendMessage()}
          />

          <TouchableOpacity
            style={[
              styles.sendBtn,
              { backgroundColor: colors.surfaceLight },
              inputText.trim().length > 0 && {
                backgroundColor: colors.primaryAccent,
                shadowColor: colors.primaryAccent,
              },
            ]}
            onPress={() => handleSendMessage()}
            disabled={!inputText.trim() || isSending}
            activeOpacity={0.8}
          >
            {isSending ? (
              <ActivityIndicator size="small" color={colors.buttonText} />
            ) : (
              <Text style={[styles.sendIcon, { color: colors.buttonText }]}>➤</Text>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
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
    paddingBottom: SP.sm,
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
  headerCenter: {
    alignItems: 'center',
  },
  partnerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SP.sm,
  },
  partnerTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  activeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  platformBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SP.xs,
    marginTop: 2,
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
  synergyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: SP.lg,
    marginTop: SP.sm,
    padding: SP.lg,
  },
  synergyLeft: {
    flex: 1,
    paddingRight: SP.sm,
  },
  synergyTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  synergySubtitle: {
    ...TYPE.caption,
    marginTop: 2,
    lineHeight: 16,
  },
  platformLogoBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  platformLogoText: {
    fontSize: 16,
    fontWeight: '700',
  },
  chipsContainer: {
    paddingVertical: SP.sm,
  },
  chip: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingHorizontal: SP.lg,
    borderRadius: R.pill,
    borderWidth: 1,
  },
  chipText: {
    ...TYPE.caption,
    fontWeight: '600',
  },
  keyboardContainer: {
    flex: 1,
  },
  messagesList: {
    paddingHorizontal: SP.lg,
    paddingVertical: SP.sm,
    gap: SP.sm,
  },
  messageRow: {
    flexDirection: 'row',
    marginVertical: 2,
  },
  messageRowMe: {
    justifyContent: 'flex-end',
  },
  messageRowPartner: {
    justifyContent: 'flex-start',
  },
  messageBubble: {
    maxWidth: '78%',
    paddingHorizontal: SP.lg,
    paddingVertical: SP.md,
    borderRadius: R.lg,
  },
  bubbleMe: {
    borderWidth: 1,
    borderBottomRightRadius: 4,
  },
  bubblePartner: {
    borderWidth: 1,
    borderBottomLeftRadius: 4,
  },
  senderHeader: {
    ...TYPE.caption,
    fontWeight: '700',
    marginBottom: 2,
  },
  messageText: {
    ...TYPE.body,
    lineHeight: 20,
  },
  timeText: {
    ...TYPE.caption,
    marginTop: SP.xs,
    alignSelf: 'flex-end',
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SP.sm,
  },
  loadingText: {
    ...TYPE.caption,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SP.xl,
  },
  emptyEmoji: {
    fontSize: 40,
    marginBottom: SP.sm,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyDesc: {
    ...TYPE.caption,
    textAlign: 'center',
    marginTop: SP.sm,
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
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SP.lg,
    paddingVertical: SP.sm,
    borderTopWidth: 1,
    gap: SP.sm,
  },
  textInput: {
    flex: 1,
    minHeight: MIN_TOUCH,
    borderRadius: R.pill,
    paddingHorizontal: SP.lg,
    paddingVertical: SP.md,
    ...TYPE.body,
    maxHeight: 100,
    borderWidth: 1,
  },
  sendBtn: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    borderRadius: MIN_TOUCH / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendIcon: {
    fontSize: 16,
    fontWeight: '700',
    marginLeft: 2,
  },
});
