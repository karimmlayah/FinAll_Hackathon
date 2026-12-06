import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import {
  Building2,
  ChevronRight,
  FileCheck2,
  Globe,
  HelpCircle,
  Landmark,
  LogOut,
  Package,
  RotateCcw,
  Shield,
  User as UserIcon,
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { useMizenStore } from '@/stores/useMizenStore';
import { usePatrimonyStore } from '@/stores/usePatrimonyStore';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';
import { formatTND } from '@/utils/format';

export default function ProfileScreen() {
  const { t } = useTranslation();
  const user = useMizenStore((s) => s.user);
  const business = useMizenStore((s) => s.business);
  const language = useMizenStore((s) => s.language);
  const setLanguage = useMizenStore((s) => s.setLanguage);
  const appearance = useMizenStore((s) => s.appearance);
  const setAppearance = useMizenStore((s) => s.setAppearance);
  const privacyConsent = useMizenStore((s) => s.privacyConsent);
  const setPrivacyConsent = useMizenStore((s) => s.setPrivacyConsent);
  const passports = useMizenStore((s) => s.passports);
  const logout = useMizenStore((s) => s.logout);
  const resetDemoData = useMizenStore((s) => s.resetDemoData);

  const [helpOpen, setHelpOpen] = useState(false);

  const handleReset = () => {
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (window.confirm(t('profile.resetConfirm'))) {
        resetDemoData();
      }
      return;
    }
    Alert.alert(t('profile.resetDemo'), t('profile.resetConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.confirm'),
        style: 'destructive',
        onPress: () => resetDemoData(),
      },
    ]);
  };

  const handleLogout = () => {
    usePatrimonyStore.getState().clearAuthSession();
    logout();
    router.replace('/(auth)/login');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        <ResponsiveContainer>
          <Text style={styles.pageTitle}>{t('profile.title')}</Text>

          {/* Identity Header Card */}
          <Card variant="emerald" padding="lg" style={styles.profileCard}>
            <View style={styles.profileRow}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{user.avatarInitials}</Text>
              </View>
              <View style={styles.profileInfo}>
                <Text style={styles.name}>{user.fullName}</Text>
                <Text style={styles.biz}>{business.businessName}</Text>
                <Text style={styles.phone}>+216 {user.phone}</Text>
              </View>
              <Badge label="DÉMO" tone="dark" />
            </View>
          </Card>

          {/* Business & Assets */}
          <Text style={styles.sectionLabel}>Activité & Patrimoine</Text>
          <Card padding="none" style={styles.menuCard}>
            <MenuItem
              icon={<UserIcon size={18} color={Colors.deepEmerald} />}
              title={t('profile.personalProfile')}
              subtitle={`${user.fullName} • +216 ${user.phone}`}
              onPress={() => router.push('/settings/business')}
            />
            <MenuItem
              icon={<Building2 size={18} color={Colors.deepEmerald} />}
              title={t('profile.businessProfile')}
              subtitle={`${business.businessName} • ${business.governorate}`}
              onPress={() => router.push('/settings/business')}
            />
            <MenuItem
              icon={<Package size={18} color={Colors.deepEmerald} />}
              title={language === 'ar' ? 'ممتلكاتي المهنية' : 'Mon patrimoine professionnel'}
              subtitle={
                language === 'ar'
                  ? 'جرد الآلات، الصور والتقديرات المنفصلة'
                  : 'Inventaire photo, recadrages & preuves de valeur'
              }
              onPress={() => router.push('/patrimony')}
            />
            <MenuItem
              icon={<Package size={18} color={Colors.deepEmerald} />}
              title={t('profile.equipmentStock')}
              subtitle={`Équipements ${formatTND(business.equipmentValue, { decimals: 0 })} • Stock ${formatTND(business.initialStock, { decimals: 0 })}`}
              onPress={() => router.push('/settings/business')}
            />
            <MenuItem
              icon={<Landmark size={18} color={Colors.deepEmerald} />}
              title={t('profile.existingLoans')}
              subtitle={`${formatTND(business.existingLoans, { decimals: 0 })} (${formatTND(business.monthlyLoanPayment, { decimals: 0 })}/mois)`}
              onPress={() => router.push('/settings/business')}
              last
            />
          </Card>

          {/* Preferences */}
          <Text style={styles.sectionLabel}>Préférences</Text>
          <Card padding="md" style={styles.prefCard}>
            <View style={styles.prefRow}>
              <View style={styles.prefLeft}>
                <Globe size={18} color={Colors.deepEmerald} />
                <Text style={styles.prefTitle}>{t('profile.language')}</Text>
              </View>
              <View style={styles.langSwitch}>
                <Pressable
                  onPress={() => setLanguage('fr')}
                  style={[
                    styles.langBtn,
                    language === 'fr' && styles.langActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.langText,
                      language === 'fr' && styles.langTextActive,
                    ]}
                  >
                    FR
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setLanguage('ar')}
                  style={[
                    styles.langBtn,
                    language === 'ar' && styles.langActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.langText,
                      language === 'ar' && styles.langTextActive,
                    ]}
                  >
                    عربي
                  </Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.divider} />

            <View style={styles.prefRow}>
              <View style={styles.prefLeft}>
                <Shield size={18} color={Colors.deepEmerald} />
                <Text style={styles.prefTitle}>{t('profile.appearance')}</Text>
              </View>
              <Pressable
                onPress={() =>
                  setAppearance(
                    appearance === 'light' ? 'high_contrast' : 'light'
                  )
                }
                style={styles.pillBtn}
              >
                <Text style={styles.pillBtnText}>
                  {appearance === 'light' ? 'Clair' : 'Contraste élevé'}
                </Text>
              </Pressable>
            </View>

            <View style={styles.divider} />

            <View style={styles.prefRow}>
              <View style={styles.prefLeft}>
                <Shield size={18} color={Colors.deepEmerald} />
                <Text style={styles.prefTitle}>{t('profile.privacy')}</Text>
              </View>
              <Switch
                value={privacyConsent.analytics}
                onValueChange={(v) => setPrivacyConsent({ analytics: v })}
                trackColor={{ true: Colors.emerald, false: Colors.border }}
              />
            </View>
          </Card>

          {/* Passports & Help */}
          <Card padding="none" style={styles.menuCard}>
            <MenuItem
              icon={<FileCheck2 size={18} color={Colors.deepEmerald} />}
              title={t('profile.sharedPassports')}
              subtitle={`${passports.length} passeport(s) généré(s) dans cette session`}
              onPress={() => router.push('/passport')}
            />
            <MenuItem
              icon={<HelpCircle size={18} color={Colors.deepEmerald} />}
              title={t('profile.helpCenter')}
              subtitle="Prototype V1 — Frontend local uniquement"
              onPress={() => setHelpOpen(!helpOpen)}
              last
            />
          </Card>

          {helpOpen ? (
            <Card variant="mint" style={styles.helpCard}>
              <Text style={styles.helpTitle}>À propos de MIZEN V1</Text>
              <Text style={styles.helpBody}>
                MIZEN (ميزان) est un prototype frontend de démonstration. Les paiements Business Wallet, l’extraction OCR de reçus, Mizen Voice, Mizen Coach et le Mizen Score fonctionnent avec des données simulées locales sans aucun serveur externe.
              </Text>
            </Card>
          ) : null}

          {/* Danger / Session */}
          <Card padding="none" style={styles.menuCard}>
            <MenuItem
              icon={<RotateCcw size={18} color={Colors.warning} />}
              title={t('profile.resetDemo')}
              subtitle="Restaurer le jeu de données initial de Salma Ben Ali"
              onPress={handleReset}
            />
            <MenuItem
              icon={<LogOut size={18} color={Colors.error} />}
              title={t('profile.logout')}
              subtitle="Revenir à l’écran de connexion"
              onPress={handleLogout}
              last
            />
          </Card>
        </ResponsiveContainer>
      </ScrollView>
    </SafeAreaView>
  );
}

