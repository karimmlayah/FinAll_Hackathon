import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AlertTriangle, Sparkles } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { CircularGauge } from '@/components/charts/CircularGauge';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { DemoBanner } from '@/components/ui/DemoBanner';
import { RangeSlider } from '@/components/ui/RangeSlider';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { calculateStressTest } from '@/services/mock/mizenService';
import { useMizenStore } from '@/stores/useMizenStore';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';
import { formatTND } from '@/utils/format';

export default function StressTestScreen() {
  const { t } = useTranslation();
  const stressScenario = useMizenStore((s) => s.stressScenario);
  const setStressScenario = useMizenStore((s) => s.setStressScenario);
  const applyStressPreset = useMizenStore((s) => s.applyStressPreset);

  const res = calculateStressTest(stressScenario);

  const gaugeColor =
    res.riskLevel === 'healthy'
      ? Colors.emerald
      : res.riskLevel === 'caution'
      ? Colors.warning
      : Colors.error;

  const riskBadge =
    res.riskLevel === 'healthy'
      ? { label: 'Résilient', tone: 'emerald' as const }
      : res.riskLevel === 'caution'
      ? { label: 'Vigilance', tone: 'warning' as const }
      : { label: 'Sous tension', tone: 'error' as const };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader
        title={t('stress.title')}
        subtitle={t('stress.subtitle')}
        rightAction={<Badge label={riskBadge.label} tone={riskBadge.tone} />}
      />
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        <ResponsiveContainer>
          {/* Presets */}
          <Text style={styles.sectionLabel}>{t('stress.presets')}</Text>
          <View style={styles.presetRow}>
            {(
              [
                ['normal', t('stress.normal')],
                ['moderate', t('stress.moderate')],
                ['severe', t('stress.severe')],
              ] as const
            ).map(([id, label]) => {
              const active = stressScenario.name === id;
              return (
                <Pressable
                  key={id}
                  onPress={() => applyStressPreset(id)}
                  style={[styles.presetBtn, active && styles.presetActive]}
                >
                  <Text
                    style={[
                      styles.presetText,
                      active && styles.presetTextActive,
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* DSCR Gauge & Summary */}
          <Card padding="lg" style={styles.gaugeCard}>
            <CircularGauge
              value={Math.min(4, Math.max(0, res.dscr))}
              maxValue={4}
              size={168}
              strokeWidth={14}
              displayValue={`${res.dscr.toFixed(2)}x`}
              label={t('stress.dscrLabel')}
              sublabel="Seuil sain ≥ 1.50x"
              color={gaugeColor}
            />

            <View style={styles.summaryRow}>
              <View style={styles.summaryBox}>
                <Text style={styles.summaryLbl}>
                  {t('stress.availableCashFlow')}
                </Text>
                <Text style={styles.summaryVal}>
                  {formatTND(res.availableCashFlow, { decimals: 0 })}
                </Text>
              </View>
              <View style={styles.summaryBox}>
                <Text style={styles.summaryLbl}>
                  {t('stress.remainingCash')}
                </Text>
                <Text
                  style={[
                    styles.summaryVal,
                    {
                      color:
                        res.remainingCash >= 0
                          ? Colors.emeraldDark
                          : Colors.error,
                    },
                  ]}
                >
                  {formatTND(res.remainingCash, { decimals: 0 })}
                </Text>
              </View>
            </View>

            {res.shortage > 0 ? (
              <View style={styles.shortageAlert}>
                <AlertTriangle size={16} color={Colors.error} />
                <Text style={styles.shortageText}>
                  {t('stress.shortageAlert', {
                    amount: formatTND(res.shortage, { decimals: 0 }),
                  })}
                </Text>
              </View>
            ) : null}
          </Card>

          {/* Interactive Sliders */}
          <Card padding="lg" style={styles.slidersCard}>
            <RangeSlider
              label={t('stress.salesDecrease')}
              value={stressScenario.salesDecreasePct}
              min={0}
              max={60}
              step={5}
              unit="%"
              accentColor={Colors.warning}
              onChange={(v) => setStressScenario({ salesDecreasePct: v })}
            />
            <RangeSlider
              label={t('stress.materialIncrease')}
              value={stressScenario.materialIncreasePct}
              min={0}
              max={50}
              step={5}
              unit="%"
              accentColor={Colors.softGold}
              onChange={(v) => setStressScenario({ materialIncreasePct: v })}
            />
            <RangeSlider
              label={t('stress.operatingIncrease')}
              value={stressScenario.operatingIncreasePct}
              min={0}
              max={50}
              step={5}
              unit="%"
              accentColor={Colors.softGold}
              onChange={(v) => setStressScenario({ operatingIncreasePct: v })}
            />
            <RangeSlider
              label={t('stress.additionalLoan')}
              value={stressScenario.additionalLoanPayment}
              min={0}
              max={1000}
              step={50}
              unit="TND"
              accentColor={Colors.deepEmerald}
              onChange={(v) => setStressScenario({ additionalLoanPayment: v })}
            />
          </Card>

          {/* Before / After Comparison */}
          <Card padding="lg" style={styles.compareCard}>
            <Text style={styles.cardHeading}>{t('stress.beforeAfter')}</Text>
            <CompareRow
              label="Ventes encaissées"
              before={formatTND(res.baselineRevenue, { decimals: 0 })}
              after={formatTND(res.simulatedRevenue, { decimals: 0 })}
            />
            <CompareRow
              label="Dépenses d’exploitation"
              before={formatTND(res.baselineExpenses, { decimals: 0 })}
              after={formatTND(res.simulatedExpenses, { decimals: 0 })}
            />
            <CompareRow
              label="Mensualités totales"
              before={formatTND(res.baselineDebtPayments, { decimals: 0 })}
              after={formatTND(res.totalDebtPayments, { decimals: 0 })}
            />
            <CompareRow
              label="Trésorerie restante"
              before={formatTND(res.baselineRemainingCash, { decimals: 0 })}
              after={formatTND(res.remainingCash, { decimals: 0 })}
              highlight
            />
          </Card>

          {/* Coach Suggestions */}
          <Card variant="mint" style={styles.coachCard}>
            <View style={styles.coachHeader}>
              <Sparkles size={16} color={Colors.deepEmerald} />
              <Text style={styles.coachTitle}>
                {t('stress.coachSuggestions')}
              </Text>
            </View>
            <Text style={styles.coachText}>
              {res.riskLevel === 'critical'
                ? 'Ce scénario hypothétique crée un déficit de trésorerie. Évitez une nouvelle mensualité sans réserve préalable d’au moins 1,500 TND et négociez des achats groupés d’argile.'
                : res.riskLevel === 'caution'
                ? 'Votre marge de sécurité devient étroite. Conservez une réserve de trésorerie équivalente à 2 mois de charges fixes avant tout nouvel engagement.'
                : 'Votre atelier absorbe ce scénario hypothétique tout en maintenant une capacité de remboursement confortable.'}
            </Text>
          </Card>

          <DemoBanner text="Simulation hypothétique — Ne modifie ni votre Business Wallet, ni vos états financiers, ni votre Mizen Score." />
        </ResponsiveContainer>
      </ScrollView>
    </SafeAreaView>
  );
}

function CompareRow({
  label,
  before,
  after,
  highlight = false,
}: {
  label: string;
  before: string;
  after: string;
  highlight?: boolean;
}) {
  return (
    <View style={[styles.compRow, highlight && styles.compHighlight]}>
      <Text style={styles.compLabel}>{label}</Text>
      <Text style={styles.compBefore}>{before}</Text>
      <Text style={styles.compAfter}>{after}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.base, paddingBottom: Spacing.xxl },
  sectionLabel: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 13,
    color: Colors.secondaryText,
    marginBottom: Spacing.sm,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: Spacing.base,
  },
  presetBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radii.md,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
  },
  presetActive: {
    backgroundColor: Colors.deepEmerald,
    borderColor: Colors.deepEmerald,
  },
  presetText: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 13,
    color: Colors.charcoal,
  },
  presetTextActive: { color: Colors.white },
  gaugeCard: {
    alignItems: 'center',
    marginBottom: Spacing.base,
  },
  summaryRow: {
    flexDirection: 'row',
    width: '100%',
    gap: Spacing.md,
    marginTop: Spacing.base,
  },
  summaryBox: {
    flex: 1,
    backgroundColor: Colors.background,
    borderRadius: Radii.md,
    padding: Spacing.md,
    alignItems: 'center',
  },
  summaryLbl: {
    fontFamily: FontFamilies.regular,
    fontSize: 11,
    color: Colors.secondaryText,
  },
  summaryVal: {
    fontFamily: FontFamilies.bold,
    fontSize: 16,
    color: Colors.charcoal,
    marginTop: 2,
  },
  shortageAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.errorBg,
    borderRadius: Radii.md,
    padding: Spacing.md,
    marginTop: Spacing.md,
    width: '100%',
  },
  shortageText: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 13,
    color: Colors.error,
  },
  slidersCard: { marginBottom: Spacing.base },
  compareCard: { marginBottom: Spacing.base },
  cardHeading: {
    fontFamily: FontFamilies.bold,
    fontSize: 16,
    color: Colors.charcoal,
    marginBottom: Spacing.md,
  },
  compRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  compHighlight: {
    borderBottomWidth: 0,
    paddingTop: 12,
  },
  compLabel: {
    flex: 1.3,
    fontFamily: FontFamilies.medium,
    fontSize: 13,
    color: Colors.charcoal,
  },
  compBefore: {
    flex: 1,
    fontFamily: FontFamilies.regular,
    fontSize: 13,
    color: Colors.secondaryText,
    textAlign: 'right',
  },
  compAfter: {
    flex: 1,
    fontFamily: FontFamilies.bold,
    fontSize: 13,
    color: Colors.deepEmerald,
    textAlign: 'right',
  },
  coachCard: { marginBottom: Spacing.base },
  coachHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  coachTitle: {
    fontFamily: FontFamilies.bold,
    fontSize: 14,
    color: Colors.deepEmerald,
  },
  coachText: {
    fontFamily: FontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
    color: Colors.charcoal,
  },
});
