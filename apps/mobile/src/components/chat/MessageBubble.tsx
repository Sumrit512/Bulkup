import React, { useMemo, useRef } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import type { UiMessage } from '../../hooks/useChat';
import { MessageTicks } from './MessageTicks';
import { ItemsCard } from './cards/ItemsCard';
import { LocationCard } from './cards/LocationCard';
import { UpiCard } from './cards/UpiCard';
import { StatusCard } from './cards/StatusCard';
import { SplitCard } from './cards/SplitCard';
import { ImageCard } from './cards/ImageCard';
import { ReviewCard } from './cards/ReviewCard';
import { OrderMessageCard } from './order/OrderMessageCard';
import { isOrderMessageType } from '@bulkup/shared';
import { formatTime, previewText } from './utils';
import { USE_NATIVE_DRIVER, useSpringEntrance } from './motion';

const SWIPE_THRESHOLD = 60;
const RADIUS = 16;
const TAIL = 4;

interface Props {
  message: UiMessage;
  mine: boolean;
  myId: string;
  firstInGroup: boolean;
  lastInGroup: boolean;
  partnerName: string;
  replyTarget?: UiMessage;
  animateIn?: boolean;
  onReply: (m: UiMessage) => void;
  onLongPress: (m: UiMessage) => void;
  onRetry: (m: UiMessage) => void;
  onJumpTo: (messageId: string) => void;
}

const CARD_TYPES = ['items', 'location', 'upi', 'status', 'split', 'image', 'review'];

