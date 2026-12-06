import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { MizenLogo } from '@/components/ui/MizenLogo';
import { Colors, FontFamilies, Spacing } from '@/theme/tokens';
import { useMizenStore } from '@/stores/useMizenStore';

export default function SplashRoute() {
  const isAuthenticated = useMizenStore((s) => s.isAuthenticated);
  const hasSeenOnboarding = useMizenStore((s) => s.hasSeenOnboarding);
  const hasCompletedBusinessOnboarding = useMizenStore(
    (s) => s.hasCompletedBusinessOnboarding
  );

  const scale = useSharedValue(0.8);
  const opacity = useSharedValue(0);

  useEffect(() => {
    scale.value = withSpring(1, { damping: 14, stiffness: 120 });
    opacity.value = withTiming(1, { duration: 700 });

    const timer = setTimeout(() => {
      if (isAuthenticated && hasCompletedBusinessOnboarding) {
        router.replace('/(tabs)/home');
      } else if (isAuthenticated && !hasCompletedBusinessOnboarding) {
        router.replace('/(onboarding)/business');
      } else if (hasSeenOnboarding) {
        router.replace('/(auth)/login');
      } else {
        router.replace('/(onboarding)/slides');
      }
    }, 1700);

    return () => clearTimeout(timer);
  }, [
    hasCompletedBusinessOnboarding,
    hasSeenOnboarding,
    isAuthenticated,
    opacity,
    scale,
  ]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return (
    <View style={styles.container}>
      <Animated.View style={[styles.center, animStyle]}>
        <MizenLogo size={88} variant="light" />
        <Text style={styles.brand}>MIZEN</Text>
        <Text style={styles.arabicBrand}>ميزان</Text>
        <View style={styles.divider} />
        <Text style={styles.slogan}>From receipts to credit.</Text>
      </Animated.View>
      <Text style={styles.footer}>Tunisian Financial Inclusion • Prototype V1</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.deepEmerald,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  center: {
    alignItems: 'center',
  },
  brand: {
    fontFamily: FontFamilies.bold,
    fontSize: 34,
    letterSpacing: 4,
    color: Colors.white,
    marginTop: Spacing.lg,
  },
  arabicBrand: {
    fontFamily: FontFamilies.arabicBold,
    fontSize: 28,
    color: Colors.softGold,
    marginTop: 4,
  },
  divider: {
    width: 44,
    height: 2,
    backgroundColor: Colors.emerald,
    borderRadius: 2,
    marginVertical: Spacing.base,
  },
  slogan: {
    fontFamily: FontFamilies.medium,
    fontSize: 15,
    color: Colors.softMint,
    letterSpacing: 0.3,
  },
  footer: {
    position: 'absolute',
    bottom: 36,
    fontFamily: FontFamilies.regular,
    fontSize: 12,
    color: 'rgba(220, 245, 233, 0.6)',
  },
});
