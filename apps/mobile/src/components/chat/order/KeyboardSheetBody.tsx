import React, { createContext, useCallback, useContext, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Keyboard, Platform, ScrollView, StatusBar, StyleSheet, TextInput, TextInputProps, View, useWindowDimensions } from 'react-native';
import { SP } from '../../../theme/spacing';

/**
 * HOW KEYBOARDS ARE HANDLED IN THE ORDER FORMS (reuse this for any form in a sheet or page)
 *
 * Android and iOS disagree about what the keyboard does to a Modal: sometimes the window is resized (adjustResize), sometimes
 * the keyboard just covers the bottom. Guessing from the keyboard height alone double-shifts the sheet in the first case. So:
 *  1. Keyboard.addListener (DidShow/DidHide, WillShow/WillHide on iOS) gives the keyboard height and its top edge.
 *  2. An invisible anchor at the very bottom of the body is measured in window coordinates (50 ms and 300 ms after the keyboard
 *     appears, to let a resize settle). `overlap = anchorBottom - keyboardTop` is how much of the body the keyboard really
 *     covers: ~0 when the window was resized, ~keyboard height when it was not. A spacer of that height keeps the pinned
 *     footer above the keyboard in both cases.
 *  3. The scrolling area is capped to: window height - keyboard height - status bar - 16 - fixed sheet chrome - footer height,
 *     so the sheet always shrinks to fit above the keyboard and its top never leaves the screen.
 *  4. The ScrollView keeps keyboardShouldPersistTaps="handled", keyboardDismissMode="interactive" and extra bottom padding
 *     (keyboard + 24) so the last field can always be scrolled up.
 *  5. FormInput wraps TextInput: on focus it waits 50 ms, measures itself relative to the ScrollView content (measureLayout) and
 *     scrolls so the field sits in the upper part of the visible area. "next" focuses the next field of `fields`, "done" on the
 *     last one closes the keyboard.
 * Use it inside <ChatSheet keyboardManaged> (a bottom sheet) or <OrderFormPage> (a full-screen page, for long forms).
 */

export interface KeyboardFormHandle {
  /** Focus a field by its id (after a row was added, for example). */
  focus: (id: string) => void;
  scrollToEnd: () => void;
}

interface FormCtx {
  fields: string[];
  register: (id: string, el: TextInput | null) => void;
  focusNext: (id: string) => void;
  scrollToInput: (el: TextInput | null) => void;
}
const Ctx = createContext<FormCtx | null>(null);

interface Props {
  /** Ids of the FormInputs in tab order. */
  fields?: string[];
  /** Pinned under the scrolling area, always visible above the keyboard. */
  footer?: React.ReactNode;
  /** Page mode: fill the parent instead of capping to the window (used by OrderFormPage). */
  fullScreen?: boolean;
  /** Space between the body's bottom and the bottom of the window (the sheet's own bottom padding). */
  belowBody?: number;
  /** Fixed height of the sheet around the body: drag handle 28 + title row 44 + bottom padding 24. */
  chrome?: number;
  gap?: number;
  children: React.ReactNode;
}

const STATUS_BAR = Platform.OS === 'android' ? StatusBar.currentHeight ?? 24 : 48;

