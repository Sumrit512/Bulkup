import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, NativeScrollEvent, NativeSyntheticEvent, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { R } from '../../theme/spacing';
import type { UiMessage } from '../../hooks/useChat';
import { MessageBubble } from './MessageBubble';
import { TypingBubble } from './TypingBubble';
import { ScrollToBottomButton } from './ScrollToBottomButton';
import { DotPattern } from './DotPattern';
import { ListRow, buildRows } from './utils';

export interface MessageListHandle {
  scrollToBottom: () => void;
  scrollToMessage: (id: string) => void;
}

interface Props {
  messages: UiMessage[];
  myId: string;
  partnerName: string;
  partnerTyping: boolean;
  loading: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  onReply: (m: UiMessage) => void;
  onLongPress: (m: UiMessage) => void;
  onRetry: (m: UiMessage) => void;
}

const SHOW_BUTTON_AFTER = 300;

export const MessageList = forwardRef<MessageListHandle, Props>(
  ({ messages, myId, partnerName, partnerTyping, loading, loadingOlder, onLoadOlder, onReply, onLongPress, onRetry }, ref) => {
    const { colors } = useTheme();
    const listRef = useRef<FlatList<ListRow>>(null);
    const [scrolledUp, setScrolledUp] = useState(false);
    const scrolledUpRef = useRef(false);
    const [unread, setUnread] = useState(0);

    const rows = useMemo(() => buildRows(messages, myId), [messages, myId]);
    const byId = useMemo(() => {
      const m = new Map<string, UiMessage>();
      messages.forEach((x) => m.set(x.id, x));
      return m;
    }, [messages]);

    // Only messages newer than what was on screen when history first loaded get the entry animation.
    const baselineTs = useRef<number | null>(null);
    useEffect(() => {
      if (!loading && baselineTs.current === null) {
        const last = messages[messages.length - 1];
        baselineTs.current = last ? new Date(last.createdAt).getTime() : 0;
      }
    }, [loading, messages]);

    // Count partner messages that arrive while scrolled up.
    const lastKey = useRef<string | null>(null);
    useEffect(() => {
      const last = messages[messages.length - 1];
      const key = last ? last.clientId || last.id : null;
      if (key && key !== lastKey.current && lastKey.current !== null && last.senderId !== myId && scrolledUpRef.current) {
        setUnread((n) => n + 1);
      }
      lastKey.current = key;
    }, [messages, myId]);

    const scrollToBottom = useCallback(() => {
      listRef.current?.scrollToOffset({ offset: 0, animated: true });
      setUnread(0);
    }, []);

    const scrollToMessage = useCallback(
      (id: string) => {
        const index = rows.findIndex((r) => r.kind === 'msg' && r.message.id === id);
        if (index >= 0) listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 });
      },
      [rows]
    );

    useImperativeHandle(ref, () => ({ scrollToBottom, scrollToMessage }), [scrollToBottom, scrollToMessage]);

    const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const up = e.nativeEvent.contentOffset.y > SHOW_BUTTON_AFTER;
      if (up !== scrolledUpRef.current) {
        scrolledUpRef.current = up;
        setScrolledUp(up);
        if (!up) setUnread(0);
      }
    };

    const renderItem = useCallback(
      ({ item }: { item: ListRow }) => {
        if (item.kind === 'date') {
          return (
            <View style={styles.dateWrap}>
              <View style={[styles.datePill, { backgroundColor: colors.surface, borderColor: colors.surfaceBorder }]}>
                <Text style={[styles.dateText, { color: colors.textSecondary }]}>{item.label}</Text>
              </View>
            </View>
          );
        }
        const m = item.message;
        const animateIn = baselineTs.current !== null && new Date(m.createdAt).getTime() > baselineTs.current;
        return (
          <MessageBubble
            message={m}
            mine={item.mine}
            myId={myId}
            firstInGroup={item.firstInGroup}
            lastInGroup={item.lastInGroup}
            partnerName={partnerName}
            replyTarget={m.replyTo ? byId.get(m.replyTo) : undefined}
            animateIn={animateIn}
            onReply={onReply}
            onLongPress={onLongPress}
            onRetry={onRetry}
            onJumpTo={scrollToMessage}
          />
        );
      },
      [colors, myId, partnerName, byId, onReply, onLongPress, onRetry, scrollToMessage]
    );

    return (
      <View style={styles.wrap}>
        <DotPattern />
        <FlatList
          ref={listRef}
          inverted
          data={rows}
          keyExtractor={(r) => r.key}
          renderItem={renderItem}
          onScroll={onScroll}
          scrollEventThrottle={32}
          onEndReached={onLoadOlder}
          onEndReachedThreshold={0.4}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={partnerTyping ? <TypingBubble /> : <View style={{ height: 8 }} />}
          ListFooterComponent={
            loadingOlder ? <ActivityIndicator style={{ margin: 12 }} color={colors.primaryAccent} /> : <View style={{ height: 8 }} />
          }
          onScrollToIndexFailed={(info) => {
            listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: true });
            setTimeout(() => listRef.current?.scrollToIndex({ index: info.index, animated: true, viewPosition: 0.5 }), 250);
          }}
          initialNumToRender={18}
          windowSize={9}
        />
        <ScrollToBottomButton visible={scrolledUp} unread={unread} onPress={scrollToBottom} />
      </View>
    );
  }
);

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  dateWrap: { alignItems: 'center', marginVertical: 10 },
  datePill: { borderRadius: R.pill, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 4 },
  dateText: { fontSize: 12, fontWeight: '500' },
});
