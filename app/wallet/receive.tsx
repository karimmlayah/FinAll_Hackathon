import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { CheckCircle2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { DemoQrCode } from '@/components/charts/DemoQrCode';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DemoBanner } from '@/components/ui/DemoBanner';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { useMizenStore } from '@/stores/useMizenStore';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';
import { formatTND } from '@/utils/format';
import { triggerHaptic } from '@/utils/haptics';

export default function ReceivePaymentScreen() {
  const { t } = useTranslation();
  const business = useMizenStore((s) => s.business);
  const receiveSimulatedPayment = useMizenStore(
    (s) => s.receiveSimulatedPayment
  );

  const [amountStr, setAmountStr] = useState('250');
  const [description, setDescription] = useState('Acompte commande poterie');
  const [clientName, setClientName] = useState('Boutique Sidi Bou Saïd');
  const [requestId, setRequestId] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedAmount = Number(amountStr.replace(',', '.')) || 0;

  const handleGenerateQr = () => {
    setError(null);
    if (parsedAmount <= 0) {
      setError('Veuillez entrer un montant supérieur à 0 TND.');
      return;
    }
    setRequestId(`req_${Date.now()}`);
  };

  const handleConfirmSimulated = () => {
    if (!requestId) return;
    const res = receiveSimulatedPayment({
      requestId,
      amount: parsedAmount,
      description: description.trim() || 'Paiement client QR',
      counterparty: clientName.trim() || 'Client Mizen Pay',
    });
    if (!res.ok) {
      setError(res.error || 'Erreur');
      return;
    }
    triggerHaptic('success');
    setConfirmed(true);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title={t('wallet.receiveTitle')} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <ResponsiveContainer maxWidth={520}>
            {confirmed ? (
              <Card padding="lg" style={styles.centerCard}>
                <View style={styles.successCircle}>
                  <CheckCircle2 size={44} color={Colors.emerald} />
                </View>
                <Text style={styles.successTitle}>
                  {t('wallet.paymentConfirmed')}
                </Text>
                <Text style={styles.amountHero}>
                  +{formatTND(parsedAmount, { decimals: 3 })}
                </Text>
                <Text style={styles.sub}>
                  {description} • {clientName}
                </Text>
                <DemoBanner text={t('wallet.noRealMoney')} />
                <Button
                  title="Retour au Business Wallet"
                  onPress={() => router.replace('/(tabs)/wallet')}
                  style={styles.fullBtn}
                />
              </Card>
            ) : !requestId ? (
              <Card padding="lg">
                <Text style={styles.label}>{t('wallet.amountLabel')}</Text>
                <TextInput
                  value={amountStr}
                  onChangeText={setAmountStr}
                  keyboardType="decimal-pad"
                  style={styles.amountInput}
                  placeholder="0.000"
                />
                <Text style={styles.label}>{t('wallet.descriptionLabel')}</Text>
                <TextInput
                  value={description}
                  onChangeText={setDescription}
                  style={styles.input}
                />
                <Text style={styles.label}>Client (optionnel)</Text>
                <TextInput
                  value={clientName}
                  onChangeText={setClientName}
                  style={styles.input}
                />
                {error ? <Text style={styles.error}>{error}</Text> : null}
                <Button
                  title={t('wallet.generateQrBtn')}
                  onPress={handleGenerateQr}
                  style={styles.btn}
                />
              </Card>
            ) : (
              <Card padding="lg" style={styles.centerCard}>
                <Text style={styles.qrTitle}>{business.businessName}</Text>
                <Text style={styles.amountHero}>
                  {formatTND(parsedAmount, { decimals: 3 })}
                </Text>
                <View style={styles.qrBox}>
                  <DemoQrCode seed={`${requestId}-${parsedAmount}`} size={180} />
                </View>
                <Text style={styles.sub}>{description}</Text>
                <DemoBanner text="Demande QR de démonstration — Aucun encaissement réel." />
                {error ? <Text style={styles.error}>{error}</Text> : null}
                <Button
                  title={t('wallet.simulateSuccess')}
                  onPress={handleConfirmSimulated}
                  style={styles.fullBtn}
                />
                <Button
                  title={t('common.edit')}
                  variant="ghost"
                  onPress={() => setRequestId(null)}
                  style={styles.editBtn}
                />
              </Card>
            )}
          </ResponsiveContainer>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },
  scroll: { padding: Spacing.base, paddingBottom: Spacing.xxl },
  label: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 13,
    color: Colors.charcoal,
    marginBottom: 6,
    marginTop: Spacing.sm,
  },
  amountInput: {
    height: 58,
    borderRadius: Radii.md,
    borderWidth: 1.5,
    borderColor: Colors.deepEmerald,
    paddingHorizontal: Spacing.md,
    fontFamily: FontFamilies.bold,
    fontSize: 26,
    color: Colors.deepEmerald,
    backgroundColor: Colors.softMintLight,
    marginBottom: Spacing.sm,
  },
  input: {
    height: 46,
    borderRadius: Radii.md,
    borderWidth: 1.2,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    fontFamily: FontFamilies.medium,
    fontSize: 15,
    color: Colors.charcoal,
    backgroundColor: Colors.white,
    marginBottom: Spacing.sm,
  },
  btn: { marginTop: Spacing.base },
  centerCard: { alignItems: 'center' },
  qrTitle: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 15,
    color: Colors.secondaryText,
  },
  amountHero: {
    fontFamily: FontFamilies.bold,
    fontSize: 30,
    color: Colors.deepEmerald,
    marginVertical: Spacing.sm,
  },
  qrBox: {
    padding: Spacing.md,
    borderRadius: Radii.xl,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    marginVertical: Spacing.md,
  },
  sub: {
    fontFamily: FontFamilies.medium,
    fontSize: 13,
    color: Colors.secondaryText,
    marginBottom: Spacing.base,
    textAlign: 'center',
  },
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
  fullBtn: { width: '100%', marginTop: Spacing.base },
  editBtn: { marginTop: Spacing.sm },
  error: {
    fontFamily: FontFamilies.medium,
    fontSize: 12,
    color: Colors.error,
    marginTop: Spacing.xs,
  },
});
