import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Polyline, Circle as SvgCircle } from 'react-native-svg';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';
import { formatTND } from '@/utils/format';

interface BarDatum {
  label: string;
  income: number;
  expense: number;
}

interface IncomeExpenseChartProps {
  data: BarDatum[];
}

export function IncomeExpenseChart({ data }: IncomeExpenseChartProps) {
  const [selectedIdx, setSelectedIdx] = useState(data.length - 1);
  const maxVal = Math.max(
    1,
    ...data.flatMap((d) => [d.income, d.expense])
  );
  const active = data[selectedIdx] ?? data[data.length - 1];

  return (
    <View>
      {active ? (
        <View style={styles.tooltip}>
          <Text style={styles.tooltipMonth}>{active.label}</Text>
          <View style={styles.tooltipMetrics}>
            <View style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: Colors.emerald }]} />
              <Text style={styles.tooltipVal}>
                {formatTND(active.income, { decimals: 0 })}
              </Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: Colors.softGold }]} />
              <Text style={styles.tooltipVal}>
                {formatTND(active.expense, { decimals: 0 })}
              </Text>
            </View>
          </View>
        </View>
      ) : null}

      <View style={styles.barsRow}>
        {data.map((item, idx) => {
          const isSelected = idx === selectedIdx;
          const incH = Math.max(8, (item.income / maxVal) * 110);
          const expH = Math.max(8, (item.expense / maxVal) * 110);
          return (
            <Pressable
              key={item.label}
              onPress={() => setSelectedIdx(idx)}
              style={[styles.barGroup, isSelected && styles.barGroupSelected]}
            >
              <View style={styles.barPair}>
                <View
                  style={[
                    styles.bar,
                    {
                      height: incH,
                      backgroundColor: isSelected
                        ? Colors.deepEmerald
                        : Colors.emerald,
                    },
                  ]}
                />
                <View
                  style={[
                    styles.bar,
                    {
                      height: expH,
                      backgroundColor: isSelected ? '#B9924A' : Colors.softGold,
                    },
                  ]}
                />
              </View>
              <Text
                style={[
                  styles.barLabel,
                  isSelected && styles.barLabelSelected,
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: Colors.emerald }]} />
          <Text style={styles.legendText}>Revenus</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: Colors.softGold }]} />
          <Text style={styles.legendText}>Dépenses</Text>
        </View>
      </View>
    </View>
  );
}

interface ScoreLineChartProps {
  data: { label: string; score: number }[];
}

export function ScoreLineChart({ data }: ScoreLineChartProps) {
  const width = 310;
  const height = 110;
  const padX = 14;
  const padY = 14;
  const minScore = Math.min(...data.map((d) => d.score)) - 4;
  const maxScore = Math.max(...data.map((d) => d.score)) + 4;

  const points = data.map((d, i) => {
    const x = padX + (i / Math.max(1, data.length - 1)) * (width - padX * 2);
    const y =
      height -
      padY -
      ((d.score - minScore) / Math.max(1, maxScore - minScore)) *
        (height - padY * 2);
    return { x, y, ...d };
  });

  const polylinePoints = points.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <View style={styles.lineWrap}>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        <Line
          x1={padX}
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          stroke={Colors.border}
          strokeWidth={1}
        />
        <Polyline
          fill="none"
          stroke={Colors.emerald}
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polylinePoints}
        />
        {points.map((p, idx) => (
          <SvgCircle
            key={p.label}
            cx={p.x}
            cy={p.y}
            r={idx === points.length - 1 ? 5 : 3}
            fill={idx === points.length - 1 ? Colors.deepEmerald : Colors.emerald}
          />
        ))}
      </Svg>
      <View style={styles.lineLabels}>
        {data
          .filter((_, idx) => idx % 2 === 0 || idx === data.length - 1)
          .map((d) => (
            <Text key={d.label} style={styles.lineLabelText}>
              {d.label}
            </Text>
          ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tooltip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.background,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radii.md,
    marginBottom: Spacing.md,
  },
  tooltipMonth: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 13,
    color: Colors.deepEmerald,
  },
  tooltipMetrics: {
    flexDirection: 'row',
    gap: Spacing.base,
  },
  tooltipVal: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 12,
    color: Colors.charcoal,
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 142,
    paddingTop: Spacing.sm,
  },
  barGroup: {
    alignItems: 'center',
    flex: 1,
    paddingVertical: 4,
    borderRadius: Radii.sm,
  },
  barGroupSelected: {
    backgroundColor: Colors.softMintLight,
  },
  barPair: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 3,
    height: 112,
  },
  bar: {
    width: 10,
    borderRadius: 5,
  },
  barLabel: {
    fontFamily: FontFamilies.regular,
    fontSize: 11,
    color: Colors.secondaryText,
    marginTop: 6,
  },
  barLabelSelected: {
    fontFamily: FontFamilies.bold,
    color: Colors.deepEmerald,
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: Spacing.lg,
    marginTop: Spacing.md,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontFamily: FontFamilies.medium,
    fontSize: 12,
    color: Colors.secondaryText,
  },
  lineWrap: {
    width: '100%',
  },
  lineLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    marginTop: 4,
  },
  lineLabelText: {
    fontFamily: FontFamilies.regular,
    fontSize: 11,
    color: Colors.secondaryText,
  },
});
