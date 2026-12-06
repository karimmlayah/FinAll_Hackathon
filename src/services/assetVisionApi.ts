import { Platform } from 'react-native';
import {
  AnalysisMode,
  AssetSearchResponse,
  AssetValuation,
  DetectedEquipment,
  PatrimonyAssetItem,
  PatrimonySummary,
  SearchJobStatusResponse,
  SelectedImage,
  VisionDetectResponse,
  VisionProviderPreference,
} from '@/types/patrimony';

export function getDefaultMizenApiUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_MIZEN_API_URL;
  if (envUrl && envUrl.trim()) return envUrl.trim().replace(/\/+$/, '');
  if (Platform.OS === 'android') return 'http://10.0.2.2:8280';
  return 'http://localhost:8280';
}

export function resolveMizenMediaUrl(baseUrl: string, path?: string | null): string | null {
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${baseUrl.replace(/\/+$/, '')}${path.startsWith('/') ? '' : '/'}${path}`;
}

async function requestJson<T>(baseUrl: string, path: string, options?: RequestInit): Promise<T> {
  const url = `${baseUrl.replace(/\/+$/, '')}${path}`;
  const resp = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options?.headers ?? {}) },
  });
  if (!resp.ok) {
    let detail = `HTTP ${resp.status}`;
    try {
      const errBody = await resp.json();
      detail = errBody?.detail ? String(errBody.detail) : JSON.stringify(errBody);
    } catch {
      detail = await resp.text();
    }
    throw new Error(detail);
  }
  return resp.json() as Promise<T>;
}

export const assetVisionApi = {
  health(baseUrl: string) {
    return requestJson<{ status: string }>(baseUrl, '/health');
  },

  detectEquipment(
    baseUrl: string,
    images: SelectedImage[],
    analysisMode: AnalysisMode = 'fast',
    visionProvider: VisionProviderPreference = 'auto',
    sessionId?: string | null
  ): Promise<VisionDetectResponse> {
    return requestJson(baseUrl, '/assets/detect', {
      method: 'POST',
      body: JSON.stringify({
        images: images.map((i) => ({
          image_id: i.image_id,
          filename: i.filename,
          mime_type: i.mime_type,
          base64_data: i.base64_data,
        })),
        demo_mode: false,
        analysis_mode: analysisMode,
        vision_provider: visionProvider,
        enable_second_pass: analysisMode === 'deep',
        session_id: sessionId ?? null,
      }),
    });
  },

  refineAsset(
    baseUrl: string,
    params: {
      session_id: string;
      image_id: string;
      asset_id: string;
      current_name: string;
      current_category: string;
      current_brand?: string | null;
      current_model?: string | null;
      vision_provider?: VisionProviderPreference;
    }
  ): Promise<DetectedEquipment & { warning?: string | null }> {
    return requestJson(baseUrl, '/assets/refine', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  createSearchJob(
    baseUrl: string,
    equipment: DetectedEquipment[],
    searchMode: 'fast' | 'deep' = 'fast'
  ): Promise<{ job_id: string; total_assets: number }> {
    return requestJson(baseUrl, '/assets/search/jobs', {
      method: 'POST',
      body: JSON.stringify({
        equipment: equipment.map((eq) => ({
          id: eq.id,
          name: eq.name,
          category: eq.category,
          specifications: eq.specifications,
          name_tn: eq.name_tn,
          equipment_tier: eq.equipment_tier ?? 'stationary_machine',
          brand: eq.brand,
          model: eq.model,
          quantity: eq.quantity,
          exclude_from_valuation: Boolean(eq.exclude_from_valuation),
          visible_condition: eq.visible_condition,
          identification_confidence: eq.identification_confidence,
          image_reference: eq.image_reference,
          cropped_image_url: eq.cropped_image_url ?? null,
          cropped_thumbnail_url: eq.cropped_thumbnail_url ?? null,
          manual_purchase_cost_tnd: eq.manual_purchase_cost_tnd ?? null,
          manual_book_value_tnd: eq.manual_book_value_tnd ?? null,
          user_declared_value_tnd: eq.user_declared_value_tnd ?? null,
          documented_purchase_invoice_ref: eq.documented_purchase_invoice_ref ?? null,
        })),
        search_mode: searchMode,
        include_facebook_marketplace: searchMode === 'deep',
        demo_mode: false,
      }),
    });
  },

  getSearchJobStatus(baseUrl: string, jobId: string): Promise<SearchJobStatusResponse> {
    return requestJson(baseUrl, `/assets/search/jobs/${encodeURIComponent(jobId)}`);
  },

  cancelSearchJob(baseUrl: string, jobId: string): Promise<SearchJobStatusResponse> {
    return requestJson(baseUrl, `/assets/search/jobs/${encodeURIComponent(jobId)}/cancel`, {
      method: 'POST',
    });
  },

  retrySearchJobItem(baseUrl: string, jobId: string, assetId: string): Promise<SearchJobStatusResponse> {
    return requestJson(
      baseUrl,
      `/assets/search/jobs/${encodeURIComponent(jobId)}/retry/${encodeURIComponent(assetId)}`,
      { method: 'POST' }
    );
  },

  searchMarketSingle(
    baseUrl: string,
    eq: DetectedEquipment,
    searchMode: 'fast' | 'deep' = 'deep'
  ): Promise<AssetSearchResponse> {
    return requestJson(baseUrl, '/assets/search', {
      method: 'POST',
      body: JSON.stringify({
        equipment: {
          id: eq.id,
          name: eq.name,
          category: eq.category,
          specifications: eq.specifications,
          name_tn: eq.name_tn,
          equipment_tier: eq.equipment_tier ?? 'stationary_machine',
          brand: eq.brand,
          model: eq.model,
          quantity: eq.quantity,
          visible_condition: eq.visible_condition,
          identification_confidence: eq.identification_confidence,
          image_reference: eq.image_reference,
          cropped_image_url: eq.cropped_image_url ?? null,
          cropped_thumbnail_url: eq.cropped_thumbnail_url ?? null,
        },
        search_mode: searchMode,
        include_facebook_marketplace: searchMode === 'deep',
        broaden_search: searchMode === 'deep',
        demo_mode: false,
      }),
    });
  },

  estimateBatch(
    baseUrl: string,
    items: { equipment: DetectedEquipment; offers: any[] }[]
  ): Promise<{ valuations: AssetValuation[] }> {
    return requestJson(baseUrl, '/assets/estimate/batch', {
      method: 'POST',
      body: JSON.stringify({
        items: items.map((it) => ({
          equipment: {
            id: it.equipment.id,
            name: it.equipment.name,
            category: it.equipment.category,
            equipment_tier: it.equipment.equipment_tier ?? 'stationary_machine',
            brand: it.equipment.brand,
            model: it.equipment.model,
            quantity: it.equipment.quantity,
            visible_condition: it.equipment.visible_condition,
            cropped_image_url: it.equipment.cropped_image_url ?? null,
            cropped_thumbnail_url: it.equipment.cropped_thumbnail_url ?? null,
            manual_purchase_cost_tnd: it.equipment.manual_purchase_cost_tnd ?? null,
            manual_book_value_tnd: it.equipment.manual_book_value_tnd ?? null,
            user_declared_value_tnd: it.equipment.user_declared_value_tnd ?? null,
            documented_purchase_invoice_ref: it.equipment.documented_purchase_invoice_ref ?? null,
          },
          offers: it.offers,
          excluded_offer_ids: [],
        })),
      }),
    });
  },

  createAuthSession(
    baseUrl: string,
    phone: string,
    fullName: string,
    isDemo = true
  ): Promise<{ token: string; user_id: string; account_id: string }> {
    return requestJson(baseUrl, '/auth/session', {
      method: 'POST',
      body: JSON.stringify({ phone, full_name: fullName, is_demo: isDemo }),
    });
  },

  listPatrimonyAssets(
    baseUrl: string,
    token: string
  ): Promise<{ account_id: string; assets: PatrimonyAssetItem[]; summary: PatrimonySummary; count: number }> {
    return requestJson(baseUrl, '/patrimony/assets', {
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  savePatrimonyAssets(
    baseUrl: string,
    token: string,
    assets: PatrimonyAssetItem[]
  ): Promise<{ account_id: string; assets: PatrimonyAssetItem[]; summary: PatrimonySummary; count: number }> {
    return requestJson(baseUrl, '/patrimony/assets/batch', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ assets }),
    });
  },

  patchPatrimonyAsset(
    baseUrl: string,
    token: string,
    assetId: string,
    patch: Partial<PatrimonyAssetItem> & { invoice_image_base64?: string | null }
  ): Promise<{ asset: PatrimonyAssetItem; summary: PatrimonySummary; count: number }> {
    return requestJson(baseUrl, `/patrimony/assets/${encodeURIComponent(assetId)}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(patch),
    });
  },

  deletePatrimonyAsset(baseUrl: string, token: string, assetId: string) {
    return requestJson<{ deleted: boolean; summary: PatrimonySummary }>(
      baseUrl,
      `/patrimony/assets/${encodeURIComponent(assetId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }
    );
  },

  importListing(
    baseUrl: string,
    params: {
      equipment: DetectedEquipment;
      url?: string;
      advertised_price_tnd?: number;
      condition?: string;
      note?: string;
      screenshot_base64?: string;
    }
  ): Promise<{ offer: any }> {
    return requestJson(baseUrl, '/listings/import', {
      method: 'POST',
      body: JSON.stringify({
        equipment: {
          id: params.equipment.id,
          name: params.equipment.name,
          category: params.equipment.category,
          brand: params.equipment.brand,
          model: params.equipment.model,
          quantity: params.equipment.quantity,
          visible_condition: params.equipment.visible_condition,
        },
        url: params.url,
        advertised_price_tnd: params.advertised_price_tnd,
        condition: params.condition || 'used',
        note: params.note,
        screenshot_base64: params.screenshot_base64,
      }),
    });
  },
};
