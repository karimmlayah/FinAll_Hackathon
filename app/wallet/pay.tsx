import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { AlertCircle, CheckCircle2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DemoBanner } from '@/components/ui/DemoBanner';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SEED_SUPPLIERS } from '@/data/mockSeed';
import { useMizenStore } from '@/stores/useMizenStore';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';
import { TransactionCategory } from '@/types/models';
import { formatTND } from '@/utils/format';
import { triggerHaptic } from '@/utils/haptics';

const EXPENSE_CATEGORIES: { id: TransactionCategory; label: string }[] = [
  { id: 'raw_materials', label: 'Matières premières' },
  { id: 'packaging', label: 'Emballages' },
  { id: 'utilities', label: 'Énergie & Eau' },
  { id: 'transport', label: 'Transport' },
  { id: 'operating_expenses', label: 'Autres charges' },
];

export default function PaySupplierScreen() {
  const { t } = useTranslation();
  const wallet = useMizenStore((s) => s.wallet);
  const paySimulatedSupplier = useMizenStore((s) => s.paySimulatedSupplier);

  const [selectedSupplier, setSelectedSupplier] = useState(SEED_SUPPLIERS[0]);
  const [amountStr, setAmountStr] = useState('200');
  const [category, setCategory] = useState<TransactionCategory>('raw_materials');
  const [description, setDescription] = useState('Achat argile et émaux');
  const [reviewStep, setReviewStep] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedAmount = Number(amountStr.replace(',', '.')) || 0;
  const isInsufficient = parsedAmount > wallet.balance;

  const handleReview = () => {
    setError(null);
    if (parsedAmount <= 0) {
      setError('Veuillez entrer un montant supérieur à 0 TND.');
      return;
    }
    if (isInsufficient) {
      setError(t('wallet.insufficientBalance'));
      triggerHaptic('error');
      return;
    }
    setReviewStep(true);
  };

  const handleConfirmPay = () => {
    const res = paySimulatedSupplier({
      supplierName: selectedSupplier.name,
      amount: parsedAmount,
      category,
      description: description.trim() || `Paiement ${selectedSupplier.name}`,
    });
    if (!res.ok) {
      setError(res.error || t('wallet.insufficientBalance'));
      triggerHaptic('error');
      return;
    }
    triggerHaptic('success');
    setConfirmed(true);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title={t('wallet.payTitle')} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <ResponsiveContainer maxWidth={540}>
            {confirmed ? (
              <Card padding="lg" style={styles.centerCard}>
                <View style={styles.successCircle}>
                  <CheckCircle2 size={44} color={Colors.emerald} />
                </View>
                <Text style={styles.successTitle}>{t('wallet.paymentSent')}</Text>
                <Text style={styles.amountHero}>
                  -{formatTND(parsedAmount, { decimals: 3 })}
                </Text>
                <Text style={styles.sub}>
                  {selectedSupplier.name} • {description}
                </Text>
                <DemoBanner text={t('wallet.noRealMoney')} />
                <Button
                  title="Retour au Business Wallet"
                  onPress={() => router.replace('/(tabs)/wallet')}
                  style={styles.fullBtn}
                />
              </Card>
            ) : reviewStep ? (
              <Card padding="lg">
                <Text style={styles.reviewHeading}>
                  {t('wallet.reviewPayment')}
                </Text>
                <View style={styles.reviewBox}>
                  <ReviewRow label="Fournisseur" value={selectedSupplier.name} />
                  <ReviewRow
                    label="Montant"
                    value={formatTND(parsedAmount, { decimals: 3 })}
                  />
                  <ReviewRow
                    label="Catégorie"
                    value={
                      EXPENSE_CATEGORIES.find((c) => c.id === category)?.label ||
                      category
                    }
                  />
                  <ReviewRow label="Motif" value={description} />
                  <ReviewRow
                    label="Solde après opération"
                    value={formatTND(wallet.balance - parsedAmount, {
                      decimals: 3,
                    })}
                  />
                </View>
                <DemoBanner text={t('wallet.noRealMoney')} />
                {error ? <Text style={styles.errorText}>{error}</Text> : null}
                <Button
                  title={t('wallet.confirmPay')}
                  onPress={handleConfirmPay}
                  style={styles.btn}
                />
                <Button
                  title={t('common.back')}
                  variant="ghost"
                  onPress={() => setReviewStep(false)}
                  style={styles.backBtn}
                />
              </Card>
            ) : (
              <Card padding="lg">
                <View style={styles.balancePill}>
                  <Text style={styles.balancePillText}>
                    Solde disponible : {formatTND(wallet.balance, { decimals: 3 })}
                  </Text>
                </View>

                <Text style={styles.label}>{t('wallet.selectSupplier')}</Text>
                <View style={styles.supplierList}>
                  {SEED_SUPPLIERS.map((sup) => {
                    const active = selectedSupplier.id === sup.id;
                    return (
                      <Pressable
                        key={sup.id}
                        onPress={() => {
                          setSelectedSupplier(sup);
                          setCategory(sup.category);
                        }}
                        style={[
                          styles.supplierItem,
                          active && styles.supplierActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.supplierName,
                            active && styles.supplierNameActive,
                          ]}
                        >
                          {sup.name}
                        </Text>
                        <Text style={styles.supplierGov}>{sup.governorate}</Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={styles.label}>{t('wallet.amountLabel')}</Text>
                <TextInput
                  value={amountStr}
                  onChangeText={setAmountStr}
                  keyboardType="decimal-pad"
                  style={[
                    styles.amountInput,
                    isInsufficient && styles.inputError,
                  ]}
                />
                {isInsufficient ? (
                  <View style={styles.insufficientRow}>
                    <AlertCircle size={15} color={Colors.error} />
                    <Text style={styles.errorText}>
                      {t('wallet.insufficientBalance')}
                    </Text>
                  </View>
                ) : null}

                <Text style={styles.label}>{t('wallet.categoryLabel')}</Text>
                <View style={styles.catWrap}>
                  {EXPENSE_CATEGORIES.map((cat) => {
                    const active = category === cat.id;
                    return (
                      <Pressable
                        key={cat.id}
                        onPress={() => setCategory(cat.id)}
                        style={[styles.catChip, active && styles.catChipActive]}
                      >
                        <Text
                          style={[
                            styles.catText,
                            active && styles.catTextActive,
                          ]}
                        >
                          {cat.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={styles.label}>{t('wallet.descriptionLabel')}</Text>
                <TextInput
                  value={description}
                  onChangeText={setDescription}
                  style={styles.input}
                />

                {error && !isInsufficient ? (
                  <Text style={styles.errorText}>{error}</Text>
                ) : null}

                <Button
                  title={t('wallet.reviewPayment')}
                  onPress={handleReview}
                  disabled={isInsufficient || parsedAmount <= 0}
                  style={styles.btn}
                />
              </Card>
            )}
          </ResponsiveContainer>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.reviewRow}>
      <Text style={styles.reviewLabel}>{label}</Text>
      <Text style={styles.reviewVal}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },
  scroll: { padding: Spacing.base, paddingBottom: Spacing.xxl },
  balancePill: {
    backgroundColor: Colors.softMintLight,
    borderRadius: Radii.md,
    padding: Spacing.md,
    marginBottom: Spacing.base,
  },
  balancePillText: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 13,
    color: Colors.deepEmerald,
  },
  label: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 13,
    color: Colors.charcoal,
    marginBottom: 6,
    marginTop: Spacing.sm,
  },
  supplierList: {
    gap: 8,
    marginBottom: Spacing.sm,
  },
  supplierItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1.2,
    borderColor: Colors.border,
    backgroundColor: Colors.white,
  },
  supplierActive: {
    borderColor: Colors.deepEmerald,
    backgroundColor: Colors.softMintLight,
  },
  supplierName: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 14,
    color: Colors.charcoal,
  },
  supplierNameActive: {
    color: Colors.deepEmerald,
  },
  supplierGov: {
    fontFamily: FontFamilies.regular,
    fontSize: 12,
    color: Colors.secondaryText,
  },
  amountInput: {
    height: 54,
    borderRadius: Radii.md,
    borderWidth: 1.4,
    borderColor: Colors.deepEmerald,
    paddingHorizontal: Spacing.md,
    fontFamily: FontFamilies.bold,
    fontSize: 22,
    color: Colors.charcoal,
    backgroundColor: Colors.white,
  },
  inputError: {
    borderColor: Colors.error,
    backgroundColor: Colors.errorBg,
  },
  insufficientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  errorText: {
    fontFamily: FontFamilies.medium,
    fontSize: 12,
    color: Colors.error,
  },
  catWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: Spacing.sm,
  },
  catChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white,
  },
  catChipActive: {
    backgroundColor: Colors.deepEmerald,
    borderColor: Colors.deepEmerald,
  },
  catText: {
    fontFamily: FontFamilies.medium,
    fontSize: 12,
    color: Colors.charcoal,
  },
  catTextActive: {
    color: Colors.white,
  },
  input: {
    height: 46,
    borderRadius: Radii.md,
    borderWidth: 1.2,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    fontFamily: FontFamilies.medium,
    fontSize: 14,
    color: Colors.charcoal,
    backgroundColor: Colors.white,
  },
  btn: { marginTop: Spacing.lg },
  backBtn: { marginTop: Spacing.sm },
  reviewHeading: {
    fontFamily: FontFamilies.bold,
    fontSize: 18,
    color: Colors.charcoal,
    marginBottom: Spacing.md,
  },
  reviewBox: {
    gap: Spacing.sm + 2,
    paddingVertical: Spacing.md,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: Colors.borderLight,
    marginBottom: Spacing.base,
  },
  reviewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  reviewLabel: {
    fontFamily: FontFamilies.medium,
    fontSize: 13,
    color: Colors.secondaryText,
  },
  reviewVal: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 13,
    color: Colors.charcoal,
    flex: 1,
    textAlign: 'right',
  },
  centerCard: { alignItems: 'center' },
  successCircle: {
    width: 74,
    height: 74,
    borderRadius: 37,
    backgroundColor: Colors.softMintLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  successTitle: {
    fontFamily: FontFamilies.bold,
    fontSize: 20,
    color: Colors.charcoal,
  },
  amountHero: {
    fontFamily: FontFamilies.bold,
    fontSize: 28,
    color: Colors.deepEmerald,
    marginVertical: Spacing.sm,
  },
  sub: {
    fontFamily: FontFamilies.medium,
    fontSize: 13,
    color: Colors.secondaryText,
    marginBottom: Spacing.base,
    textAlign: 'center',
  },
  fullBtn: { width: '100%', marginTop: Spacing.base },
});