export const MessageBubble: React.FC<Props> = React.memo(
  ({ message, mine, myId, firstInGroup, lastInGroup, partnerName, replyTarget, animateIn, onReply, onLongPress, onRetry, onJumpTo }) => {
    const { colors } = useTheme();
    const deleted = Boolean(message.deletedAt);
    const isCard = !deleted && (CARD_TYPES.includes(message.type || 'text') || isOrderMessageType(message.type)) && !!message.payload;

    // Spring entrance + soft tactile press squish
    const { opacity: enterOpacity, translateY: enterY, scale: enterScale } = useSpringEntrance(
      Boolean(animateIn),
      { offsetY: 18, initialScale: 0.92, friction: 6.5, tension: 95, duration: 180 }
    );
    const pressScale = useRef(new Animated.Value(1)).current;
    const springPress = (toValue: number, friction = 6, tension = 160) => {
      Animated.spring(pressScale, {
        toValue,
        friction,
        tension,
        useNativeDriver: USE_NATIVE_DRIVER,
      }).start();
    };

    // swipe right to reply
    const dx = useRef(new Animated.Value(0)).current;
    const replyRef = useRef(() => {});
    replyRef.current = () => onReply(message);
    const canReply = !deleted && message.status !== 'sending' && message.status !== 'failed';
    const canReplyRef = useRef(canReply);
    canReplyRef.current = canReply;

    const pan = useMemo(
      () =>
        PanResponder.create({
          onMoveShouldSetPanResponder: (_e, g) =>
            canReplyRef.current && g.dx > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
          onPanResponderMove: (_e, g) => dx.setValue(Math.max(0, Math.min(g.dx, 90))),
          onPanResponderRelease: (_e, g) => {
            if (g.dx >= SWIPE_THRESHOLD) replyRef.current();
            Animated.spring(dx, { toValue: 0, useNativeDriver: true, bounciness: 6 }).start();
          },
          onPanResponderTerminate: () => Animated.spring(dx, { toValue: 0, useNativeDriver: true }).start(),
        }),
      [dx]
    );

    const bubbleBg = deleted ? colors.surface : mine ? colors.bubbleOwn : colors.surface;
    const textColor = deleted ? colors.textMuted : mine ? colors.buttonText : colors.textPrimary;
    const radius = {
      borderTopLeftRadius: RADIUS,
      borderTopRightRadius: RADIUS,
      borderBottomLeftRadius: !mine && lastInGroup ? TAIL : RADIUS,
      borderBottomRightRadius: mine && lastInGroup ? TAIL : RADIUS,
    };

    const renderBody = () => {
      if (isCard) {
        const common = { message, mine };
        if (isOrderMessageType(message.type)) return <OrderMessageCard {...common} />;
        switch (message.type) {
          case 'items':
            return <ItemsCard {...common} />;
          case 'location':
            return <LocationCard {...common} />;
          case 'upi':
            return <UpiCard {...common} />;
          case 'status':
            return <StatusCard {...common} />;
          case 'split':
            return <SplitCard {...common} myId={myId} />;
          case 'review':
            return <ReviewCard {...common} />;
          case 'image':
            return <ImageCard {...common} onLongPress={() => onLongPress(message)} />;
        }
      }
      return (
        <View
          style={[
            styles.bubble,
            radius,
            { backgroundColor: bubbleBg },
            (!mine || deleted) && { borderWidth: 1, borderColor: colors.surfaceBorder },
          ]}
        >
          {!!message.replyTo && !deleted && (
            <TouchableOpacity
              onPress={() => onJumpTo(message.replyTo as string)}
              activeOpacity={0.7}
              style={[
                styles.quote,
                { borderLeftColor: mine ? colors.buttonText : colors.primaryAccent },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Go to replied message"
            >
              <View
                style={[StyleSheet.absoluteFill, { backgroundColor: mine ? colors.buttonText : colors.primaryAccent, opacity: 0.14 }]}
              />
              <Text style={[styles.quoteName, { color: mine ? colors.buttonText : colors.accentText }]} numberOfLines={1}>
                {replyTarget ? (replyTarget.senderId === myId ? 'You' : partnerName) : 'Message'}
              </Text>
              <Text style={[styles.quoteText, { color: textColor, opacity: 0.85 }]} numberOfLines={1}>
                {replyTarget ? previewText(replyTarget) : 'Original message'}
              </Text>
            </TouchableOpacity>
          )}
          {deleted ? (
            <View style={styles.deletedRow}>
              <Ionicons name="ban-outline" size={14} color={colors.textMuted} />
              <Text style={[styles.text, { color: textColor, fontStyle: 'italic' }]}>This message was deleted</Text>
            </View>
          ) : (
            <Text style={[styles.text, { color: textColor }]}>{message.text}</Text>
          )}
          <View style={styles.meta}>
            <Text style={[styles.time, { color: textColor, opacity: mine && !deleted ? 0.8 : 0.7 }]}>
              {formatTime(message.createdAt)}
            </Text>
            {mine && !deleted && <MessageTicks status={message.status} />}
          </View>
        </View>
      );
    };

    const failed = message.status === 'failed';

    if (message.type === 'system') {
      const who = mine ? 'You' : partnerName;
      const t = message.text || '';
      const line = t === 'left the pool'
        ? `${who} left the pool`
        : t.startsWith('cleared')
        ? `${who} cleared ${mine ? 'your' : 'their'} items`
        : `${who} updated ${mine ? 'your' : 'their'} items, ${t}`;
      return (
        <View style={styles.systemRow}>
          <View style={[styles.systemPill, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}>
            <Ionicons name="cart-outline" size={13} color={colors.accentText} />
            <Text style={[styles.systemText, { color: colors.textSecondary }]} numberOfLines={2}>
              {line}
            </Text>
          </View>
        </View>
      );
    }

    return (
      <Animated.View
        style={{
          opacity: enterOpacity,
          transform: [{ translateY: enterY }, { scale: enterScale }],
          marginTop: firstInGroup ? 8 : 3,
        }}
      >
        <View style={[styles.row, mine ? styles.rowMine : styles.rowPartner]}>
          <Animated.View
            style={[styles.replyIcon, { opacity: dx.interpolate({ inputRange: [0, SWIPE_THRESHOLD], outputRange: [0, 1], extrapolate: 'clamp' }) }]}
            pointerEvents="none"
          >
            <View style={[styles.replyCircle, { backgroundColor: colors.sageSurface }]}>
              <Ionicons name="arrow-undo" size={18} color={colors.accentText} />
            </View>
          </Animated.View>
          <Animated.View
            style={[styles.wrap, { transform: [{ translateX: dx }, { scale: pressScale }] }]}
            {...pan.panHandlers}
          >
            <Pressable
              onLongPress={() => onLongPress(message)}
              onPress={failed ? () => onRetry(message) : undefined}
              onPressIn={() => springPress(0.97, 7, 220)}
              onPressOut={() => springPress(1, 5, 130)}
              delayLongPress={300}
              accessibilityLabel={`${mine ? 'You' : partnerName}: ${previewText(message)}`}
            >
              {renderBody()}
            </Pressable>
            {failed && (
              <TouchableOpacity onPress={() => onRetry(message)} style={styles.retry} accessibilityRole="button">
                <Ionicons name="refresh" size={14} color={colors.status.declined} />
                <Text style={[styles.retryText, { color: colors.status.declined }]}>Tap to retry</Text>
              </TouchableOpacity>
            )}
          </Animated.View>
        </View>
      </Animated.View>
    );
  }
);

const styles = StyleSheet.create({
  systemRow: { alignItems: 'center', marginTop: 8, paddingHorizontal: 24 },
  systemPill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 5 },
  systemText: { fontSize: 12, flexShrink: 1 },
  row: { flexDirection: 'row', paddingHorizontal: 12 },
  rowMine: { justifyContent: 'flex-end' },
  rowPartner: { justifyContent: 'flex-start' },
  wrap: { maxWidth: '78%', alignItems: 'stretch' },
  bubble: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 5, minWidth: 72 },
  text: { fontSize: 15, lineHeight: 20 },
  deletedRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  meta: { flexDirection: 'row', alignSelf: 'flex-end', alignItems: 'center', gap: 3, marginTop: 1 },
  time: { fontSize: 10 },
  quote: {
    borderLeftWidth: 3,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginBottom: 6,
    overflow: 'hidden',
  },
  quoteName: { fontSize: 12, fontWeight: '700' },
  quoteText: { fontSize: 13 },
  replyIcon: { position: 'absolute', left: 12, top: 0, bottom: 0, justifyContent: 'center' },
  replyCircle: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  retry: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', gap: 4, minHeight: 28, marginTop: 2 },
  retryText: { fontSize: 12, fontWeight: '600' },
});
