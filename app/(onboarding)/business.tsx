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
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { CRAFT_CATEGORIES, TUNISIAN_GOVERNORATES } from '@/data/mockSeed';
import { useMizenStore } from '@/stores/useMizenStore';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';
import { CraftCategory } from '@/types/models';

export default function BusinessOnboardingScreen() {
  const { t } = useTranslation();
  const business = useMizenStore((s) => s.business);
  const language = useMizenStore((s) => s.language);
  const completeBusinessOnboarding = useMizenStore(
    (s) => s.completeBusinessOnboarding
  );

  const [step, setStep] = useState(1);
  const [completed, setCompleted] = useState(false);

  const [businessName, setBusinessName] = useState(business.businessName);
  const [artisanName, setArtisanName] = useState(business.artisanName);
  const [yearsOfActivity, setYearsOfActivity] = useState(
    String(business.yearsOfActivity)
  );
  const [craftCategory, setCraftCategory] = useState<CraftCategory>(
    business.craftCategory
  );
  const [governorate, setGovernorate] = useState(business.governorate);
  const [equipmentValue, setEquipmentValue] = useState(
    String(business.equipmentValue)
  );
  const [initialStock, setInitialStock] = useState(
    String(business.initialStock)
  );
  const [availableCash, setAvailableCash] = useState(
    String(business.availableCash)
  );
  const [existingLoans, setExistingLoans] = useState(
    String(business.existingLoans)
  );
  const [monthlyLoanPayment, setMonthlyLoanPayment] = useState(
    String(business.monthlyLoanPayment)
  );
  const [error, setError] = useState<string | null>(null);

  const handleNext = () => {
    setError(null);
    if (step === 1) {
      if (businessName.trim().length < 2 || artisanName.trim().length < 2) {
        setError('Veuillez renseigner le nom de l’atelier et de l’artisan.');
        return;
      }
      setStep(2);
      return;
    }
    if (step === 2) {
      setStep(3);
      return;
    }
    const eq = Number(equipmentValue) || 0;
    const st = Number(initialStock) || 0;
    const cash = Number(availableCash) || 0;
    const loans = Number(existingLoans) || 0;
    const monthly = Number(monthlyLoanPayment) || 0;

    completeBusinessOnboarding({
      businessName: businessName.trim(),
      artisanName: artisanName.trim(),
      yearsOfActivity: Number(yearsOfActivity) || 1,
      craftCategory,
      governorate,
      equipmentValue: eq,
      initialStock: st,
      availableCash: cash,
      existingLoans: loans,
      monthlyLoanPayment: monthly,
    });
    setCompleted(true);
  };

  if (completed) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.successWrap}>
          <ResponsiveContainer maxWidth={460}>
            <Card padding="lg" style={styles.successCard}>
              <View style={styles.successIcon}>
                <CheckCircle2 size={44} color={Colors.emerald} />
              </View>
              <Text style={styles.successTitle}>
                {t('businessOnboarding.successTitle')}
              </Text>
              <Text style={styles.successDesc}>
                {t('businessOnboarding.successDesc')}
              </Text>
              <Button
                title={
                  language === 'ar'
                    ? 'تصوير معدات الورشة (Asset Vision)'
                    : 'Inventorier mon matériel par photo (Asset Vision)'
                }
                onPress={() => router.replace('/patrimony/capture?onboarding=1')}
                style={styles.fullBtn}
              />
              <Button
                title={t('businessOnboarding.enterDashboard')}
                variant="outline"
                onPress={() => router.replace('/(tabs)/home')}
                style={[styles.fullBtn, { marginTop: 10 }]}
              />
            </Card>
          </ResponsiveContainer>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader
        title={t('businessOnboarding.title')}
        subtitle={t('businessOnboarding.stepOf', { step, total: 3 })}
        showBack={step > 1}
        onBack={() => setStep(step - 1)}
      />

      <View style={styles.progressTrack}>
        <View
          style={[styles.progressFill, { width: `${(step / 3) * 100}%` }]}
        />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <ResponsiveContainer maxWidth={560}>
            <Card padding="lg">
              {step === 1 ? (
                <>
                  <Text style={styles.stepTitle}>
                    {t('businessOnboarding.step1Title')}
                  </Text>
                  <Field
                    label={t('businessOnboarding.businessName')}
                    value={businessName}
                    onChangeText={setBusinessName}
                  />
                  <Field
                    label={t('businessOnboarding.artisanName')}
                    value={artisanName}
                    onChangeText={setArtisanName}
                  />
                  <Field
                    label={t('businessOnboarding.yearsOfActivity')}
                    value={yearsOfActivity}
                    onChangeText={setYearsOfActivity}
                    keyboardType="numeric"
                  />
                </>
              ) : null}

              {step === 2 ? (
                <>
                  <Text style={styles.stepTitle}>
                    {t('businessOnboarding.step2Title')}
                  </Text>
                  <Text style={styles.fieldLabel}>
                    {t('businessOnboarding.craftCategory')}
                  </Text>
                  <View style={styles.chipWrap}>
                    {CRAFT_CATEGORIES.map((cat) => {
                      const active = craftCategory === cat.id;
                      return (
                        <Pressable
                          key={cat.id}
                          onPress={() => setCraftCategory(cat.id)}
                          style={[styles.chip, active && styles.chipActive]}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              active && styles.chipTextActive,
                            ]}
                          >
                            {language === 'ar' ? cat.labelAr : cat.labelFr}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <Text style={[styles.fieldLabel, { marginTop: Spacing.base }]}>
                    {t('businessOnboarding.governorate')}
                  </Text>
                  <View style={styles.chipWrap}>
                    {TUNISIAN_GOVERNORATES.slice(0, 12).map((gov) => {
                      const active = governorate === gov;
                      return (
                        <Pressable
                          key={gov}
                          onPress={() => setGovernorate(gov)}
                          style={[styles.chip, active && styles.chipActive]}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              active && styles.chipTextActive,
                            ]}
                          >
                            {gov}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              ) : null}

              {step === 3 ? (
                <>
                  <Text style={styles.stepTitle}>
                    {t('businessOnboarding.step3Title')}
                  </Text>
                  <Field
                    label={t('businessOnboarding.equipmentValue')}
                    value={equipmentValue}
                    onChangeText={setEquipmentValue}
                    keyboardType="numeric"
                  />
                  <Field
                    label={t('businessOnboarding.initialStock')}
                    value={initialStock}
                    onChangeText={setInitialStock}
                    keyboardType="numeric"
                  />
                  <Field
                    label={t('businessOnboarding.availableCash')}
                    value={availableCash}
                    onChangeText={setAvailableCash}
                    keyboardType="numeric"
                  />
                  <Field
                    label={t('businessOnboarding.existingLoans')}
                    value={existingLoans}
                    onChangeText={setExistingLoans}
                    keyboardType="numeric"
                  />
                  <Field
                    label={t('businessOnboarding.monthlyLoanPayment')}
                    value={monthlyLoanPayment}
                    onChangeText={setMonthlyLoanPayment}
                    keyboardType="numeric"
                  />
                </>
              ) : null}

              {error ? <Text style={styles.errorText}>{error}</Text> : null}

              <Button
                title={
                  step === 3
                    ? t('businessOnboarding.finishSetup')
                    : t('common.next')
                }
                onPress={handleNext}
                style={styles.nextBtn}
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
  keyboardType = 'default',
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  keyboardType?: 'default' | 'numeric';
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },
  progressTrack: {
    height: 4,
    backgroundColor: Colors.borderLight,
    marginHorizontal: Spacing.base,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: {
    height: 4,
    backgroundColor: Colors.emerald,
  },
  scroll: {
    padding: Spacing.base,
    paddingBottom: Spacing.xxxl,
  },
  stepTitle: {
    fontFamily: FontFamilies.bold,
    fontSize: 18,
    color: Colors.charcoal,
    marginBottom: Spacing.base,
  },
  field: {
    marginBottom: Spacing.md,
  },
  fieldLabel: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 13,
    color: Colors.charcoal,
    marginBottom: 6,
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
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radii.full,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chipActive: {
    backgroundColor: Colors.deepEmerald,
    borderColor: Colors.deepEmerald,
  },
  chipText: {
    fontFamily: FontFamilies.medium,
    fontSize: 12,
    color: Colors.charcoal,
  },
  chipTextActive: {
    color: Colors.white,
  },
  errorText: {
    fontFamily: FontFamilies.medium,
    fontSize: 12,
    color: Colors.error,
    marginTop: Spacing.sm,
  },
  nextBtn: {
    marginTop: Spacing.lg,
  },
  successWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  successCard: {
    alignItems: 'center',
  },
  successIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: Colors.softMintLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.base,
  },
  successTitle: {
    fontFamily: FontFamilies.bold,
    fontSize: 22,
    color: Colors.charcoal,
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
  successDesc: {
    fontFamily: FontFamilies.regular,
    fontSize: 14,
    lineHeight: 21,
    color: Colors.secondaryText,
    textAlign: 'center',
    marginBottom: Spacing.xl,
  },
  fullBtn: {
    width: '100%',
  },
});
