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
  accentText: string; // accent colour for TEXT and ICONS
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
  accentText: '#84A98C',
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
  accentText: '#4D7858',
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

export type ThemeMode = 'dark' | 'light';
export type PlatformTheme = 'all' | 'blinkit' | 'zepto' | 'zomato';

type PlatformOverride = Pick<
  ThemeColors,
  | 'background' | 'surface' | 'surfaceLight' | 'surfaceBorder' | 'surfaceElevated'
  | 'textPrimary' | 'textSecondary' | 'textMuted'
  | 'primaryAccent' | 'accentText' | 'accentGlow'
  | 'sageSurface' | 'sageBorder' | 'buttonText'
>;

const PLATFORM_OVERRIDES: Record<ThemeMode, Record<Exclude<PlatformTheme, 'all'>, PlatformOverride>> = {
  dark: {
    blinkit: {
      background: '#16140A',
      surface: '#221F0F',
      surfaceLight: '#2B2714',
      surfaceBorder: '#3B3517',
      surfaceElevated: '#2B2714',
      textPrimary: '#FFF8DC',
      textSecondary: '#B0A77A',
      textMuted: '#978F65', // contrast-adjusted to >= 4.5:1,
      primaryAccent: '#F8CB46',
      accentText: '#F8CB46',
      accentGlow: 'rgba(248,203,70,0.28)',
      sageSurface: 'rgba(248,203,70,0.12)',
      sageBorder: 'rgba(248,203,70,0.38)',
      buttonText: '#1F1A00',
    },
    zepto: {
      background: '#130B1C',
      surface: '#1E1229',
      surfaceLight: '#27173A',
      surfaceBorder: '#35204A',
      surfaceElevated: '#27173A',
      textPrimary: '#F6EEFF',
      textSecondary: '#A793BE',
      textMuted: '#927EA9', // contrast-adjusted to >= 4.5:1,
      primaryAccent: '#7B2CBF',
      accentText: '#C08CF5',
      accentGlow: 'rgba(123,44,191,0.4)',
      sageSurface: 'rgba(123,44,191,0.18)',
      sageBorder: 'rgba(123,44,191,0.5)',
      buttonText: '#FFFFFF',
    },
    zomato: {
      background: '#1A0C0F',
      surface: '#281318',
      surfaceLight: '#33191F',
      surfaceBorder: '#44212A',
      surfaceElevated: '#33191F',
      textPrimary: '#FFF0F1',
      textSecondary: '#B8939A',
      textMuted: '#A27F86', // contrast-adjusted to >= 4.5:1,
      primaryAccent: '#E23744',
      accentText: '#FF6B6B',
      accentGlow: 'rgba(226,55,68,0.35)',
      sageSurface: 'rgba(226,55,68,0.14)',
      sageBorder: 'rgba(226,55,68,0.42)',
      buttonText: '#FFFFFF',
    },
  },
  light: {
    blinkit: {
      background: '#FFFBEB',
      surface: '#FFFFFF',
      surfaceLight: '#FFF3C4',
      surfaceBorder: '#F0E2A8',
      surfaceElevated: '#FFFFFF',
      textPrimary: '#241E00',
      textSecondary: '#5E5420',
      textMuted: '#796E3F', // contrast-adjusted to >= 4.5:1,
      primaryAccent: '#F8CB46',
      accentText: '#7A5C00',
      accentGlow: 'rgba(248,203,70,0.4)',
      sageSurface: 'rgba(248,203,70,0.22)',
      sageBorder: 'rgba(200,150,0,0.45)',
      buttonText: '#241E00',
    },
    zepto: {
      background: '#F8F3FF',
      surface: '#FFFFFF',
      surfaceLight: '#EFE4FB',
      surfaceBorder: '#DCC9F2',
      surfaceElevated: '#FFFFFF',
      textPrimary: '#1E0F2E',
      textSecondary: '#573C75',
      textMuted: '#745F8E', // contrast-adjusted to >= 4.5:1,
      primaryAccent: '#7B2CBF',
      accentText: '#7B2CBF',
      accentGlow: 'rgba(123,44,191,0.25)',
      sageSurface: 'rgba(123,44,191,0.10)',
      sageBorder: 'rgba(123,44,191,0.30)',
      buttonText: '#FFFFFF',
    },
    zomato: {
      background: '#FFF5F6',
      surface: '#FFFFFF',
      surfaceLight: '#FFE6E9',
      surfaceBorder: '#F5C9CF',
      surfaceElevated: '#FFFFFF',
      textPrimary: '#2A0A0F',
      textSecondary: '#7A3A43',
      textMuted: '#915B65', // contrast-adjusted to >= 4.5:1,
      primaryAccent: '#E23744',
      accentText: '#C42434',
      accentGlow: 'rgba(226,55,68,0.28)',
      sageSurface: 'rgba(226,55,68,0.10)',
      sageBorder: 'rgba(226,55,68,0.32)',
      buttonText: '#FFFFFF',
    },
  },
};

export function getThemeColors(mode: ThemeMode, platform: PlatformTheme | null): ThemeColors {
  const base = mode === 'dark' ? DARK_COLORS : LIGHT_COLORS;
  if (!platform || platform === 'all') return base;
  const override = PLATFORM_OVERRIDES[mode][platform];
  return {
    ...base,
    ...override,
    sageLight: override.accentText,
    sageDark: override.primaryAccent,
    status: { ...base.status, active: override.accentText, info: override.accentText },
  };
}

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
