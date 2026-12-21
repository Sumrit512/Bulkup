import React from 'react';
import { Modal, Platform, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../context/ThemeContext';
import { MIN_TOUCH, SP } from '../../../theme/spacing';
import { KeyboardFormHandle, KeyboardSheetBody } from './KeyboardSheetBody';

const TOP = Platform.OS === 'android' ? StatusBar.currentHeight ?? 24 : 48;

/**
 * Full-screen page for long forms (the quote): title bar, scrolling body, pinned button.
 * A page has no sheet to shrink, so keyboard handling cannot go wrong the way it can for a bottom sheet.
 */
export const OrderFormPage = React.forwardRef<
  KeyboardFormHandle,
  { visible: boolean; title: string; onClose: () => void; fields?: string[]; footer?: React.ReactNode; children: React.ReactNode }
>(({ visible, title, onClose, fields, footer, children }, ref) => {
  const { colors } = useTheme();
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View collapsable={false} style={[styles.page, { backgroundColor: colors.background, paddingTop: TOP }]}>
        <View style={[styles.bar, { borderBottomColor: colors.surfaceBorder }]}>
          <TouchableOpacity onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={1}>
            {title}
          </Text>
        </View>
        <View style={styles.body}>
          <KeyboardSheetBody ref={ref} fullScreen fields={fields} footer={footer}>
            {children}
          </KeyboardSheetBody>
        </View>
      </View>
    </Modal>
  );
});
OrderFormPage.displayName = 'OrderFormPage';

const styles = StyleSheet.create({
  page: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: SP.xs },
  close: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontWeight: '700', flex: 1, marginLeft: SP.xs },
  body: { flex: 1, paddingHorizontal: SP.lg, paddingTop: SP.sm, paddingBottom: SP.sm },
});
