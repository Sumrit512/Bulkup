import { useCallback, useRef } from 'react';
import { Keyboard, LayoutChangeEvent, ScrollView, TextInput } from 'react-native';

/**
 * Same behaviour CartSheet uses for its rows, shared by the order sheets:
 *  - each row reports its y inside the ScrollView, and focusing a field scrolls that row into view
 *    (once now, once after the keyboard finished resizing the sheet);
 *  - "next" on the keyboard focuses the next field in `order`, "done" on the last one closes the keyboard.
 * SheetModal already caps the sheet to the visible area above the keyboard and pins the footer.
 */
export function useFieldFlow(order: string[]) {
  const scrollRef = useRef<ScrollView>(null);
  const ys = useRef<Record<string, number>>({});
  const inputs = useRef<Record<string, TextInput | null>>({});
  const orderRef = useRef(order);
  orderRef.current = order;

  const scrollTo = useCallback((id: string) => {
    const go = () => {
      const y = ys.current[id];
      if (y != null) scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });
    };
    go();
    setTimeout(go, 280);
  }, []);

  const focusNext = useCallback((id: string) => {
    const list = orderRef.current;
    const next = list[list.indexOf(id) + 1];
    if (next && inputs.current[next]) inputs.current[next]?.focus();
    else Keyboard.dismiss();
  }, []);

  /** Spread on the TextInput. `rowId` is the row to scroll to when it differs from the field id. */
  const input = (id: string, rowId: string = id) => {
    const last = order.indexOf(id) === order.length - 1;
    return {
      ref: (el: TextInput | null) => {
        inputs.current[id] = el;
      },
      returnKeyType: (last ? 'done' : 'next') as 'done' | 'next',
      blurOnSubmit: last,
      onFocus: () => scrollTo(rowId),
      onSubmitEditing: () => focusNext(id),
    };
  };

  /** Spread on the row (a direct child of the ScrollView content) that holds the input. */
  const row = (id: string) => ({
    onLayout: (e: LayoutChangeEvent) => {
      ys.current[id] = e.nativeEvent.layout.y;
    },
  });

  const focus = (id: string) => setTimeout(() => inputs.current[id]?.focus(), 120);

  return { scrollRef, input, row, focus, scrollToEnd: () => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120) };
}

/** Props every order ScrollView shares. */
export const FORM_SCROLL = {
  keyboardShouldPersistTaps: 'handled' as const,
  keyboardDismissMode: 'interactive' as const,
};
