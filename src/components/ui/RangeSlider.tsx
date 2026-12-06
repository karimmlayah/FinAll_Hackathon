import React, { useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import { Minus, Plus } from 'lucide-react-native';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';

interface RangeSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (next: number) => void;
  accentColor?: string;
}

export function RangeSlider({
  label,
  value,
  min,
  max,
  step = 5,
  unit = '%',
  onChange,
  accentColor = Colors.emerald,
}: RangeSliderProps) {
  const [trackWidth, setTrackWidth] = useState(240);

  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  const pct = max === min ? 0 : ((value - min) / (max - min)) * 100;

  const handleLayout = (e: LayoutChangeEvent) => {
    setTrackWidth(e.nativeEvent.layout.width);
  };

  const handleTrackPress = (locationX: number) => {
    if (trackWidth <= 0) return;
    const ratio = Math.max(0, Math.min(1, locationX / trackWidth));
    const raw = min + ratio * (max - min);
    const snapped = Math.round(raw / step) * step;
    onChange(clamp(snapped));
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.label}>{label}</Text>
        <View style={styles.controls}>
          <Pressable
            onPress={() => onChange(clamp(value - step))}
            style={styles.stepBtn}
            accessibilityRole="button"
            accessibilityLabel={`Diminuer ${label}`}
          >
            <Minus size={14} color={Colors.charcoal} />
          </Pressable>
          <Text style={[styles.valueText, { color: accentColor }]}>
            {value} {unit}
          </Text>
          <Pressable
            onPress={() => onChange(clamp(value + step))}
            style={styles.stepBtn}
            accessibilityRole="button"
            accessibilityLabel={`Augmenter ${label}`}
          >
            <Plus size={14} color={Colors.charcoal} />
          </Pressable>
        </View>
      </View>

      <Pressable
        onLayout={handleLayout}
        onPress={(e) => handleTrackPress(e.nativeEvent.locationX)}
        style={styles.trackWrap}
        accessibilityRole="adjustable"
        accessibilityLabel={label}
      >
        <View style={styles.trackBg}>
          <View
            style={[
              styles.trackFill,
              { width: `${pct}%`, backgroundColor: accentColor },
            ]}
          />
        </View>
        <View
          style={[
            styles.thumb,
            {
              left: `${pct}%`,
              borderColor: accentColor,
            },
          ]}
        />
      </Pressable>

      <View style={styles.bounds}>
        <Text style={styles.boundText}>
          {min} {unit}
        </Text>
        <Text style={styles.boundText}>
          {max} {unit}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: Spacing.base,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.sm,
  },
  label: {
    fontFamily: FontFamilies.medium,
    fontSize: 14,
    color: Colors.charcoal,
    flex: 1,
    paddingRight: Spacing.sm,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  stepBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  valueText: {
    fontFamily: FontFamilies.bold,
    fontSize: 14,
    minWidth: 62,
    textAlign: 'center',
  },
  trackWrap: {
    height: 28,
    justifyContent: 'center',
    position: 'relative',
  },
  trackBg: {
    height: 8,
    borderRadius: Radii.full,
    backgroundColor: Colors.borderLight,
    overflow: 'hidden',
  },
  trackFill: {
    height: 8,
    borderRadius: Radii.full,
  },
  thumb: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Colors.white,
    borderWidth: 3,
    marginLeft: -10,
    top: 4,
  },
  bounds: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  boundText: {
    fontFamily: FontFamilies.regular,
    fontSize: 11,
    color: Colors.mutedText,
  },
});
