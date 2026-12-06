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
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { useMizenStore } from '@/stores/useMizenStore';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';

export default function BusinessSettingsScreen() {
  const business = useMizenStore((s) => s.business);
  const user = useMizenStore((s) => s.user);
  const updateBusinessProfile = useMizenStore((s) => s.updateBusinessProfile);
  const updateUserProfile = useMizenStore((s) => s.updateUserProfile);

  const [businessName, setBusinessName] = useState(business.businessName);
  const [artisanName, setArtisanName] = useState(business.artisanName);
  const [governorate, setGovernorate] = useState(business.governorate);
  const [equipmentValue, setEquipmentValue] = useState(
    String(business.equipmentValue)
  );
  const [initialStock, setInitialStock] = useState(
    String(business.initialStock)
  );
  const [existingLoans, setExistingLoans] = useState(
    String(business.existingLoans)
  );
  const [monthlyLoanPayment, setMonthlyLoanPayment] = useState(
    String(business.monthlyLoanPayment)
  );
  const [saved, setSaved] = useState(false);

  const handleSave = () => {
    updateBusinessProfile({
      businessName: businessName.trim() || business.businessName,
      artisanName: artisanName.trim() || business.artisanName,
      governorate: governorate.trim() || business.governorate,
      equipmentValue: Number(equipmentValue) || 0,
      initialStock: Number(initialStock) || 0,
      existingLoans: Number(existingLoans) || 0,
      monthlyLoanPayment: Number(monthlyLoanPayment) || 0,
    });
    updateUserProfile({
      fullName: artisanName.trim() || user.fullName,
    });
    setSaved(true);
    setTimeout(() => {
      router.back();
    }, 650);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title="Profil de l’atelier" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <ResponsiveContainer maxWidth={540}>
            <Card padding="lg">
              <Field
                label="Nom de l’atelier"
                value={businessName}
                onChangeText={setBusinessName}
              />
              <Field
                label="Nom de l’artisan(e)"
                value={artisanName}
                onChangeText={setArtisanName}
              />
              <Field
                label="Gouvernorat"
                value={governorate}
                onChangeText={setGovernorate}
              />
              <Field
                label="Valeur des équipements (TND)"
                value={equipmentValue}
                onChangeText={setEquipmentValue}
                numeric
              />
              <Field
                label="Stock (TND)"
                value={initialStock}
                onChangeText={setInitialStock}
                numeric
              />
              <Field
                label="Crédits en cours (TND)"
                value={existingLoans}
                onChangeText={setExistingLoans}
                numeric
              />
              <Field
                label="Mensualité de crédit (TND)"
                value={monthlyLoanPayment}
                onChangeText={setMonthlyLoanPayment}
                numeric
              />

              {saved ? (
                <View style={styles.savedRow}>
                  <CheckCircle2 size={18} color={Colors.emerald} />
                  <Text style={styles.savedText}>Profil mis à jour !</Text>
                </View>
              ) : null}

              <Button
                title="Enregistrer les modifications"
                onPress={handleSave}
                style={styles.saveBtn}
              />
            </Card>
          </ResponsiveContainer>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({
  label,
  value,
  onChangeText,
  numeric = false,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  numeric?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        keyboardType={numeric ? 'numeric' : 'default'}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },
  scroll: { padding: Spacing.base, paddingBottom: Spacing.xxl },
  field: { marginBottom: Spacing.md },
  label: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 12,
    color: Colors.secondaryText,
    marginBottom: 4,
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
  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: Spacing.sm,
  },
  savedText: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 13,
    color: Colors.emeraldDark,
  },
  saveBtn: { marginTop: Spacing.sm },
});
