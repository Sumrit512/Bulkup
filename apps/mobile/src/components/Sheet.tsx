import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TouchableWithoutFeedback,
  ScrollView,
  TextInput,
  TextInputProps,
  KeyboardAvoidingView,
  ActivityIndicator,
  Platform as RNPlatform,
} from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { MIN_TOUCH, R, SCRIM, SP, TYPE } from '../theme/spacing';

interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  titleIcon?: React.ReactNode;
  /** Sticky area under the scrolling body, usually a PrimaryButton. */
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Shared bottom sheet: radius 16 top corners, drag handle, header with title left and close right,
 * 16 padding, optional sticky footer.
 */
export const Sheet: React.FC<SheetProps> = ({
  visible,
  onClose,
  title,
  subtitle,
  titleIcon,
  footer,
  children,
}) => {
  const { colors } = useTheme();

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={RNPlatform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <TouchableWithoutFeedback onPress={onClose}>
          <View style={StyleSheet.absoluteFill} />
        </TouchableWithoutFeedback>

        <View
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, borderColor: colors.surfaceBorder },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: colors.surfaceBorder }]} />

          <View style={styles.header}>
            <View style={styles.headerText}>
              <View style={styles.titleRow}>
                {titleIcon}
                <Text style={[TYPE.title, { color: colors.textPrimary }]} numberOfLines={1}>
                  {title}
                </Text>
              </View>
              {subtitle ? (
                <Text
                  style={[TYPE.caption, styles.subtitle, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {subtitle}
                </Text>
              ) : null}
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              activeOpacity={0.7}
              accessibilityLabel="Close"
              accessibilityRole="button"
            >
              <View style={[styles.closeCircle, { backgroundColor: colors.surfaceLight }]}>
                <Text style={[styles.closeText, { color: colors.textSecondary }]}>✕</Text>
              </View>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.body}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>

          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

/** Section label: 11/600 uppercase, textSecondary. */
export const SheetLabel: React.FC<{ children: React.ReactNode; first?: boolean }> = ({
  children,
  first,
}) => {
  const { colors } = useTheme();
  return (
    <Text
      style={[TYPE.section, styles.label, first && { marginTop: 0 }, { color: colors.textSecondary }]}
    >
      {children}
    </Text>
  );
};

/** Input: surfaceLight bg, surfaceBorder, accent border on focus. */
export const SheetInput: React.FC<TextInputProps> = ({ style, onFocus, onBlur, ...rest }) => {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      placeholderTextColor={colors.textMuted}
      {...rest}
      onFocus={(e) => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        onBlur?.(e);
      }}
      style={[
        styles.input,
        {
          backgroundColor: colors.surfaceLight,
          color: colors.textPrimary,
          borderColor: focused ? colors.primaryAccent : colors.surfaceBorder,
        },
        style,
      ]}
    />
  );
};

/** Full-width accent button with buttonText. */
export const PrimaryButton: React.FC<{
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
}> = ({ label, onPress, disabled, loading }) => {
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.8}
      style={[styles.primary, { backgroundColor: colors.primaryAccent }, disabled && { opacity: 0.6 }]}
      accessibilityRole="button"
    >
      {loading ? (
        <ActivityIndicator size="small" color={colors.buttonText} />
      ) : (
        <Text style={[styles.primaryText, { color: colors.buttonText }]}>{label}</Text>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: SCRIM,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: R.lg,
    borderTopRightRadius: R.lg,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: SP.lg,
    paddingBottom: SP.lg,
    maxHeight: '88%',
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginTop: SP.sm,
    marginBottom: SP.xs,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SP.md,
  },
  headerText: { flex: 1, paddingRight: SP.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SP.sm },
  subtitle: { marginTop: 2 },
  closeBtn: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -SP.sm,
  },
  closeCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { fontSize: 14 },
  body: { flexGrow: 0 },
  label: { marginTop: SP.lg, marginBottom: SP.sm },
  input: {
    minHeight: MIN_TOUCH,
    borderRadius: R.card,
    borderWidth: 1,
    paddingHorizontal: SP.md,
    paddingVertical: SP.md,
    ...TYPE.body,
  },
  footer: { paddingTop: SP.md },
  primary: {
    minHeight: MIN_TOUCH,
    width: '100%',
    borderRadius: R.card,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SP.lg,
  },
  primaryText: { fontSize: 16, fontWeight: '700' },
});
