import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Keyboard, Modal, PanResponder, Platform, Pressable, StatusBar, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { SCRIM } from '../../theme/spacing';

interface Props {
  visible: boolean;
  onClose: () => void;
  /** Pinned under the scrolling body, always visible above the keyboard. */
  footer?: React.ReactNode;
  /** The content (KeyboardSheetBody) measures the keyboard and fits itself: skip the lift and height cap done here. */
  keyboardManaged?: boolean;
  children: React.ReactNode;
}

/**
 * Shared bottom-sheet shell: dimmed backdrop, slide-up, drag-handle to close, backdrop tap to close.
 * Uses the JS-driven Animated API on purpose (no native driver, no Modal "slide"), so layout never
 * depends on the reanimated / new-architecture native animation path.
 */
export const SheetModal: React.FC<Props> = ({ visible, onClose, footer, keyboardManaged, children }) => {
  const { colors } = useTheme();
  const { height: screenH } = useWindowDimensions();
  const [rootHeight, setRootHeight] = useState(0);
  const modalH = rootHeight > 0 ? rootHeight : screenH;
  const [mounted, setMounted] = useState(visible);
  const progress = useRef(new Animated.Value(0)).current; // 0 hidden, 1 shown
  const drag = useRef(new Animated.Value(0)).current;
  const rootRef = useRef<View>(null);
  const kb = useRef(new Animated.Value(0)).current;
  const [kbHeight, setKbHeight] = useState(0);
  const topInset = Platform.OS === 'android' ? StatusBar.currentHeight ?? 24 : 48;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      drag.setValue(0);
      Animated.spring(progress, {
        toValue: 1,
        damping: 22,
        stiffness: 260,
        mass: 0.85,
        overshootClamping: true,
        useNativeDriver: false,
      }).start();
    } else if (mounted) {
      Animated.timing(progress, { toValue: 0, duration: 180, easing: Easing.in(Easing.cubic), useNativeDriver: false }).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Lift the sheet by the part of the keyboard that overlaps this window (no KeyboardAvoidingView).
  useEffect(() => {
    if (!mounted || keyboardManaged) return;
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const apply = (h: number) => {
      setKbHeight(h);
      Animated.timing(kb, { toValue: h, duration: Platform.OS === 'ios' ? 220 : 120, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    };
    const s1 = Keyboard.addListener(showEvt, (e) => {
      const keyboardTop = e.endCoordinates.screenY;
      const measure = rootRef.current?.measureInWindow;
      if (rootRef.current && measure) {
        rootRef.current.measureInWindow((_x, y, _w, h) => {
          const overlap = Math.max(0, Math.round(y + (h || modalH) - keyboardTop));
          apply(overlap || e.endCoordinates.height);
        });
      } else apply(e.endCoordinates.height);
    });
    const s2 = Keyboard.addListener(hideEvt, () => apply(0));
    return () => {
      s1.remove();
      s2.remove();
      kb.setValue(0);
      setKbHeight(0);
    };
  }, [mounted, kb, modalH, keyboardManaged]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderMove: (_e, g) => drag.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_e, g) => {
          if (g.dy > 90 || g.vy > 0.9) closeRef.current();
          else Animated.spring(drag, { toValue: 0, damping: 22, stiffness: 260, overshootClamping: true, useNativeDriver: false }).start();
        },
      }),
    [drag]
  );

  // Slide by animating a layout property (marginBottom), not a transform, so the sheet's real
  // layout box always matches where it is drawn and hit-testing on Android can never drift.
  const marginBottom = Animated.add(
    Animated.subtract(progress.interpolate({ inputRange: [0, 1], outputRange: [-modalH, 0], extrapolate: 'clamp' }), drag),
    kb
  );

  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View
        ref={rootRef}
        collapsable={false}
        style={styles.root}
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          if (h > 0) setRootHeight((prev) => (prev === h ? prev : h));
        }}
      >
        <Animated.View
          style={[
            styles.backdrop,
            {
              backgroundColor: SCRIM,
              opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
            },
          ]}
          pointerEvents="none"
        />
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.kav} pointerEvents="box-none">
          <Animated.View
            style={[styles.sheet, { maxHeight: Math.max(240, Math.round(modalH - kbHeight - topInset - 24)), marginBottom, backgroundColor: colors.surface, borderColor: colors.surfaceBorder }]}
          >
            <View {...pan.panHandlers} style={styles.handleArea}>
              <View style={[styles.handle, { backgroundColor: colors.surfaceBorder }]} />
            </View>
            {children}
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  backdrop: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, zIndex: 0 },
  kav: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, justifyContent: 'flex-end', zIndex: 1, elevation: 24 },
  sheet: {
    alignSelf: 'stretch',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  footer: { paddingTop: 8 },
  handleArea: { alignItems: 'center', height: 28, justifyContent: 'center' },
  handle: { width: 40, height: 4, borderRadius: 2 },
});
