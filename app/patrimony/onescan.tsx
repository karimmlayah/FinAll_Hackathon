import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { CheckCircle2, ChevronDown, ChevronUp, Edit3 } from 'lucide-react-native';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { assetVisionApi, resolveMizenMediaUrl } from '@/services/assetVisionApi';
import { useMizenStore } from '@/stores/useMizenStore';
import { usePatrimonyStore } from '@/stores/usePatrimonyStore';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';
import { AssetValuation, DetectedEquipment } from '@/types/patrimony';
import {
  localizeCondition,
  localizeConfidence,
  localizeEquipmentName,
} from '@/utils/patrimonyLabels';

export default function MizenOneScanScreen() {
  const { onboarding } = useLocalSearchParams<{ onboarding?: string }>();
  const isOnboarding = onboarding === '1';
  const language = useMizenStore((s) => s.language);
  const isAr = language === 'ar';

  const {
    apiUrl,
    images,
    analysisMode,
    visionProvider,
    setSessionId,
    detectedEquipment,
    setDetectedEquipment,
    searchByAssetId,
    setSearchByAssetId,
    valuations,
    setValuations,
    saveValuationsToPatrimony,
  } = usePatrimonyStore();

  const [phase, setPhase] = useState<'detecting' | 'searching' | 'done' | 'error'>('detecting');
  const [statusMsg, setStatusMsg] = useState(
    isAr ? 'جاري التعرف على المعدات وتقطيع الصور...' : 'Identification des équipements et recadrage...'
  );
  const [progressText, setProgressText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  // Discreet Edit / Optional Price Modal
  const [editItem, setEditItem] = useState<DetectedEquipment | null>(null);
  const [editName, setEditName] = useState('');
  const [editQty, setEditQty] = useState('1');
  const [editPrice, setEditPrice] = useState('');

  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopPolling = () => {
    if (pollTimer.current) {
      clearInterval(pollTimer.current);
      pollTimer.current = null;
    }
  };

  const runOneScanPipeline = async () => {
    stopPolling();
    setPhase('detecting');
    setErrorMsg(null);
    setValuations([]);
    setSearchByAssetId({});

    try {
      setStatusMsg(
        isAr ? 'جاري تحليل صورة الورشة...' : 'Détection et recadrage de vos équipements...'
      );
      const det = await assetVisionApi.detectEquipment(
        apiUrl,
        images,
        analysisMode,
        visionProvider
      );
      if (det.session_id) setSessionId(det.session_id);
      const items = det.equipment.map((e) => ({ ...e, confirmed: true }));
      setDetectedEquipment(items);

      if (items.length === 0) {
        setPhase('done');
        setStatusMsg('Aucun équipement détecté.');
        return;
      }

      setPhase('searching');
      setStatusMsg(
        isAr ? 'جاري البحث التلقائي عن الأسعار في تونس...' : 'Recherche automatique des prix en Tunisie...'
      );
      setProgressText(`0 / ${items.length}`);

      const job = await assetVisionApi.createSearchJob(apiUrl, items, 'fast');
      const handleJobUpdate = (st: Awaited<ReturnType<typeof assetVisionApi.getSearchJobStatus>>) => {
        setProgressText(`${st.completed_count} / ${st.total_count}`);
        if (st.results_by_asset_id) {
          setSearchByAssetId((prev) => ({ ...prev, ...st.results_by_asset_id }));
        }
        if (st.valuations_by_asset_id) {
          setValuations(Object.values(st.valuations_by_asset_id));
        }
        if (st.status !== 'running') {
          stopPolling();
          setPhase('done');
        }
      };

      const first = await assetVisionApi.getSearchJobStatus(apiUrl, job.job_id);
      handleJobUpdate(first);

      if (first.status === 'running') {
        pollTimer.current = setInterval(async () => {
          try {
            const st = await assetVisionApi.getSearchJobStatus(apiUrl, job.job_id);
            handleJobUpdate(st);
          } catch {
            // Keep polling; partial results preserved
          }
        }, 650);
      }
    } catch (err) {
      stopPolling();
      setPhase('error');
      setErrorMsg(err instanceof Error ? err.message : 'Analyse interrompue.');
    }
  };

  useEffect(() => {
    const start = setTimeout(() => {
      if (images.length > 0) void runOneScanPipeline();
      else setPhase('done');
    }, 0);
    return () => { clearTimeout(start); stopPolling(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const valById = new Map<string, AssetValuation>(
    valuations.map((v) => [v.equipment_id, v])
  );

  let totalDeclared = 0;
  let totalNew = 0;
  let totalInternational = 0;
  let totalPurchase = 0;
  let totalIndicative = 0;
  let itemsWithCurrentValue = 0;
  let itemsNeedingConfirm = 0;

  detectedEquipment.forEach((eq) => {
    const v = valById.get(eq.id);
    const qty = Math.max(1, eq.quantity || 1);
    totalNew += Number(v?.new_reference_price_tnd ?? 0) * qty;
    totalInternational += Number(v?.international_reference_tnd ?? 0) * qty;
    if (v?.documented_purchase_invoice_ref) totalPurchase += Number(v.original_purchase_cost_tnd ?? 0) * qty;
    if (eq.user_declared_value_tnd != null && eq.user_declared_value_tnd > 0) {
      totalDeclared += eq.user_declared_value_tnd * qty;
    }
    if (v?.status === 'valued' && v.estimated_total_value_tnd != null) {
      totalIndicative += Number(v.estimated_total_value_tnd);
      itemsWithCurrentValue += 1;
      return;
    }
    if (v?.status === 'limited_reference' && v.valid_used_offers_count > 0 && !v.price_discrepancy_warning && v.median_used_price_tnd != null) {
      totalIndicative += Number(v.median_used_price_tnd) * qty;
      itemsWithCurrentValue += 1;
      return;
    }
    itemsNeedingConfirm += 1;
  });

  const openEditModal = (eq: DetectedEquipment) => {
    setEditItem(eq);
    setEditName(eq.name);
    setEditQty(String(eq.quantity || 1));
    setEditPrice(
      eq.user_declared_value_tnd != null ? String(eq.user_declared_value_tnd) : ''
    );
  };

  const handleSaveEdit = () => {
    if (!editItem) return;
    const p = editPrice.trim() ? Number(editPrice.replace(',', '.')) : null;
    const q = Math.max(1, parseInt(editQty, 10) || 1);
    setDetectedEquipment((prev) =>
      prev.map((e) =>
        e.id === editItem.id
          ? {
              ...e,
              name: editName.trim() || e.name,
              quantity: q,
              user_declared_value_tnd: p != null && !Number.isNaN(p) && p > 0 ? p : null,
            }
          : e
      )
    );
    setEditItem(null);
  };

  const handleConfirmPatrimony = async () => {
    stopPolling();
    setSaving(true);
    try {
      await saveValuationsToPatrimony();
      router.replace(isOnboarding ? '/(tabs)/home' : '/patrimony');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader
        title="Mizen One Scan"
        subtitle={
          phase === 'detecting' || phase === 'searching'
            ? statusMsg
            : 'Vérifiez et confirmez votre patrimoine'
        }
        showBack
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        <ResponsiveContainer>
          {/* Top Summary Card */}
          <Card variant="emerald" padding="md" style={styles.heroCard}>
            <Text style={styles.heroTitle}>
              {itemsNeedingConfirm > 0 && itemsWithCurrentValue > 0
                ? isAr
                  ? 'القيمة التقديرية للمعدات المقيّمة'
                  : 'Valeur indicative des équipements valorisés'
                : isAr
                  ? 'ممتلكاتك المهنية'
                  : 'Votre patrimoine professionnel'}
            </Text>
            <Text style={styles.heroTotal}>
              {totalIndicative > 0
                ? `${Math.round(totalIndicative).toLocaleString('fr-FR')} DT`
                : isAr
                  ? 'الأسعار قيد التأكيد'
                  : 'Prix à confirmer'}
            </Text>
            <Text style={styles.heroMeta}>
              {isAr
                ? `${detectedEquipment.length} معدات مكتشفة • ${itemsWithCurrentValue} مقيّمة • ${itemsNeedingConfirm} غير مقيّمة مستثناة من المجموع`
                : itemsNeedingConfirm > 0 && itemsWithCurrentValue > 0
                  ? `${detectedEquipment.length} équipement(s) détecté(s) • ${itemsWithCurrentValue} valorisé(s) • ${itemsNeedingConfirm} non valorisé(s) exclu(s) du total`
                  : `${detectedEquipment.length} équipement(s) détecté(s) • ${itemsWithCurrentValue} valorisé(s) • ${itemsNeedingConfirm} à confirmer`}
            </Text>
            {[[isAr ? 'مرجع الجديد' : 'Remplacement neuf', totalNew],
              [isAr ? 'مرجع دولي' : 'Références internationales', totalInternational],
              [isAr ? 'القيمة المصرح بها' : 'Valeurs déclarées', totalDeclared],
              [isAr ? 'شراء موثّق' : 'Achats documentés', totalPurchase]].map(([label, amount]) =>
              Number(amount) > 0 ? <Text key={label} style={styles.heroMeta}>{label} · {Number(amount).toLocaleString('fr-FR')} DT</Text> : null)}
          </Card>

          {(phase === 'detecting' || phase === 'searching') ? (
            <Card padding="md" style={styles.progressCard}>
              <View style={styles.progressRow}>
                <ActivityIndicator size="small" color={Colors.deepEmerald} />
                <Text style={styles.progressTxt}>
                  {statusMsg} {progressText ? `(${progressText})` : ''}
                </Text>
              </View>
            </Card>
          ) : null}

          {errorMsg ? (
            <Card padding="md" style={styles.warnCard}>
              <Text style={styles.warnTxt}>{errorMsg}</Text>
              <Button title="Réessayer" onPress={runOneScanPipeline} style={{ marginTop: 8 }} />
            </Card>
          ) : null}

          {/* Unified Equipment Cards */}
          {detectedEquipment.map((eq) => {
            const v = valById.get(eq.id);
            const sRes = searchByAssetId[eq.id];
            const crop = resolveMizenMediaUrl(
              apiUrl,
              eq.cropped_thumbnail_url || eq.cropped_image_url
            );
            const displayName = localizeEquipmentName(eq.name, language, eq.name_tn);
            const qty = Math.max(1, eq.quantity || 1);

            let priceText = 'Prix à confirmer';
            let badgeText = 'À confirmer';
            let badgeTone: 'emerald' | 'gold' | 'neutral' = 'neutral';

            if (eq.user_declared_value_tnd != null && eq.user_declared_value_tnd > 0) {
              priceText = `${Math.round(eq.user_declared_value_tnd * qty).toLocaleString('fr-FR')} DT`;
              badgeText = 'Prix déclaré';
              badgeTone = 'gold';
            } else if (v?.status === 'valued' && v.estimated_total_value_tnd != null) {
              priceText = `${Math.round(Number(v.estimated_total_value_tnd)).toLocaleString('fr-FR')} DT`;
              badgeText = 'Estimation marché';
              badgeTone = 'emerald';
            } else if (v?.status === 'limited_reference' && v.valid_used_offers_count > 0 && !v.price_discrepancy_warning && v.median_used_price_tnd != null) {
              priceText = `${Math.round(Number(v.median_used_price_tnd) * qty).toLocaleString('fr-FR')} DT`;
              badgeText = 'Estimation indicative';
              badgeTone = 'gold';
            } else if (v?.new_reference_price_tnd != null) {
              priceText = `Prix neuf de référence : ${Math.round(Number(v.new_reference_price_tnd)).toLocaleString('fr-FR')} DT`;
              badgeText = 'Prix neuf de référence';
              badgeTone = 'neutral';
            } else if (v?.unknown_condition_reference_tnd != null || v?.international_reference_tnd != null) {
              priceText = `${v.unknown_condition_reference_tnd ?? v.international_reference_tnd} DT`;
              badgeText = v.unknown_condition_reference_tnd != null ? 'État non confirmé' : 'Référence internationale';
            } else if (phase === 'searching' && !sRes) {
              priceText = 'Recherche en cours...';
              badgeText = 'Analyse';
            }

            const isExpanded = Boolean(expandedIds[eq.id]);

            return (
              <Card key={eq.id} padding="md" style={styles.card}>
                <View style={styles.cardRow}>
                  {crop ? <Image source={{ uri: crop }} style={styles.crop} /> : null}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.eqName}>
                      {displayName}
                      {eq.brand ? ` ${eq.brand}` : ''}
                      {eq.model ? ` ${eq.model}` : ''}
                    </Text>
                    <Text style={styles.eqQty}>Qté : {qty}</Text>
                    <View style={styles.priceRow}>
                      <Text style={styles.eqPrice}>{priceText}</Text>
                      <Badge label={badgeText} tone={badgeTone} />
                    </View>
                    {priceText === 'Prix à confirmer' ? (
                      <Pressable onPress={() => openEditModal(eq)} style={{ marginTop: 4 }}>
                        <Text style={styles.linkTxt}>Renseigner le prix</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  <Pressable onPress={() => openEditModal(eq)} style={styles.editBtn}>
                    <Edit3 size={16} color={Colors.secondaryText} />
                  </Pressable>
                </View>

                <Pressable
                  onPress={() =>
                    setExpandedIds((p) => ({ ...p, [eq.id]: !p[eq.id] }))
                  }
                  style={styles.detailsToggle}
                >
                  <Text style={styles.detailsToggleTxt}>Voir les détails</Text>
                  {isExpanded ? (
                    <ChevronUp size={15} color={Colors.secondaryText} />
                  ) : (
                    <ChevronDown size={15} color={Colors.secondaryText} />
                  )}
                </Pressable>

                {isExpanded ? (
                  <View style={styles.detailsBox}>
                    <Text style={styles.detailLine}>
                      État observé : {localizeCondition(eq.visible_condition, language)}
                    </Text>
                    {v ? (
                      <Text style={styles.detailLine}>
                        Confiance : {localizeConfidence(v.confidence, language)}
                        {v.lowest_used_price_tnd && v.highest_used_price_tnd
                          ? ` • Fourchette : ${v.lowest_used_price_tnd} – ${v.highest_used_price_tnd} DT`
                          : ''}
                      </Text>
                    ) : null}
                    {sRes?.diagnostic_reasons?.length ? <Text style={styles.detailLine}>{sRes.diagnostic_reasons.join(' • ')}</Text> : null}
                    {(sRes?.offers ?? []).map((o, idx) => (
                      <Text key={idx} style={styles.detailSource} selectable>
                        {o.title} · {o.condition} · {o.raw_price_text ?? `${o.price_tnd} DT`} · {o.source_country}
                        {o.exchange_rate ? ` · ≈ ${o.price_tnd} DT · cours ${o.exchange_rate} (${o.conversion_date}) · ${o.exchange_rate_source}` : ''}
                        {'\n'}{o.price_evidence}{'\n'}{o.acceptance_reason}{'\n'}{o.url}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </Card>
            );
          })}

          {detectedEquipment.length > 0 ? (
            <View style={{ marginTop: 6, gap: 8 }}>
              <Button
                title={
                  saving
                    ? 'Enregistrement...'
                    : phase === 'detecting' || phase === 'searching'
                    ? `Analyse des prix en cours (${progressText || '...'})`
                    : 'Confirmer mon patrimoine'
                }
                icon={<CheckCircle2 size={17} color={Colors.white} />}
                loading={saving || phase === 'detecting' || phase === 'searching'}
                disabled={saving || phase === 'detecting' || phase === 'searching'}
                onPress={handleConfirmPatrimony}
              />
              {phase === 'searching' ? (
                <Button
                  title="Enregistrer sans attendre la fin de la recherche"
                  variant="outline"
                  onPress={handleConfirmPatrimony}
                />
              ) : null}
            </View>
          ) : null}
        </ResponsiveContainer>
      </ScrollView>

      {/* Discreet Edit Modal */}
      <Modal visible={Boolean(editItem)} transparent animationType="slide">
        <View style={styles.modalBg}>
          <Card padding="lg" style={styles.modalCard}>
            <Text style={styles.modalTitle}>Modifier / Renseigner le prix</Text>
            <TextInput
              placeholder="Nom de l'équipement"
              value={editName}
              onChangeText={setEditName}
              style={styles.input}
            />
            <TextInput
              placeholder="Quantité"
              keyboardType="numeric"
              value={editQty}
              onChangeText={setEditQty}
              style={styles.input}
            />
            <TextInput
              placeholder="Prix unitaire indicatif en DT (optionnel)"
              keyboardType="numeric"
              value={editPrice}
              onChangeText={setEditPrice}
              style={styles.input}
            />
            <View style={styles.modalBtns}>
              <Button
                title="Annuler"
                variant="outline"
                onPress={() => setEditItem(null)}
                style={{ flex: 1 }}
              />
              <Button title="Valider" onPress={handleSaveEdit} style={{ flex: 1 }} />
            </View>
          </Card>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.lg, paddingBottom: 40 },
  heroCard: { marginBottom: Spacing.md },
  heroTitle: { fontFamily: FontFamilies.semiBold, fontSize: 13, color: 'rgba(255,255,255,0.88)' },
  heroTotal: { fontFamily: FontFamilies.bold, fontSize: 26, color: Colors.white, marginTop: 4 },
  heroMeta: { fontFamily: FontFamilies.regular, fontSize: 12, color: Colors.softGold, marginTop: 4 },
  progressCard: { marginBottom: Spacing.md },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  progressTxt: { fontFamily: FontFamilies.medium, fontSize: 13, color: Colors.deepEmerald, flex: 1 },
  warnCard: { marginBottom: Spacing.md, backgroundColor: '#FEF3C7' },
  warnTxt: { fontFamily: FontFamilies.regular, fontSize: 12, color: '#92400E' },
  card: { marginBottom: Spacing.md },
  cardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  crop: { width: 68, height: 68, borderRadius: Radii.md },
  eqName: { fontFamily: FontFamilies.bold, fontSize: 15, color: Colors.charcoal },
  eqQty: { fontFamily: FontFamilies.regular, fontSize: 12, color: Colors.secondaryText, marginTop: 2 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' },
  eqPrice: { fontFamily: FontFamilies.bold, fontSize: 15, color: Colors.deepEmerald },
  linkTxt: { fontFamily: FontFamilies.semiBold, fontSize: 12, color: Colors.emeraldDark },
  editBtn: { padding: 6 },
  detailsToggle: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: Colors.borderLight },
  detailsToggleTxt: { fontFamily: FontFamilies.medium, fontSize: 12, color: Colors.secondaryText },
  detailsBox: { marginTop: 6, backgroundColor: Colors.borderLight, borderRadius: Radii.sm, padding: 8, gap: 4 },
  detailLine: { fontFamily: FontFamilies.regular, fontSize: 12, color: Colors.charcoal },
  detailSource: { fontFamily: FontFamilies.regular, fontSize: 11, color: Colors.secondaryText },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 16 },
  modalCard: { width: '100%', maxWidth: 420, alignSelf: 'center' },
  modalTitle: { fontFamily: FontFamilies.bold, fontSize: 16, color: Colors.charcoal },
  input: { borderWidth: 1, borderColor: Colors.border, borderRadius: Radii.sm, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13, marginTop: 10, color: Colors.charcoal },
  modalBtns: { flexDirection: 'row', gap: 10, marginTop: 14 },
});
