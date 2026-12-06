import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { CheckCircle2, Printer, Share2, ShieldCheck } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { DemoQrCode } from '@/components/charts/DemoQrCode';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DemoBanner } from '@/components/ui/DemoBanner';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { CRAFT_CATEGORIES } from '@/data/mockSeed';
import { calculateStressTest } from '@/services/mock/mizenService';
import { useMizenStore } from '@/stores/useMizenStore';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';
import { formatShortDate, formatTND } from '@/utils/format';

const PERIODS = ['3 derniers mois', '6 derniers mois', '12 mois (2026)'];

export default function PassportScreen() {
  const { t } = useTranslation();
  const business = useMizenStore((s) => s.business);
  const wallet = useMizenStore((s) => s.wallet);
  const creditScore = useMizenStore((s) => s.creditScore);
  const statements = useMizenStore((s) => s.statements);
  const stressScenario = useMizenStore((s) => s.stressScenario);
  const createPassportSnapshot = useMizenStore(
    (s) => s.createPassportSnapshot
  );
  const language = useMizenStore((s) => s.language);

  const [selectedPeriod, setSelectedPeriod] = useState(PERIODS[2]);
  const [shareWithMfi, setShareWithMfi] = useState(true);
  const [includeStress, setIncludeStress] = useState(true);
  const [sharedNotice, setSharedNotice] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const latestIncome =
    statements.incomeStatements[statements.incomeStatements.length - 1];
  const stressRes = calculateStressTest(stressScenario);
  const craftLabel =
    CRAFT_CATEGORIES.find((c) => c.id === business.craftCategory)?.[
      language === 'ar' ? 'labelAr' : 'labelFr'
    ] ?? business.craftCategory;

  const verificationCode = `MZN-PSP-${business.id.slice(-4).toUpperCase()}-2026`;

  const handleSimulatedShare = () => {
    const snap = createPassportSnapshot(
      selectedPeriod,
      shareWithMfi ? 'Institution Microfinance (Démo)' : 'Lien privé'
    );
    setSharedNotice(`Passeport ${snap.passportCode} enregistré localement.`);
  };

  const handleExportPrint = async () => {
    setExporting(true);
    try {
      const html = `
        <html>
          <body style="font-family: Arial, sans-serif; padding: 28px; color: #142420;">
            <h1 style="color:#103F35;">MIZEN — Passeport Financier (DÉMO)</h1>
            <p><strong>${business.businessName}</strong> • ${business.artisanName} • ${business.governorate}</p>
            <p>Période : ${selectedPeriod} | Code : ${verificationCode}</p>
            <hr/>
            <h2>Mizen Score : ${creditScore.overallScore}/100 (Classe ${creditScore.riskClass})</h2>
            <p>Fiabilité : ${creditScore.dataReliability}% | Couverture justificatifs : ${creditScore.evidenceCoverage}%</p>
            <h3>Synthèse mensuelle</h3>
            <ul>
              <li>Revenus mensuels : ${formatTND(latestIncome.revenue)}</li>
              <li>Bénéfice net : ${formatTND(latestIncome.netProfit)}</li>
              <li>Solde Business Wallet : ${formatTND(wallet.balance)}</li>
              <li>Dette restante : ${formatTND(business.existingLoans)}</li>
              <li>DSCR Stress Test : ${stressRes.dscr.toFixed(2)}x</li>
            </ul>
            <p style="margin-top:24px; padding:12px; background:#FEF3C7; color:#92400E;">
              ${t('common.unauditedReport')}
            </p>
          </body>
        </html>
      `;
      if (Platform.OS === 'web') {
        await Print.printAsync({ html });
      } else {
        const { uri } = await Print.printToFileAsync({ html });
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(uri);
        }
      }
    } catch {
      setSharedNotice('Export PDF simulé prêt.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader
        title={t('passport.title')}
        subtitle={t('passport.subtitle')}
        rightAction={<Badge label="DÉMO" tone="gold" />}
      />
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        <ResponsiveContainer>
          {/* Period Selector */}
          <Text style={styles.label}>{t('passport.period')}</Text>
          <View style={styles.periodRow}>
            {PERIODS.map((p) => (
              <Pressable
                key={p}
                onPress={() => setSelectedPeriod(p)}
                style={[
                  styles.periodChip,
                  selectedPeriod === p && styles.periodActive,
                ]}
              >
                <Text
                  style={[
                    styles.periodText,
                    selectedPeriod === p && styles.periodTextActive,
                  ]}
                >
                  {p}
                </Text>
              </Pressable>
            ))}
          </View>

          {/* Identity Document Card */}
          <Card variant="emerald" padding="lg" style={styles.heroCard}>
            <View style={styles.heroTop}>
              <View style={styles.heroLeft}>
                <View style={styles.verifiedRow}>
                  <ShieldCheck size={16} color={Colors.softGold} />
                  <Text style={styles.verifiedText}>
                    PASSEPORT FINANCIER MIZEN
                  </Text>
                </View>
                <Text style={styles.bizName}>{business.businessName}</Text>
                <Text style={styles.artisanInfo}>
                  {business.artisanName} • {craftLabel}
                </Text>
                <Text style={styles.govInfo}>
                  {business.governorate} • {business.yearsOfActivity} ans d’activité
                </Text>
              </View>
              <View style={styles.scoreBox}>
                <Text style={styles.scoreVal}>{creditScore.overallScore}</Text>
                <Text style={styles.scoreSub}>/100 • {creditScore.riskClass}</Text>
              </View>
            </View>
          </Card>

          {/* Summary Grid */}
          <Card padding="lg" style={styles.summaryCard}>
            <Text style={styles.cardHeading}>Synthèse financière ({selectedPeriod})</Text>
            <PassportRow
              label="Revenus mensuels moyens"
              value={formatTND(latestIncome.revenue, { decimals: 3 })}
            />
            <PassportRow
              label="Bénéfice net mensuel"
              value={formatTND(latestIncome.netProfit, { decimals: 3 })}
            />
            <PassportRow
              label="Solde Business Wallet"
              value={formatTND(wallet.balance, { decimals: 3 })}
            />
            <PassportRow
              label="Dettes en cours"
              value={formatTND(business.existingLoans, { decimals: 3 })}
            />
            <PassportRow
              label="Couverture justificatifs"
              value={`${creditScore.evidenceCoverage}%`}
            />
            {includeStress ? (
              <PassportRow
                label="Résilience DSCR (Stress Test)"
                value={`${stressRes.dscr.toFixed(2)}x`}
              />
            ) : null}
            <PassportRow
              label="Date d’émission"
              value={formatShortDate(new Date().toISOString(), language)}
            />
          </Card>

          {/* Verification QR */}
          <Card padding="lg" style={styles.qrCard}>
            <Text style={styles.cardHeading}>{t('passport.verificationCode')}</Text>
            <View style={styles.qrWrap}>
              <DemoQrCode seed={verificationCode} size={140} />
            </View>
            <Text style={styles.qrCodeText}>{verificationCode}</Text>
          </Card>

          {/* Simulated Sharing Permissions */}
          <Card padding="lg" style={styles.permCard}>
            <Text style={styles.cardHeading}>{t('passport.sharePermissions')}</Text>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>
                Autoriser l’accès partenaire microfinance (simulé)
              </Text>
              <Switch
                value={shareWithMfi}
                onValueChange={setShareWithMfi}
                trackColor={{ true: Colors.emerald, false: Colors.border }}
              />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>
                Inclure le résumé Stress Test
              </Text>
              <Switch
                value={includeStress}
                onValueChange={setIncludeStress}
                trackColor={{ true: Colors.emerald, false: Colors.border }}
              />
            </View>
          </Card>

          {sharedNotice ? (
            <View style={styles.noticeRow}>
              <CheckCircle2 size={16} color={Colors.emeraldDark} />
              <Text style={styles.noticeText}>{sharedNotice}</Text>
            </View>
          ) : null}

          <View style={styles.actions}>
            <Button
              title="Enregistrer & Partager (Démo)"
              variant="secondary"
              icon={<Share2 size={16} color={Colors.deepEmerald} />}
              onPress={handleSimulatedShare}
            />
            <Button
              title={t('passport.exportReport')}
              icon={<Printer size={16} color={Colors.white} />}
              onPress={handleExportPrint}
              loading={exporting}
            />
          </View>

          <DemoBanner text={t('common.unauditedReport')} tone="warning" />
        </ResponsiveContainer>
      </ScrollView>
    </SafeAreaView>
  );
}

function PassportRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLbl}>{label}</Text>
      <Text style={styles.rowVal}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.base, paddingBottom: Spacing.xxl },
  label: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 13,
    color: Colors.secondaryText,
    marginBottom: Spacing.sm,
  },
  periodRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: Spacing.base,
  },
  periodChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radii.full,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  periodActive: {
    backgroundColor: Colors.deepEmerald,
    borderColor: Colors.deepEmerald,
  },
  periodText: {
    fontFamily: FontFamilies.medium,
    fontSize: 12,
    color: Colors.charcoal,
  },
  periodTextActive: { color: Colors.white },
  heroCard: { marginBottom: Spacing.base },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.md,
  },
  heroLeft: { flex: 1 },
  verifiedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  verifiedText: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 10,
    color: Colors.softGold,
    letterSpacing: 0.7,
  },
  bizName: {
    fontFamily: FontFamilies.bold,
    fontSize: 22,
    color: Colors.white,
  },
  artisanInfo: {
    fontFamily: FontFamilies.medium,
    fontSize: 13,
    color: Colors.softMint,
    marginTop: 2,
  },
  govInfo: {
    fontFamily: FontFamilies.regular,
    fontSize: 12,
    color: 'rgba(255,255,255,0.75)',
    marginTop: 2,
  },
  scoreBox: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: Radii.lg,
    padding: Spacing.md,
    alignItems: 'center',
    minWidth: 82,
  },
  scoreVal: {
    fontFamily: FontFamilies.bold,
    fontSize: 28,
    color: Colors.white,
  },
  scoreSub: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 11,
    color: Colors.softGold,
  },
  summaryCard: { marginBottom: Spacing.base },
  cardHeading: {
    fontFamily: FontFamilies.bold,
    fontSize: 16,
    color: Colors.charcoal,
    marginBottom: Spacing.md,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  rowLbl: { fontFamily: FontFamilies.regular, fontSize: 13, color: Colors.secondaryText },
  rowVal: { fontFamily: FontFamilies.semiBold, fontSize: 13, color: Colors.charcoal },
  qrCard: { alignItems: 'center', marginBottom: Spacing.base },
  qrWrap: {
    padding: Spacing.sm,
    borderRadius: Radii.lg,
    backgroundColor: Colors.background,
    marginBottom: Spacing.sm,
  },
  qrCodeText: {
    fontFamily: FontFamilies.bold,
    fontSize: 12,
    color: Colors.deepEmerald,
    letterSpacing: 1,
  },
  permCard: { marginBottom: Spacing.base, gap: Spacing.md },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  switchLabel: {
    flex: 1,
    fontFamily: FontFamilies.medium,
    fontSize: 13,
    color: Colors.charcoal,
  },
  noticeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.softMintLight,
    padding: Spacing.md,
    borderRadius: Radii.md,
    marginBottom: Spacing.base,
  },
  noticeText: {
    fontFamily: FontFamilies.medium,
    fontSize: 13,
    color: Colors.deepEmerald,
  },
  actions: {
    gap: Spacing.sm + 2,
    marginBottom: Spacing.base,
  },
});
