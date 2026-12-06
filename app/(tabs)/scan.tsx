import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileText,
  ImagePlus,
  Mic,
  Plus,
  RotateCcw,
  Sparkles,
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DemoBanner } from '@/components/ui/DemoBanner';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { SAMPLE_SCAN_EXTRACTION } from '@/data/mockSeed';
import { mizenMockService } from '@/services/mock/mizenService';
import { useMizenStore } from '@/stores/useMizenStore';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';
import { PaymentMethod, TransactionCategory, TransactionType } from '@/types/models';
import { formatTND } from '@/utils/format';
import { triggerHaptic } from '@/utils/haptics';

export default function ScanScreen() {
  const { t } = useTranslation();
  const documents = useMizenStore((s) => s.documents);
  const confirmScannedDocument = useMizenStore(
    (s) => s.confirmScannedDocument
  );

  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [extractedReady, setExtractedReady] = useState(false);
  const [isDuplicateWarning, setIsDuplicateWarning] = useState(false);
  const [savedDone, setSavedDone] = useState(false);

  // Editable fields
  const [docType, setDocType] = useState<'receipt' | 'invoice'>('receipt');
  const [supplierName, setSupplierName] = useState(
    SAMPLE_SCAN_EXTRACTION.supplierName
  );
  const [invoiceNumber, setInvoiceNumber] = useState(
    SAMPLE_SCAN_EXTRACTION.invoiceNumber
  );
  const [date, setDate] = useState(SAMPLE_SCAN_EXTRACTION.date);
  const [totalAmount, setTotalAmount] = useState(
    String(SAMPLE_SCAN_EXTRACTION.totalAmount)
  );
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [category, setCategory] = useState<TransactionCategory>('raw_materials');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [confidence, setConfidence] = useState(
    SAMPLE_SCAN_EXTRACTION.confidence
  );

  const runSimulatedExtraction = async (uri?: string) => {
    setSavedDone(false);
    setPreviewUri(uri ?? 'demo-receipt');
    setProcessing(true);
    const res = await mizenMockService.scanDocument(uri, documents);
    setDocType(res.extracted.documentType);
    setSupplierName(res.extracted.supplierName);
    setInvoiceNumber(res.extracted.invoiceNumber);
    setDate(res.extracted.date);
    setTotalAmount(String(res.extracted.totalAmount));
    setTxType(res.extracted.transactionType);
    setCategory(res.extracted.category);
    setPaymentMethod(res.extracted.paymentMethod);
    setConfidence(res.extracted.confidence);
    setIsDuplicateWarning(res.isDuplicate);
    setProcessing(false);
    setExtractedReady(true);
  };

  const handlePickCamera = async () => {
    if (Platform.OS === 'web') {
      await runSimulatedExtraction();
      return;
    }
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      await runSimulatedExtraction();
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.7,
    });
    if (!result.canceled && result.assets[0]) {
      await runSimulatedExtraction(result.assets[0].uri);
    }
  };

  const handlePickGallery = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
    });
    if (!result.canceled && result.assets[0]) {
      await runSimulatedExtraction(result.assets[0].uri);
    }
  };

  const handleReset = () => {
    setPreviewUri(null);
    setExtractedReady(false);
    setIsDuplicateWarning(false);
    setSavedDone(false);
  };

  const handleConfirm = () => {
    const parsedAmount = Number(totalAmount.replace(',', '.')) || 0;
    if (parsedAmount <= 0 || !supplierName.trim()) return;

    const result = confirmScannedDocument(
      {
        documentType: docType,
        supplierName: supplierName.trim(),
        invoiceNumber: invoiceNumber.trim() || `REC-${Date.now()}`,
        date,
        totalAmount: parsedAmount,
        currency: 'TND',
        transactionType: txType,
        category,
        paymentMethod,
        confidence,
        items: SAMPLE_SCAN_EXTRACTION.items,
        imageUri: previewUri ?? undefined,
      },
      false
    );

    if (!result.ok && result.duplicate) {
      setIsDuplicateWarning(true);
      triggerHaptic('warning');
      return;
    }

    triggerHaptic('success');
    setSavedDone(true);
    setExtractedReady(false);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        <ResponsiveContainer maxWidth={600}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Text style={styles.title}>{t('scan.title')}</Text>
              <Text style={styles.subtitle}>{t('scan.subtitle')}</Text>
            </View>
            <Badge label="OCR DÉMO" tone="gold" />
          </View>

          {/* Quick links to Voice & Manual */}
          <View style={styles.quickRow}>
            <Pressable
              onPress={() => router.push('/scan/voice')}
              style={styles.quickPill}
            >
              <Mic size={16} color={Colors.deepEmerald} />
              <Text style={styles.quickPillText}>Mizen Voice</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push('/scan/manual')}
              style={styles.quickPill}
            >
              <Plus size={16} color={Colors.deepEmerald} />
              <Text style={styles.quickPillText}>Saisie manuelle</Text>
            </Pressable>
          </View>

          {savedDone ? (
            <Card padding="lg" style={styles.centerCard}>
              <View style={styles.successCircle}>
                <CheckCircle2 size={42} color={Colors.emerald} />
              </View>
              <Text style={styles.successTitle}>{t('scan.savedSuccess')}</Text>
              <Text style={styles.successDesc}>
                {supplierName} • {formatTND(Number(totalAmount) || 0)}
              </Text>
              <DemoBanner text={t('scan.notDeductFromWallet')} />
              <Button
                title="Scanner un autre document"
                onPress={handleReset}
                style={styles.fullBtn}
              />
            </Card>
          ) : processing ? (
            <Card padding="lg" style={styles.centerCard}>
              <ActivityIndicator size="large" color={Colors.deepEmerald} />
              <Text style={styles.procTitle}>{t('scan.processing')}</Text>
              <Text style={styles.procSub}>
                Extraction des lignes, fournisseur et montant (simulation locale)
              </Text>
            </Card>
          ) : !extractedReady ? (
            <Card padding="lg">
              <View style={styles.dropzone}>
                <FileText size={40} color={Colors.deepEmerald} />
                <Text style={styles.dropTitle}>
                  Capturez un reçu ou importez une facture
                </Text>
                <Text style={styles.dropSub}>
                  Exemple inclus : Fournitures Artisanales (Argile 150 TND + Peinture 50 TND = 200 TND)
                </Text>
              </View>

              <View style={styles.btnStack}>
                <Button
                  title={t('scan.takePhoto')}
                  icon={<Camera size={18} color={Colors.white} />}
                  onPress={handlePickCamera}
                />
                <Button
                  title={t('scan.uploadGallery')}
                  variant="outline"
                  icon={<ImagePlus size={18} color={Colors.deepEmerald} />}
                  onPress={handlePickGallery}
                />
                <Button
                  title={t('scan.loadSample')}
                  variant="secondary"
                  icon={<Sparkles size={18} color={Colors.deepEmerald} />}
                  onPress={() => runSimulatedExtraction()}
                />
              </View>
            </Card>
          ) : (
            <Card padding="lg">
              {/* Preview */}
              <View style={styles.previewHeader}>
                <Badge
                  label={t('scan.confidence', { value: confidence })}
                  tone="emerald"
                />
                <Pressable onPress={handleReset} style={styles.retakeBtn}>
                  <RotateCcw size={14} color={Colors.deepEmerald} />
                  <Text style={styles.retakeText}>{t('scan.retake')}</Text>
                </Pressable>
              </View>

              {previewUri && previewUri !== 'demo-receipt' ? (
                <Image
                  source={{ uri: previewUri }}
                  style={styles.previewImage}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.sampleReceiptCard}>
                  <Text style={styles.sampleHead}>
                    REÇU DÉMO — FOURNITURES ARTISANALES
                  </Text>
                  <View style={styles.sampleLine}>
                    <Text style={styles.sampleItem}>Argile</Text>
                    <Text style={styles.samplePrice}>150.000 TND</Text>
                  </View>
                  <View style={styles.sampleLine}>
                    <Text style={styles.sampleItem}>Peinture</Text>
                    <Text style={styles.samplePrice}>50.000 TND</Text>
                  </View>
                  <View style={[styles.sampleLine, styles.sampleTotalRow]}>
                    <Text style={styles.sampleTotalLabel}>TOTAL</Text>
                    <Text style={styles.sampleTotalVal}>200.000 TND</Text>
                  </View>
                </View>
              )}

              {isDuplicateWarning ? (
                <View style={styles.dupBanner}>
                  <AlertTriangle size={18} color="#92400E" />
                  <Text style={styles.dupText}>
                    {t('scan.duplicateWarning', { invoice: invoiceNumber })}
                  </Text>
                </View>
              ) : null}

              <Text style={styles.sectionTitle}>
                {t('scan.extractionTitle')}
              </Text>

              <FieldLabel label="Fournisseur" />
              <TextInput
                value={supplierName}
                onChangeText={setSupplierName}
                style={styles.input}
              />

              <View style={styles.row2}>
                <View style={styles.col}>
                  <FieldLabel label="N° Facture / Reçu" />
                  <TextInput
                    value={invoiceNumber}
                    onChangeText={setInvoiceNumber}
                    style={styles.input}
                  />
                </View>
                <View style={styles.col}>
                  <FieldLabel label="Date" />
                  <TextInput
                    value={date}
                    onChangeText={setDate}
                    style={styles.input}
                  />
                </View>
              </View>

              <View style={styles.row2}>
                <View style={styles.col}>
                  <FieldLabel label="Montant total (TND)" />
                  <TextInput
                    value={totalAmount}
                    onChangeText={setTotalAmount}
                    keyboardType="decimal-pad"
                    style={styles.input}
                  />
                </View>
                <View style={styles.col}>
                  <FieldLabel label="Type" />
                  <View style={styles.toggleRow}>
                    <Pressable
                      onPress={() => setTxType('expense')}
                      style={[
                        styles.toggleBtn,
                        txType === 'expense' && styles.toggleActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.toggleText,
                          txType === 'expense' && styles.toggleTextActive,
                        ]}
                      >
                        Achat
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setTxType('income')}
                      style={[
                        styles.toggleBtn,
                        txType === 'income' && styles.toggleActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.toggleText,
                          txType === 'income' && styles.toggleTextActive,
                        ]}
                      >
                        Vente
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </View>

              <FieldLabel label="Catégorie" />
              <View style={styles.chips}>
                {(
                  [
                    ['raw_materials', 'Matières premières'],
                    ['packaging', 'Emballages'],
                    ['utilities', 'Énergie'],
                    ['sales', 'Ventes'],
                  ] as const
                ).map(([id, label]) => (
                  <Pressable
                    key={id}
                    onPress={() => setCategory(id)}
                    style={[styles.chip, category === id && styles.chipActive]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        category === id && styles.chipTextActive,
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <FieldLabel label="Moyen de paiement" />
              <View style={styles.chips}>
                {(
                  [
                    ['cash', 'Espèces'],
                    ['wallet', 'Business Wallet'],
                    ['bank_transfer', 'Virement'],
                  ] as const
                ).map(([id, label]) => (
                  <Pressable
                    key={id}
                    onPress={() => setPaymentMethod(id)}
                    style={[
                      styles.chip,
                      paymentMethod === id && styles.chipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        paymentMethod === id && styles.chipTextActive,
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <DemoBanner text={t('scan.notDeductFromWallet')} />

              <Button
                title={t('scan.confirmAndSave')}
                onPress={handleConfirm}
                disabled={isDuplicateWarning}
                style={styles.confirmBtn}
              />
            </Card>
          )}
        </ResponsiveContainer>
      </ScrollView>
    </SafeAreaView>
  );
}

function FieldLabel({ label }: { label: string }) {
  return <Text style={styles.fieldLabel}>{label}</Text>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.base, paddingBottom: Spacing.xxl },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: Spacing.md,
  },
  headerLeft: { flex: 1, paddingRight: Spacing.sm },
  title: { fontFamily: FontFamilies.bold, fontSize: 22, color: Colors.charcoal },
  subtitle: {
    fontFamily: FontFamilies.regular,
    fontSize: 13,
    color: Colors.secondaryText,
    marginTop: 2,
  },
  quickRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.base,
  },
  quickPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: Radii.full,
  },
  quickPillText: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 13,
    color: Colors.deepEmerald,
  },
  dropzone: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Colors.emerald,
    backgroundColor: Colors.softMintLight,
    borderRadius: Radii.xl,
    padding: Spacing.xl,
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  dropTitle: {
    fontFamily: FontFamilies.bold,
    fontSize: 16,
    color: Colors.charcoal,
    textAlign: 'center',
    marginTop: Spacing.md,
  },
  dropSub: {
    fontFamily: FontFamilies.regular,
    fontSize: 12,
    lineHeight: 18,
    color: Colors.secondaryText,
    textAlign: 'center',
    marginTop: 6,
  },
  btnStack: {
    gap: Spacing.sm + 2,
  },
  centerCard: { alignItems: 'center', paddingVertical: Spacing.xl },
  procTitle: {
    fontFamily: FontFamilies.bold,
    fontSize: 17,
    color: Colors.charcoal,
    marginTop: Spacing.base,
  },
  procSub: {
    fontFamily: FontFamilies.regular,
    fontSize: 13,
    color: Colors.secondaryText,
    textAlign: 'center',
    marginTop: 4,
  },
  successCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: Colors.softMintLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  successTitle: {
    fontFamily: FontFamilies.bold,
    fontSize: 19,
    color: Colors.charcoal,
    marginBottom: 4,
  },
  successDesc: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 14,
    color: Colors.deepEmerald,
    marginBottom: Spacing.base,
  },
  fullBtn: { width: '100%', marginTop: Spacing.base },
  previewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  retakeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  retakeText: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 13,
    color: Colors.deepEmerald,
  },
  previewImage: {
    width: '100%',
    height: 160,
    borderRadius: Radii.md,
    marginBottom: Spacing.md,
  },
  sampleReceiptCard: {
    backgroundColor: Colors.background,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  sampleHead: {
    fontFamily: FontFamilies.bold,
    fontSize: 11,
    color: Colors.deepEmerald,
    letterSpacing: 0.5,
    marginBottom: Spacing.sm,
  },
  sampleLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  sampleItem: { fontFamily: FontFamilies.regular, fontSize: 13, color: Colors.charcoal },
  samplePrice: { fontFamily: FontFamilies.medium, fontSize: 13, color: Colors.charcoal },
  sampleTotalRow: {
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    marginTop: 4,
    paddingTop: 6,
  },
  sampleTotalLabel: { fontFamily: FontFamilies.bold, fontSize: 13, color: Colors.charcoal },
  sampleTotalVal: { fontFamily: FontFamilies.bold, fontSize: 14, color: Colors.deepEmerald },
  dupBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.warningBg,
    borderRadius: Radii.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  dupText: {
    flex: 1,
    fontFamily: FontFamilies.medium,
    fontSize: 12,
    color: '#92400E',
  },
  sectionTitle: {
    fontFamily: FontFamilies.bold,
    fontSize: 16,
    color: Colors.charcoal,
    marginBottom: Spacing.sm,
  },
  fieldLabel: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 12,
    color: Colors.secondaryText,
    marginBottom: 4,
    marginTop: Spacing.sm,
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
  row2: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  col: { flex: 1 },
  toggleRow: {
    flexDirection: 'row',
    height: 44,
    backgroundColor: Colors.background,
    borderRadius: Radii.md,
    padding: 3,
  },
  toggleBtn: {
    flex: 1,
    borderRadius: Radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleActive: {
    backgroundColor: Colors.deepEmerald,
  },
  toggleText: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 12,
    color: Colors.secondaryText,
  },
  toggleTextActive: {
    color: Colors.white,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: Spacing.sm,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white,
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
  confirmBtn: {
    marginTop: Spacing.base,
  },
});
