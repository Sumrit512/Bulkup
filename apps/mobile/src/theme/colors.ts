export interface ThemeColors {
  isDark: boolean;
  background: string;
  surface: string;
  surfaceLight: string;
  surfaceBorder: string;
  surfaceElevated: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  primaryAccent: string;
  accentGlow: string;
  sageLight: string;
  sageDark: string;
  sageSurface: string;
  sageBorder: string;
  buttonText: string;
  blinkit: {
    primary: string;
    secondary: string;
    glow: string;
    badgeBg: string;
    textColor: string;
  };
  zepto: {
    primary: string;
    secondary: string;
    glow: string;
    badgeBg: string;
    textColor: string;
  };
  zomato: {
    primary: string;
    secondary: string;
    glow: string;
    badgeBg: string;
    textColor: string;
  };
  status: {
    active: string;
    pending: string;
    declined: string;
    info: string;
  };
}

export const DARK_COLORS: ThemeColors = {
  isDark: true,
  background: '#181A18', // Deep volcanic/basalt stone
  surface: '#222521', // Warm granite stone
  surfaceLight: '#2C302B', // River stone elevated surface
  surfaceBorder: '#383D36', // Muted stone border
  surfaceElevated: '#2E332D', // Layered stone card

  textPrimary: '#F3F4F1', // Warm limestone chalk
  textSecondary: '#A2ABA0', // Soft lichen stone gray
  textMuted: '#6E776C', // Weathered stone gray

  primaryAccent: '#84A98C', // Aesthetic earthy sage green
  accentGlow: 'rgba(132, 169, 140, 0.28)',
  sageLight: '#A3B899',
  sageDark: '#52796F',
  sageSurface: 'rgba(132, 169, 140, 0.12)',
  sageBorder: 'rgba(132, 169, 140, 0.35)',
  buttonText: '#181A18',

  blinkit: {
    primary: '#EAB308',
    secondary: '#15803D',
    glow: 'rgba(234, 179, 8, 0.2)',
    badgeBg: 'rgba(234, 179, 8, 0.14)',
    textColor: '#181A18',
  },
  zepto: {
    primary: '#9333EA',
    secondary: '#EC4899',
    glow: 'rgba(147, 51, 234, 0.2)',
    badgeBg: 'rgba(147, 51, 234, 0.14)',
    textColor: '#FFFFFF',
  },
  zomato: {
    primary: '#E11D48',
    secondary: '#F43F5E',
    glow: 'rgba(225, 29, 72, 0.2)',
    badgeBg: 'rgba(225, 29, 72, 0.14)',
    textColor: '#FFFFFF',
  },

  status: {
    active: '#84A98C', // Sage green
    pending: '#D4A373', // Warm sandstone
    declined: '#D08C82', // Terracotta stone
    info: '#6B9080', // River sage
  },
};

export const LIGHT_COLORS: ThemeColors = {
  isDark: false,
  background: '#F5F6F2', // Warm alabaster / limestone light stone
  surface: '#FFFFFF', // Pure chalk stone
  surfaceLight: '#E8EBE3', // Smooth river pebble stone
  surfaceBorder: '#D2D7CB', // Subtle stone contour
  surfaceElevated: '#FFFFFF',

  textPrimary: '#1B1E1A', // Deep basalt charcoal
  textSecondary: '#565F54', // Slate stone gray
  textMuted: '#849081', // Weathered light stone

  primaryAccent: '#4D7858', // Deep organic sage green (high contrast on light)
  accentGlow: 'rgba(77, 120, 88, 0.25)',
  sageLight: '#739E82',
  sageDark: '#354F52',
  sageSurface: 'rgba(77, 120, 88, 0.12)',
  sageBorder: 'rgba(77, 120, 88, 0.3)',
  buttonText: '#FFFFFF',

  blinkit: {
    primary: '#CA8A04', // Darker gold-amber for light mode readability
    secondary: '#166534',
    glow: 'rgba(202, 138, 4, 0.2)',
    badgeBg: 'rgba(202, 138, 4, 0.12)',
    textColor: '#FFFFFF',
  },
  zepto: {
    primary: '#7E22CE',
    secondary: '#DB2777',
    glow: 'rgba(126, 34, 206, 0.2)',
    badgeBg: 'rgba(126, 34, 206, 0.12)',
    textColor: '#FFFFFF',
  },
  zomato: {
    primary: '#BE123C',
    secondary: '#E11D48',
    glow: 'rgba(190, 18, 60, 0.2)',
    badgeBg: 'rgba(190, 18, 60, 0.12)',
    textColor: '#FFFFFF',
  },

  status: {
    active: '#4D7858',
    pending: '#B45309',
    declined: '#BE123C',
    info: '#0F766E',
  },
};

// Default export for backward compatibility
export const COLORS = DARK_COLORS;

export const RADIUS = {
  sm: 8,
  md: 14,
  lg: 20,
  xl: 28,
  full: 9999,
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 14,
  lg: 20,
  xl: 28,
  xxl: 36,
};
