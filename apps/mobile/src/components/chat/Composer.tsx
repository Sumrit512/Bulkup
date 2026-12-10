import React, { useRef, useState } from 'react';
import { Platform, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { MIN_TOUCH, SP } from '../../theme/spacing';
import { ReplyPreview } from './ReplyPreview';

const LINE = 20;
const MAX_LINES = 5;
const V_PAD = 10;

interface Props {
  value: string;
  onChangeText: (t: string) => void;
  onSend: () => void;
  onPlus: () => void;
  onBlur: () => void;
  reply?: { name: string; preview: string } | null;
  onCancelReply: () => void;
  maxLength?: number;
}

export const Composer: React.FC<Props> = ({ value, onChangeText, onSend, onPlus, onBlur, reply, onCancelReply, maxLength = 2000 }) => {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<TextInput>(null);
  const hasText = value.trim().length > 0;
  const maxH = LINE * MAX_LINES + V_PAD * 2;

  return (
    <View style={{ backgroundColor: colors.background }}>
      {reply && <ReplyPreview name={reply.name} preview={reply.preview} onCancel={onCancelReply} />}
      <View style={styles.row}>
        <TouchableOpacity
          onPress={onPlus}
          style={[styles.round, { backgroundColor: colors.sageSurface }]}
          accessibilityRole="button"
          accessibilityLabel="Share items, location or payment"
        >
          <Ionicons name="add" size={26} color={colors.accentText} />
        </TouchableOpacity>

        <View
          style={[
            styles.field,
            {
              backgroundColor: colors.surface,
              borderColor: focused ? colors.primaryAccent : colors.surfaceBorder,
              minHeight: MIN_TOUCH,
            },
          ]}
        >
          <TouchableOpacity onPress={() => inputRef.current?.focus()} hitSlop={{ top: 12, bottom: 12, left: 8, right: 4 }} style={styles.smiley} accessibilityElementsHidden>
            <Ionicons name="happy-outline" size={22} color={colors.textMuted} />
          </TouchableOpacity>
          <TextInput
            ref={inputRef}
            value={value}
            onChangeText={onChangeText}
            onFocus={() => setFocused(true)}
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
        </View>

        <TouchableOpacity
          onPress={onSend}
          disabled={!hasText}
          style={[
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
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: SP.sm, paddingHorizontal: SP.sm, paddingVertical: SP.sm },
  round: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: MIN_TOUCH / 2, alignItems: 'center', justifyContent: 'center' },
  field: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', borderRadius: 24, borderWidth: 1.5, paddingLeft: SP.md, paddingRight: SP.sm },
  smiley: { height: MIN_TOUCH - 3, justifyContent: 'center', paddingRight: SP.sm },
  input: { flex: 1, fontSize: 15, lineHeight: LINE, paddingTop: V_PAD, paddingBottom: V_PAD, paddingHorizontal: 0 },
});
