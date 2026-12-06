import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';

interface BadgeProps {
  label: string;
  tone?: 'emerald' | 'gold' | 'warning' | 'error' | 'neutral' | 'dark';
  style?: StyleProp<ViewStyle>;
}

export function Badge({ label, tone = 'emerald', style }: BadgeProps) {
  const palette = {
    emerald: { bg: Colors.softMint, text: Colors.deepEmerald },
    gold: { bg: Colors.softGoldBg, text: '#8C6A2B' },
    warning: { bg: Colors.warningBg, text: '#92400E' },
    error: { bg: Colors.errorBg, text: Colors.error },
    neutral: { bg: Colors.borderLight, text: Colors.secondaryText },
    dark: { bg: 'rgba(255,255,255,0.16)', text: Colors.white },
  }[tone];

  return (
    <View style={[styles.badge, { backgroundColor: palette.bg }, style]}>
      <Text style={[styles.text, { color: palette.text }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: Radii.full,
    alignSelf: 'flex-start',
  },
  text: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 11,
    letterSpacing: 0.3,
  },
});
