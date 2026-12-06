import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  FileCheck2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { CircularGauge } from '@/components/charts/CircularGauge';
import { ScoreLineChart } from '@/components/charts/IncomeExpenseChart';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DemoBanner } from '@/components/ui/DemoBanner';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { useMizenStore } from '@/stores/useMizenStore';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';
import { formatShortDate } from '@/utils/format';

export default function ScoreScreen() {
  const { t } = useTranslation();
  const creditScore = useMizenStore((s) => s.creditScore);
  const language = useMizenStore((s) => s.language);
  const [expandedPillar, setExpandedPillar] = useState<string | null>('repayment');

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        <ResponsiveContainer>
          <View style={styles.header}>
            <Text style={styles.title}>{t('score.title')}</Text>
            <Badge
              label={t('score.riskClass', { cls: creditScore.riskClass })}
              tone="emerald"
            />
          </View>

          {/* Hero Gauge Card */}
          <Card padding="lg" style={styles.gaugeCard}>
            <CircularGauge
              value={creditScore.overallScore}
              maxValue={100}
              size={188}
              strokeWidth={15}
              label={`${creditScore.overallScore}/100`}
              sublabel={
                language === 'ar'
                  ? creditScore.riskLabelAr
                  : creditScore.riskLabelFr
              }
              color={Colors.emerald}
            />

            <View style={styles.metricsStrip}>
              <View style={styles.metricItem}>
                <Text style={styles.metricVal}>
                  {creditScore.dataReliability}%
                </Text>
                <Text style={styles.metricLbl}>
                  {t('score.dataReliability')}
                </Text>
              </View>
              <View style={styles.metricDivider} />
              <View style={styles.metricItem}>
                <Text style={styles.metricVal}>
                  {creditScore.evidenceCoverage}%
                </Text>
                <Text style={styles.metricLbl}>
                  {t('score.evidenceCoverage')}
                </Text>
              </View>
              <View style={styles.metricDivider} />
              <View style={styles.metricItem}>
                <Text style={styles.metricVal}>
                  {formatShortDate(creditScore.lastCalculatedAt, language)}
                </Text>
                <Text style={styles.metricLbl}>
                  {t('score.lastCalculated')}
                </Text>
              </View>
            </View>
          </Card>

          <DemoBanner
            text={`${t('common.provisionalScore')} — Ce score ne représente pas une probabilité de remboursement.`}
            tone="warning"
          />

          {/* 12-month Score Evolution */}
          <Card style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>{t('score.evolution')}</Text>
            <ScoreLineChart data={creditScore.history12Months} />
          </Card>

          {/* 5 Scoring Pillars */}
          <Text style={styles.outerSectionTitle}>
            {t('score.pillarsTitle')}
          </Text>
          <Card padding="none" style={styles.pillarsCard}>
            {creditScore.pillars.map((pillar, idx) => {
              const isOpen = expandedPillar === pillar.id;
              const barColor =
                pillar.status === 'strong'
                  ? Colors.emerald
                  : pillar.status === 'moderate'
                  ? Colors.softGold
                  : Colors.warning;

              return (
                <Pressable
                  key={pillar.id}
                  onPress={() =>
                    setExpandedPillar(isOpen ? null : pillar.id)
                  }
                  style={[
                    styles.pillarItem,
                    idx < creditScore.pillars.length - 1 && styles.divider,
                  ]}
                >
                  <View style={styles.pillarTop}>
                    <View style={styles.pillarLeft}>
                      <Text style={styles.pillarTitle}>
                        {t(pillar.titleKey)}
                      </Text>
                      <Text style={styles.pillarWeight}>
                        Pondération : {pillar.weight}%
                      </Text>
                    </View>
                    <View style={styles.pillarRight}>
                      <Text style={styles.pillarScore}>{pillar.score}/100</Text>
                      {isOpen ? (
                        <ChevronUp size={16} color={Colors.secondaryText} />
                      ) : (
                        <ChevronDown size={16} color={Colors.secondaryText} />
                      )}
                    </View>
                  </View>

                  <View style={styles.barTrack}>
                    <View
                      style={[
                        styles.barFill,
                        { width: `${pillar.score}%`, backgroundColor: barColor },
                      ]}
                    />
                  </View>

                  {isOpen ? (
                    <Text style={styles.pillarSummary}>
                      {t(pillar.summaryKey)} (Contribution :{' '}
                      {pillar.weightedContribution.toFixed(1)} pts)
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </Card>

          {/* Positive & Negative Factors */}
          <Text style={styles.outerSectionTitle}>
            {t('score.factorsTitle')}
          </Text>
          <Card padding="md" style={styles.factorsCard}>
            {creditScore.factors.map((f) => {
              const pos = f.type === 'positive';
              return (
                <View key={f.id} style={styles.factorRow}>
                  <View
                    style={[
                      styles.factorIcon,
                      {
                        backgroundColor: pos
                          ? Colors.softMintLight
                          : Colors.warningBg,
                      },
                    ]}
                  >
                    {pos ? (
                      <ArrowUpRight size={15} color={Colors.emeraldDark} />
                    ) : (
                      <ArrowDownRight size={15} color="#92400E" />
                    )}
                  </View>
                  <Text style={styles.factorTitle}>
                    {language === 'ar' ? f.titleAr : f.titleFr}
                  </Text>
                  <Text
                    style={[
                      styles.factorImpact,
                      { color: pos ? Colors.emeraldDark : '#92400E' },
                    ]}
                  >
                    {f.impact}
                  </Text>
                </View>
              );
            })}
          </Card>

          {/* 4 CTA Buttons */}
          <View style={styles.ctaGrid}>
            <Button
              title={t('score.understandScore')}
              variant="secondary"
              icon={<ShieldCheck size={16} color={Colors.deepEmerald} />}
              onPress={() => router.push('/coach')}
              style={styles.ctaBtn}
            />
            <Button
              title={t('score.improveHealth')}
              variant="primary"
              icon={<Sparkles size={16} color={Colors.white} />}
              onPress={() => router.push('/coach')}
              style={styles.ctaBtn}
            />
            <Button
              title={t('score.runStressTest')}
              variant="outline"
              icon={<Activity size={16} color={Colors.deepEmerald} />}
              onPress={() => router.push('/stress-test')}
              style={styles.ctaBtn}
            />
            <Button
              title={t('score.viewPassport')}
              variant="outline"
              icon={<FileCheck2 size={16} color={Colors.deepEmerald} />}
              onPress={() => router.push('/passport')}
              style={styles.ctaBtn}
            />
          </View>
        </ResponsiveContainer>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.base, paddingBottom: Spacing.xxl },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.base,
  },
  title: { fontFamily: FontFamilies.bold, fontSize: 22, color: Colors.charcoal },
  gaugeCard: {
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  metricsStrip: {
    flexDirection: 'row',
    width: '100%',
    marginTop: Spacing.lg,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.borderLight,
  },
  metricItem: {
    flex: 1,
    alignItems: 'center',
  },
  metricDivider: {
    width: 1,
    backgroundColor: Colors.borderLight,
  },
  metricVal: {
    fontFamily: FontFamilies.bold,
    fontSize: 14,
    color: Colors.deepEmerald,
  },
  metricLbl: {
    fontFamily: FontFamilies.regular,
    fontSize: 11,
    color: Colors.secondaryText,
    marginTop: 2,
    textAlign: 'center',
  },
  sectionCard: {
    marginTop: Spacing.md,
    marginBottom: Spacing.base,
  },
  sectionTitle: {
    fontFamily: FontFamilies.bold,
    fontSize: 15,
    color: Colors.charcoal,
    marginBottom: Spacing.sm,
  },
  outerSectionTitle: {
    fontFamily: FontFamilies.bold,
    fontSize: 16,
    color: Colors.charcoal,
    marginBottom: Spacing.sm,
    marginTop: Spacing.xs,
  },
  pillarsCard: {
    marginBottom: Spacing.base,
    overflow: 'hidden',
  },
  pillarItem: {
    padding: Spacing.base,
  },
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  pillarTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  pillarLeft: { flex: 1 },
  pillarTitle: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 14,
    color: Colors.charcoal,
  },
  pillarWeight: {
    fontFamily: FontFamilies.regular,
    fontSize: 11,
    color: Colors.secondaryText,
  },
  pillarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pillarScore: {
    fontFamily: FontFamilies.bold,
    fontSize: 14,
    color: Colors.deepEmerald,
  },
  barTrack: {
    height: 7,
    borderRadius: Radii.full,
    backgroundColor: Colors.borderLight,
    overflow: 'hidden',
  },
  barFill: {
    height: 7,
    borderRadius: Radii.full,
  },
  pillarSummary: {
    fontFamily: FontFamilies.regular,
    fontSize: 12,
    lineHeight: 18,
    color: Colors.secondaryText,
    marginTop: Spacing.sm,
  },
  factorsCard: {
    gap: Spacing.md,
    marginBottom: Spacing.lg,
  },
  factorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm + 2,
  },
  factorIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  factorTitle: {
    flex: 1,
    fontFamily: FontFamilies.medium,
    fontSize: 13,
    color: Colors.charcoal,
  },
  factorImpact: {
    fontFamily: FontFamilies.bold,
    fontSize: 12,
  },
  ctaGrid: {
    gap: Spacing.sm + 2,
  },
  ctaBtn: {
    width: '100%',
  },
});
