import React from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { MIN_TOUCH, R, SCRIM, SP } from '../../theme/spacing';
import type { ImagePayload } from '@bulkup/shared';
import type { UiMessage } from '../../hooks/useChat';
import { previewText } from './utils';

interface Props {
  message: UiMessage | null;
  mine: boolean;
  onClose: () => void;
  onReply: (m: UiMessage) => void;
  onCopy: (m: UiMessage) => void;
  onDelete: (m: UiMessage) => void;
}

export const MessageActionMenu: React.FC<Props> = ({ message, mine, onClose, onReply, onCopy, onDelete }) => {
  const { colors } = useTheme();
  if (!message) return null;
  const deleted = Boolean(message.deletedAt);
  const pending = message.status === 'sending';
  const canReply = !deleted && !pending && message.status !== 'failed';
  const canCopy =
    !deleted &&
    (message.type === 'image'
      ? Boolean((message.payload as ImagePayload | null)?.caption)
      : Boolean(message.text) || Boolean(message.payload));
  const canDelete = mine && !deleted;

  const Item: React.FC<{ icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void; danger?: boolean }> = ({
    icon,
    label,
    onPress,
    danger,
  }) => (
    <TouchableOpacity
      style={styles.item}
      onPress={() => {
        onClose();
        onPress();
      }}
      accessibilityRole="button"
    >
      <Ionicons name={icon} size={20} color={danger ? colors.status.declined : colors.textPrimary} />
      <Text style={[styles.itemText, { color: danger ? colors.status.declined : colors.textPrimary }]}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.scrim} onPress={onClose}>
        <Pressable
          style={[styles.menu, { backgroundColor: colors.surfaceElevated, borderColor: colors.surfaceBorder }]}
          onPress={() => {}}
        >
          <Text style={[styles.preview, { color: colors.textMuted }]} numberOfLines={2}>
            {previewText(message) || 'Message'}
          </Text>
          <View style={[styles.rule, { backgroundColor: colors.surfaceBorder }]} />
          {canReply && <Item icon="arrow-undo-outline" label="Reply" onPress={() => onReply(message)} />}
          {canCopy && <Item icon="copy-outline" label="Copy" onPress={() => onCopy(message)} />}
          {canDelete && <Item icon="trash-outline" label="Delete" danger onPress={() => onDelete(message)} />}
          {!canReply && !canCopy && !canDelete && (
            <Text style={[styles.itemText, { color: colors.textMuted, padding: SP.md }]}>No actions available</Text>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: SCRIM, alignItems: 'center', justifyContent: 'center', padding: SP.xl },
  menu: { width: '100%', maxWidth: 320, borderRadius: R.lg, borderWidth: 1, paddingVertical: SP.sm, overflow: 'hidden' },
  preview: { fontSize: 13, paddingHorizontal: SP.lg, paddingVertical: SP.sm },
  rule: { height: StyleSheet.hairlineWidth },
  item: { flexDirection: 'row', alignItems: 'center', gap: SP.md, minHeight: MIN_TOUCH, paddingHorizontal: SP.lg },
  itemText: { fontSize: 15, fontWeight: '500' },
});
