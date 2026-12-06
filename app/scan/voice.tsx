import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { CheckCircle2, Mic } from 'lucide-react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DemoBanner } from '@/components/ui/DemoBanner';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { mizenMockService } from '@/services/mock/mizenService';
import { useMizenStore } from '@/stores/useMizenStore';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';
import { PaymentMethod, TransactionCategory, TransactionType } from '@/types/models';
import { triggerHaptic } from '@/utils/haptics';

export default function VoiceScreen() {
  const { t } = useTranslation();
  const addManualTransaction = useMizenStore((s) => s.addManualTransaction);

  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState<string | null>(null);
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [amount, setAmount] = useState('150');
  const [category, setCategory] = useState<TransactionCategory>('raw_materials');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [description, setDescription] = useState(
    'Achat matières premières (dictée vocale)'
  );
  const [saved, setSaved] = useState(false);

  const pulse = useSharedValue(1);

  useEffect(() => {
    if (listening) {
      pulse.value = withRepeat(
        withSequence(
          withTiming(1.18, { duration: 420 }),
          withTiming(1, { duration: 420 })
        ),
        -1
      );
    } else {
      pulse.value = withTiming(1, { duration: 200 });
    }
  }, [listening, pulse]);

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  const handleTapMic = async () => {
    triggerHaptic('medium');
    setListening(true);
    setSaved(false);
    const res = await mizenMockService.transcribeVoice();
    setListening(false);
    setTranscript(res.transcript);
    setTxType(res.type);
    setAmount(String(res.amount));
    setCategory(res.category);
    setPaymentMethod(res.paymentMethod);
    setDescription(res.description);
    triggerHaptic('success');
  };

  const handleConfirm = () => {
    const val = Number(amount.replace(',', '.')) || 0;
    if (val <= 0) return;
    addManualTransaction({
      type: txType,
      amount: val,
      description,
      category,
      paymentMethod,
    });
    triggerHaptic('success');
    setSaved(true);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title={t('voice.title')} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <ResponsiveContainer maxWidth={520}>
          <View style={styles.badgeWrap}>
            <Badge label={t('voice.badge')} tone="gold" />
          </View>

          {saved ? (
            <Card padding="lg" style={styles.centerCard}>
              <CheckCircle2 size={44} color={Colors.emerald} />
              <Text style={styles.savedTitle}>Transaction enregistrée !</Text>
              <Text style={styles.savedSub}>
                {description} • {amount} TND
              </Text>
              <Button
                title="Retour au tableau de bord"
                onPress={() => router.replace('/(tabs)/home')}
                style={styles.fullBtn}
              />
            </Card>
          ) : (
            <>
              <Card padding="lg" style={styles.micCard}>
                <Animated.View style={[styles.micHalo, pulseStyle]}>
                  <Pressable
                    onPress={handleTapMic}
                    disabled={listening}
                    style={styles.micBtn}
                    accessibilityRole="button"
                    accessibilityLabel={t('voice.tapToSpeak')}
                  >
                    <Mic size={36} color={Colors.white} />
                  </Pressable>
                </Animated.View>

                <Text style={styles.micHint}>
                  {listening ? t('voice.listening') : t('voice.tapToSpeak')}
                </Text>

                {/* Simple waveform bars */}
                <View style={styles.waveRow}>
                  {[16, 28, 40, 24, 34, 44, 26, 36, 20].map((h, i) => (
                    <View
                      key={i}
                      style={[
                        styles.waveBar,
                        {
                          height: listening ? h : 10,
                          backgroundColor: listening
                            ? Colors.emerald
                            : Colors.border,
                        },
                      ]}
                    />
                  ))}
                </View>
              </Card>

              {transcript ? (
                <Card padding="lg" style={styles.previewCard}>
                  <Text style={styles.sectionLabel}>
                    {t('voice.transcriptLabel')}
                  </Text>
                  <View style={styles.quoteBox}>
                    <Text style={styles.quoteText}>“{transcript}”</Text>
                  </View>

                  <Text style={styles.sectionLabel}>
                    {t('voice.previewTitle')}
                  </Text>
                  <Text style={styles.fieldLabel}>Description</Text>
                  <TextInput
                    value={description}
                    onChangeText={setDescription}
                    style={styles.input}
                  />
                  <Text style={styles.fieldLabel}>Montant (TND)</Text>
                  <TextInput
                    value={amount}
                    onChangeText={setAmount}
                    keyboardType="decimal-pad"
                    style={styles.input}
                  />
                  <View style={styles.metaRow}>
                    <Badge label="Dépense • Matières premières" tone="emerald" />
                    <Badge label="Espèces (Cash)" tone="neutral" />
                  </View>

                  <Button
                    title={t('voice.confirmTx')}
                    onPress={handleConfirm}
                    style={styles.confirmBtn}
                  />
                </Card>
              ) : null}

              <DemoBanner text="Reconnaissance vocale simulée localement (exemple en darija tunisienne)." />
            </>
          )}
        </ResponsiveContainer>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.base, paddingBottom: Spacing.xxl },
  badgeWrap: { alignItems: 'center', marginBottom: Spacing.md },
  micCard: { alignItems: 'center', marginBottom: Spacing.base },
  micHalo: {
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: Colors.softMint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  micBtn: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: Colors.deepEmerald,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micHint: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 15,
    color: Colors.charcoal,
    marginBottom: Spacing.md,
  },
  waveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 48,
  },
  waveBar: {
    width: 6,
    borderRadius: 3,
  },
  previewCard: { marginBottom: Spacing.base },
  sectionLabel: {
    fontFamily: FontFamilies.bold,
    fontSize: 14,
    color: Colors.deepEmerald,
    marginBottom: 6,
  },
  quoteBox: {
    backgroundColor: Colors.softMintLight,
    borderRadius: Radii.md,
    padding: Spacing.md,
    marginBottom: Spacing.base,
  },
  quoteText: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 14,
    color: Colors.charcoal,
    fontStyle: 'italic',
  },
  fieldLabel: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 12,
    color: Colors.secondaryText,
    marginBottom: 4,
    marginTop: Spacing.sm,
  },
  input: {
    height: 44,
    borderRadius: Radii.md,
    borderWidth: 1.2,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    fontFamily: FontFamilies.medium,
    fontSize: 14,
    color: Colors.charcoal,
    backgroundColor: Colors.white,
  },
  metaRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: Spacing.md,
  },
  confirmBtn: { marginTop: Spacing.base },
  centerCard: { alignItems: 'center', gap: Spacing.sm },
  savedTitle: { fontFamily: FontFamilies.bold, fontSize: 19, color: Colors.charcoal },
  savedSub: { fontFamily: FontFamilies.medium, fontSize: 14, color: Colors.secondaryText },
  fullBtn: { width: '100%', marginTop: Spacing.sm },
});