export const KeyboardSheetBody = React.forwardRef<KeyboardFormHandle, Props>(
  ({ fields = [], footer, fullScreen, belowBody, chrome = 96, gap = SP.sm, children }, handleRef) => {
    const { height: windowH } = useWindowDimensions();
    const below = belowBody ?? (fullScreen ? 0 : 24);
    const scrollRef = useRef<ScrollView>(null);
    const anchorRef = useRef<View>(null);
    const inputs = useRef<Record<string, TextInput | null>>({});
    const fieldsRef = useRef(fields);
    fieldsRef.current = fields;
    const viewportH = useRef(0);
    const kbTop = useRef<number | null>(null);
    const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
    const [kb, setKb] = useState(0);
    const [overlap, setOverlap] = useState(0);
    const [footerH, setFooterH] = useState(0);

    const later = useCallback((fn: () => void, ms: number) => {
      timers.current.push(setTimeout(fn, ms));
    }, []);
    useEffect(() => () => timers.current.forEach(clearTimeout), []);

    const measureOverlap = useCallback(() => {
      const run = () => {
        const top = kbTop.current;
        if (top == null) return;
        anchorRef.current?.measureInWindow((_x, y) => setOverlap(Math.max(0, Math.round(y + below - top))));
      };
      later(run, 50);
      later(run, 300);
    }, [below, later]);

    useEffect(() => {
      const ios = Platform.OS === 'ios';
      const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
        kbTop.current = e.endCoordinates.screenY;
        setKb(e.endCoordinates.height);
        measureOverlap();
      });
      const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => {
        kbTop.current = null;
        setKb(0);
        setOverlap(0);
      });
      return () => {
        show.remove();
        hide.remove();
      };
    }, [measureOverlap]);

    const scrollToInput = useCallback(
      (el: TextInput | null) => {
        const run = () => {
          const inner = (scrollRef.current as any)?.getInnerViewRef?.() ?? (scrollRef.current as any)?.getInnerViewNode?.();
          if (!el || !inner) return;
          (el as any).measureLayout(
            inner,
            (_x: number, y: number, _w: number, h: number) => {
              // keep the field in the upper third of the visible area
              const target = Math.max(0, y - Math.max(16, (viewportH.current - h) / 3));
              scrollRef.current?.scrollTo({ y: target, animated: true });
            },
            () => {}
          );
        };
        later(run, 50); // wait for the keyboard to start opening
        later(run, 300); // and once more after the sheet has resized
      },
      [later]
    );

    const focusNext = useCallback((id: string) => {
      const list = fieldsRef.current;
      const next = list[list.indexOf(id) + 1];
      if (next && inputs.current[next]) inputs.current[next]?.focus();
      else Keyboard.dismiss();
    }, []);

    useImperativeHandle(
      handleRef,
      () => ({
        focus: (id) => later(() => inputs.current[id]?.focus(), 120),
        scrollToEnd: () => later(() => scrollRef.current?.scrollToEnd({ animated: true }), 120),
      }),
      [later]
    );

    const ctx = useMemo<FormCtx>(
      () => ({
        fields,
        register: (id, el) => {
          inputs.current[id] = el;
        },
        focusNext,
        scrollToInput,
      }),
      [fields, focusNext, scrollToInput]
    );

    const cap = kb > 0 ? Math.max(140, Math.round(windowH - kb - STATUS_BAR - 16 - chrome - footerH)) : undefined;

    return (
      <Ctx.Provider value={ctx}>
        <View style={fullScreen ? styles.fill : undefined}>
          <ScrollView
            ref={scrollRef}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            onLayout={(e) => {
              viewportH.current = e.nativeEvent.layout.height;
            }}
            style={fullScreen ? styles.fill : { flexGrow: 0, flexShrink: 1, ...(cap ? { maxHeight: cap } : {}) }}
            contentContainerStyle={{ gap, paddingBottom: kb + 24 }}
          >
            {children}
          </ScrollView>
          {footer ? (
            <View style={styles.footer} onLayout={(e) => setFooterH(e.nativeEvent.layout.height)}>
              {footer}
            </View>
          ) : null}
          <View style={{ height: overlap }} />
          <View ref={anchorRef} collapsable={false} style={styles.anchor} />
        </View>
      </Ctx.Provider>
    );
  }
);
KeyboardSheetBody.displayName = 'KeyboardSheetBody';

/** TextInput that scrolls itself into view and takes part in next/done chaining. Works as a plain TextInput outside a form. */
export const FormInput = React.forwardRef<TextInput, TextInputProps & { fieldId?: string }>(
  ({ fieldId, onFocus, onSubmitEditing, returnKeyType, blurOnSubmit, ...rest }, fwd) => {
    const form = useContext(Ctx);
    const inner = useRef<TextInput | null>(null);
    const chained = Boolean(form && fieldId && form.fields.includes(fieldId));
    const last = chained && form!.fields.indexOf(fieldId!) === form!.fields.length - 1;
    const setRef = (el: TextInput | null) => {
      inner.current = el;
      if (typeof fwd === 'function') fwd(el);
      else if (fwd) (fwd as React.MutableRefObject<TextInput | null>).current = el;
      if (form && fieldId) form.register(fieldId, el);
    };
    return (
      <TextInput
        {...rest}
        ref={setRef}
        returnKeyType={chained ? (last ? 'done' : 'next') : returnKeyType}
        blurOnSubmit={chained ? last : blurOnSubmit}
        onFocus={(e) => {
          onFocus?.(e);
          form?.scrollToInput(inner.current);
        }}
        onSubmitEditing={(e) => {
          onSubmitEditing?.(e);
          if (chained) form!.focusNext(fieldId!);
        }}
      />
    );
  }
);
FormInput.displayName = 'FormInput';

const styles = StyleSheet.create({
  fill: { flex: 1 },
  footer: { paddingTop: 8 },
  anchor: { height: 0 },
});
