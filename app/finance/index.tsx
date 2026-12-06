import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { IncomeExpenseChart } from '@/components/charts/IncomeExpenseChart';
import { Card } from '@/components/ui/Card';
import { DemoBanner } from '@/components/ui/DemoBanner';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { useMizenStore } from '@/stores/useMizenStore';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';
import { formatTND } from '@/utils/format';

export default function FinanceScreen() {
  const { t } = useTranslation();
  const statements = useMizenStore((s) => s.statements);
  const [tab, setTab] = useState<'income' | 'cash' | 'balance'>('income');
  const [monthIdx, setMonthIdx] = useState(
    statements.incomeStatements.length - 1
  );

  const inc = statements.incomeStatements[monthIdx];
  const cf = statements.cashFlows[monthIdx];
  const bs = statements.balanceSheet;

  const chartData = statements.incomeStatements.slice(-6).map((m) => ({
    label: m.label,
    income: m.revenue,
    expense: m.rawMaterials + m.operatingExpenses,
  }));

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader
        title={t('finance.title')}
        subtitle={t('finance.subtitle')}
      />
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        <ResponsiveContainer>
          {/* 3 Tabs */}
          <View style={styles.tabBar}>
            {(
              [
                ['income', t('finance.incomeStatement')],
                ['cash', t('finance.cashFlow')],
                ['balance', t('finance.balanceSheet')],
              ] as const
            ).map(([id, label]) => (
              <Pressable
                key={id}
                onPress={() => setTab(id)}
                style={[styles.tab, tab === id && styles.tabActive]}
              >
                <Text
                  style={[styles.tabText, tab === id && styles.tabTextActive]}
                  numberOfLines={1}
                >
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>

          {/* Month Filter */}
          {tab !== 'balance' ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.monthStrip}
            >
              {statements.incomeStatements.map((m, idx) => (
                <Pressable
                  key={m.month}
                  onPress={() => setMonthIdx(idx)}
                  style={[
                    styles.monthPill,
                    monthIdx === idx && styles.monthPillActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.monthText,
                      monthIdx === idx && styles.monthTextActive,
                    ]}
                  >
                    {m.label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}

          {tab === 'income' ? (
            <>
              <Card padding="lg" style={styles.statementCard}>
                <Text style={styles.cardHeading}>
                  {t('finance.incomeStatement')} — {inc.label} 2026
                </Text>
                <StatementRow
                  label={t('finance.revenue')}
                  value={formatTND(inc.revenue, { decimals: 3 })}
                  positive
                />
                <StatementRow
                  label={t('finance.rawMaterials')}
                  value={formatTND(-inc.rawMaterials, { decimals: 3 })}
                />
                <StatementRow
                  label={t('finance.operatingExpenses')}
                  value={formatTND(-inc.operatingExpenses, { decimals: 3 })}
                />
                <StatementRow
                  label={t('finance.loanInterest')}
                  value={formatTND(-inc.loanInterest, { decimals: 3 })}
                />
                <StatementRow
                  label={t('finance.netProfit')}
                  value={formatTND(inc.netProfit, { decimals: 3 })}
                  total
                />
              </Card>

              <Card style={styles.chartCard}>
                <Text style={styles.cardHeading}>Tendance sur 6 mois</Text>
                <IncomeExpenseChart data={chartData} />
              </Card>
            </>
          ) : null}

          {tab === 'cash' ? (
            <Card padding="lg" style={styles.statementCard}>
              <Text style={styles.cardHeading}>
                {t('finance.cashFlow')} — {cf.label} 2026
              </Text>
              <StatementRow
                label={t('finance.openingCash')}
                value={formatTND(cf.openingCash, { decimals: 3 })}
              />
              <StatementRow
                label={t('finance.operatingReceipts')}
                value={formatTND(cf.operatingReceipts, {
                  decimals: 3,
                  showSign: true,
                })}
                positive
              />
              <StatementRow
                label={t('finance.operatingPayments')}
                value={formatTND(-cf.operatingPayments, { decimals: 3 })}
              />
              <StatementRow
                label={t('finance.financingPayments')}
                value={formatTND(-cf.financingPayments, { decimals: 3 })}
              />
              <StatementRow
                label={t('finance.netCashMovement')}
                value={formatTND(cf.netCashMovement, {
                  decimals: 3,
                  showSign: true,
                })}
                positive
              />
              <StatementRow
                label={t('finance.closingCash')}
                value={formatTND(cf.closingCash, { decimals: 3 })}
                total
              />
            </Card>
          ) : null}

          {tab === 'balance' ? (
            <Card padding="lg" style={styles.statementCard}>
              <Text style={styles.cardHeading}>
                {t('finance.balanceSheet')} — Déc 2026
              </Text>
              <StatementRow
                label={t('finance.equipment')}
                value={formatTND(bs.equipment, { decimals: 3 })}
              />
              <StatementRow
                label={t('finance.inventory')}
                value={formatTND(bs.inventory, { decimals: 3 })}
              />
              <StatementRow
                label={t('finance.receivables')}
                value={formatTND(bs.receivables, { decimals: 3 })}
              />
              <StatementRow
                label={t('finance.cash')}
                value={formatTND(bs.cash, { decimals: 3 })}
              />
              <StatementRow
                label={t('finance.totalAssets')}
                value={formatTND(bs.totalAssets, { decimals: 3 })}
                total
              />
              <View style={styles.spacer} />
              <StatementRow
                label={t('finance.loans')}
                value={formatTND(bs.loans, { decimals: 3 })}
              />
              <StatementRow
                label={t('finance.equity')}
                value={formatTND(bs.equity, { decimals: 3 })}
                total
              />
            </Card>
          ) : null}

          <DemoBanner text={t('common.unauditedReport')} />
        </ResponsiveContainer>
      </ScrollView>
    </SafeAreaView>
  );
}

function StatementRow({
  label,
  value,
  positive = false,
  total = false,
}: {
  label: string;
  value: string;
  positive?: boolean;
  total?: boolean;
}) {
  return (
    <View style={[styles.row, total && styles.rowTotal]}>
      <Text style={[styles.rowLabel, total && styles.rowLabelTotal]}>
        {label}
      </Text>
      <Text
        style={[
          styles.rowVal,
          positive && { color: Colors.emeraldDark },
          total && styles.rowValTotal,
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.base, paddingBottom: Spacing.xxl },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: Colors.white,
    borderRadius: Radii.lg,
    padding: 4,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.md,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radii.md,
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  tabActive: {
    backgroundColor: Colors.deepEmerald,
  },
  tabText: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 12,
    color: Colors.secondaryText,
  },
  tabTextActive: {
    color: Colors.white,
  },
  monthStrip: {
    gap: 8,
    paddingBottom: Spacing.md,
  },
  monthPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Radii.full,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  monthPillActive: {
    backgroundColor: Colors.softMint,
    borderColor: Colors.emerald,
  },
  monthText: {
    fontFamily: FontFamilies.medium,
    fontSize: 12,
    color: Colors.secondaryText,
  },
  monthTextActive: {
    fontFamily: FontFamilies.bold,
    color: Colors.deepEmerald,
  },
  statementCard: {
    marginBottom: Spacing.base,
  },
  chartCard: {
    marginBottom: Spacing.base,
  },
  cardHeading: {
    fontFamily: FontFamilies.bold,
    fontSize: 16,
    color: Colors.charcoal,
    marginBottom: Spacing.md,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  rowTotal: {
    borderBottomWidth: 0,
    borderTopWidth: 1.5,
    borderTopColor: Colors.deepEmerald,
    marginTop: 4,
    paddingTop: 12,
  },
  rowLabel: {
    fontFamily: FontFamilies.medium,
    fontSize: 14,
    color: Colors.secondaryText,
    flex: 1,
  },
  rowLabelTotal: {
    fontFamily: FontFamilies.bold,
    color: Colors.charcoal,
  },
  rowVal: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 14,
    color: Colors.charcoal,
  },
  rowValTotal: {
    fontFamily: FontFamilies.bold,
    fontSize: 16,
    color: Colors.deepEmerald,
  },
  spacer: { height: Spacing.md },
});
