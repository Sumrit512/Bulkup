import React, { useEffect, useRef, useState } from 'react';
import { Animated, Keyboard, Platform, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { MIN_TOUCH, SP } from '../../theme/spacing';
import { ReplyPreview } from './ReplyPreview';
import { EmojiPanel } from './EmojiPanel';
import { SpringPressable, USE_NATIVE_DRIVER, useSpringEntrance } from './motion';

const DEFAULT_PANEL_HEIGHT = 280;
let lastKeyboardHeight = 0;

const LINE = 20;
const MAX_LINES = 5;
const V_PAD = 10;

interface Props {
  value: string;
  onChangeText: (t: string) => void;
  onSend: () => void;
  onPlus: () => void;
  onPhoto?: () => void;
  onBlur: () => void;
  reply?: { name: string; preview: string } | null;
  onCancelReply: () => void;
  maxLength?: number;
  emojiOpen: boolean;
  onEmojiOpenChange: (open: boolean) => void;
}

export const Composer: React.FC<Props> = ({ value, onChangeText, onSend, onPlus, onPhoto, onBlur, reply, onCancelReply, maxLength = 2000, emojiOpen, onEmojiOpenChange }) => {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<TextInput>(null);
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [panelHeight, setPanelHeight] = useState(lastKeyboardHeight || DEFAULT_PANEL_HEIGHT);

  // Remember the real keyboard height so the emoji panel matches it.
  useEffect(() => {
    const evt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const sub = Keyboard.addListener(evt, (e) => {
      lastKeyboardHeight = e.endCoordinates.height;
      setPanelHeight(lastKeyboardHeight);
    });
    return () => sub.remove();
  }, []);

  const toggleEmoji = () => {
    if (emojiOpen) {
      onEmojiOpenChange(false);
      inputRef.current?.focus();
    } else {
      onEmojiOpenChange(true);
      Keyboard.dismiss();
    }
  };

  const insertEmoji = (emoji: string) => {
    const start = Math.min(selection.start, value.length);
    const end = Math.min(selection.end, value.length);
    const next = value.slice(0, start) + emoji + value.slice(end);
    if (next.length > maxLength) return;
    onChangeText(next);
    const pos = start + emoji.length;
    setSelection({ start: pos, end: pos });
  };

  const backspace = () => {
    const { start, end } = selection;
    if (start !== end) {
      onChangeText(value.slice(0, Math.min(start, end)) + value.slice(Math.max(start, end)));
      setSelection({ start: Math.min(start, end), end: Math.min(start, end) });
      return;
    }
    if (start === 0) return;
    // drop one code point plus any joiners / variation selectors that trail it
    const before = Array.from(value.slice(0, start));
    while (before.length && /[\uFE0F\u200D]/.test(before[before.length - 1])) before.pop();
    before.pop();
    const head = before.join('');
    onChangeText(head + value.slice(start));
    setSelection({ start: head.length, end: head.length });
  };
  const hasText = value.trim().length > 0;
  const sendPop = useRef(new Animated.Value(1)).current;
  const prevHasText = useRef(hasText);
  useEffect(() => {
    if (hasText && !prevHasText.current) {
      sendPop.setValue(0.8);
      Animated.spring(sendPop, {
        toValue: 1,
        friction: 5,
        tension: 150,
        useNativeDriver: USE_NATIVE_DRIVER,
      }).start();
    }
    prevHasText.current = hasText;
  }, [hasText, sendPop]);
  const emojiMotion = useSpringEntrance(emojiOpen, {
    offsetY: 22,
    initialScale: 0.98,
    friction: 7.5,
    tension: 95,
    duration: 150,
  });
  const maxH = LINE * MAX_LINES + V_PAD * 2;

  return (
    <View style={{ backgroundColor: colors.background }}>
      {reply && <ReplyPreview name={reply.name} preview={reply.preview} onCancel={onCancelReply} />}
      <View style={styles.row}>
        <SpringPressable
          onPress={onPlus}
          pressScale={0.9}
          contentStyle={[styles.round, { backgroundColor: colors.sageSurface }]}
          accessibilityRole="button"
          accessibilityLabel="Share items, location or payment"
        >
          <Ionicons name="add" size={26} color={colors.accentText} />
        </SpringPressable>

        <View
          style={[
            styles.field,
            {
              backgroundColor: colors.surface,
              borderColor: focused || emojiOpen ? colors.primaryAccent : colors.surfaceBorder,
              minHeight: MIN_TOUCH,
            },
          ]}
        >
          <TouchableOpacity onPress={toggleEmoji} hitSlop={{ top: 12, bottom: 12, left: 8, right: 4 }} style={styles.smiley} accessibilityRole="button" accessibilityLabel={emojiOpen ? 'Show keyboard' : 'Show emoji'}>
            <Ionicons name={emojiOpen ? 'keypad-outline' : 'happy-outline'} size={22} color={emojiOpen ? colors.accentText : colors.textMuted} />
          </TouchableOpacity>
          <TextInput
            ref={inputRef}
            value={value}
            onChangeText={onChangeText}
            onFocus={() => {
              setFocused(true);
              if (emojiOpen) onEmojiOpenChange(false);
            }}
            onSelectionChange={(e) => setSelection(e.nativeEvent.selection)}
            selection={selection}
            onBlur={() => {
              setFocused(false);
              onBlur();
            }}
            placeholder="Message"
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={maxLength}
            style={[
              styles.input,
              { color: colors.textPrimary, minHeight: MIN_TOUCH - 3, maxHeight: maxH },
              Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
            ]}
            selectionColor={colors.primaryAccent}
            textAlignVertical="center"
          />
          {!hasText && onPhoto && (
            <TouchableOpacity
              onPress={onPhoto}
              hitSlop={{ top: 12, bottom: 12, left: 6, right: 8 }}
              style={styles.cameraBtn}
              accessibilityRole="button"
              accessibilityLabel="Send photo"
            >
              <Ionicons name="camera-outline" size={22} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        <Animated.View style={{ transform: [{ scale: sendPop }] }}>
          <SpringPressable
            onPress={onSend}
            disabled={!hasText}
            pressScale={0.9}
            contentStyle={[
              styles.round,
              hasText
                ? { backgroundColor: colors.primaryAccent }
                : { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.surfaceBorder },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Send"
            accessibilityState={{ disabled: !hasText }}
          >
            <Ionicons name="send" size={20} color={hasText ? colors.buttonText : colors.textMuted} />
          </SpringPressable>
        </Animated.View>
      </View>
      {emojiOpen && (
        <Animated.View
          style={{
            opacity: emojiMotion.opacity,
            transform: [{ translateY: emojiMotion.translateY }, { scale: emojiMotion.scale }],
          }}
        >
          <EmojiPanel height={panelHeight} onPick={insertEmoji} onBackspace={backspace} />
        </Animated.View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: SP.sm, paddingHorizontal: SP.sm, paddingVertical: SP.sm },
  round: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: MIN_TOUCH / 2, alignItems: 'center', justifyContent: 'center' },
  field: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', borderRadius: 24, borderWidth: 1.5, paddingLeft: SP.md, paddingRight: SP.sm },
  smiley: { height: MIN_TOUCH - 3, justifyContent: 'center', paddingRight: SP.sm },
  cameraBtn: { height: MIN_TOUCH - 3, justifyContent: 'center', paddingLeft: SP.sm, paddingRight: SP.xs },
  input: { flex: 1, fontSize: 15, lineHeight: LINE, paddingTop: V_PAD, paddingBottom: V_PAD, paddingHorizontal: 0 },
});
