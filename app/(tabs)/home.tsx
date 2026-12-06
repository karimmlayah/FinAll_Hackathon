import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Award,
  Bell,
  ChevronRight,
  FileCheck2,
  Mic,
  Package,
  Plus,
  ScanLine,
  Sparkles,
  TrendingUp,
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { WalletCard } from '@/components/cards/WalletCard';
import { IncomeExpenseChart } from '@/components/charts/IncomeExpenseChart';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { DemoBanner } from '@/components/ui/DemoBanner';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { useMizenStore } from '@/stores/useMizenStore';
import { usePatrimonyStore } from '@/stores/usePatrimonyStore';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';
import { formatShortDate, formatTND } from '@/utils/format';

export default function HomeScreen() {
  const { t } = useTranslation();
  const user = useMizenStore((s) => s.user);
  const business = useMizenStore((s) => s.business);
  const wallet = useMizenStore((s) => s.wallet);
  const hideWalletBalance = useMizenStore((s) => s.hideWalletBalance);
  const toggleWalletBalance = useMizenStore((s) => s.toggleWalletBalance);
  const statements = useMizenStore((s) => s.statements);
  const transactions = useMizenStore((s) => s.transactions);
  const creditScore = useMizenStore((s) => s.creditScore);
  const notifications = useMizenStore((s) => s.notifications);
  const language = useMizenStore((s) => s.language);
  const patrimonySummary = usePatrimonyStore((s) => s.patrimonySummary);
  const loadSavedAssets = usePatrimonyStore((s) => s.loadSavedAssets);

  useEffect(() => {
    loadSavedAssets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.phone]);

  const [period, setPeriod] = useState<3 | 6 | 12>(6);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const firstName = user.fullName.split(' ')[0] || 'Salma';

  const latestIncome =
    statements.incomeStatements[statements.incomeStatements.length - 1];
  const latestCash = statements.cashFlows[statements.cashFlows.length - 1];

  const chartData = statements.incomeStatements
    .slice(-period)
    .map((m) => ({
      label: m.label,
      income: m.revenue,
      expense: m.rawMaterials + m.operatingExpenses,
    }));

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        <ResponsiveContainer>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Pressable
                onPress={() => router.push('/(tabs)/profile')}
                style={styles.avatar}
              >
                <Text style={styles.avatarText}>{user.avatarInitials}</Text>
              </Pressable>
              <View>
                <Text style={styles.greeting}>
                  {t('home.greeting', { name: firstName })}
                </Text>
                <Text style={styles.bizName}>
                  {business.businessName} • {business.governorate}
                </Text>
              </View>
            </View>

            <View style={styles.headerRight}>
              <Badge label={t('common.demoBadge')} tone="gold" />
              <Pressable
                onPress={() => router.push('/notifications')}
                accessibilityRole="button"
                accessibilityLabel="Notifications"
                style={styles.bellBtn}
              >
                <Bell size={20} color={Colors.charcoal} />
                {unreadCount > 0 ? (
                  <View style={styles.bellBadge}>
                    <Text style={styles.bellBadgeText}>{unreadCount}</Text>
                  </View>
                ) : null}
              </Pressable>
            </View>
          </View>

          {/* Main Professional Wallet Card */}
          <WalletCard
            label={t('home.walletLabel')}
            businessName={business.businessName}
            accountNumber={wallet.accountNumber}
            balance={wallet.balance}
            hidden={hideWalletBalance}
            onToggleHidden={toggleWalletBalance}
            proBadge={t('home.proBadge')}
            onPressCard={() => router.push('/(tabs)/wallet')}
          />

          {/* Separate Professional Patrimony Summary Card */}
          <Pressable onPress={() => router.push('/patrimony')}>
            <Card padding="md" style={{ marginTop: Spacing.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Package size={18} color={Colors.deepEmerald} />
                  <Text style={{ fontFamily: FontFamilies.semiBold, fontSize: 14, color: Colors.charcoal }}>
                    {language === 'ar' ? 'ممتلكاتي المهنية' : 'Mon patrimoine professionnel'}
                  </Text>
                </View>
                <ChevronRight size={18} color={Colors.secondaryText} />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
                <View style={{ flex: 1, minWidth: 120 }}>
                  <Text style={{ fontFamily: FontFamilies.regular, fontSize: 11, color: Colors.secondaryText }}>
                    Valeur indicative matériel
                  </Text>
                  <Text style={{ fontFamily: FontFamilies.bold, fontSize: 14, color: Colors.deepEmerald, marginTop: 2 }}>
                    {patrimonySummary?.indicative_total_value_tnd != null
                      ? `${Number(patrimonySummary.indicative_total_value_tnd).toLocaleString('fr-FR')} TND`
                      : 'Non renseigné'}
                  </Text>
                </View>
                <View style={{ flex: 1, minWidth: 110 }}>
                  <Text style={{ fontFamily: FontFamilies.regular, fontSize: 11, color: Colors.secondaryText }}>
                    Stock déclaré
                  </Text>
                  <Text style={{ fontFamily: FontFamilies.semiBold, fontSize: 13, color: Colors.charcoal, marginTop: 2 }}>
                    {business.initialStock > 0 ? formatTND(business.initialStock, { decimals: 0 }) : 'Non renseigné'}
                  </Text>
                </View>
                <View style={{ minWidth: 90 }}>
                  <Text style={{ fontFamily: FontFamilies.regular, fontSize: 11, color: Colors.secondaryText }}>
                    Couverture
                  </Text>
                  <Text style={{ fontFamily: FontFamilies.semiBold, fontSize: 13, color: Colors.charcoal, marginTop: 2 }}>
                    {patrimonySummary ? `${patrimonySummary.valuation_coverage_pct}% (${patrimonySummary.valued_items_count}/${patrimonySummary.total_items})` : '0%'}
                  </Text>
                </View>
              </View>
            </Card>
          </Pressable>

          {/* Quick Actions */}
          <View style={styles.quickActions}>
            <QuickAction
              icon={<ArrowDownLeft size={20} color={Colors.deepEmerald} />}
              label={t('home.receive')}
              onPress={() => router.push('/wallet/receive')}
            />
            <QuickAction
              icon={<ArrowUpRight size={20} color={Colors.deepEmerald} />}
              label={t('home.pay')}
              onPress={() => router.push('/wallet/pay')}
            />
            <QuickAction
              icon={<ScanLine size={20} color={Colors.deepEmerald} />}
              label={t('home.scan')}
              onPress={() => router.push('/(tabs)/scan')}
            />
            <QuickAction
              icon={<Plus size={20} color={Colors.deepEmerald} />}
              label={t('home.addTx')}
              onPress={() => router.push('/scan/manual')}
            />
            <QuickAction
              icon={<Mic size={20} color={Colors.emeraldDark} />}
              label="Voice"
              highlight
              onPress={() => router.push('/scan/voice')}
            />
          </View>

          {/* Financial Overview 2x2 */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>
              {t('home.financialOverview')}
            </Text>
            <Pressable
              onPress={() => router.push('/finance')}
              style={styles.seeAllBtn}
            >
              <Text style={styles.seeAllText}>Mizen Finance</Text>
              <ChevronRight size={15} color={Colors.deepEmerald} />
            </Pressable>
          </View>

          <View style={styles.kpiGrid}>
            <KpiCard
              label={t('home.monthlyRevenue')}
              value={formatTND(latestIncome.revenue, { decimals: 0 })}
              tone="emerald"
            />
            <KpiCard
              label={t('home.netProfit')}
              value={formatTND(latestIncome.netProfit, { decimals: 0 })}
              tone="dark"
            />
            <KpiCard
              label={t('home.monthlyCashFlow')}
              value={formatTND(latestCash.netCashMovement, {
                decimals: 0,
                showSign: true,
              })}
              tone="emerald"
            />
            <KpiCard
              label={t('home.remainingDebt')}
              value={formatTND(business.existingLoans, { decimals: 0 })}
              tone="gold"
            />
          </View>

          {/* Income vs Expense Chart */}
          <Card style={styles.sectionCard}>
            <View style={styles.chartHeader}>
              <Text style={styles.cardTitle}>{t('home.incomeVsExpense')}</Text>
              <View style={styles.periodRow}>
                {([3, 6, 12] as const).map((p) => (
                  <Pressable
                    key={p}
                    onPress={() => setPeriod(p)}
                    style={[
                      styles.periodPill,
                      period === p && styles.periodPillActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.periodText,
                        period === p && styles.periodTextActive,
                      ]}
                    >
                      {p}M
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
            <IncomeExpenseChart data={chartData} />
          </Card>

          {/* Score Preview & Health Summary */}
          <View style={styles.dualRow}>
            <Pressable
              onPress={() => router.push('/(tabs)/score')}
              style={styles.dualCol}
            >
              <Card variant="mint" style={styles.fullHeight}>
                <View style={styles.iconRow}>
                  <Award size={18} color={Colors.deepEmerald} />
                  <Text style={styles.miniLabel}>
                    {t('home.creditScorePreview')}
                  </Text>
                </View>
                <Text style={styles.scoreBig}>
                  {creditScore.overallScore}
                  <Text style={styles.scoreMax}>/100</Text>
                </Text>
                <Text style={styles.miniDesc}>
                  Classe {creditScore.riskClass} • {t('home.viewDetails')}
                </Text>
              </Card>
            </Pressable>

            <Pressable
              onPress={() => router.push('/stress-test')}
              style={styles.dualCol}
            >
              <Card style={styles.fullHeight}>
                <View style={styles.iconRow}>
                  <TrendingUp size={18} color={Colors.emerald} />
                  <Text style={styles.miniLabel}>Stress Test</Text>
                </View>
                <Text style={styles.healthTitle}>
                  {t('home.healthSummary')}
                </Text>
                <Text style={styles.miniDesc}>
                  {t('home.healthSummaryDesc')}
                </Text>
              </Card>
            </Pressable>
          </View>

          {/* Mizen Coach Recommendation */}
          <Card variant="emerald" style={styles.coachCard}>
            <View style={styles.coachTop}>
              <View style={styles.coachBadge}>
                <Sparkles size={14} color={Colors.softGold} />
                <Text style={styles.coachBadgeText}>MIZEN COACH</Text>
              </View>
              <Pressable onPress={() => router.push('/coach')}>
                <Text style={styles.coachLink}>{t('home.askCoach')}</Text>
              </Pressable>
            </View>
            <Text style={styles.coachTitle}>{t('home.coachCardTitle')}</Text>
            <Text style={styles.coachBody}>{t('home.coachCardBody')}</Text>
          </Card>

          {/* Financial Passport Shortcut */}
          <Pressable onPress={() => router.push('/passport')}>
            <Card style={styles.passportCard}>
              <View style={styles.passportLeft}>
                <View style={styles.passportIcon}>
                  <FileCheck2 size={22} color={Colors.deepEmerald} />
                </View>
                <View style={styles.passportText}>
                  <Text style={styles.cardTitle}>
                    {t('home.passportShortcut')}
                  </Text>
                  <Text style={styles.miniDesc}>
                    {t('home.passportShortcutDesc')}
                  </Text>
                </View>
              </View>
              <ChevronRight size={18} color={Colors.secondaryText} />
            </Card>
          </Pressable>

          {/* Recent Transactions */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>
              {t('home.recentTransactions')}
            </Text>
            <Pressable
              onPress={() => router.push('/wallet/transactions')}
              style={styles.seeAllBtn}
            >
              <Text style={styles.seeAllText}>{t('home.seeAll')}</Text>
              <ChevronRight size={15} color={Colors.deepEmerald} />
            </Pressable>
          </View>

          <Card padding="none" style={styles.txListCard}>
            {transactions.slice(0, 4).map((tx, idx) => {
              const isIncome = tx.type === 'income';
              return (
                <Pressable
                  key={tx.id}
                  onPress={() => router.push('/wallet/transactions')}
                  style={[
                    styles.txRow,
                    idx < 3 && styles.txDivider,
                  ]}
                >
                  <View
                    style={[
                      styles.txIcon,
                      {
                        backgroundColor: isIncome
                          ? Colors.softMintLight
                          : Colors.softGoldBg,
                      },
                    ]}
                  >
                    {isIncome ? (
                      <ArrowDownLeft size={16} color={Colors.emeraldDark} />
                    ) : (
                      <ArrowUpRight size={16} color="#9A7228" />
                    )}
                  </View>
                  <View style={styles.txInfo}>
                    <Text style={styles.txDesc} numberOfLines={1}>
                      {tx.description}
                    </Text>
                    <Text style={styles.txMeta}>
                      {tx.counterparty} • {formatShortDate(tx.date, language)}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.txAmount,
                      { color: isIncome ? Colors.emeraldDark : Colors.charcoal },
                    ]}
                  >
                    {formatTND(isIncome ? tx.amount : -tx.amount, {
                      decimals: 3,
                      showSign: isIncome,
                    })}
                  </Text>
                </Pressable>
              );
            })}
          </Card>

          <DemoBanner text={t('common.simulatedNotice')} />
        </ResponsiveContainer>
      </ScrollView>
    </SafeAreaView>
  );
}

function QuickAction({
  icon,
  label,
  onPress,
  highlight = false,
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
  highlight?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.quickItem,
        pressed && { opacity: 0.75 },
      ]}
    >
      <View
        style={[
          styles.quickCircle,
          highlight && {
            backgroundColor: Colors.softMint,
            borderColor: Colors.emerald,
          },
        ]}
      >
        {icon}
      </View>
      <Text style={styles.quickLabel} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function KpiCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: 'emerald' | 'dark' | 'gold';
}) {
  const accent =
    tone === 'emerald'
      ? Colors.emeraldDark
      : tone === 'gold'
      ? '#9A7228'
      : Colors.deepEmerald;

  return (
    <Card style={styles.kpiCard} padding="md">
      <Text style={styles.kpiLabel}>{label}</Text>
      <Text style={[styles.kpiValue, { color: accent }]}>{value}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.base, paddingBottom: Spacing.xxl },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.base,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    flex: 1,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.deepEmerald,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: FontFamilies.bold,
    fontSize: 15,
    color: Colors.white,
  },
  greeting: {
    fontFamily: FontFamilies.bold,
    fontSize: 18,
    color: Colors.charcoal,
  },
  bizName: {
    fontFamily: FontFamilies.medium,
    fontSize: 12,
    color: Colors.secondaryText,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  bellBtn: {
    width: 40,
    height: 40,
    borderRadius: Radii.md,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  bellBadge: {
    position: 'absolute',
    top: 5,
    right: 6,
    minWidth: 15,
    height: 15,
    borderRadius: 8,
    backgroundColor: Colors.error,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  bellBadgeText: {
    fontFamily: FontFamilies.bold,
    fontSize: 9,
    color: Colors.white,
  },
  quickActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginVertical: Spacing.lg,
    gap: 6,
  },
  quickItem: {
    flex: 1,
    alignItems: 'center',
  },
  quickCircle: {
    width: 50,
    height: 50,
    borderRadius: 18,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  quickLabel: {
    fontFamily: FontFamilies.medium,
    fontSize: 11,
    color: Colors.charcoal,
    textAlign: 'center',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm + 2,
    marginTop: Spacing.xs,
  },
  sectionTitle: {
    fontFamily: FontFamilies.bold,
    fontSize: 16,
    color: Colors.charcoal,
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  seeAllText: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 13,
    color: Colors.deepEmerald,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm + 2,
    marginBottom: Spacing.base,
  },
  kpiCard: {
    width: '48.4%',
  },
  kpiLabel: {
    fontFamily: FontFamilies.medium,
    fontSize: 12,
    color: Colors.secondaryText,
    marginBottom: 4,
  },
  kpiValue: {
    fontFamily: FontFamilies.bold,
    fontSize: 18,
  },
  sectionCard: {
    marginBottom: Spacing.base,
  },
  chartHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  cardTitle: {
    fontFamily: FontFamilies.bold,
    fontSize: 15,
    color: Colors.charcoal,
  },
  periodRow: {
    flexDirection: 'row',
    gap: 4,
    backgroundColor: Colors.background,
    padding: 3,
    borderRadius: Radii.md,
  },
  periodPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.sm,
  },
  periodPillActive: {
    backgroundColor: Colors.deepEmerald,
  },
  periodText: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 11,
    color: Colors.secondaryText,
  },
  periodTextActive: {
    color: Colors.white,
  },
  dualRow: {
    flexDirection: 'row',
    gap: Spacing.sm + 2,
    marginBottom: Spacing.base,
  },
  dualCol: {
    flex: 1,
  },
  fullHeight: {
    flex: 1,
    justifyContent: 'space-between',
  },
  iconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  miniLabel: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 12,
    color: Colors.deepEmerald,
  },
  scoreBig: {
    fontFamily: FontFamilies.bold,
    fontSize: 28,
    color: Colors.deepEmerald,
  },
  scoreMax: {
    fontSize: 14,
    color: Colors.secondaryText,
  },
  healthTitle: {
    fontFamily: FontFamilies.bold,
    fontSize: 15,
    color: Colors.charcoal,
    marginBottom: 2,
  },
  miniDesc: {
    fontFamily: FontFamilies.regular,
    fontSize: 12,
    color: Colors.secondaryText,
    marginTop: 2,
  },
  coachCard: {
    marginBottom: Spacing.base,
  },
  coachTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  coachBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.full,
  },
  coachBadgeText: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 10,
    color: Colors.softGold,
    letterSpacing: 0.6,
  },
  coachLink: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 13,
    color: Colors.softMint,
  },
  coachTitle: {
    fontFamily: FontFamilies.bold,
    fontSize: 16,
    color: Colors.white,
    marginBottom: 4,
  },
  coachBody: {
    fontFamily: FontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
    color: 'rgba(255,255,255,0.82)',
  },
  passportCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.lg,
  },
  passportLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    flex: 1,
  },
  passportIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: Colors.softMintLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  passportText: {
    flex: 1,
  },
  txListCard: {
    marginBottom: Spacing.base,
    overflow: 'hidden',
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.base,
    gap: Spacing.md,
  },
  txDivider: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  txIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txInfo: {
    flex: 1,
  },
  txDesc: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 14,
    color: Colors.charcoal,
  },
  txMeta: {
    fontFamily: FontFamilies.regular,
    fontSize: 12,
    color: Colors.secondaryText,
    marginTop: 2,
  },
  txAmount: {
    fontFamily: FontFamilies.bold,
    fontSize: 14,
  },
});
