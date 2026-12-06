import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Colors, Radii, Shadows, Spacing } from '@/theme/tokens';

interface CardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  variant?: 'default' | 'emerald' | 'mint' | 'outlined';
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

export function Card({
  children,
  style,
  variant = 'default',
  padding = 'md',
}: CardProps) {
  const padStyle =
    padding === 'none'
      ? undefined
      : padding === 'sm'
      ? styles.padSm
      : padding === 'lg'
      ? styles.padLg
      : styles.padMd;

  return (
    <View
      style={[
        styles.base,
        styles[variant],
        padStyle,
        variant === 'default' && Shadows.card,
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: Radii.xl,
  },
  default: {
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.borderLight,
  },
  emerald: {
    backgroundColor: Colors.deepEmerald,
  },
  mint: {
    backgroundColor: Colors.softMintLight,
    borderWidth: 1,
    borderColor: Colors.softMint,
  },
  outlined: {
    backgroundColor: Colors.white,
    borderWidth: 1.2,
    borderColor: Colors.border,
  },
  padSm: { padding: Spacing.md },
  padMd: { padding: Spacing.base },
  padLg: { padding: Spacing.lg },
});
