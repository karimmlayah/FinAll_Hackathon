import React, { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Camera, ImagePlus, Sparkles, Trash2 } from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { assetVisionApi } from '@/services/assetVisionApi';
import { useMizenStore } from '@/stores/useMizenStore';
import { usePatrimonyStore } from '@/stores/usePatrimonyStore';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';

export default function PatrimonyCaptureScreen() {
  const { onboarding } = useLocalSearchParams<{ onboarding?: string }>();
  const isOnboarding = onboarding === '1';
  const language = useMizenStore((s) => s.language);
  const isAr = language === 'ar';

  const {
    apiUrl,
    setApiUrl,
    analysisMode,
    setAnalysisMode,
    visionProvider,
    setVisionProvider,
    images,
    setImages,
    setSessionId,
    setDetectedEquipment,
    setDetectionWarnings,
    setVisionSummary,
  } = usePatrimonyStore();

  const [error, setError] = useState<string | null>(null);

  const appendAssets = (assets: ImagePicker.ImagePickerAsset[]) => {
    const mapped = assets
      .filter((a) => Boolean(a.base64))
      .map((a, idx) => ({
        image_id: `img_${Date.now()}_${idx}`,
        filename: a.fileName || `atelier_${idx + 1}.jpg`,
        uri: a.uri,
        mime_type: a.mimeType || 'image/jpeg',
        base64_data: a.base64 ?? '',
      }));
    setImages([...images, ...mapped].slice(0, 6));
  };

  const handleTakePhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setError('Autorisation caméra requise pour photographier vos équipements.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ base64: true, quality: 0.85 });
    if (!res.canceled && res.assets?.length) appendAssets(res.assets);
  };

  const handlePickGallery = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      base64: true,
      quality: 0.85,
      selectionLimit: 6,
    });
    if (!res.canceled && res.assets?.length) appendAssets(res.assets);
  };

  const handleAnalyze = () => {
    if (images.length === 0) return;
    router.push(isOnboarding ? '/patrimony/onescan?onboarding=1' : '/patrimony/onescan');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader
        title="Mizen One Scan"
        subtitle={
          isAr
            ? 'صوّر ورشتك • التعرف والتسعير التلقائي'
            : '1. Photographiez • 2. Analyse & prix auto • 3. Confirmez'
        }
        showBack={!isOnboarding}
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        <ResponsiveContainer>
          <Card padding="md" style={styles.card}>
            <Text style={styles.sectionTitle}>
              {isAr ? 'صور الورشة والآلات' : `Photos d’atelier (${images.length}/6)`}
            </Text>
            <Text style={styles.sub}>
              {isAr
                ? 'تتم معالجة الصور عبر Groq أو Google Gemini. تبقى مفاتيح API محمية على الخادم.'
                : 'Les photos sont analysées par Groq Qwen ou Google Gemini (bascule auto). Chaque équipement sera recadré depuis votre photo originale.'}
            </Text>

            <View style={styles.btnRow}>
              <Button
                title="Caméra"
                variant="outline"
                icon={<Camera size={16} color={Colors.deepEmerald} />}
                onPress={handleTakePhoto}
                style={{ flex: 1 }}
              />
              <Button
                title="Galerie"
                icon={<ImagePlus size={16} color={Colors.white} />}
                onPress={handlePickGallery}
                style={{ flex: 1 }}
              />
            </View>

            {images.length > 0 ? (
              <View style={styles.thumbGrid}>
                {images.map((img) => (
                  <View key={img.image_id} style={styles.thumbWrap}>
                    <Image source={{ uri: img.uri }} style={styles.thumb} />
                    <Pressable
                      onPress={() =>
                        setImages(images.filter((i) => i.image_id !== img.image_id))
                      }
                      style={styles.removeBtn}
                    >
                      <Trash2 size={13} color={Colors.white} />
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}
          </Card>

          <Card padding="md" style={styles.card}>
            <Text style={styles.sectionTitle}>Paramètres Vision IA</Text>
            <View style={styles.pillRow}>
              {(['fast', 'deep'] as const).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setAnalysisMode(m)}
                  style={[styles.pill, analysisMode === m && styles.pillActive]}
                >
                  <Text
                    style={[
                      styles.pillTxt,
                      analysisMode === m && styles.pillTxtActive,
                    ]}
                  >
                    {m === 'fast' ? 'Mode rapide (défaut)' : 'Mode approfondi'}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={[styles.pillRow, { marginTop: 8 }]}>
              {(
                [
                  { k: 'auto', l: 'Auto (Groq → Gemini)' },
                  { k: 'groq_vision', l: 'Groq' },
                  { k: 'gemini_vision', l: 'Gemini' },
                ] as const
              ).map((p) => (
                <Pressable
                  key={p.k}
                  onPress={() => setVisionProvider(p.k)}
                  style={[
                    styles.pill,
                    visionProvider === p.k && styles.pillActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.pillTxt,
                      visionProvider === p.k && styles.pillTxtActive,
                    ]}
                  >
                    {p.l}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.apiLabel}>Backend Mizen :</Text>
            <TextInput
              value={apiUrl}
              onChangeText={setApiUrl}
              style={styles.input}
              autoCapitalize="none"
            />
          </Card>

          {error ? (
            <Card padding="md" style={styles.errCard}>
              <Text style={styles.errTxt}>{error}</Text>
            </Card>
          ) : null}

          <Button
            title={isAr ? 'تحليل الورشة تلقائياً' : 'Analyser mon atelier'}
            icon={<Sparkles size={16} color={Colors.white} />}
            disabled={images.length === 0}
            onPress={handleAnalyze}
          />

          {isOnboarding ? (
            <Button
              title={
                isAr
                  ? 'تخطي مؤقتاً والدخول للتطبيق'
                  : 'Passer pour l’instant → Tableau de bord'
              }
              variant="outline"
              onPress={() => router.replace('/(tabs)/home')}
              style={{ marginTop: 10 }}
            />
          ) : null}
        </ResponsiveContainer>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.lg, paddingBottom: 40 },
  card: { marginBottom: Spacing.md },
  sectionTitle: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 15,
    color: Colors.charcoal,
  },
  sub: {
    fontFamily: FontFamilies.regular,
    fontSize: 12,
    color: Colors.secondaryText,
    marginTop: 4,
  },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  thumbGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  thumbWrap: { position: 'relative' },
  thumb: { width: 88, height: 88, borderRadius: Radii.md },
  removeBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: 10,
    padding: 4,
  },
  pillRow: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  pillActive: {
    backgroundColor: Colors.deepEmerald,
    borderColor: Colors.deepEmerald,
  },
  pillTxt: { fontFamily: FontFamilies.medium, fontSize: 12, color: Colors.charcoal },
  pillTxtActive: { color: Colors.white },
  apiLabel: {
    fontFamily: FontFamilies.medium,
    fontSize: 12,
    color: Colors.secondaryText,
    marginTop: 12,
  },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: Colors.charcoal,
    marginTop: 4,
  },
  errCard: { marginBottom: Spacing.md, backgroundColor: '#FEE2E2' },
  errTxt: { fontFamily: FontFamilies.medium, fontSize: 13, color: Colors.error },
});
