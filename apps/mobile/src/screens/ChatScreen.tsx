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
import { RADIUS, SPACING } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { ChatIcon } from '../components/AppIcons';
import { api, CURRENT_USER } from '../services/api';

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
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const flatListRef = useRef<FlatList>(null);

  const isRequester = pairRequest.requesterId === CURRENT_USER.id;
  const partnerName = isRequester
    ? pairRequest.targetUserName || 'Partner'
    : pairRequest.requesterName;
  const meta = PLATFORMS[pairRequest.platform] || PLATFORMS.blinkit;

  // Initial load & Polling for real-time messages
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
      }
    };

    fetchMsgs();
    const interval = setInterval(fetchMsgs, 2000);

    return () => {
      isMounted = false;
      clearInterval(interval);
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
      senderId: CURRENT_USER.id,
      senderName: CURRENT_USER.name,
      text,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticMsg]);

    const sent = await api.sendMessage(pairRequest.id, text);
    if (sent) {
      // Replace optimistic message or re-sync
      const latest = await api.getMessages(pairRequest.id);
      setMessages(latest);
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
    const isMe = item.senderId === CURRENT_USER.id;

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
                    backgroundColor: colors.sageSurface,
                    borderColor: colors.sageBorder,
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
            <Text style={[styles.senderHeader, { color: colors.primaryAccent }]}>
              {item.senderName}
            </Text>
          )}
          <Text
            style={[
              styles.messageText,
              isMe
                ? { color: isDark ? '#FFFFFF' : colors.primaryAccent, fontWeight: '500' }
                : { color: colors.textPrimary },
            ]}
          >
            {item.text}
          </Text>
          <Text
            style={[
              styles.timeText,
              isMe
                ? { color: colors.sageLight }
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
          <Text style={[styles.backText, { color: colors.primaryAccent }]}>← Back</Text>
        </TouchableOpacity>

        <View style={styles.headerCenter}>
          <View style={styles.partnerRow}>
            <Text style={[styles.partnerTitle, { color: colors.textPrimary }]}>{partnerName}</Text>
            <View style={[styles.activeDot, { backgroundColor: colors.status.active }]} />
          </View>
          <View style={styles.platformBadge}>
            <View style={[styles.platformDot, { backgroundColor: colors.primaryAccent }]} />
            <Text style={[styles.platformName, { color: colors.primaryAccent }]}>
              {meta.name} Pool Active
            </Text>
          </View>
        </View>

        <View style={{ width: 60 }} />
      </View>

      {/* Cart-Pooling Synergy Card */}
      <View
        style={[
          styles.synergyCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.surfaceBorder,
          },
        ]}
      >
        <View style={styles.synergyLeft}>
          <Text style={[styles.synergyTitle, { color: colors.primaryAccent }]}>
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
          <Text style={[styles.platformLogoText, { color: colors.primaryAccent }]}>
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
          contentContainerStyle={{ paddingHorizontal: SPACING.md, gap: 8 }}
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
            <ActivityIndicator size="small" color={colors.primaryAccent} />
            <Text style={[styles.loadingText, { color: colors.textMuted }]}>
              Opening cart pool chat...
            </Text>
          </View>
        ) : messages.length === 0 ? (
          <View style={styles.emptyContainer}>
            <View style={{ marginBottom: 12 }}>
              <ChatIcon size={44} color={isDark ? '#FFFFFF' : colors.primaryAccent} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
              Chat started with {partnerName}!
            </Text>
            <Text style={[styles.emptyDesc, { color: colors.textSecondary }]}>
              Tell them what items to add from {meta.name} or share your drop details.
            </Text>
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
    paddingHorizontal: SPACING.md,
    paddingTop: 6,
    paddingBottom: SPACING.sm,
    borderBottomWidth: 1,
  },
  backBtn: {
    paddingVertical: 6,
    paddingHorizontal: 8,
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
    gap: 6,
  },
  partnerTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  activeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  platformBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  platformDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  platformName: {
    fontSize: 11,
    fontWeight: '700',
  },
  synergyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: SPACING.md,
    marginTop: SPACING.sm,
    padding: SPACING.sm + 4,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  synergyLeft: {
    flex: 1,
    paddingRight: 8,
  },
  synergyTitle: {
    fontSize: 12,
    fontWeight: '800',
  },
  synergySubtitle: {
    fontSize: 11,
    marginTop: 2,
    lineHeight: 15,
  },
  platformLogoBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  platformLogoText: {
    fontSize: 16,
    fontWeight: '900',
  },
  chipsContainer: {
    paddingVertical: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 11,
    fontWeight: '600',
  },
  keyboardContainer: {
    flex: 1,
  },
  messagesList: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: 10,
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
    maxWidth: '82%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADIUS.lg,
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
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 2,
  },
  messageText: {
    fontSize: 14,
    lineHeight: 20,
  },
  timeText: {
    fontSize: 10,
    marginTop: 4,
    alignSelf: 'flex-end',
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loadingText: {
    fontSize: 12,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  emptyEmoji: {
    fontSize: 40,
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyDesc: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderTopWidth: 1,
    gap: 8,
  },
  textInput: {
    flex: 1,
    borderRadius: RADIUS.full,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 14,
    maxHeight: 100,
    borderWidth: 1,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendIcon: {
    fontSize: 16,
    fontWeight: '900',
    marginLeft: 2,
  },
});
