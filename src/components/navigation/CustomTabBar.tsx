import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Award,
  Home,
  ScanLine,
  User,
  Wallet,
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Colors, FontFamilies, Radii, Shadows, Spacing } from '@/theme/tokens';
import { triggerHaptic } from '@/utils/haptics';

interface CustomTabBarProps {
  state: {
    index: number;
    routes: { key: string; name: string }[];
  };
  emitter?: {
    emit: (event: {
      type: 'tabPress';
      target: string;
      canPreventDefault: true;
    }) => { defaultPrevented: boolean };
  };
  navigateToTab?: (routeKey: string) => void;
}

export function CustomTabBar({
  state,
  emitter,
  navigateToTab,
}: CustomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();

  const tabMeta: Record<
    string,
    { label: string; icon: (active: boolean) => React.ReactNode; isCenter?: boolean }
  > = {
    home: {
      label: t('tabs.home'),
      icon: (active) => (
        <Home
          size={21}
          color={active ? Colors.deepEmerald : Colors.secondaryText}
          strokeWidth={active ? 2.4 : 1.9}
        />
      ),
    },
    wallet: {
      label: t('tabs.wallet'),
      icon: (active) => (
        <Wallet
          size={21}
          color={active ? Colors.deepEmerald : Colors.secondaryText}
          strokeWidth={active ? 2.4 : 1.9}
        />
      ),
    },
    scan: {
      label: t('tabs.scan'),
      isCenter: true,
      icon: () => <ScanLine size={24} color={Colors.white} strokeWidth={2.2} />,
    },
    score: {
      label: t('tabs.score'),
      icon: (active) => (
        <Award
          size={21}
          color={active ? Colors.deepEmerald : Colors.secondaryText}
          strokeWidth={active ? 2.4 : 1.9}
        />
      ),
    },
    profile: {
      label: t('tabs.profile'),
      icon: (active) => (
        <User
          size={21}
          color={active ? Colors.deepEmerald : Colors.secondaryText}
          strokeWidth={active ? 2.4 : 1.9}
        />
      ),
    },
  };

  return (
    <View
      style={[
        styles.outer,
        { paddingBottom: Math.max(insets.bottom, Platform.OS === 'web' ? 10 : 8) },
      ]}
    >
      <View style={[styles.bar, Shadows.elevated]}>
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const meta = tabMeta[route.name] ?? {
            label: route.name,
            icon: () => null,
          };

          const onPress = () => {
            triggerHaptic('light');
            const event = emitter?.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event?.defaultPrevented) {
              navigateToTab?.(route.key);
            }
          };

          if (meta.isCenter) {
            return (
              <Pressable
                key={route.key}
                onPress={onPress}
                accessibilityRole="button"
                accessibilityLabel={meta.label}
                style={({ pressed }) => [
                  styles.centerSlot,
                  pressed && styles.pressed,
                ]}
              >
                <View style={[styles.centerFab, Shadows.elevated]}>
                  {meta.icon(true)}
                </View>
                <Text
                  style={[
                    styles.centerLabel,
                    isFocused && styles.labelActive,
                  ]}
                >
                  {meta.label}
                </Text>
              </Pressable>
            );
          }

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="button"
              accessibilityLabel={meta.label}
              style={styles.tabItem}
            >
              <View style={[styles.iconWrap, isFocused && styles.iconWrapActive]}>
                {meta.icon(isFocused)}
              </View>
              <Text
                style={[styles.label, isFocused && styles.labelActive]}
                numberOfLines={1}
              >
                {meta.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    backgroundColor: Colors.background,
    paddingHorizontal: Spacing.md,
    paddingTop: 4,
    alignItems: 'center',
  },
  bar: {
    width: '100%',
    maxWidth: 680,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: Colors.white,
    borderRadius: Radii.xxl,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: Colors.borderLight,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
  },
  iconWrap: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: Radii.full,
  },
  iconWrapActive: {
    backgroundColor: Colors.softMintLight,
  },
  label: {
    fontFamily: FontFamilies.medium,
    fontSize: 11,
    color: Colors.secondaryText,
    marginTop: 2,
  },
  labelActive: {
    fontFamily: FontFamilies.bold,
    color: Colors.deepEmerald,
  },
  centerSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -22,
    paddingHorizontal: 8,
  },
  centerFab: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: Colors.deepEmerald,
    borderWidth: 3,
    borderColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerLabel: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 11,
    color: Colors.deepEmerald,
    marginTop: 4,
  },
  pressed: {
    transform: [{ scale: 0.95 }],
  },
});
