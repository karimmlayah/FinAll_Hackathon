import { Platform } from 'react-native';

export const Colors = {
  deepEmerald: '#103F35',
  deepEmeraldLight: '#175447',
  deepEmeraldDark: '#0A2922',
  emerald: '#10B981',
  emeraldDark: '#059669',
  softMint: '#DCF5E9',
  softMintLight: '#ECFDF5',
  background: '#F6F8F5',
  white: '#FFFFFF',
  charcoal: '#142420',
  secondaryText: '#64748B',
  mutedText: '#94A3B8',
  softGold: '#D4B477',
  softGoldBg: '#FBF6EC',
  warning: '#F59E0B',
  warningBg: '#FEF3C7',
  error: '#DC2626',
  errorBg: '#FEE2E2',
  border: '#E2E8F0',
  borderLight: '#F1F5F9',
  cardDark: '#103F35',
  overlay: 'rgba(16, 63, 53, 0.55)',
} as const;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 40,
} as const;

export const Radii = {
  sm: 10,
  md: 14,
  lg: 16,
  xl: 20,
  xxl: 24,
  full: 9999,
} as const;

export const FontFamilies = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semiBold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  arabicRegular: 'IBMPlexSansArabic_400Regular',
  arabicMedium: 'IBMPlexSansArabic_500Medium',
  arabicSemiBold: 'IBMPlexSansArabic_600SemiBold',
  arabicBold: 'IBMPlexSansArabic_700Bold',
} as const;

export const Shadows = {
  card: Platform.select({
    ios: {
      shadowColor: '#103F35',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.06,
      shadowRadius: 12,
    },
    android: {
      elevation: 3,
    },
    default: {
      boxShadow: '0px 4px 14px rgba(16, 63, 53, 0.06)',
    },
  }),
  elevated: Platform.select({
    ios: {
      shadowColor: '#103F35',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.14,
      shadowRadius: 20,
    },
    android: {
      elevation: 8,
    },
    default: {
      boxShadow: '0px 10px 24px rgba(16, 63, 53, 0.14)',
    },
  }),
};

export const Typography = {
  heroBalance: {
    fontSize: 32,
    lineHeight: 38,
    fontFamily: FontFamilies.bold,
    letterSpacing: -0.6,
  },
  h1: {
    fontSize: 24,
    lineHeight: 30,
    fontFamily: FontFamilies.bold,
    letterSpacing: -0.4,
  },
  h2: {
    fontSize: 20,
    lineHeight: 26,
    fontFamily: FontFamilies.bold,
    letterSpacing: -0.3,
  },
  h3: {
    fontSize: 17,
    lineHeight: 22,
    fontFamily: FontFamilies.semiBold,
    letterSpacing: -0.2,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: FontFamilies.regular,
  },
  bodyMedium: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: FontFamilies.medium,
  },
  caption: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: FontFamilies.regular,
  },
  captionMedium: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: FontFamilies.medium,
  },
  label: {
    fontSize: 11,
    lineHeight: 14,
    fontFamily: FontFamilies.semiBold,
    letterSpacing: 0.5,
  },
} as const;
