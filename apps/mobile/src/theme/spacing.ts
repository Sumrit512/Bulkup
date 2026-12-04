import { TextStyle, ViewStyle } from 'react-native';
import type { ThemeColors } from './colors';

/** One spacing scale. */
export const SP = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;

/** One radius scale: small, cards, large (sheets), pills. */
export const R = { sm: 8, card: 12, lg: 16, pill: 999 } as const;

/** Type scale. */
export const TYPE = {
  title: { fontSize: 22, fontWeight: '700' } as TextStyle,
  section: { fontSize: 11, fontWeight: '600', letterSpacing: 0.8, textTransform: 'uppercase' } as TextStyle,
  body: { fontSize: 14, fontWeight: '400' } as TextStyle,
  caption: { fontSize: 12, fontWeight: '400' } as TextStyle,
};

/** Minimum touch target. */
export const MIN_TOUCH = 44;

/** Floating bottom dock on HomeScreen: height of its buttons and distance from the bottom edge. */
export const DOCK_HEIGHT = 52;
export const DOCK_BOTTOM = 22;
/** Space a scroll view needs at its end so content clears the dock. */
export const DOCK_CLEARANCE = DOCK_BOTTOM + DOCK_HEIGHT + SP.lg;

/** Card look: surface + 1px border; subtle shadow in light mode only. */
export const cardStyle = (colors: ThemeColors): ViewStyle => ({
  backgroundColor: colors.surface,
  borderColor: colors.surfaceBorder,
  borderWidth: 1,
  borderRadius: R.card,
  ...(colors.isDark
    ? {}
    : {
        shadowColor: '#000',
        shadowOpacity: 0.06,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 },
        elevation: 2,
      }),
});

/** Neutral modal scrim (not platform-specific). */
export const SCRIM = 'rgba(0, 0, 0, 0.6)';
