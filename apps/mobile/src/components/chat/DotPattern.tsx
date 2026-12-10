import React, { useMemo, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';

const GAP = 30;
const DOT = 3;

/** Subtle dotted background in the platform accent at 6 percent opacity. */
export const DotPattern: React.FC = React.memo(() => {
  const { colors } = useTheme();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((s) => (Math.abs(s.w - width) > 1 || Math.abs(s.h - height) > 1 ? { w: width, h: height } : s));
  };
  const dots = useMemo(() => {
    const out: Array<{ x: number; y: number }> = [];
    for (let r = 0; r * GAP < size.h; r++) {
      for (let c = 0; c * GAP < size.w; c++) {
        out.push({ x: c * GAP + (r % 2 ? GAP / 2 : 0), y: r * GAP });
      }
    }
    return out;
  }, [size.w, size.h]);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={onLayout}>
      <View style={[StyleSheet.absoluteFill, { opacity: 0.06 }]}>
        {dots.map((d, i) => (
          <View
            key={i}
            style={{ position: 'absolute', left: d.x, top: d.y, width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: colors.primaryAccent }}
          />
        ))}
      </View>
    </View>
  );
});
