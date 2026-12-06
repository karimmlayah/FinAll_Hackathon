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
import { CheckCircle2 } from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { useMizenStore } from '@/stores/useMizenStore';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';
import { PaymentMethod, TransactionCategory, TransactionType } from '@/types/models';
import { triggerHaptic } from '@/utils/haptics';

export default function ManualTransactionScreen() {
  const addManualTransaction = useMizenStore((s) => s.addManualTransaction);

  const [type, setType] = useState<TransactionType>('expense');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<TransactionCategory>('raw_materials');
  const [date, setDate] = useState('2026-12-05');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const handleSave = () => {
    setError(null);
    const val = Number(amount.replace(',', '.')) || 0;
    if (val <= 0) {
      setError('Veuillez saisir un montant valide supérieur à 0.');
      return;
    }
    if (description.trim().length < 2) {
      setError('Veuillez saisir une description.');
      return;
    }
    addManualTransaction({
      type,
      amount: val,
      description: description.trim(),
      category,
      paymentMethod,
      date: new Date(date).toISOString(),
    });
    triggerHaptic('success');
    setSaved(true);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title="Nouvelle transaction" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <ResponsiveContainer maxWidth={520}>
            {saved ? (
              <Card padding="lg" style={styles.centerCard}>
                <CheckCircle2 size={44} color={Colors.emerald} />
                <Text style={styles.savedTitle}>Transaction ajoutée !</Text>
                <Button
                  title="Retour au tableau de bord"
                  onPress={() => router.replace('/(tabs)/home')}
                  style={styles.fullBtn}
                />
              </Card>
            ) : (
              <Card padding="lg">
                <View style={styles.toggleRow}>
                  <Pressable
                    onPress={() => {
                      setType('income');
                      setCategory('sales');
                    }}
                    style={[
                      styles.toggleBtn,
                      type === 'income' && styles.toggleActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.toggleText,
                        type === 'income' && styles.toggleTextActive,
                      ]}
                    >
                      Revenu
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setType('expense');
                      setCategory('raw_materials');
                    }}
                    style={[
                      styles.toggleBtn,
                      type === 'expense' && styles.toggleActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.toggleText,
                        type === 'expense' && styles.toggleTextActive,
                      ]}
                    >
                      Dépense
                    </Text>
                  </Pressable>
                </View>

                <Text style={styles.label}>Montant (TND)</Text>
                <TextInput
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType="decimal-pad"
                  placeholder="0.000"
                  style={styles.amountInput}
                />

                <Text style={styles.label}>Description</Text>
                <TextInput
                  value={description}
                  onChangeText={setDescription}
                  placeholder="Ex: Vente lot céramique / Achat argile"
                  style={styles.input}
                />

                <Text style={styles.label}>Date</Text>
                <TextInput
                  value={date}
                  onChangeText={setDate}
                  style={styles.input}
                />

                <Text style={styles.label}>Catégorie</Text>
                <View style={styles.chips}>
                  {(
                    [
                      ['sales', 'Ventes'],
                      ['raw_materials', 'Matières premières'],
                      ['operating_expenses', 'Charges'],
                      ['packaging', 'Emballages'],
                      ['transport', 'Transport'],
                    ] as const
                  ).map(([id, label]) => (
                    <Pressable
                      key={id}
                      onPress={() => setCategory(id)}
                      style={[styles.chip, category === id && styles.chipActive]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          category === id && styles.chipTextActive,
                        ]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <Text style={styles.label}>Moyen de paiement</Text>
                <View style={styles.chips}>
                  {(
                    [
                      ['cash', 'Espèces'],
                      ['wallet', 'Business Wallet'],
                      ['bank_transfer', 'Virement'],
                    ] as const
                  ).map(([id, label]) => (
                    <Pressable
                      key={id}
                      onPress={() => setPaymentMethod(id)}
                      style={[
                        styles.chip,
                        paymentMethod === id && styles.chipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          paymentMethod === id && styles.chipTextActive,
                        ]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                {error ? <Text style={styles.errorText}>{error}</Text> : null}

                <Button
                  title="Enregistrer la transaction"
                  onPress={handleSave}
                  style={styles.submitBtn}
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
  toggleRow: {
    flexDirection: 'row',
    backgroundColor: Colors.background,
    borderRadius: Radii.md,
    padding: 4,
    marginBottom: Spacing.base,
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radii.sm,
    alignItems: 'center',
  },
  toggleActive: { backgroundColor: Colors.deepEmerald },
  toggleText: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 13,
    color: Colors.secondaryText,
  },
  toggleTextActive: { color: Colors.white },
  label: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 12,
    color: Colors.secondaryText,
    marginBottom: 4,
    marginTop: Spacing.sm,
  },
  amountInput: {
    height: 54,
    borderRadius: Radii.md,
    borderWidth: 1.5,
    borderColor: Colors.deepEmerald,
    paddingHorizontal: Spacing.md,
    fontFamily: FontFamilies.bold,
    fontSize: 24,
    color: Colors.deepEmerald,
    backgroundColor: Colors.softMintLight,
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
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: Spacing.xs,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white,
  },
  chipActive: {
    backgroundColor: Colors.deepEmerald,
    borderColor: Colors.deepEmerald,
  },
  chipText: { fontFamily: FontFamilies.medium, fontSize: 12, color: Colors.charcoal },
  chipTextActive: { color: Colors.white },
  errorText: {
    fontFamily: FontFamilies.medium,
    fontSize: 12,
    color: Colors.error,
    marginTop: Spacing.sm,
  },
  submitBtn: { marginTop: Spacing.lg },
  centerCard: { alignItems: 'center', gap: Spacing.md },
  savedTitle: { fontFamily: FontFamilies.bold, fontSize: 19, color: Colors.charcoal },
  fullBtn: { width: '100%' },
});
