import React, { useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { CheckCircle2 } from 'lucide-react-native';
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
  localizeEquipmentName,
  localizeEvidenceType,
  localizeValuationStatus,
} from '@/utils/patrimonyLabels';

export default function PatrimonyValuationScreen() {
  const { onboarding } = useLocalSearchParams<{ onboarding?: string }>();
  const isOnboarding = onboarding === '1';
  const language = useMizenStore((s) => s.language);

  const {
    apiUrl,
    detectedEquipment,
    setDetectedEquipment,
    searchByAssetId,
    valuations,
    setValuations,
    saveValuationsToPatrimony,
  } = usePatrimonyStore();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const computeBatch = async () => {
    setLoading(true);
    try {
      const items = detectedEquipment.map((eq) => ({
        equipment: eq,
        offers: searchByAssetId[eq.id]?.offers ?? [],
      }));
      const res = await assetVisionApi.estimateBatch(apiUrl, items);
      setValuations(res.valuations);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const start = setTimeout(computeBatch, 0);
    return () => clearTimeout(start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveAndContinue = async () => {
    setSaving(true);
    try {
      await computeBatch();
      await saveValuationsToPatrimony();
      router.replace(isOnboarding ? '/(tabs)/home' : '/patrimony');
    } finally {
      setSaving(false);
    }
  };

  const indicativeTotal = valuations.reduce((acc, v) => {
    const eq = detectedEquipment.find((e) => e.id === v.equipment_id);
    if (v.status === 'valued' && v.estimated_total_value_tnd != null) {
      return acc + Number(v.estimated_total_value_tnd);
    }
    if (eq?.user_declared_value_tnd != null) {
      return acc + eq.user_declared_value_tnd * Math.max(1, v.quantity);
    }
    return acc;
  }, 0);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader
        title="Valorisation & Patrimoine"
        subtitle="Preuves séparées • Bilan comptable protégé"
        showBack
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        <ResponsiveContainer>
          <Card variant="emerald" padding="md" style={{ marginBottom: Spacing.md }}>
            <Text style={{ fontFamily: FontFamilies.medium, fontSize: 12, color: 'rgba(255,255,255,0.85)' }}>
              Valeur indicative du matériel inventorié
            </Text>
            <Text style={{ fontFamily: FontFamilies.bold, fontSize: 22, color: Colors.white, marginTop: 4 }}>
              {indicativeTotal > 0 ? `${indicativeTotal.toLocaleString('fr-FR')} TND` : 'Non renseigné'}
            </Text>
          </Card>

          <Card padding="md" style={styles.noticeCard}>
            <Text style={styles.noticeTitle}>Fiabilité financière Mizen</Text>
            <Text style={styles.noticeTxt}>
              Les estimations marché et valeurs déclarées sont indicatives et ne sont jamais transférées automatiquement au bilan comptable ni au scoring crédit. Vous pouvez continuer même sans estimation automatique.
            </Text>
          </Card>

          {loading ? (
            <Text style={styles.muted}>Calcul des valorisations...</Text>
          ) : null}

          {valuations.map((v) => {
            const eq = detectedEquipment.find((e) => e.id === v.equipment_id);
            const thumb = resolveMizenMediaUrl(
              apiUrl,
              v.cropped_thumbnail_url || v.cropped_image_url
            );
            const evBadge = localizeEvidenceType(v.evidence_level, language);
            const stBadge = localizeValuationStatus(v.status, language);

            return (
              <Card key={v.equipment_id} padding="md" style={styles.card}>
                <View style={styles.row}>
                  {thumb ? <Image source={{ uri: thumb }} style={styles.thumb} /> : null}
                  <View style={{ flex: 1 }}>
                    <View style={styles.badges}>
                      <Badge
                        label={stBadge}
                        tone={v.status === 'valued' ? 'emerald' : 'gold'}
                      />
                      <Badge label={evBadge} tone="neutral" />
                    </View>
                    <Text style={styles.title}>
                      {localizeEquipmentName(v.name, language, eq?.name_tn)}
                    </Text>
                    <Text style={styles.sub}>{v.evidence_source_label}</Text>
                  </View>
                </View>

                <Text style={styles.expl}>{v.explanation}</Text>

                {v.estimated_total_value_tnd != null ? (
                  <Text style={styles.valTxt}>
                    Estimation marché indicative : {v.estimated_total_value_tnd} TND
                  </Text>
                ) : null}

                {/* Optional user-declared indicative value when market data is insufficient */}
                <Text style={styles.fieldLbl}>
                  Valeur indicative déclarée par l’artisan (optionnel, non comptabilisée) :
                </Text>
                <TextInput
                  placeholder="Ex: 850"
                  keyboardType="numeric"
                  value={
                    eq?.user_declared_value_tnd != null
                      ? String(eq.user_declared_value_tnd)
                      : ''
                  }
                  onChangeText={(txt) => {
                    const num = txt.trim() ? Number(txt.replace(',', '.')) : null;
                    setDetectedEquipment((prev) =>
                      prev.map((item) =>
                        item.id === v.equipment_id
                          ? {
                              ...item,
                              user_declared_value_tnd:
                                num != null && !Number.isNaN(num) ? num : null,
                            }
                          : item
                      )
                    );
                  }}
                  style={styles.input}
                />
              </Card>
            );
          })}

          <Button
            title={
              saving
                ? 'Enregistrement...'
                : isOnboarding
                ? 'Enregistrer dans Mon patrimoine & continuer'
                : 'Enregistrer dans Mon patrimoine professionnel'
            }
            icon={<CheckCircle2 size={16} color={Colors.white} />}
            loading={saving}
            onPress={handleSaveAndContinue}
          />
        </ResponsiveContainer>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.lg, paddingBottom: 40 },
  noticeCard: { marginBottom: Spacing.md, backgroundColor: Colors.borderLight },
  noticeTitle: { fontFamily: FontFamilies.semiBold, fontSize: 13, color: Colors.deepEmerald },
  noticeTxt: { fontFamily: FontFamilies.regular, fontSize: 12, color: Colors.secondaryText, marginTop: 4 },
  muted: { fontFamily: FontFamilies.regular, fontSize: 13, color: Colors.secondaryText, textAlign: 'center', marginVertical: 12 },
  card: { marginBottom: Spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  thumb: { width: 54, height: 54, borderRadius: Radii.md },
  badges: { flexDirection: 'row', gap: 6, marginBottom: 4, flexWrap: 'wrap' },
  title: { fontFamily: FontFamilies.semiBold, fontSize: 15, color: Colors.charcoal },
  sub: { fontFamily: FontFamilies.regular, fontSize: 12, color: Colors.secondaryText, marginTop: 2 },
  expl: { fontFamily: FontFamilies.regular, fontSize: 12, color: Colors.secondaryText, marginTop: 8 },
  valTxt: { fontFamily: FontFamilies.bold, fontSize: 14, color: Colors.deepEmerald, marginTop: 6 },
  fieldLbl: { fontFamily: FontFamilies.medium, fontSize: 11, color: Colors.secondaryText, marginTop: 10 },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
    marginTop: 4,
    color: Colors.charcoal,
  },
});
