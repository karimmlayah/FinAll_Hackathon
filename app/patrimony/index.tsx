import React, { useEffect, useState } from 'react';
import {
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
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import {
  Camera,
  Crop,
  Edit3,
  ExternalLink,
  FileText,
  Package,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react-native';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { assetVisionApi, resolveMizenMediaUrl } from '@/services/assetVisionApi';
import { useMizenStore } from '@/stores/useMizenStore';
import { usePatrimonyStore } from '@/stores/usePatrimonyStore';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';
import { DetectedEquipment, PatrimonyAssetItem } from '@/types/patrimony';
import {
  localizeCondition,
  localizeConfidence,
  localizeEquipmentName,
  localizeEvidenceType,
  localizeValuationStatus,
} from '@/utils/patrimonyLabels';

function fmtOrUnknown(val?: string | null): string {
  if (val == null || val === '') return 'Non renseigné';
  const n = Number(val);
  if (Number.isNaN(n)) return 'Non renseigné';
  return `${n.toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 3 })} TND`;
}

export default function PatrimonyIndexScreen() {
  const language = useMizenStore((s) => s.language);
  const user = useMizenStore((s) => s.user);
  const {
    apiUrl,
    savedAssets,
    patrimonySummary,
    loadingSaved,
    loadSavedAssets,
    updateSavedAsset,
    refreshAssetMarketPrice,
    deleteSavedAsset,
  } = usePatrimonyStore();

  const isAr = language === 'ar';

  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState<PatrimonyAssetItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editBrand, setEditBrand] = useState('');
  const [editModel, setEditModel] = useState('');
  const [editQty, setEditQty] = useState('1');
  const [editCond, setEditCond] = useState('good');

  // 5-option Valuation Completion Modal
  const [valTarget, setValTarget] = useState<PatrimonyAssetItem | null>(null);
  const [valOption, setValOption] = useState<'A' | 'B' | 'D' | null>(null);
  const [purchasePrice, setPurchasePrice] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [invoiceRef, setInvoiceRef] = useState('');
  const [invoiceB64, setInvoiceB64] = useState<string | undefined>(undefined);
  const [declaredPrice, setDeclaredPrice] = useState('');
  const [importUrl, setImportUrl] = useState('');
  const [importPrice, setImportPrice] = useState('');
  const [importNote, setImportNote] = useState('');
  const [savingModal, setSavingModal] = useState(false);

  // Listings Modal
  const [offersTarget, setOffersTarget] = useState<PatrimonyAssetItem | null>(null);

  useEffect(() => {
    loadSavedAssets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.phone]);

  const openEdit = (item: PatrimonyAssetItem) => {
    setEditTarget(item);
    setEditName(item.name);
    setEditBrand(item.brand || '');
    setEditModel(item.model || '');
    setEditQty(String(item.quantity || 1));
    setEditCond(item.visible_condition || 'good');
  };

  const handleSaveEdit = async () => {
    if (!editTarget) return;
    setSavingModal(true);
    try {
      await updateSavedAsset(editTarget.asset_id, {
        name: editName.trim() || editTarget.name,
        brand: editBrand.trim() || null,
        model: editModel.trim() || null,
        quantity: Math.max(1, parseInt(editQty, 10) || 1),
        visible_condition: editCond,
      });
      setEditTarget(null);
    } finally {
      setSavingModal(false);
    }
  };

  const openValuationModal = (
    item: PatrimonyAssetItem,
    initialOpt: 'A' | 'B' | 'D' | null = null
  ) => {
    setValTarget(item);
    setValOption(initialOpt);
    setPurchasePrice(item.purchase_cost_tnd || '');
    setPurchaseDate(item.purchase_date || '');
    setInvoiceRef(item.documented_purchase_invoice_ref || '');
    setInvoiceB64(undefined);
    setDeclaredPrice(item.user_declared_value_tnd || '');
    setImportUrl('');
    setImportPrice('');
    setImportNote('');
  };

  const pickInvoicePhoto = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      base64: true,
      quality: 0.75,
    });
    if (!res.canceled && res.assets?.[0]?.base64) {
      setInvoiceB64(res.assets[0].base64);
    }
  };

  const handleSaveOptionA = async () => {
    if (!valTarget) return;
    const p = Number(purchasePrice.replace(',', '.'));
    if (Number.isNaN(p) || p <= 0) return;
    setSavingModal(true);
    try {
      await updateSavedAsset(valTarget.asset_id, {
        purchase_cost_tnd: p.toFixed(3),
        purchase_date: purchaseDate.trim() || null,
        documented_purchase_invoice_ref: invoiceRef.trim() || 'Justificatif artisan',
        invoice_image_base64: invoiceB64 ?? null,
        evidence_level: 'documented_purchase_value',
      });
      setValTarget(null);
    } finally {
      setSavingModal(false);
    }
  };

  const handleSaveOptionB = async () => {
    if (!valTarget) return;
    const p = Number(declaredPrice.replace(',', '.'));
    if (Number.isNaN(p) || p <= 0) return;
    setSavingModal(true);
    try {
      await updateSavedAsset(valTarget.asset_id, {
        user_declared_value_tnd: p.toFixed(3),
        selected_current_evidence: 'declared',
        valuation_status:
          valTarget.valuation_status === 'valued'
            ? valTarget.valuation_status
            : 'manual_only',
        evidence_level: 'user_declared_value',
        evidence_source_label:
          'Valeur indicative déclarée par l’artisan (non vérifiée)',
      });
      setValTarget(null);
    } finally {
      setSavingModal(false);
    }
  };

  const handleOptionC = async (item: PatrimonyAssetItem) => {
    setRefreshingId(item.asset_id);
    setValTarget(null);
    try {
      await refreshAssetMarketPrice(item);
    } finally {
      setRefreshingId(null);
    }
  };

  const handleSaveOptionD = async () => {
    if (!valTarget) return;
    const priceNum = importPrice ? Number(importPrice.replace(',', '.')) : undefined;
    if (!importUrl.trim() && !priceNum) return;
    setSavingModal(true);
    try {
      const eq: DetectedEquipment = {
        id: valTarget.asset_id,
        name: valTarget.name,
        category: valTarget.category,
        brand: valTarget.brand ?? null,
        model: valTarget.model ?? null,
        quantity: valTarget.quantity,
        visible_condition: (valTarget.visible_condition as any) || 'used',
        identification_confidence: 'medium',
        visible_evidence: valTarget.name,
        image_reference: valTarget.image_reference || 'manual',
      };
      const imp = await assetVisionApi.importListing(apiUrl, {
        equipment: eq,
        url: importUrl.trim() || undefined,
        advertised_price_tnd: priceNum,
        condition: 'used',
        note: importNote.trim() || undefined,
      });
      const existingOffers = valTarget.market_offers ?? [];
      const nextOffers = [imp.offer, ...existingOffers];
      const bRes = await assetVisionApi.estimateBatch(apiUrl, [
        { equipment: eq, offers: nextOffers },
      ]);
      const val = bRes.valuations[0];
      await updateSavedAsset(valTarget.asset_id, {
        market_offers: nextOffers,
        valuation_status: val?.status ?? 'limited_reference',
        valuation_confidence: val?.confidence ?? 'medium',
        market_estimated_unit_tnd:
          val?.estimated_unit_value_tnd != null
            ? String(val.estimated_unit_value_tnd)
            : priceNum
            ? priceNum.toFixed(3)
            : null,
        market_estimated_value_tnd:
          val?.estimated_total_value_tnd != null
            ? String(val.estimated_total_value_tnd)
            : priceNum
            ? (priceNum * valTarget.quantity).toFixed(3)
            : null,
        selected_current_evidence: 'market',
      });
      setValTarget(null);
    } finally {
      setSavingModal(false);
    }
  };

  const handleOptionE = async () => {
    if (!valTarget) return;
    setSavingModal(true);
    try {
      await updateSavedAsset(valTarget.asset_id, {
        user_declared_value_tnd: null,
        selected_current_evidence: 'auto',
      });
      setValTarget(null);
    } finally {
      setSavingModal(false);
    }
  };

  const s = patrimonySummary;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader
        title={isAr ? 'ممتلكاتي المهنية' : 'Mon patrimoine professionnel'}
        subtitle={
          isAr
            ? `${savedAssets.length} معدة مسجلة`
            : `${s?.total_items ?? savedAssets.length} équipement(s) • Couverture ${s?.valuation_coverage_pct ?? 0}%`
        }
        showBack
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        <ResponsiveContainer>
          {/* Patrimony Financial Overview */}
          <Card variant="emerald" padding="md" style={styles.heroCard}>
            <Text style={styles.heroLbl}>
              {isAr
                ? 'القيمة التقديرية الإجمالية للمعدات'
                : 'Valeur indicative totale du matériel professionnel'}
            </Text>
            <Text style={styles.heroBig}>
              {fmtOrUnknown(s?.total_market_estimates_tnd)}
            </Text>
            <Text style={styles.heroSub}>
              {s?.market_valued_count ?? 0} valorisé(s) • {Math.max(0, (s?.total_items ?? 0) - (s?.market_valued_count ?? 0))} exclu(s) du total
            </Text>
            {s?.latest_valuation_at ? (
              <Text style={styles.heroDate}>
                Dernière mise à jour :{' '}
                {new Date(s.latest_valuation_at).toLocaleDateString('fr-FR')}
              </Text>
            ) : null}

            <View style={styles.summaryGrid}>
              <View style={styles.sumCell}><Text style={styles.sumLbl}>Remplacement neuf</Text><Text style={styles.sumVal}>{fmtOrUnknown(s?.total_replacement_reference_tnd)}</Text></View>
              <View style={styles.sumCell}><Text style={styles.sumLbl}>Références internationales</Text><Text style={styles.sumVal}>{fmtOrUnknown(s?.total_international_reference_tnd)}</Text></View>
              <View style={styles.sumCell}>
                <Text style={styles.sumLbl}>Coûts d’achat documentés</Text>
                <Text style={styles.sumVal}>
                  {fmtOrUnknown(s?.total_documented_purchase_tnd)}
                </Text>
              </View>
              <View style={styles.sumCell}>
                <Text style={styles.sumLbl}>Estimations marché</Text>
                <Text style={styles.sumVal}>
                  {fmtOrUnknown(s?.total_market_estimates_tnd)}
                </Text>
              </View>
              <View style={styles.sumCell}>
                <Text style={styles.sumLbl}>Valeurs déclarées (indic.)</Text>
                <Text style={styles.sumVal}>
                  {fmtOrUnknown(s?.total_user_declared_tnd)}
                </Text>
              </View>
              <View style={styles.sumCell}>
                <Text style={styles.sumLbl}>Valeur nette comptable</Text>
                <Text style={styles.sumVal}>
                  {fmtOrUnknown(s?.total_accounting_book_tnd)}
                </Text>
              </View>
            </View>

            <Button
              title={
                isAr
                  ? 'تصوير / إضافة معدات'
                  : 'Scanner / Ajouter des équipements'
              }
              icon={<Camera size={16} color={Colors.white} />}
              onPress={() => router.push('/patrimony/capture')}
              style={{ marginTop: 12 }}
            />
            {savedAssets.length > 0 ? (
              <Button
                title={
                  refreshingId === '__all__'
                    ? 'Actualisation des prix en cours...'
                    : 'Actualiser tous les prix du marché'
                }
                variant="outline"
                loading={refreshingId === '__all__'}
                onPress={async () => {
                  setRefreshingId('__all__');
                  try {
                    for (const a of savedAssets) {
                      await refreshAssetMarketPrice(a);
                    }
                  } finally {
                    setRefreshingId(null);
                  }
                }}
                style={{ marginTop: 8, backgroundColor: Colors.white }}
              />
            ) : null}
          </Card>

          {loadingSaved ? (
            <Text style={styles.mutedTxt}>Chargement du patrimoine...</Text>
          ) : null}

          {!loadingSaved && savedAssets.length === 0 ? (
            <Card padding="lg" style={styles.emptyCard}>
              <Package size={32} color={Colors.mutedText} />
              <Text style={styles.emptyTitle}>Aucun équipement enregistré</Text>
              <Text style={styles.emptySub}>
                Photographiez votre atelier pour détecter vos équipements, les recadrer et documenter leur valeur.
              </Text>
              <Button
                title="Démarrer l’inventaire photo"
                icon={<Plus size={16} color={Colors.white} />}
                onPress={() => router.push('/patrimony/capture')}
                style={{ marginTop: 10 }}
              />
            </Card>
          ) : null}

          {savedAssets.map((item) => {
            const thumb = resolveMizenMediaUrl(
              apiUrl,
              item.cropped_thumbnail_url || item.cropped_image_url
            );
            const displayName = localizeEquipmentName(
              item.name,
              language,
              item.name_tn
            );
            const isRefreshing = refreshingId === item.asset_id;

            return (
              <Card key={item.asset_id} padding="md" style={styles.assetCard}>
                <View style={styles.row}>
                  {thumb ? (
                    <Image source={{ uri: thumb }} style={styles.thumb} />
                  ) : (
                    <View style={styles.thumbPlaceholder}>
                      <Package size={20} color={Colors.mutedText} />
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <View style={styles.badges}>
                      <Badge
                        label={localizeValuationStatus(item.valuation_status, language)}
                        tone={item.valuation_status === 'valued' ? 'emerald' : 'gold'}
                      />
                      <Badge
                        label={localizeEvidenceType(
                          item.effective_evidence_type || item.evidence_level,
                          language
                        )}
                        tone={item.effective_is_verified ? 'emerald' : 'neutral'}
                      />
                    </View>
                    <Text style={styles.assetTitle}>{displayName}</Text>
                    <Text style={styles.assetMeta}>
                      {item.brand || 'Marque non précisée'} {item.model || ''} • Qté {item.quantity} •{' '}
                      {localizeCondition(item.visible_condition, language)}
                    </Text>
                    <Text style={styles.assetMeta}>
                      Confiance : {localizeConfidence(item.valuation_confidence, language)}
                      {item.valued_at
                        ? ` • ${new Date(item.valued_at).toLocaleDateString('fr-FR')}`
                        : ''}
                    </Text>
                  </View>
                </View>

                {/* Unit & Total Effective Value */}
                <View style={styles.finGrid}>
                  <View style={styles.finCell}>
                    <Text style={styles.finLbl}>Valeur unitaire indicative</Text>
                    <Text style={styles.finVal}>
                      {fmtOrUnknown(item.effective_unit_value_tnd)}
                    </Text>
                  </View>
                  <View style={styles.finCell}>
                    <Text style={styles.finLbl}>Valeur totale (×{item.quantity})</Text>
                    <Text style={styles.finVal}>
                      {fmtOrUnknown(item.effective_total_value_tnd)}
                    </Text>
                  </View>
                  <View style={styles.finCell}>
                    <Text style={styles.finLbl}>Prix d’achat documenté</Text>
                    <Text style={styles.finVal}>
                      {fmtOrUnknown(item.purchase_cost_tnd)}
                    </Text>
                  </View>
                  <View style={styles.finCell}>
                    <Text style={styles.finLbl}>
                      {item.market_estimated_value_tnd
                        ? 'Estimation marché'
                        : item.new_reference_price_tnd
                        ? 'Prix neuf de référence'
                        : 'Valeur déclarée'}
                    </Text>
                    <Text style={styles.finVal}>
                      {item.market_estimated_value_tnd
                        ? fmtOrUnknown(item.market_estimated_value_tnd)
                        : item.new_reference_price_tnd
                        ? fmtOrUnknown(item.new_reference_price_tnd)
                        : fmtOrUnknown(item.user_declared_value_tnd)}
                    </Text>
                  </View>
                </View>

                {/* Action buttons */}
                <View style={styles.actionsWrap}>
                  <Pressable onPress={() => openEdit(item)} style={styles.chipBtn}>
                    <Edit3 size={13} color={Colors.deepEmerald} />
                    <Text style={styles.chipTxt}>Modifier</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => openValuationModal(item, null)}
                    style={[styles.chipBtn, styles.chipPrimary]}
                  >
                    <Text style={[styles.chipTxt, { color: Colors.white }]}>
                      Renseigner la valeur
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleOptionC(item)}
                    style={styles.chipBtn}
                  >
                    <RefreshCw size={13} color={Colors.deepEmerald} />
                    <Text style={styles.chipTxt}>
                      {isRefreshing ? 'Recherche...' : 'Actualiser le prix'}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setOffersTarget(item)}
                    style={styles.chipBtn}
                  >
                    <ExternalLink size={13} color={Colors.deepEmerald} />
                    <Text style={styles.chipTxt}>
                      Voir les annonces ({item.market_offers?.length ?? 0})
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => openValuationModal(item, 'A')}
                    style={styles.chipBtn}
                  >
                    <FileText size={13} color={Colors.deepEmerald} />
                    <Text style={styles.chipTxt}>Ajouter une facture</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => openValuationModal(item, 'D')}
                    style={styles.chipBtn}
                  >
                    <Search size={13} color={Colors.deepEmerald} />
                    <Text style={styles.chipTxt}>Importer Marketplace</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => router.push('/patrimony/capture')}
                    style={styles.chipBtn}
                  >
                    <Crop size={13} color={Colors.deepEmerald} />
                    <Text style={styles.chipTxt}>Recadrer</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => deleteSavedAsset(item.asset_id)}
                    style={[styles.chipBtn, { borderColor: Colors.error }]}
                  >
                    <Trash2 size={13} color={Colors.error} />
                    <Text style={[styles.chipTxt, { color: Colors.error }]}>
                      Supprimer
                    </Text>
                  </Pressable>
                </View>
              </Card>
            );
          })}
        </ResponsiveContainer>
      </ScrollView>

      {/* Edit Equipment Modal */}
      <Modal visible={Boolean(editTarget)} transparent animationType="slide">
        <View style={styles.modalBg}>
          <Card padding="lg" style={styles.modalCard}>
            <Text style={styles.modalTitle}>Modifier l’équipement</Text>
            <TextInput
              placeholder="Nom"
              value={editName}
              onChangeText={setEditName}
              style={styles.input}
            />
            <TextInput
              placeholder="Marque"
              value={editBrand}
              onChangeText={setEditBrand}
              style={styles.input}
            />
            <TextInput
              placeholder="Modèle"
              value={editModel}
              onChangeText={setEditModel}
              style={styles.input}
            />
            <TextInput
              placeholder="Quantité"
              keyboardType="numeric"
              value={editQty}
              onChangeText={setEditQty}
              style={styles.input}
            />
            <View style={styles.modalBtns}>
              <Button
                title="Annuler"
                variant="outline"
                onPress={() => setEditTarget(null)}
                style={{ flex: 1 }}
              />
              <Button
                title="Enregistrer"
                loading={savingModal}
                onPress={handleSaveEdit}
                style={{ flex: 1 }}
              />
            </View>
          </Card>
        </View>
      </Modal>

      {/* 5-Option Valuation Completion Modal */}
      <Modal visible={Boolean(valTarget)} transparent animationType="slide">
        <View style={styles.modalBg}>
          <ScrollView contentContainerStyle={styles.modalScroll}>
            <Card padding="lg" style={styles.modalCard}>
              <Text style={styles.modalTitle}>
                Documenter la valeur : {valTarget ? localizeEquipmentName(valTarget.name, language, valTarget.name_tn) : ''}
              </Text>

              {valOption === null ? (
                <View style={{ gap: 8, marginTop: 10 }}>
                  <Button
                    title="A. Je connais son prix d’achat"
                    variant="outline"
                    onPress={() => setValOption('A')}
                  />
                  <Button
                    title="B. Je connais sa valeur actuelle (indicative)"
                    variant="outline"
                    onPress={() => setValOption('B')}
                  />
                  <Button
                    title="C. Rechercher son prix sur le marché TN"
                    variant="outline"
                    onPress={() => valTarget && handleOptionC(valTarget)}
                  />
                  <Button
                    title="D. Importer une annonce (URL / prix)"
                    variant="outline"
                    onPress={() => setValOption('D')}
                  />
                  <Button
                    title="E. Je ne connais pas sa valeur"
                    variant="outline"
                    onPress={handleOptionE}
                  />
                  <Button
                    title="Fermer"
                    onPress={() => setValTarget(null)}
                    style={{ marginTop: 6 }}
                  />
                </View>
              ) : null}

              {valOption === 'A' ? (
                <View style={{ marginTop: 8 }}>
                  <Text style={styles.subLbl}>Prix d’achat historique (TND)</Text>
                  <TextInput
                    placeholder="Ex: 1200"
                    keyboardType="numeric"
                    value={purchasePrice}
                    onChangeText={setPurchasePrice}
                    style={styles.input}
                  />
                  <TextInput
                    placeholder="Date d’achat (ex: 2023-05-10)"
                    value={purchaseDate}
                    onChangeText={setPurchaseDate}
                    style={styles.input}
                  />
                  <TextInput
                    placeholder="Référence facture / reçu"
                    value={invoiceRef}
                    onChangeText={setInvoiceRef}
                    style={styles.input}
                  />
                  <Button
                    title={invoiceB64 ? 'Facture jointe ✓' : 'Joindre photo facture (optionnel)'}
                    variant="outline"
                    onPress={pickInvoicePhoto}
                    style={{ marginTop: 8 }}
                  />
                  <View style={styles.modalBtns}>
                    <Button
                      title="Retour"
                      variant="outline"
                      onPress={() => setValOption(null)}
                      style={{ flex: 1 }}
                    />
                    <Button
                      title="Enregistrer"
                      loading={savingModal}
                      onPress={handleSaveOptionA}
                      style={{ flex: 1 }}
                    />
                  </View>
                </View>
              ) : null}

              {valOption === 'B' ? (
                <View style={{ marginTop: 8 }}>
                  <Text style={styles.subLbl}>
                    Valeur actuelle indicative (TND) — marquée non vérifiée :
                  </Text>
                  <TextInput
                    placeholder="Ex: 850"
                    keyboardType="numeric"
                    value={declaredPrice}
                    onChangeText={setDeclaredPrice}
                    style={styles.input}
                  />
                  <View style={styles.modalBtns}>
                    <Button
                      title="Retour"
                      variant="outline"
                      onPress={() => setValOption(null)}
                      style={{ flex: 1 }}
                    />
                    <Button
                      title="Enregistrer"
                      loading={savingModal}
                      onPress={handleSaveOptionB}
                      style={{ flex: 1 }}
                    />
                  </View>
                </View>
              ) : null}

              {valOption === 'D' ? (
                <View style={{ marginTop: 8 }}>
                  <Text style={styles.subLbl}>Importer une annonce comparable</Text>
                  <TextInput
                    placeholder="URL de l’annonce (Tayara, Cava, Facebook...)"
                    value={importUrl}
                    onChangeText={setImportUrl}
                    style={styles.input}
                    autoCapitalize="none"
                  />
                  <TextInput
                    placeholder="Prix affiché en TND"
                    keyboardType="numeric"
                    value={importPrice}
                    onChangeText={setImportPrice}
                    style={styles.input}
                  />
                  <TextInput
                    placeholder="Note / source"
                    value={importNote}
                    onChangeText={setImportNote}
                    style={styles.input}
                  />
                  <View style={styles.modalBtns}>
                    <Button
                      title="Retour"
                      variant="outline"
                      onPress={() => setValOption(null)}
                      style={{ flex: 1 }}
                    />
                    <Button
                      title="Importer"
                      loading={savingModal}
                      onPress={handleSaveOptionD}
                      style={{ flex: 1 }}
                    />
                  </View>
                </View>
              ) : null}
            </Card>
          </ScrollView>
        </View>
      </Modal>

      {/* View Offers Modal */}
      <Modal visible={Boolean(offersTarget)} transparent animationType="slide">
        <View style={styles.modalBg}>
          <ScrollView contentContainerStyle={styles.modalScroll}>
            <Card padding="lg" style={styles.modalCard}>
              <Text style={styles.modalTitle}>
                Annonces marché ({offersTarget?.market_offers?.length ?? 0})
              </Text>
              {(offersTarget?.market_offers ?? []).length === 0 ? (
                <Text style={styles.assetMeta}>
                  Aucune annonce enregistrée pour cet équipement.
                </Text>
              ) : (
                (offersTarget?.market_offers ?? []).map((o, idx) => (
                  <View key={idx} style={styles.offerRow}>
                    <Text style={styles.assetTitle}>
                      {o.price_tnd ?? o.raw_price_text} TND ({localizeCondition(o.condition, language)})
                    </Text>
                    <Text style={styles.assetMeta}>{o.title}</Text>
                    <Text style={styles.assetMeta}>{o.url}</Text>
                  </View>
                ))
              )}
              <Button
                title="Fermer"
                onPress={() => setOffersTarget(null)}
                style={{ marginTop: 12 }}
              />
            </Card>
          </ScrollView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.lg, paddingBottom: 40 },
  heroCard: { marginBottom: Spacing.md },
  heroLbl: { fontFamily: FontFamilies.medium, fontSize: 12, color: 'rgba(255,255,255,0.85)' },
  heroBig: { fontFamily: FontFamilies.bold, fontSize: 24, color: Colors.white, marginTop: 4 },
  heroSub: { fontFamily: FontFamilies.regular, fontSize: 12, color: 'rgba(255,255,255,0.88)', marginTop: 4 },
  heroDate: { fontFamily: FontFamilies.regular, fontSize: 11, color: Colors.softGold, marginTop: 2 },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  sumCell: {
    width: '48%',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: Radii.sm,
    padding: 8,
  },
  sumLbl: { fontFamily: FontFamilies.regular, fontSize: 11, color: 'rgba(255,255,255,0.8)' },
  sumVal: { fontFamily: FontFamilies.semiBold, fontSize: 12, color: Colors.white, marginTop: 2 },
  mutedTxt: { fontFamily: FontFamilies.regular, fontSize: 13, color: Colors.secondaryText, textAlign: 'center', marginVertical: 16 },
  emptyCard: { alignItems: 'center', gap: 8 },
  emptyTitle: { fontFamily: FontFamilies.semiBold, fontSize: 15, color: Colors.charcoal },
  emptySub: { fontFamily: FontFamilies.regular, fontSize: 13, color: Colors.secondaryText, textAlign: 'center' },
  assetCard: { marginBottom: Spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  thumb: { width: 62, height: 62, borderRadius: Radii.md },
  thumbPlaceholder: { width: 62, height: 62, borderRadius: Radii.md, backgroundColor: Colors.borderLight, alignItems: 'center', justifyContent: 'center' },
  badges: { flexDirection: 'row', gap: 6, marginBottom: 4, flexWrap: 'wrap' },
  assetTitle: { fontFamily: FontFamilies.semiBold, fontSize: 14, color: Colors.charcoal },
  assetMeta: { fontFamily: FontFamilies.regular, fontSize: 12, color: Colors.secondaryText, marginTop: 2 },
  finGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: Colors.border },
  finCell: { width: '48%', backgroundColor: Colors.borderLight, borderRadius: Radii.sm, padding: 8 },
  finLbl: { fontFamily: FontFamilies.regular, fontSize: 11, color: Colors.secondaryText },
  finVal: { fontFamily: FontFamilies.semiBold, fontSize: 12, color: Colors.charcoal, marginTop: 2 },
  actionsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  chipBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: Colors.border, borderRadius: Radii.full, paddingHorizontal: 10, paddingVertical: 6 },
  chipPrimary: { backgroundColor: Colors.deepEmerald, borderColor: Colors.deepEmerald },
  chipTxt: { fontFamily: FontFamilies.medium, fontSize: 11, color: Colors.deepEmerald },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 16 },
  modalScroll: { flexGrow: 1, justifyContent: 'center' },
  modalCard: { width: '100%', maxWidth: 460, alignSelf: 'center' },
  modalTitle: { fontFamily: FontFamilies.bold, fontSize: 16, color: Colors.charcoal },
  subLbl: { fontFamily: FontFamilies.medium, fontSize: 12, color: Colors.secondaryText, marginBottom: 4 },
  input: { borderWidth: 1, borderColor: Colors.border, borderRadius: Radii.sm, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13, marginTop: 8, color: Colors.charcoal },
  modalBtns: { flexDirection: 'row', gap: 10, marginTop: 14 },
  offerRow: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.border },
});
