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
import { ShieldCheck, Sparkles } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DemoBanner } from '@/components/ui/DemoBanner';
import { MizenLogo } from '@/components/ui/MizenLogo';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';
import { isValidPhoneTN, sanitizePhoneTN } from '@/utils/format';
import { mizenMockService } from '@/services/mock/mizenService';
import { useMizenStore } from '@/stores/useMizenStore';

export default function LoginScreen() {
  const { t } = useTranslation();
  const loginDemoUser = useMizenStore((s) => s.loginDemoUser);
  const loginWithPhone = useMizenStore((s) => s.loginWithPhone);
  const hasCompletedBusinessOnboarding = useMizenStore(
    (s) => s.hasCompletedBusinessOnboarding
  );

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('24819305');
  const [otpStep, setOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSendOtp = async () => {
    setError(null);
    const cleaned = sanitizePhoneTN(phone);
    if (!isValidPhoneTN(cleaned)) {
      setError(t('auth.invalidPhone'));
      return;
    }
    if (mode === 'signup' && fullName.trim().length < 2) {
      setError('Veuillez saisir votre nom complet.');
      return;
    }
    setLoading(true);
    await mizenMockService.sendOtp(cleaned);
    setLoading(false);
    setOtpCode('1234');
    setOtpStep(true);
  };

  const handleVerifyOtp = async () => {
    setError(null);
    if (otpCode.trim().length !== 4) {
      setError(t('auth.invalidOtp'));
      return;
    }
    setLoading(true);
    const ok = await mizenMockService.verifyOtp(otpCode);
    setLoading(false);
    if (!ok) {
      setError(t('auth.invalidOtp'));
      return;
    }
    loginWithPhone(sanitizePhoneTN(phone), mode === 'signup' ? fullName : undefined);
    if (mode === 'signup' || !hasCompletedBusinessOnboarding) {
      router.replace('/(onboarding)/business');
    } else {
      router.replace('/(tabs)/home');
    }
  };

  const handleDemoLogin = () => {
    loginDemoUser();
    router.replace('/(tabs)/home');
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <ResponsiveContainer maxWidth={480}>
            <View style={styles.brandHeader}>
              <MizenLogo size={58} variant="emerald" />
              <Text style={styles.brandTitle}>
                MIZEN <Text style={styles.brandAr}>ميزان</Text>
              </Text>
              <Text style={styles.slogan}>{t('common.slogan')}</Text>
            </View>

            <Card padding="lg" style={styles.card}>
              <View style={styles.modeSwitch}>
                <Pressable
                  onPress={() => {
                    setMode('signin');
                    setOtpStep(false);
                    setError(null);
                  }}
                  style={[
                    styles.modeTab,
                    mode === 'signin' && styles.modeTabActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.modeText,
                      mode === 'signin' && styles.modeTextActive,
                    ]}
                  >
                    Connexion
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setMode('signup');
                    setOtpStep(false);
                    setError(null);
                  }}
                  style={[
                    styles.modeTab,
                    mode === 'signup' && styles.modeTabActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.modeText,
                      mode === 'signup' && styles.modeTextActive,
                    ]}
                  >
                    Inscription
                  </Text>
                </Pressable>
              </View>

              <Text style={styles.title}>
                {mode === 'signin'
                  ? t('auth.welcomeBack')
                  : t('auth.createAccount')}
              </Text>
              <Text style={styles.subtitle}>{t('auth.subtitle')}</Text>

              {!otpStep ? (
                <>
                  {mode === 'signup' ? (
                    <View style={styles.field}>
                      <Text style={styles.label}>{t('auth.fullNameLabel')}</Text>
                      <TextInput
                        value={fullName}
                        onChangeText={setFullName}
                        placeholder={t('auth.fullNamePlaceholder')}
                        placeholderTextColor={Colors.mutedText}
                        style={styles.input}
                      />
                    </View>
                  ) : null}

                  <View style={styles.field}>
                    <Text style={styles.label}>{t('auth.phoneLabel')}</Text>
                    <View style={styles.phoneRow}>
                      <View style={styles.prefixBox}>
                        <Text style={styles.prefixText}>TN +216</Text>
                      </View>
                      <TextInput
                        value={phone}
                        onChangeText={(txt) => setPhone(sanitizePhoneTN(txt))}
                        placeholder={t('auth.phonePlaceholder')}
                        placeholderTextColor={Colors.mutedText}
                        keyboardType="phone-pad"
                        maxLength={8}
                        style={styles.phoneInput}
                      />
                    </View>
                  </View>

                  {error ? <Text style={styles.errorText}>{error}</Text> : null}

                  <Button
                    title={t('auth.sendOtp')}
                    onPress={handleSendOtp}
                    loading={loading}
                    style={styles.submitBtn}
                  />
                </>
              ) : (
                <>
                  <View style={styles.otpInfo}>
                    <ShieldCheck size={18} color={Colors.emerald} />
                    <Text style={styles.otpTitle}>{t('auth.otpTitle')}</Text>
                  </View>
                  <Text style={styles.otpDesc}>
                    {t('auth.otpDesc', { phone })}
                  </Text>
                  <TextInput
                    value={otpCode}
                    onChangeText={(txt) =>
                      setOtpCode(txt.replace(/\D/g, '').slice(0, 4))
                    }
                    placeholder="1234"
                    placeholderTextColor={Colors.mutedText}
                    keyboardType="number-pad"
                    maxLength={4}
                    style={styles.otpInput}
                  />
                  {error ? <Text style={styles.errorText}>{error}</Text> : null}
                  <Button
                    title={t('auth.verifyOtp')}
                    onPress={handleVerifyOtp}
                    loading={loading}
                    style={styles.submitBtn}
                  />
                  <Button
                    title={t('common.back')}
                    variant="ghost"
                    size="sm"
                    onPress={() => setOtpStep(false)}
                    style={styles.backLink}
                  />
                </>
              )}
            </Card>

            <View style={styles.demoSection}>
              <Button
                title={t('auth.demoAccount')}
                variant="secondary"
                icon={<Sparkles size={16} color={Colors.deepEmerald} />}
                onPress={handleDemoLogin}
              />
              <View style={styles.bannerWrap}>
                <DemoBanner text={t('common.simulatedNotice')} />
              </View>
            </View>
          </ResponsiveContainer>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  flex: { flex: 1 },
  scroll: {
    flexGrow: 1,
    padding: Spacing.xl,
    justifyContent: 'center',
  },
  brandHeader: {
    alignItems: 'center',
    marginBottom: Spacing.xl,
  },
  brandTitle: {
    fontFamily: FontFamilies.bold,
    fontSize: 22,
    color: Colors.deepEmerald,
    marginTop: Spacing.md,
    letterSpacing: 1.2,
  },
  brandAr: {
    fontFamily: FontFamilies.arabicBold,
    color: Colors.softGold,
  },
  slogan: {
    fontFamily: FontFamilies.medium,
    fontSize: 13,
    color: Colors.secondaryText,
    marginTop: 4,
  },
  card: {
    marginBottom: Spacing.lg,
  },
  modeSwitch: {
    flexDirection: 'row',
    backgroundColor: Colors.background,
    borderRadius: Radii.md,
    padding: 4,
    marginBottom: Spacing.lg,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: Radii.sm,
    alignItems: 'center',
  },
  modeTabActive: {
    backgroundColor: Colors.white,
  },
  modeText: {
    fontFamily: FontFamilies.medium,
    fontSize: 13,
    color: Colors.secondaryText,
  },
  modeTextActive: {
    fontFamily: FontFamilies.semiBold,
    color: Colors.deepEmerald,
  },
  title: {
    fontFamily: FontFamilies.bold,
    fontSize: 20,
    color: Colors.charcoal,
    marginBottom: 4,
  },
  subtitle: {
    fontFamily: FontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
    color: Colors.secondaryText,
    marginBottom: Spacing.lg,
  },
  field: {
    marginBottom: Spacing.base,
  },
  label: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 13,
    color: Colors.charcoal,
    marginBottom: 6,
  },
  input: {
    height: 48,
    borderRadius: Radii.md,
    borderWidth: 1.2,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    fontFamily: FontFamilies.medium,
    fontSize: 15,
    color: Colors.charcoal,
    backgroundColor: Colors.white,
  },
  phoneRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  prefixBox: {
    height: 48,
    paddingHorizontal: Spacing.md,
    borderRadius: Radii.md,
    backgroundColor: Colors.softMintLight,
    borderWidth: 1.2,
    borderColor: Colors.softMint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  prefixText: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 14,
    color: Colors.deepEmerald,
  },
  phoneInput: {
    flex: 1,
    height: 48,
    borderRadius: Radii.md,
    borderWidth: 1.2,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    fontFamily: FontFamilies.semiBold,
    fontSize: 16,
    color: Colors.charcoal,
    backgroundColor: Colors.white,
    letterSpacing: 1,
  },
  submitBtn: {
    marginTop: Spacing.sm,
  },
  errorText: {
    fontFamily: FontFamilies.medium,
    fontSize: 12,
    color: Colors.error,
    marginBottom: Spacing.sm,
  },
  otpInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  otpTitle: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 15,
    color: Colors.deepEmerald,
  },
  otpDesc: {
    fontFamily: FontFamilies.regular,
    fontSize: 13,
    color: Colors.secondaryText,
    marginBottom: Spacing.md,
  },
  otpInput: {
    height: 54,
    borderRadius: Radii.md,
    borderWidth: 1.5,
    borderColor: Colors.deepEmerald,
    textAlign: 'center',
    fontFamily: FontFamilies.bold,
    fontSize: 24,
    letterSpacing: 10,
    color: Colors.charcoal,
    backgroundColor: Colors.softMintLight,
    marginBottom: Spacing.md,
  },
  backLink: {
    marginTop: Spacing.sm,
  },
  demoSection: {
    gap: Spacing.md,
  },
  bannerWrap: {
    marginTop: 2,
  },
});
