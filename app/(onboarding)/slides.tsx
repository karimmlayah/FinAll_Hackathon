import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';
import { useMizenStore } from '@/stores/useMizenStore';

function SlideIllustration({ index }: { index: number }) {
  if (index === 0) {
    return (
      <Svg width={220} height={180} viewBox="0 0 220 180" fill="none">
        <Circle cx={110} cy={90} r={76} fill={Colors.softMint} />
        <Rect x={52} y={42} width={116} height={96} rx={18} fill={Colors.deepEmerald} />
        <Rect x={68} y={62} width={44} height={8} rx={4} fill={Colors.softGold} />
        <Rect x={68} y={80} width={84} height={6} rx={3} fill="rgba(255,255,255,0.4)" />
        <Rect x={68} y={94} width={64} height={6} rx={3} fill="rgba(255,255,255,0.4)" />
        <Circle cx={150} cy={112} r={16} fill={Colors.emerald} />
        <Path
          d="M144 112 L148 116 L157 107"
          stroke={Colors.white}
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    );
  }
  if (index === 1) {
    return (
      <Svg width={220} height={180} viewBox="0 0 220 180" fill="none">
        <Circle cx={110} cy={90} r={76} fill={Colors.softMint} />
        <Rect x={46} y={54} width={86} height={86} rx={16} fill={Colors.white} stroke={Colors.deepEmerald} strokeWidth={2.5} />
        <Line x1={62} y1={76} x2={114} y2={76} stroke={Colors.deepEmerald} strokeWidth={3} strokeLinecap="round" />
        <Line x1={62} y1={92} x2={102} y2={92} stroke={Colors.secondaryText} strokeWidth={2.5} strokeLinecap="round" />
        <Line x1={62} y1={108} x2={92} y2={108} stroke={Colors.emerald} strokeWidth={3} strokeLinecap="round" />
        <Rect x={106} y={38} width={72} height={82} rx={16} fill={Colors.deepEmerald} />
        <Circle cx={142} cy={70} r={14} fill={Colors.softGold} />
        <Rect x={122} y={94} width={40} height={8} rx={4} fill={Colors.softMint} />
      </Svg>
    );
  }
  return (
    <Svg width={220} height={180} viewBox="0 0 220 180" fill="none">
      <Circle cx={110} cy={90} r={76} fill={Colors.softMint} />
      <Circle cx={110} cy={90} r={54} stroke={Colors.white} strokeWidth={10} />
      <Path
        d="M110 36 A54 54 0 1 1 62 114"
        stroke={Colors.emerald}
        strokeWidth={10}
        strokeLinecap="round"
      />
      <Circle cx={110} cy={90} r={34} fill={Colors.deepEmerald} />
      <Path
        d="M96 94 L106 84 L114 91 L126 77"
        stroke={Colors.softGold}
        strokeWidth={3.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export default function OnboardingSlidesScreen() {
  const { t } = useTranslation();
  const language = useMizenStore((s) => s.language);
  const setLanguage = useMizenStore((s) => s.setLanguage);
  const setHasSeenOnboarding = useMizenStore((s) => s.setHasSeenOnboarding);
  const [step, setStep] = useState(0);

  const slides = [
    { title: t('onboarding.slide1Title'), desc: t('onboarding.slide1Desc') },
    { title: t('onboarding.slide2Title'), desc: t('onboarding.slide2Desc') },
    { title: t('onboarding.slide3Title'), desc: t('onboarding.slide3Desc') },
  ];

  const finishOnboarding = () => {
    setHasSeenOnboarding(true);
    router.replace('/(auth)/login');
  };

  const handleNext = () => {
    if (step < slides.length - 1) {
      setStep(step + 1);
    } else {
      finishOnboarding();
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        <ResponsiveContainer maxWidth={540}>
          <View style={styles.topBar}>
            <View style={styles.langSwitch}>
              <Pressable
                onPress={() => setLanguage('fr')}
                style={[
                  styles.langBtn,
                  language === 'fr' && styles.langBtnActive,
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
                  language === 'ar' && styles.langBtnActive,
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

            <Pressable onPress={finishOnboarding} style={styles.skipBtn}>
              <Text style={styles.skipText}>{t('common.skip')}</Text>
            </Pressable>
          </View>

          <View style={styles.illustrationWrap}>
            <SlideIllustration index={step} />
          </View>

          <View style={styles.textBlock}>
            <Text style={styles.title}>{slides[step].title}</Text>
            <Text style={styles.desc}>{slides[step].desc}</Text>
          </View>

          <View style={styles.dotsRow}>
            {slides.map((_, idx) => (
              <View
                key={idx}
                style={[styles.dot, idx === step && styles.dotActive]}
              />
            ))}
          </View>

          <View style={styles.actions}>
            {step > 0 ? (
              <Button
                title={t('common.back')}
                variant="outline"
                onPress={() => setStep(step - 1)}
                style={styles.backBtn}
              />
            ) : null}
            <Button
              title={
                step === slides.length - 1
                  ? t('common.getStarted')
                  : t('common.next')
              }
              onPress={handleNext}
              style={styles.nextBtn}
            />
          </View>
        </ResponsiveContainer>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scroll: {
    flexGrow: 1,
    padding: Spacing.xl,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  langSwitch: {
    flexDirection: 'row',
    backgroundColor: Colors.white,
    borderRadius: Radii.full,
    padding: 3,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  langBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.full,
  },
  langBtnActive: {
    backgroundColor: Colors.deepEmerald,
  },
  langText: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 12,
    color: Colors.secondaryText,
  },
  langTextActive: {
    color: Colors.white,
  },
  skipBtn: {
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  skipText: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 14,
    color: Colors.secondaryText,
  },
  illustrationWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: Spacing.xxxl,
  },
  textBlock: {
    alignItems: 'center',
    paddingHorizontal: Spacing.sm,
  },
  title: {
    fontFamily: FontFamilies.bold,
    fontSize: 24,
    lineHeight: 32,
    color: Colors.charcoal,
    textAlign: 'center',
    marginBottom: Spacing.md,
  },
  desc: {
    fontFamily: FontFamilies.regular,
    fontSize: 15,
    lineHeight: 23,
    color: Colors.secondaryText,
    textAlign: 'center',
    maxWidth: 360,
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginVertical: Spacing.xl,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.border,
  },
  dotActive: {
    width: 26,
    backgroundColor: Colors.deepEmerald,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  backBtn: {
    flex: 1,
  },
  nextBtn: {
    flex: 2,
  },
});
