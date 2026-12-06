import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import {
  ArrowDownLeft,
  ArrowUpRight,
  QrCode,
  Scan,
  ShieldAlert,
  X,
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { WalletCard } from '@/components/cards/WalletCard';
import { DemoQrCode } from '@/components/charts/DemoQrCode';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DemoBanner } from '@/components/ui/DemoBanner';
import { EmptyState } from '@/components/ui/EmptyState';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { useMizenStore } from '@/stores/useMizenStore';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';
import { Transaction } from '@/types/models';
import { formatShortDate, formatTND, formatTime } from '@/utils/format';

export default function WalletScreen() {
  const { t } = useTranslation();
  const business = useMizenStore((s) => s.business);
  const wallet = useMizenStore((s) => s.wallet);
  const hideWalletBalance = useMizenStore((s) => s.hideWalletBalance);
  const toggleWalletBalance = useMizenStore((s) => s.toggleWalletBalance);
  const transactions = useMizenStore((s) => s.transactions);
  const language = useMizenStore((s) => s.language);

  const [filter, setFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [qrScanModal, setQrScanModal] = useState(false);

  const walletTxs = transactions.filter((tx) => {
    const isWallet = tx.paymentMethod === 'wallet' || tx.walletId === wallet.id;
    if (!isWallet) return false;
    if (filter === 'all') return true;
    return tx.type === filter;
  });

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        <ResponsiveContainer>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Text style={styles.title}>{t('wallet.title')}</Text>
              <Text style={styles.subtitle}>{t('wallet.subtitle')}</Text>
            </View>
            <Badge label={t('common.demoBadge')} tone="gold" />
          </View>

          <WalletCard
            label={t('wallet.balanceLabel')}
            businessName={`${business.businessName} • ${business.artisanName}`}
            accountNumber={wallet.accountNumber}
            balance={wallet.balance}
            hidden={hideWalletBalance}
            onToggleHidden={toggleWalletBalance}
            proBadge={t('home.proBadge')}
          />

          {/* Separation notice */}
          <View style={styles.sepNotice}>
            <ShieldAlert size={16} color={Colors.deepEmerald} />
            <Text style={styles.sepText}>
              Compte professionnel dédié — distinct de votre compte bancaire personnel.
            </Text>
          </View>

          {/* 4 Wallet Actions */}
          <View style={styles.actionsGrid}>
            <WalletActionBtn
              icon={<ArrowDownLeft size={20} color={Colors.white} />}
              label={t('wallet.receivePayment')}
              primary
              onPress={() => router.push('/wallet/receive')}
            />
            <WalletActionBtn
              icon={<ArrowUpRight size={20} color={Colors.deepEmerald} />}
              label={t('wallet.paySupplier')}
              onPress={() => router.push('/wallet/pay')}
            />
            <WalletActionBtn
              icon={<QrCode size={20} color={Colors.deepEmerald} />}
              label={t('wallet.generateQr')}
              onPress={() => router.push('/wallet/receive')}
            />
            <WalletActionBtn
              icon={<Scan size={20} color={Colors.deepEmerald} />}
              label={t('wallet.scanQr')}
              onPress={() => setQrScanModal(true)}
            />
          </View>

          {/* Filter Pills */}
          <View style={styles.filterHeader}>
            <Text style={styles.sectionTitle}>{t('wallet.transactions')}</Text>
            <View style={styles.filterRow}>
              {(['all', 'income', 'expense'] as const).map((f) => (
                <Pressable
                  key={f}
                  onPress={() => setFilter(f)}
                  style={[
                    styles.filterPill,
                    filter === f && styles.filterPillActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterText,
                      filter === f && styles.filterTextActive,
                    ]}
                  >
                    {f === 'all'
                      ? t('wallet.all')
                      : f === 'income'
                      ? t('wallet.incoming')
                      : t('wallet.outgoing')}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          {walletTxs.length === 0 ? (
            <EmptyState
              icon={<QrCode size={26} color={Colors.deepEmerald} />}
              title="Aucune transaction"
              description="Aucune opération correspondante sur votre Business Wallet."
            />
          ) : (
            <Card padding="none" style={styles.txCard}>
              {walletTxs.map((tx, idx) => {
                const isIncome = tx.type === 'income';
                return (
                  <Pressable
                    key={tx.id}
                    onPress={() => setSelectedTx(tx)}
                    style={[
                      styles.txRow,
                      idx < walletTxs.length - 1 && styles.txDivider,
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
                    <View style={styles.txRight}>
                      <Text
                        style={[
                          styles.txAmount,
                          {
                            color: isIncome
                              ? Colors.emeraldDark
                              : Colors.charcoal,
                          },
                        ]}
                      >
                        {formatTND(isIncome ? tx.amount : -tx.amount, {
                          decimals: 3,
                          showSign: isIncome,
                        })}
                      </Text>
                      <Text style={styles.txRef}>{tx.referenceCode}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </Card>
          )}

          <DemoBanner text={t('wallet.noRealMoney')} />
        </ResponsiveContainer>
      </ScrollView>

      {/* Transaction Receipt Detail Modal */}
      <Modal
        visible={!!selectedTx}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedTx(null)}
      >
        <View style={styles.modalBackdrop}>
          <Card padding="lg" style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Reçu de paiement simulé</Text>
              <Pressable onPress={() => setSelectedTx(null)}>
                <X size={20} color={Colors.secondaryText} />
              </Pressable>
            </View>
            {selectedTx ? (
              <>
                <Text style={styles.receiptAmount}>
                  {formatTND(
                    selectedTx.type === 'income'
                      ? selectedTx.amount
                      : -selectedTx.amount,
                    { decimals: 3, showSign: selectedTx.type === 'income' }
                  )}
                </Text>
                <Badge label="OPÉRATION SIMULÉE" tone="emerald" />
                <View style={styles.receiptRows}>
                  <ReceiptRow label="Référence" value={selectedTx.referenceCode} />
                  <ReceiptRow label="Contrepartie" value={selectedTx.counterparty} />
                  <ReceiptRow label="Description" value={selectedTx.description} />
                  <ReceiptRow
                    label="Date"
                    value={`${formatShortDate(selectedTx.date, language)} ${formatTime(selectedTx.date, language)}`}
                  />
                  <ReceiptRow label="Compte" value={wallet.accountNumber} />
                </View>
                <Button
                  title={t('common.close')}
                  variant="secondary"
                  onPress={() => setSelectedTx(null)}
                />
              </>
            ) : null}
          </Card>
        </View>
      </Modal>

      {/* Simulated QR Scanner Modal */}
      <Modal
        visible={qrScanModal}
        transparent
        animationType="fade"
        onRequestClose={() => setQrScanModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <Card padding="lg" style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Scanner un QR Mizen Pay</Text>
              <Pressable onPress={() => setQrScanModal(false)}>
                <X size={20} color={Colors.secondaryText} />
              </Pressable>
            </View>
            <View style={styles.qrPreview}>
              <DemoQrCode seed="MIZEN-SUPPLIER-DEMO" size={130} />
            </View>
            <Text style={styles.qrHint}>
              QR fournisseur détecté : Fournitures Artisanales Nabeul (Simulation)
            </Text>
            <Button
              title="Continuer vers Payer fournisseur"
              onPress={() => {
                setQrScanModal(false);
                router.push('/wallet/pay');
              }}
            />
          </Card>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function WalletActionBtn({
  icon,
  label,
  onPress,
  primary = false,
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
  primary?: boolean;
}) {
  return (
    <Pressable onPress={onPress} style={styles.actionBtnWrap}>
      <View
        style={[
          styles.actionIconBox,
          primary ? styles.actionIconPrimary : styles.actionIconDefault,
        ]}
      >
        {icon}
      </View>
      <Text style={styles.actionLabel} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

function ReceiptRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.receiptRow}>
      <Text style={styles.receiptLabel}>{label}</Text>
      <Text style={styles.receiptVal}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.base, paddingBottom: Spacing.xxl },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: Spacing.base,
  },
  headerLeft: { flex: 1, paddingRight: Spacing.sm },
  title: { fontFamily: FontFamilies.bold, fontSize: 20, color: Colors.charcoal },
  subtitle: {
    fontFamily: FontFamilies.regular,
    fontSize: 12,
    color: Colors.secondaryText,
    marginTop: 2,
  },
  sepNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.softMintLight,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    marginTop: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.softMint,
  },
  sepText: {
    flex: 1,
    fontFamily: FontFamilies.medium,
    fontSize: 12,
    color: Colors.deepEmerald,
  },
  actionsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    marginVertical: Spacing.lg,
  },
  actionBtnWrap: {
    flex: 1,
    alignItems: 'center',
  },
  actionIconBox: {
    width: 54,
    height: 54,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  actionIconPrimary: {
    backgroundColor: Colors.deepEmerald,
  },
  actionIconDefault: {
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  actionLabel: {
    fontFamily: FontFamilies.medium,
    fontSize: 11,
    color: Colors.charcoal,
    textAlign: 'center',
  },
  filterHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm + 2,
  },
  sectionTitle: {
    fontFamily: FontFamilies.bold,
    fontSize: 16,
    color: Colors.charcoal,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 6,
  },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.full,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  filterPillActive: {
    backgroundColor: Colors.deepEmerald,
    borderColor: Colors.deepEmerald,
  },
  filterText: {
    fontFamily: FontFamilies.medium,
    fontSize: 12,
    color: Colors.secondaryText,
  },
  filterTextActive: {
    color: Colors.white,
  },
  txCard: {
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
  txInfo: { flex: 1 },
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
  txRight: { alignItems: 'flex-end' },
  txAmount: {
    fontFamily: FontFamilies.bold,
    fontSize: 14,
  },
  txRef: {
    fontFamily: FontFamilies.regular,
    fontSize: 10,
    color: Colors.mutedText,
    marginTop: 2,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: Colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  modalTitle: {
    fontFamily: FontFamilies.bold,
    fontSize: 17,
    color: Colors.charcoal,
  },
  receiptAmount: {
    fontFamily: FontFamilies.bold,
    fontSize: 28,
    color: Colors.deepEmerald,
    marginBottom: Spacing.sm,
  },
  receiptRows: {
    marginVertical: Spacing.base,
    gap: Spacing.sm,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: Colors.borderLight,
    paddingVertical: Spacing.md,
  },
  receiptRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  receiptLabel: {
    fontFamily: FontFamilies.medium,
    fontSize: 13,
    color: Colors.secondaryText,
  },
  receiptVal: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 13,
    color: Colors.charcoal,
    flex: 1,
    textAlign: 'right',
  },
  qrPreview: {
    alignItems: 'center',
    paddingVertical: Spacing.base,
  },
  qrHint: {
    fontFamily: FontFamilies.medium,
    fontSize: 13,
    color: Colors.secondaryText,
    textAlign: 'center',
    marginBottom: Spacing.base,
  },
});
