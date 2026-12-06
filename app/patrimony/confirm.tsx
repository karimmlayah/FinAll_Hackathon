import React, { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Plus, Search, Sparkles, Trash2 } from 'lucide-react-native';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { assetVisionApi, resolveMizenMediaUrl } from '@/services/assetVisionApi';
import { useMizenStore } from '@/stores/useMizenStore';
import { usePatrimonyStore } from '@/stores/usePatrimonyStore';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';
import {
  localizeCondition,
  localizeConfidence,
  localizeEquipmentName,
} from '@/utils/patrimonyLabels';

export default function PatrimonyConfirmScreen() {
  const { onboarding } = useLocalSearchParams<{ onboarding?: string }>();
  const isOnboarding = onboarding === '1';
  const language = useMizenStore((s) => s.language);

  const {
    apiUrl,
    sessionId,
    visionProvider,
    detectedEquipment,
    setDetectedEquipment,
    detectionWarnings,
    visionSummary,
    saveValuationsToPatrimony,
  } = usePatrimonyStore();

  const [refiningId, setRefiningId] = useState<string | null>(null);
  const [manualName, setManualName] = useState('');
  const [manualBrand, setManualBrand] = useState('');

  const handleRefine = async (id: string) => {
    const item = detectedEquipment.find((e) => e.id === id);
    if (!item || !sessionId) return;
    setRefiningId(id);
    try {
      const r = await assetVisionApi.refineAsset(apiUrl, {
        session_id: sessionId,
        image_id: item.image_reference,
        asset_id: item.id,
        current_name: item.name,
        current_category: item.category,
        current_brand: item.brand,
        current_model: item.model,
        vision_provider: visionProvider,
      });
      setDetectedEquipment((prev) =>
        prev.map((e) =>
          e.id === id
            ? {
                ...e,
                name: r.name,
                category: r.category,
                brand: r.brand,
                model: r.model,
                visible_condition: r.visible_condition,
                identification_confidence: r.identification_confidence,
              }
            : e
        )
      );
    } catch {
      // Keep original detection
    } finally {
      setRefiningId(null);
    }
  };

  const handleAddManual = () => {
    if (!manualName.trim()) return;
    setDetectedEquipment((prev) => [
      ...prev,
      {
        id: `man_${Date.now()}`,
        name: manualName.trim(),
        category: 'outillage',
        brand: manualBrand.trim() || null,
        model: null,
        quantity: 1,
        visible_condition: 'unknown',
        identification_confidence: 'high',
        visible_evidence: 'Ajouté manuellement',
        image_reference: 'manual',
        confirmed: true,
      },
    ]);
    setManualName('');
    setManualBrand('');
  };

  const handleSaveOnly = async () => {
    await saveValuationsToPatrimony();
    router.replace(isOnboarding ? '/(tabs)/home' : '/patrimony');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader
        title="Confirmer les équipements"
        subtitle={`${detectedEquipment.length} équipement(s) détecté(s)`}
        showBack
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        <ResponsiveContainer>
          {visionSummary ? (
            <Card padding="sm" style={styles.banner}>
              <Text style={styles.bannerTxt}>Vision : {visionSummary}</Text>
            </Card>
          ) : null}

          {detectionWarnings.map((w, idx) => (
            <Card key={idx} padding="sm" style={styles.warnCard}>
              <Text style={styles.warnTxt}>{w}</Text>
            </Card>
          ))}

          {detectedEquipment.map((item) => {
            const crop = resolveMizenMediaUrl(
              apiUrl,
              item.cropped_thumbnail_url || item.cropped_image_url
            );
            return (
              <Card key={item.id} padding="md" style={styles.card}>
                <View style={styles.row}>
                  {crop ? (
                    <Image source={{ uri: crop }} style={styles.crop} />
                  ) : null}
                  <View style={{ flex: 1 }}>
                    <Badge
                      label={`Confiance : ${localizeConfidence(item.identification_confidence, language)}`}
                      tone={item.identification_confidence === 'high' ? 'emerald' : 'gold'}
                    />
                    <Text style={styles.title}>
                      {localizeEquipmentName(item.name, language, item.name_tn)}
                    </Text>
                    <Text style={styles.sub}>
                      {item.brand || 'Marque non précisée'} {item.model || ''} • Qté {item.quantity} • {localizeCondition(item.visible_condition, language)}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() =>
                      setDetectedEquipment((prev) => prev.filter((e) => e.id !== item.id))
                    }
                  >
                    <Trash2 size={17} color={Colors.error} />
                  </Pressable>
                </View>

                {sessionId && crop ? (
                  <Button
                    title={refiningId === item.id ? 'Affinement...' : 'Affiner avec IA'}
                    variant="outline"
                    icon={<Sparkles size={14} color={Colors.deepEmerald} />}
                    loading={refiningId === item.id}
                    onPress={() => handleRefine(item.id)}
                    style={{ marginTop: 10 }}
                  />
                ) : null}
              </Card>
            );
          })}

          <Card padding="md" style={styles.card}>
            <Text style={styles.title}>Ajouter un équipement manuellement</Text>
            <TextInput
              placeholder="Nom (ex: Compresseur d'air 50L)"
              value={manualName}
              onChangeText={setManualName}
              style={styles.input}
            />
            <TextInput
              placeholder="Marque (optionnel)"
              value={manualBrand}
              onChangeText={setManualBrand}
              style={styles.input}
            />
            <Button
              title="Ajouter à l'inventaire"
              variant="outline"
              icon={<Plus size={15} color={Colors.deepEmerald} />}
              onPress={handleAddManual}
              style={{ marginTop: 8 }}
            />
          </Card>

          <Button
            title="Rechercher les prix marché (Tunisie)"
            icon={<Search size={16} color={Colors.white} />}
            disabled={detectedEquipment.length === 0}
            onPress={() =>
              router.push(isOnboarding ? '/patrimony/search?onboarding=1' : '/patrimony/search')
            }
          />
          <Button
            title="Enregistrer sans recherche marché"
            variant="outline"
            disabled={detectedEquipment.length === 0}
            onPress={handleSaveOnly}
            style={{ marginTop: 10 }}
          />
        </ResponsiveContainer>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.lg, paddingBottom: 40 },
  banner: { marginBottom: Spacing.sm, backgroundColor: Colors.borderLight },
  bannerTxt: { fontFamily: FontFamilies.medium, fontSize: 12, color: Colors.deepEmerald },
  warnCard: { marginBottom: Spacing.sm, backgroundColor: '#FEF3C7' },
  warnTxt: { fontFamily: FontFamilies.regular, fontSize: 12, color: '#92400E' },
  card: { marginBottom: Spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  crop: { width: 64, height: 64, borderRadius: Radii.md },
  title: { fontFamily: FontFamilies.semiBold, fontSize: 15, color: Colors.charcoal, marginTop: 4 },
  sub: { fontFamily: FontFamilies.regular, fontSize: 12, color: Colors.secondaryText, marginTop: 2 },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    marginTop: 8,
    color: Colors.charcoal,
  },
});
