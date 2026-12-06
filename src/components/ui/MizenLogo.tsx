import React from 'react';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { Colors } from '@/theme/tokens';

interface MizenLogoProps {
  size?: number;
  variant?: 'light' | 'dark' | 'emerald';
}

export function MizenLogo({ size = 56, variant = 'light' }: MizenLogoProps) {
  const strokeColor =
    variant === 'light' ? Colors.white : variant === 'emerald' ? Colors.emerald : Colors.deepEmerald;
  const accentColor = Colors.softGold;
  const bgFill =
    variant === 'light' ? 'rgba(255,255,255,0.12)' : variant === 'emerald' ? Colors.softMint : Colors.deepEmerald;

  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Rect x={2} y={2} width={60} height={60} rx={18} fill={bgFill} />
      {/* Central balance pillar */}
      <Line x1={32} y1={14} x2={32} y2={48} stroke={strokeColor} strokeWidth={3} strokeLinecap="round" />
      <Line x1={22} y1={48} x2={42} y2={48} stroke={strokeColor} strokeWidth={3} strokeLinecap="round" />
      {/* Tilted growth beam (scale + upward trend) */}
      <Line x1={14} y1={27} x2={50} y2={19} stroke={accentColor} strokeWidth={3} strokeLinecap="round" />
      {/* Left pan */}
      <Path
        d="M14 27 L10 37 C10 39.5 18 39.5 18 37 Z"
        stroke={strokeColor}
        strokeWidth={2.2}
        strokeLinejoin="round"
        fill="none"
      />
      {/* Right pan (higher = growth) */}
      <Path
        d="M50 19 L46 29 C46 31.5 54 31.5 54 29 Z"
        stroke={accentColor}
        strokeWidth={2.2}
        strokeLinejoin="round"
        fill="none"
      />
      <Circle cx={32} cy={23} r={3.2} fill={accentColor} />
    </Svg>
  );
}
