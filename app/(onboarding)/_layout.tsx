import React from 'react';
import { Stack } from 'expo-router';
import { Colors } from '@/theme/tokens';

export default function OnboardingLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: Colors.background },
      }}
    >
      <Stack.Screen name="slides" />
      <Stack.Screen name="business" />
    </Stack>
  );
}
