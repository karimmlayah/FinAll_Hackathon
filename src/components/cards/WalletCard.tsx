import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path } from 'react-native-svg';
import { Eye, EyeOff, ShieldCheck } from 'lucide-react-native';
import { Colors, FontFamilies, Radii, Shadows, Spacing } from '@/theme/tokens';
import { formatTND } from '@/utils/format';

interface WalletCardProps {
  label: string;
  businessName: string;
  accountNumber: string;
  balance: number;
  hidden: boolean;
  onToggleHidden: () => void;
  proBadge: string;
  onPressCard?: () => void;
}

export function WalletCard({
  label,
  businessName,
  accountNumber,
  balance,
  hidden,
  onToggleHidden,
  proBadge,
  onPressCard,
}: WalletCardProps) {
  return (
    <Pressable
      onPress={onPressCard}
      disabled={!onPressCard}
      style={[styles.wrapper, Shadows.elevated]}
    >
      <LinearGradient
        colors={[Colors.deepEmerald, '#0D332B', Colors.deepEmeraldDark]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.card}
      >
        {/* Subtle geometric pattern */}
        <View style={styles.patternOverlay} pointerEvents="none">
          <Svg width="100%" height="100%" viewBox="0 0 340 190">
            <Circle
              cx={295}
              cy={28}
              r={72}
              stroke="rgba(212, 180, 119, 0.14)"
              strokeWidth={1.5}
              fill="none"
            />
            <Circle
              cx={295}
              cy={28}
              r={46}
              stroke="rgba(16, 185, 129, 0.16)"
              strokeWidth={1.5}
              fill="none"
            />
            <Path
              d="M-10 155 Q 80 120 175 160 T 350 140"
              stroke="rgba(255,255,255,0.06)"
              strokeWidth={1.5}
              fill="none"
            />
          </Svg>
        </View>

        <View style={styles.topRow}>
          <View style={styles.labelGroup}>
            <Text style={styles.walletLabel}>{label}</Text>
            <Text style={styles.businessName}>{businessName}</Text>
          </View>
          <View style={styles.badge}>
            <ShieldCheck size={12} color={Colors.softGold} />
            <Text style={styles.badgeText}>{proBadge}</Text>
          </View>
        </View>

        <View style={styles.balanceRow}>
          <Text style={styles.balanceText}>
            {hidden ? '••••••• TND' : formatTND(balance, { decimals: 3 })}
          </Text>
          <Pressable
            onPress={onToggleHidden}
            accessibilityRole="button"
            accessibilityLabel="Afficher ou masquer le solde"
            style={styles.eyeBtn}
          >
            {hidden ? (
              <EyeOff size={18} color={Colors.softMint} />
            ) : (
              <Eye size={18} color={Colors.softMint} />
            )}
          </Pressable>
        </View>

        <View style={styles.bottomRow}>
          <Text style={styles.accountNumber}>{accountNumber}</Text>
          <Text style={styles.simLabel}>MIZEN PAY • DÉMO</Text>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderRadius: Radii.xxl,
    overflow: 'hidden',
  },
  card: {
    borderRadius: Radii.xxl,
    padding: Spacing.lg,
    minHeight: 176,
    justifyContent: 'space-between',
    position: 'relative',
  },
  patternOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  labelGroup: {
    flex: 1,
  },
  walletLabel: {
    fontFamily: FontFamilies.medium,
    fontSize: 13,
    color: 'rgba(220, 245, 233, 0.85)',
  },
  businessName: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 15,
    color: Colors.white,
    marginTop: 2,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: 'rgba(212, 180, 119, 0.35)',
  },
  badgeText: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 10,
    color: Colors.softGold,
    letterSpacing: 0.6,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: Spacing.md,
  },
  balanceText: {
    fontFamily: FontFamilies.bold,
    fontSize: 30,
    lineHeight: 36,
    color: Colors.white,
    letterSpacing: -0.5,
  },
  eyeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  accountNumber: {
    fontFamily: FontFamilies.medium,
    fontSize: 12,
    color: 'rgba(255,255,255,0.72)',
    letterSpacing: 0.5,
  },
  simLabel: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 10,
    color: Colors.emerald,
    letterSpacing: 0.7,
  },
});
