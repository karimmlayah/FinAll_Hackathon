import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { assetVisionApi, resolveMizenMediaUrl } from '@/services/assetVisionApi';
import { usePatrimonyStore } from '@/stores/usePatrimonyStore';
import { SearchJobStatusResponse } from '@/types/patrimony';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';

export default function PatrimonySearchScreen() {
  const { onboarding } = useLocalSearchParams<{ onboarding?: string }>();
  const isOnboarding = onboarding === '1';

  const { apiUrl, detectedEquipment, searchByAssetId, setSearchByAssetId } =
    usePatrimonyStore();

  const [jobId, setJobId] = useState<string | null>(null);
  const [jobState, setJobState] = useState<SearchJobStatusResponse | null>(null);
  const [running, setRunning] = useState(true);
  const [broadeningId, setBroadeningId] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [showRejected, setShowRejected] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = () => {
    if (pollTimer.current) {
      clearInterval(pollTimer.current);
      pollTimer.current = null;
    }
  };

  const applyJobState = (st: SearchJobStatusResponse) => {
    setJobState(st);
    if (st.results_by_asset_id && Object.keys(st.results_by_asset_id).length > 0) {
      setSearchByAssetId((prev) => ({ ...prev, ...st.results_by_asset_id }));
    }
    if (st.status !== 'running') {
      stopPolling();
      setRunning(false);
    }
  };

  const startJob = async () => {
    stopPolling();
    setRunning(true);
    setError(null);
    setSearchByAssetId({});
    try {
      const created = await assetVisionApi.createSearchJob(apiUrl, detectedEquipment, 'fast');
      setJobId(created.job_id);
      const first = await assetVisionApi.getSearchJobStatus(apiUrl, created.job_id);
      applyJobState(first);
      if (first.status === 'running') {
        pollTimer.current = setInterval(async () => {
          try {
            const st = await assetVisionApi.getSearchJobStatus(apiUrl, created.job_id);
            applyJobState(st);
          } catch {
            // keep polling
          }
        }, 700);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur recherche marché.');
      setRunning(false);
    }
  };

  useEffect(() => {
    const start = setTimeout(startJob, 0);
    return () => { clearTimeout(start); stopPolling(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCancel = async () => {
    if (!jobId) return;
    stopPolling();
    try {
      const st = await assetVisionApi.cancelSearchJob(apiUrl, jobId);
      applyJobState(st);
    } catch {
      setRunning(false);
    }
  };

  const handleRetry = async (assetId: string) => {
    if (!jobId) return;
    setRetryingId(assetId);
    try {
      const st = await assetVisionApi.retrySearchJobItem(apiUrl, jobId, assetId);
      applyJobState(st);
    } finally {
      setRetryingId(null);
    }
  };

  const handleDeep = async (assetId: string) => {
    const eq = detectedEquipment.find((e) => e.id === assetId);
    if (!eq) return;
    setBroadeningId(assetId);
    try {
      const res = await assetVisionApi.searchMarketSingle(apiUrl, eq, 'deep');
      setSearchByAssetId((prev) => ({ ...prev, [assetId]: res }));
    } finally {
      setBroadeningId(null);
    }
  };

  const completedCount = Object.keys(searchByAssetId).length;
  const totalCount = jobState?.total_count ?? detectedEquipment.length;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader
        title="Recherche marché Tunisie"
        subtitle="Mizen Fast Market Search (résultats progressifs)"
        showBack
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        <ResponsiveContainer>
          {running ? (
            <Card padding="md" style={styles.card}>
              <ActivityIndicator size="large" color={Colors.deepEmerald} />
              <Text style={styles.loadTitle}>
                {completedCount}/{totalCount} équipement(s) analysé(s)
              </Text>
              <Text style={styles.sub}>
                {jobState?.current_asset_name
                  ? `En cours : ${jobState.current_asset_name}`
                  : jobState?.current_stage || 'Recherche parallèle...'}
              </Text>
              <View style={styles.rowBtns}>
                <Button
                  title="Annuler la recherche"
                  variant="outline"
                  onPress={handleCancel}
                  style={{ flex: 1 }}
                />
                {completedCount > 0 ? (
                  <Button
                    title={`Utiliser (${completedCount})`}
                    onPress={() => {
                      stopPolling();
                      router.push(
                        isOnboarding
                          ? '/patrimony/valuation?onboarding=1'
                          : '/patrimony/valuation'
                      );
                    }}
                    style={{ flex: 1 }}
                  />
                ) : null}
              </View>
            </Card>
          ) : null}

          {error ? (
            <Card padding="md" style={styles.warnCard}>
              <Text style={styles.warnTxt}>{error}</Text>
              <Button title="Réessayer" onPress={startJob} style={{ marginTop: 8 }} />
            </Card>
          ) : null}

          {detectedEquipment.map((eq) => {
            const res = searchByAssetId[eq.id];
            const itemSt = jobState?.items.find((i) => i.equipment_id === eq.id);
            const crop = resolveMizenMediaUrl(
              apiUrl,
              eq.cropped_thumbnail_url || eq.cropped_image_url
            );

            if (!res && itemSt?.status === 'failed') {
              return (
                <Card key={eq.id} padding="md" style={styles.warnCard}>
                  <Text style={styles.title}>{eq.name}</Text>
                  <Text style={styles.warnTxt}>{itemSt.error || 'Quota / erreur'}</Text>
                  <Button
                    title="Réessayer cet équipement"
                    variant="outline"
                    loading={retryingId === eq.id}
                    onPress={() => handleRetry(eq.id)}
                    style={{ marginTop: 8 }}
                  />
                </Card>
              );
            }

            if (!res) return null;

            return (
              <Card key={eq.id} padding="md" style={styles.card}>
                <View style={styles.row}>
                  {crop ? <Image source={{ uri: crop }} style={styles.crop} /> : null}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>{eq.name}</Text>
                    <Text style={styles.sub}>
                      {res.offers.length} offre(s) compatible(s) • {res.rejected_offers.length} rejetée(s)
                    </Text>
                    {res.cached_at ? (
                      <Text style={styles.sub}>
                        Preuve datée : {new Date(res.cached_at).toLocaleString('fr-FR')}
                      </Text>
                    ) : null}
                  </View>
                  <Badge
                    label={res.search_mode === 'deep' ? 'Approfondi' : 'Rapide'}
                    tone="neutral"
                  />
                </View>

                {res.offers.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Text style={styles.warnTxt}>
                      Aucune annonce suffisamment comparable trouvée. Aucune estimation automatique disponible.
                    </Text>
                  </View>
                ) : (
                  <View style={styles.box}>
                    {res.offers.slice(0, 4).map((o) => (
                      <Text key={o.offer_id} style={styles.offerTxt} numberOfLines={2}>
                        • {o.price_tnd ?? o.raw_price_text} TND ({o.condition}) — {o.title}
                      </Text>
                    ))}
                  </View>
                )}

                {res.rejected_offers.length > 0 ? (
                  <View style={styles.box}>
                    <Text
                      style={styles.rejHead}
                      onPress={() =>
                        setShowRejected((p) => ({ ...p, [eq.id]: !p[eq.id] }))
                      }
                    >
                      {showRejected[eq.id] ? '▼' : '▶'} Rejetées ({res.rejected_offers.length})
                    </Text>
                    {showRejected[eq.id]
                      ? res.rejected_offers.slice(0, 5).map((r) => (
                          <Text key={r.offer_id} style={styles.rejTxt}>
                            • {r.title} : {r.rejection_reason}
                          </Text>
                        ))
                      : null}
                  </View>
                ) : null}

                <Button
                  title="Approfondir la recherche"
                  variant="outline"
                  loading={broadeningId === eq.id}
                  onPress={() => handleDeep(eq.id)}
                  style={{ marginTop: 10 }}
                />
              </Card>
            );
          })}

          {!running ? (
            <Button
              title="Voir la valorisation & enregistrer"
              onPress={() =>
                router.push(
                  isOnboarding
                    ? '/patrimony/valuation?onboarding=1'
                    : '/patrimony/valuation'
                )
              }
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
  loadTitle: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 15,
    color: Colors.deepEmerald,
    textAlign: 'center',
    marginTop: 8,
  },
  rowBtns: { flexDirection: 'row', gap: 8, marginTop: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  crop: { width: 52, height: 52, borderRadius: Radii.md },
  title: { fontFamily: FontFamilies.semiBold, fontSize: 15, color: Colors.charcoal },
  sub: { fontFamily: FontFamilies.regular, fontSize: 12, color: Colors.secondaryText, marginTop: 2 },
  warnCard: { marginBottom: Spacing.md, backgroundColor: '#FEF3C7' },
  warnTxt: { fontFamily: FontFamilies.regular, fontSize: 12, color: '#92400E' },
  emptyBox: { marginTop: 8, backgroundColor: '#FEF3C7', padding: 8, borderRadius: Radii.sm },
  box: { marginTop: 8, backgroundColor: Colors.borderLight, padding: 8, borderRadius: Radii.sm },
  offerTxt: { fontFamily: FontFamilies.regular, fontSize: 12, color: Colors.charcoal, marginTop: 2 },
  rejHead: { fontFamily: FontFamilies.semiBold, fontSize: 12, color: Colors.deepEmerald },
  rejTxt: { fontFamily: FontFamilies.regular, fontSize: 11, color: Colors.error, marginTop: 3 },
});
