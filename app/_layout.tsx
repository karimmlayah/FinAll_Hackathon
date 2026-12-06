import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Stack } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import {
  IBMPlexSansArabic_400Regular,
  IBMPlexSansArabic_500Medium,
  IBMPlexSansArabic_600SemiBold,
  IBMPlexSansArabic_700Bold,
} from '@expo-google-fonts/ibm-plex-sans-arabic';
import '@/locales/i18n';
import { Colors } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    IBMPlexSansArabic_400Regular,
    IBMPlexSansArabic_500Medium,
    IBMPlexSansArabic_600SemiBold,
    IBMPlexSansArabic_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded]);

  if (!fontsLoaded) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: Colors.background },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="index" options={{ animation: 'fade' }} />
        <Stack.Screen name="(onboarding)" options={{ animation: 'fade' }} />
        <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen name="wallet/receive" />
        <Stack.Screen name="wallet/pay" />
        <Stack.Screen name="wallet/transactions" />
        <Stack.Screen name="scan/voice" options={{ presentation: 'modal' }} />
        <Stack.Screen name="scan/manual" options={{ presentation: 'modal' }} />
        <Stack.Screen name="finance/index" />
        <Stack.Screen name="coach/index" />
        <Stack.Screen name="stress-test/index" />
        <Stack.Screen name="passport/index" />
        <Stack.Screen name="notifications/index" />
        <Stack.Screen name="settings/business" />
        <Stack.Screen name="patrimony/index" />
        <Stack.Screen name="patrimony/capture" />
        <Stack.Screen name="patrimony/onescan" />
        <Stack.Screen name="patrimony/confirm" />
        <Stack.Screen name="patrimony/search" />
        <Stack.Screen name="patrimony/valuation" />
      </Stack>
    </SafeAreaProvider>
  );
}
