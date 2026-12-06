import React from 'react';
import Svg, { Rect } from 'react-native-svg';
import { Colors } from '@/theme/tokens';

interface DemoQrCodeProps {
  seed: string;
  size?: number;
}

export function DemoQrCode({ seed, size = 156 }: DemoQrCodeProps) {
  const grid = 15;
  const cell = size / grid;

  const isFinder = (r: number, c: number) => {
    const topLeft = r < 4 && c < 4;
    const topRight = r < 4 && c >= grid - 4;
    const bottomLeft = r >= grid - 4 && c < 4;
    return topLeft || topRight || bottomLeft;
  };

  const cells: { r: number; c: number }[] = [];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }

  for (let r = 0; r < grid; r++) {
    for (let c = 0; c < grid; c++) {
      if (isFinder(r, c)) {
        const localR = r >= grid - 4 ? r - (grid - 4) : r;
        const localC = c >= grid - 4 ? c - (grid - 4) : c;
        const border = localR === 0 || localR === 3 || localC === 0 || localC === 3;
        const center = (localR === 1 || localR === 2) && (localC === 1 || localC === 2);
        if (border || (center && localR === 1 && localC === 1)) {
          cells.push({ r, c });
        }
      } else {
        const bit = ((hash + r * 17 + c * 31 + r * c) % 5) < 2;
        if (bit) cells.push({ r, c });
      }
    }
  }

  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Rect x={0} y={0} width={size} height={size} rx={12} fill={Colors.white} />
      {cells.map(({ r, c }) => (
        <Rect
          key={`${r}-${c}`}
          x={c * cell + 1}
          y={r * cell + 1}
          width={cell - 1.5}
          height={cell - 1.5}
          rx={2}
          fill={Colors.deepEmerald}
        />
      ))}
    </Svg>
  );
}
