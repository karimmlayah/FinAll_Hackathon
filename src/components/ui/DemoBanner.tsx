import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Info } from 'lucide-react-native';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';

interface DemoBannerProps {
  text: string;
  tone?: 'info' | 'warning';
}

export function DemoBanner({ text, tone = 'info' }: DemoBannerProps) {
  const isWarning = tone === 'warning';
  return (
    <View
      style={[
        styles.container,
        isWarning ? styles.warningBg : styles.infoBg,
      ]}
    >
      <Info
        size={15}
        color={isWarning ? '#92400E' : Colors.deepEmerald}
        style={styles.icon}
      />
      <Text
        style={[
          styles.text,
          { color: isWarning ? '#92400E' : Colors.deepEmerald },
        ]}
      >
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  infoBg: {
    backgroundColor: Colors.softMintLight,
    borderColor: Colors.softMint,
  },
  warningBg: {
    backgroundColor: Colors.warningBg,
    borderColor: '#FDE68A',
  },
  icon: {
    marginRight: Spacing.sm,
  },
  text: {
    flex: 1,
    fontFamily: FontFamilies.medium,
    fontSize: 12,
    lineHeight: 17,
  },
});
