import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { MIN_TOUCH, SP } from '../../theme/spacing';
import { SheetModal } from './SheetModal';

interface Props {
  visible: boolean;
  title: string;
  onClose: () => void;
  onBack?: () => void;
  footer?: React.ReactNode;
  /** See SheetModal: the body handles the keyboard itself. */
  keyboardManaged?: boolean;
  children: React.ReactNode;
}

/** Bottom sheet in the same style as ShareSheet: radius 28 on top, drag handle, drag down to close. */
export const ChatSheet: React.FC<Props> = ({ visible, title, onClose, onBack, footer, keyboardManaged, children }) => {
  const { colors } = useTheme();
  return (
    <SheetModal visible={visible} onClose={onClose} footer={footer} keyboardManaged={keyboardManaged}>
      <View style={styles.titleRow}>
        {onBack && (
          <TouchableOpacity onPress={onBack} style={styles.back} accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={22} color={colors.textPrimary} />
          </TouchableOpacity>
        )}
        <Text style={[styles.title, { color: colors.textPrimary }]}>{title}</Text>
      </View>
      {children}
    </SheetModal>
  );
};

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', minHeight: MIN_TOUCH },
  back: { width: MIN_TOUCH, height: MIN_TOUCH, marginLeft: -SP.sm, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontWeight: '700' },
});
