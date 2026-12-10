import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { SCRIM } from '../../theme/spacing';

interface Props {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Shared bottom-sheet shell: dimmed backdrop, slide-up, drag-handle to close, backdrop tap to close.
 * Uses the JS-driven Animated API on purpose (no native driver, no Modal "slide"), so layout never
 * depends on the reanimated / new-architecture native animation path.
 */
export const SheetModal: React.FC<Props> = ({ visible, onClose, children }) => {
  const { colors } = useTheme();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const progress = useRef(new Animated.Value(0)).current; // 0 hidden, 1 shown
  const drag = useRef(new Animated.Value(0)).current;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      drag.setValue(0);
      Animated.timing(progress, { toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    } else if (mounted) {
      Animated.timing(progress, { toValue: 0, duration: 180, easing: Easing.in(Easing.cubic), useNativeDriver: false }).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderMove: (_e, g) => drag.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_e, g) => {
          if (g.dy > 90 || g.vy > 0.9) closeRef.current();
          else Animated.spring(drag, { toValue: 0, useNativeDriver: false }).start();
        },
      }),
    [drag]
  );

  const translateY = Animated.add(
    progress.interpolate({ inputRange: [0, 1], outputRange: [screenH, 0] }),
    drag
  );

  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View
        style={{ width: screenW, height: screenH }}
        onLayout={(e) => { if (__DEV__) console.log('[SheetModal] root layout', e.nativeEvent.layout); }}
      >
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: SCRIM, opacity: progress }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        </Animated.View>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.kav, { width: screenW, height: screenH }]} pointerEvents="box-none">
          <Animated.View
            style={[styles.sheet, { width: screenW, maxHeight: Math.round(screenH * 0.85), backgroundColor: colors.surface, borderColor: colors.surfaceBorder, transform: [{ translateY }] }]}
            onLayout={(e) => { if (__DEV__) console.log('[SheetModal] sheet layout', e.nativeEvent.layout); }}
          >
            <View {...pan.panHandlers} style={styles.handleArea}>
              <View style={[styles.handle, { backgroundColor: colors.surfaceBorder }]} />
            </View>
            {children}
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  kav: { position: 'absolute', left: 0, top: 0, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  handleArea: { alignItems: 'center', height: 28, justifyContent: 'center' },
  handle: { width: 40, height: 4, borderRadius: 2 },
});
