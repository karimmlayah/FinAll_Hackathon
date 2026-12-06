import { create } from 'zustand';
import { assetVisionApi, getDefaultMizenApiUrl } from '@/services/assetVisionApi';
import { useMizenStore } from '@/stores/useMizenStore';
import {
  AnalysisMode,
  AssetSearchResponse,
  AssetValuation,
  DetectedEquipment,
  PatrimonyAssetItem,
  PatrimonySummary,
  SelectedImage,
  VisionProviderPreference,
} from '@/types/patrimony';

interface PatrimonyState {
  apiUrl: string;
  setApiUrl: (url: string) => void;
  analysisMode: AnalysisMode;
  setAnalysisMode: (m: AnalysisMode) => void;
  visionProvider: VisionProviderPreference;
  setVisionProvider: (p: VisionProviderPreference) => void;

  authToken: string | null;
  authPhone: string | null;
  ensureAuthToken: () => Promise<string>;
  clearAuthSession: () => void;

  images: SelectedImage[];
  setImages: (imgs: SelectedImage[]) => void;
  sessionId: string | null;
  setSessionId: (sid: string | null) => void;
  detectedEquipment: DetectedEquipment[];
  setDetectedEquipment: (
    updater:
      | DetectedEquipment[]
      | ((prev: DetectedEquipment[]) => DetectedEquipment[])
  ) => void;
  detectionWarnings: string[];
  setDetectionWarnings: (w: string[]) => void;
  visionSummary: string | null;
  setVisionSummary: (s: string | null) => void;

  searchByAssetId: Record<string, AssetSearchResponse>;
  setSearchByAssetId: (
    updater:
      | Record<string, AssetSearchResponse>
      | ((prev: Record<string, AssetSearchResponse>) => Record<string, AssetSearchResponse>)
  ) => void;
  valuations: AssetValuation[];
  setValuations: (v: AssetValuation[]) => void;

  savedAssets: PatrimonyAssetItem[];
  patrimonySummary: PatrimonySummary | null;
  loadingSaved: boolean;
  loadSavedAssets: () => Promise<void>;
  saveValuationsToPatrimony: () => Promise<void>;
  updateSavedAsset: (
    assetId: string,
    patch: Partial<PatrimonyAssetItem> & { invoice_image_base64?: string | null }
  ) => Promise<void>;
  refreshAssetMarketPrice: (asset: PatrimonyAssetItem) => Promise<void>;
  deleteSavedAsset: (assetId: string) => Promise<void>;
  resetDraft: () => void;
}