function MenuItem({
  icon,
  title,
  subtitle,
  onPress,
  last = false,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  onPress: () => void;
  last?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.menuRow,
        !last && styles.divider,
        pressed && { backgroundColor: Colors.background },
      ]}
    >
      <View style={styles.menuIcon}>{icon}</View>
      <View style={styles.menuInfo}>
        <Text style={styles.menuTitle}>{title}</Text>
        {subtitle ? <Text style={styles.menuSub}>{subtitle}</Text> : null}
      </View>
      <ChevronRight size={17} color={Colors.secondaryText} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.base, paddingBottom: Spacing.xxl },
  pageTitle: {
    fontFamily: FontFamilies.bold,
    fontSize: 22,
    color: Colors.charcoal,
    marginBottom: Spacing.base,
  },
  profileCard: { marginBottom: Spacing.lg },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: FontFamilies.bold,
    fontSize: 18,
    color: Colors.white,
  },
  profileInfo: { flex: 1 },
  name: { fontFamily: FontFamilies.bold, fontSize: 17, color: Colors.white },
  biz: { fontFamily: FontFamilies.medium, fontSize: 13, color: Colors.softMint },
  phone: {
    fontFamily: FontFamilies.regular,
    fontSize: 12,
    color: 'rgba(255,255,255,0.75)',
  },
  sectionLabel: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 13,
    color: Colors.secondaryText,
    marginBottom: Spacing.sm,
  },
  menuCard: {
    marginBottom: Spacing.base,
    overflow: 'hidden',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.base,
    gap: Spacing.md,
  },
  menuIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: Colors.softMintLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuInfo: { flex: 1 },
  menuTitle: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 14,
    color: Colors.charcoal,
  },
  menuSub: {
    fontFamily: FontFamilies.regular,
    fontSize: 12,
    color: Colors.secondaryText,
    marginTop: 2,
  },
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  prefCard: {
    marginBottom: Spacing.base,
    gap: Spacing.md,
  },
  prefRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  prefLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm + 2,
  },
  prefTitle: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 14,
    color: Colors.charcoal,
  },
  langSwitch: {
    flexDirection: 'row',
    backgroundColor: Colors.background,
    borderRadius: Radii.full,
    padding: 3,
  },
  langBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radii.full,
  },
  langActive: { backgroundColor: Colors.deepEmerald },
  langText: { fontFamily: FontFamilies.semiBold, fontSize: 12, color: Colors.secondaryText },
  langTextActive: { color: Colors.white },
  pillBtn: {
    backgroundColor: Colors.softMintLight,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.full,
  },
  pillBtnText: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 12,
    color: Colors.deepEmerald,
  },
  helpCard: { marginBottom: Spacing.base },
  helpTitle: {
    fontFamily: FontFamilies.bold,
    fontSize: 14,
    color: Colors.deepEmerald,
    marginBottom: 4,
  },
  helpBody: {
    fontFamily: FontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
    color: Colors.charcoal,
  },
});
