import React, { useEffect, useRef, useState } from 'react';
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
  Animated,
  Easing,
  PanResponder,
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

const INITIAL_SLIDE_OFFSET = 520;
const USE_NATIVE_DRIVER = RNPlatform.OS !== 'web';

/**
 * Shared bottom sheet: radius 16 top corners, interactive drag handle, header with title left and close right,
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
  const [isDragging, setIsDragging] = useState(false);

  const translateY = useRef(new Animated.Value(INITIAL_SLIDE_OFFSET)).current;
  const backdropAnim = useRef(new Animated.Value(0)).current;
  const sheetHeightRef = useRef(0);
  const isClosingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const dragBackdropFactor = useRef(
    translateY.interpolate({
      inputRange: [0, 340],
      outputRange: [1, 0],
      extrapolate: 'clamp',
    })
  ).current;

  const effectiveBackdropOpacity = useRef(
    Animated.multiply(backdropAnim, dragBackdropFactor)
  ).current;

  useEffect(() => {
    if (visible) {
      isClosingRef.current = false;
      setIsDragging(false);
      translateY.stopAnimation();
      backdropAnim.stopAnimation();
      translateY.setValue(Math.max(sheetHeightRef.current, INITIAL_SLIDE_OFFSET));
      backdropAnim.setValue(0);

      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: USE_NATIVE_DRIVER,
          damping: 26,
          stiffness: 280,
          mass: 0.9,
        }),
        Animated.timing(backdropAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]).start();
    } else {
      isClosingRef.current = false;
      setIsDragging(false);
      translateY.setValue(INITIAL_SLIDE_OFFSET);
      backdropAnim.setValue(0);
    }
  }, [visible, translateY, backdropAnim]);

  const animateClose = () => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    setIsDragging(false);
    translateY.stopAnimation();
    backdropAnim.stopAnimation();

    const dismissTarget = Math.max(sheetHeightRef.current + 40, INITIAL_SLIDE_OFFSET);

    Animated.parallel([
      Animated.timing(translateY, {
        toValue: dismissTarget,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(backdropAnim, {
        toValue: 0,
        duration: 180,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        onCloseRef.current();
      } else {
        isClosingRef.current = false;
      }
    });
  };

  const animateCloseRef = useRef(animateClose);
  animateCloseRef.current = animateClose;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !isClosingRef.current,
      onMoveShouldSetPanResponder: (_, gestureState) =>
        !isClosingRef.current && Math.abs(gestureState.dy) > 2,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        translateY.stopAnimation();
        setIsDragging(true);
      },
      onPanResponderMove: (_, gestureState) => {
        const nextY = Math.max(0, gestureState.dy);
        translateY.setValue(nextY);
      },
      onPanResponderRelease: (_, gestureState) => {
        setIsDragging(false);
        const dy = Math.max(0, gestureState.dy);
        const vy = gestureState.vy;
        const height = sheetHeightRef.current || 360;
        const dismissThreshold = Math.min(120, height * 0.28);

        if ((dy > dismissThreshold && vy >= -0.3) || (vy > 0.6 && dy > 24)) {
          animateCloseRef.current();
        } else {
          Animated.spring(translateY, {
            toValue: 0,
            useNativeDriver: USE_NATIVE_DRIVER,
            damping: 22,
            stiffness: 280,
            mass: 0.8,
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        setIsDragging(false);
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: USE_NATIVE_DRIVER,
          damping: 22,
          stiffness: 280,
          mass: 0.8,
        }).start();
      },
    })
  ).current;

  return (
    <Modal visible={visible} animationType="none" transparent onRequestClose={animateClose}>
      <KeyboardAvoidingView
        behavior={RNPlatform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <TouchableWithoutFeedback onPress={animateClose}>
          <Animated.View
            style={[StyleSheet.absoluteFill, styles.scrim, { opacity: effectiveBackdropOpacity }]}
          />
        </TouchableWithoutFeedback>

        <Animated.View
          onLayout={(e) => {
            sheetHeightRef.current = e.nativeEvent.layout.height;
          }}
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, borderColor: colors.surfaceBorder },
            { transform: [{ translateY }] },
          ]}
        >
          <View
            {...panResponder.panHandlers}
            style={styles.handleHitArea}
            hitSlop={{ top: 14, bottom: 8 }}
            accessibilityLabel="Drag down to close"
          >
            <View
              style={[
                styles.handle,
                {
                  backgroundColor: isDragging ? colors.primaryAccent : colors.surfaceBorder,
                  width: isDragging ? 48 : 40,
                },
              ]}
            />
          </View>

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
              onPress={animateClose}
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
        </Animated.View>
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
export const SheetInput = React.forwardRef<TextInput, TextInputProps>(({ style, onFocus, onBlur, ...rest }, ref) => {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      ref={ref}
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
});
SheetInput.displayName = 'SheetInput';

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
    justifyContent: 'flex-end',
  },
  scrim: {
    backgroundColor: SCRIM,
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
  handleHitArea: {
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: SP.sm + 2,
    paddingBottom: SP.md,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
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