export const usePatrimonyStore = create<PatrimonyState>((set, get) => ({
  apiUrl: getDefaultMizenApiUrl(),
  setApiUrl: (apiUrl) => set({ apiUrl }),
  analysisMode: 'fast',
  setAnalysisMode: (analysisMode) => set({ analysisMode }),
  visionProvider: 'auto',
  setVisionProvider: (visionProvider) => set({ visionProvider }),

  authToken: null,
  authPhone: null,

  ensureAuthToken: async () => {
    const user = useMizenStore.getState().user;
    const phone = user.phone || '24819305';
    const curTok = get().authToken;
    const curPhone = get().authPhone;
    if (curTok && curPhone === phone) return curTok;

    const sess = await assetVisionApi.createAuthSession(
      get().apiUrl,
      phone,
      user.fullName || 'Artisan Mizen',
      true
    );
    set({ authToken: sess.token, authPhone: phone });
    return sess.token;
  },

  clearAuthSession: () =>
    set({
      authToken: null,
      authPhone: null,
      savedAssets: [],
      patrimonySummary: null,
    }),

  images: [],
  setImages: (images) => set({ images }),
  sessionId: null,
  setSessionId: (sessionId) => set({ sessionId }),
  detectedEquipment: [],
  setDetectedEquipment: (updater) =>
    set((s) => ({
      detectedEquipment:
        typeof updater === 'function' ? updater(s.detectedEquipment) : updater,
    })),
  detectionWarnings: [],
  setDetectionWarnings: (detectionWarnings) => set({ detectionWarnings }),
  visionSummary: null,
  setVisionSummary: (visionSummary) => set({ visionSummary }),

  searchByAssetId: {},
  setSearchByAssetId: (updater) =>
    set((s) => ({
      searchByAssetId:
        typeof updater === 'function' ? updater(s.searchByAssetId) : updater,
    })),
  valuations: [],
  setValuations: (valuations) => set({ valuations }),

  savedAssets: [],
  patrimonySummary: null,
  loadingSaved: false,

  loadSavedAssets: async () => {
    set({ loadingSaved: true });
    try {
      const token = await get().ensureAuthToken();
      const res = await assetVisionApi.listPatrimonyAssets(get().apiUrl, token);
      set({ savedAssets: res.assets, patrimonySummary: res.summary });
    } catch {
      // Keep current list if backend temporarily unreachable
    } finally {
      set({ loadingSaved: false });
    }
  },

  saveValuationsToPatrimony: async () => {
    const { apiUrl, sessionId, detectedEquipment, valuations, searchByAssetId } = get();
    const token = await get().ensureAuthToken();
    const valMap = new Map(valuations.map((v) => [v.equipment_id, v]));
    const payload: PatrimonyAssetItem[] = detectedEquipment
      .filter((e) => !e.exclude_from_valuation)
      .map((eq) => {
        const v = valMap.get(eq.id);
        const searchRes = searchByAssetId[eq.id];
        const unitUsed =
          v?.estimated_unit_value_tnd != null
            ? String(v.estimated_unit_value_tnd)
            : v?.median_used_price_tnd != null && v.valid_used_offers_count > 0 && !v.price_discrepancy_warning
            ? String(v.median_used_price_tnd)
            : null;
        const totUsed =
          v?.estimated_total_value_tnd != null
            ? String(v.estimated_total_value_tnd)
            : unitUsed != null
            ? (Number(unitUsed) * Math.max(1, eq.quantity)).toFixed(3)
            : null;
        const stableId =
          eq.id.startsWith('pat_')
            ? eq.id
            : `pat_${eq.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 18)}_${eq.id}`;

        return {
          asset_id: stableId,
          name: eq.name,
          name_tn: eq.name_tn ?? null,
          category: eq.category,
          equipment_tier: eq.equipment_tier ?? 'stationary_machine',
          brand: eq.brand,
          model: eq.model,
          quantity: eq.quantity,
          visible_condition: eq.visible_condition,
          cropped_image_url: eq.cropped_image_url ?? null,
          cropped_thumbnail_url: eq.cropped_thumbnail_url ?? null,
          image_reference: eq.image_reference ?? null,
          session_id: sessionId,
          bbox: eq.bbox ?? null,
          valuation_status: v?.status ?? 'insufficient_data',
          valuation_confidence: v?.confidence ?? 'low',
          evidence_level:
            v?.evidence_level ??
            (eq.user_declared_value_tnd != null ? 'user_declared_value' : 'none'),
          evidence_source_label: v?.evidence_source_label ?? null,
          selected_current_evidence: 'auto',
          purchase_cost_tnd:
            eq.manual_purchase_cost_tnd != null
              ? String(eq.manual_purchase_cost_tnd)
              : null,
          accounting_book_value_tnd:
            eq.manual_book_value_tnd != null
              ? String(eq.manual_book_value_tnd)
              : null,
          market_estimated_unit_tnd: unitUsed,
          market_estimated_value_tnd: totUsed,
          new_reference_price_tnd:
            v?.new_reference_price_tnd != null
              ? String(v.new_reference_price_tnd)
              : null,
          international_reference_tnd: v?.international_reference_tnd?.toString() ?? null,
          unknown_condition_reference_tnd: v?.unknown_condition_reference_tnd?.toString() ?? null,
          market_offers: searchRes?.offers ?? [],
          user_declared_value_tnd:
            eq.user_declared_value_tnd != null
              ? String(eq.user_declared_value_tnd)
              : null,
          documented_purchase_invoice_ref: eq.documented_purchase_invoice_ref ?? null,
          accounting_transfer_eligible: false,
          valued_at: new Date().toISOString(),
        };
      });
    const res = await assetVisionApi.savePatrimonyAssets(apiUrl, token, payload);
    set({ savedAssets: res.assets, patrimonySummary: res.summary });
  },

  updateSavedAsset: async (assetId, patch) => {
    const token = await get().ensureAuthToken();
    const res = await assetVisionApi.patchPatrimonyAsset(
      get().apiUrl,
      token,
      assetId,
      patch
    );
    set((s) => ({
      savedAssets: s.savedAssets.map((a) =>
        a.asset_id === assetId ? res.asset : a
      ),
      patrimonySummary: res.summary,
    }));
  },

  refreshAssetMarketPrice: async (asset) => {
    const token = await get().ensureAuthToken();
    const eq: DetectedEquipment = {
      id: asset.asset_id,
      name: asset.name,
      category: asset.category,
      equipment_tier: (asset.equipment_tier as any) || 'stationary_machine',
      brand: asset.brand ?? null,
      model: asset.model ?? null,
      quantity: asset.quantity,
      visible_condition: (asset.visible_condition as any) || 'unknown',
      identification_confidence: 'medium',
      visible_evidence: asset.name,
      image_reference: asset.image_reference || 'manual',
      cropped_image_url: asset.cropped_image_url,
      cropped_thumbnail_url: asset.cropped_thumbnail_url,
    };
    const sRes = await assetVisionApi.searchMarketSingle(get().apiUrl, eq, 'deep');
    const bRes = await assetVisionApi.estimateBatch(get().apiUrl, [
      { equipment: eq, offers: sRes.offers },
    ]);
    const val = bRes.valuations[0];
    const patchRes = await assetVisionApi.patchPatrimonyAsset(
      get().apiUrl,
      token,
      asset.asset_id,
      {
        valuation_status: val?.status ?? 'insufficient_data',
        valuation_confidence: val?.confidence ?? 'low',
        evidence_level: val?.evidence_level ?? 'none',
        evidence_source_label: val?.evidence_source_label ?? null,
        market_estimated_unit_tnd:
          val?.estimated_unit_value_tnd != null
            ? String(val.estimated_unit_value_tnd)
            : val?.median_used_price_tnd != null && val.valid_used_offers_count > 0 && !val.price_discrepancy_warning
            ? String(val.median_used_price_tnd)
            : null,
        market_estimated_value_tnd:
          val?.estimated_total_value_tnd != null
            ? String(val.estimated_total_value_tnd)
            : null,
        market_offers: sRes.offers,
        new_reference_price_tnd: val?.new_reference_price_tnd?.toString() ?? null,
        international_reference_tnd: val?.international_reference_tnd?.toString() ?? null,
        unknown_condition_reference_tnd: val?.unknown_condition_reference_tnd?.toString() ?? null,
      }
    );
    set((s) => ({
      savedAssets: s.savedAssets.map((a) =>
        a.asset_id === asset.asset_id ? patchRes.asset : a
      ),
      patrimonySummary: patchRes.summary,
    }));
  },

  deleteSavedAsset: async (assetId: string) => {
    const token = await get().ensureAuthToken();
    const res = await assetVisionApi.deletePatrimonyAsset(
      get().apiUrl,
      token,
      assetId
    );
    set((s) => ({
      savedAssets: s.savedAssets.filter((a) => a.asset_id !== assetId),
      patrimonySummary: res.summary,
    }));
  },

  resetDraft: () =>
    set({
      images: [],
      sessionId: null,
      detectedEquipment: [],
      detectionWarnings: [],
      visionSummary: null,
      searchByAssetId: {},
      valuations: [],
    }),
}));
