import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import Animated, {
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Colors, FontFamilies } from '@/theme/tokens';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface CircularGaugeProps {
  value: number;
  maxValue?: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
  sublabel?: string;
  color?: string;
  trackColor?: string;
  displayValue?: string;
}

export function CircularGauge({
  value,
  maxValue = 100,
  size = 176,
  strokeWidth = 14,
  label,
  sublabel,
  color = Colors.emerald,
  trackColor = Colors.softMint,
  displayValue,
}: CircularGaugeProps) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(maxValue, value));
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(clamped / maxValue, { duration: 900 });
  }, [clamped, maxValue, progress]);

  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - progress.value),
  }));

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={trackColor}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeLinecap="round"
          rotation="-90"
          origin={`${size / 2}, ${size / 2}`}
          animatedProps={animatedProps}
        />
      </Svg>
      <View style={styles.center}>
        <Text style={styles.value}>
          {displayValue ?? `${Math.round(clamped)}`}
        </Text>
        {label ? <Text style={styles.label}>{label}</Text> : null}
        {sublabel ? <Text style={styles.sublabel}>{sublabel}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  value: {
    fontFamily: FontFamilies.bold,
    fontSize: 34,
    lineHeight: 38,
    color: Colors.charcoal,
  },
  label: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 12,
    color: Colors.deepEmerald,
    marginTop: 2,
  },
  sublabel: {
    fontFamily: FontFamilies.regular,
    fontSize: 11,
    color: Colors.secondaryText,
    marginTop: 1,
  },
});
