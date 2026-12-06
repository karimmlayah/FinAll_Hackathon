export type VisionProviderPreference = 'auto' | 'groq_vision' | 'gemini_vision';
export type AnalysisMode = 'fast' | 'deep';
export type VisibleCondition = 'new' | 'like_new' | 'good' | 'fair' | 'poor' | 'unknown';
export type ConfidenceLevel = 'high' | 'medium' | 'low';
export type ValuationStatus = 'valued' | 'limited_reference' | 'insufficient_data' | 'manual_only';
export type ValuationEvidenceLevel =
  | 'documented_purchase_value'
  | 'market_estimated_value'
  | 'user_declared_value'
  | 'none';

export interface SelectedImage {
  image_id: string;
  filename: string;
  uri: string;
  mime_type: string;
  base64_data: string;
}

export interface BoundingBox {
  x_min: number;
  y_min: number;
  x_max: number;
  y_max: number;
}

export interface DetectedEquipment {
  id: string;
  name: string;
  name_tn?: string | null;
  category: string;
  equipment_tier?:
    | 'industrial_machine'
    | 'stationary_machine'
    | 'power_tool'
    | 'manual_tool'
    | 'workbench_fixture'
    | 'measuring_tool';
  brand: string | null;
  model: string | null;
  quantity: number;
  exclude_from_valuation?: boolean;
  visible_condition: VisibleCondition;
  identification_confidence: ConfidenceLevel;
  requires_closer_photo?: boolean;
  visible_evidence: string;
  image_reference: string;
  bbox?: BoundingBox | null;
  cropped_image_url?: string | null;
  cropped_thumbnail_url?: string | null;
  alternative_classifications?: string[];
  manual_purchase_cost_tnd?: number | null;
  specifications?: Record<string, string> | null;
  manual_book_value_tnd?: number | null;
  user_declared_value_tnd?: number | null;
  documented_purchase_invoice_ref?: string | null;
  confirmed?: boolean;
}

export interface VisionDetectResponse {
  session_id?: string | null;
  equipment: DetectedEquipment[];
  warnings: string[];
  stage_timings_ms?: Record<string, number>;
  analysis_mode: string;
  provider_used?: string | null;
  model_used?: string | null;
  fallback_used?: boolean;
  token_usage?: { total_tokens: number } | null;
}

export interface ExtractedOffer {
  offer_id: string;
  title: string;
  brand: string | null;
  model: string | null;
  price_tnd: string | number | null;
  currency: string;
  raw_price_text?: string | null;
  condition: 'new' | 'used' | 'refurbished' | 'unknown';
  source: string;
  url: string;
  source_country?: string | null;
  exchange_rate?: string | number | null;
  exchange_rate_source?: string | null;
  conversion_date?: string | null;
  acceptance_reason?: string | null;
  price_evidence: string;
  match_type: 'exact_model' | 'comparable_model' | 'weak_match' | 'rejected';
  category_compatible?: boolean;
  rejection_reason?: string | null;
}

export interface AssetSearchResponse {
  equipment_id: string;
  diagnostic_reasons?: string[];
  queries_executed: string[];
  raw_results_count: number;
  offers: ExtractedOffer[];
  rejected_offers: ExtractedOffer[];
  cache_hit: boolean;
  cached_at?: string | null;
  search_mode?: 'fast' | 'deep';
  tunisian_verified_count?: number;
  deterministic_offers_count?: number;
  llm_offers_count?: number;
}

export interface SearchJobItemState {
  equipment_id: string;
  name: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled' | 'skipped';
  stage: string;
  offers_count: number;
  cache_hit: boolean;
  cached_at?: string | null;
  error?: string | null;
  valuation_status?: ValuationStatus | null;
}

export interface SearchJobStatusResponse {
  job_id: string;
  status: 'running' | 'completed' | 'cancelled' | 'partial';
  total_count: number;
  completed_count: number;
  failed_count: number;
  current_asset_name?: string | null;
  current_stage: string;
  elapsed_ms: number;
  items: SearchJobItemState[];
  results_by_asset_id: Record<string, AssetSearchResponse>;
  valuations_by_asset_id: Record<string, AssetValuation>;
  warnings: string[];
}

export interface AssetValuation {
  equipment_id: string;
  name: string;
  brand: string | null;
  model: string | null;
  quantity: number;
  cropped_image_url?: string | null;
  cropped_thumbnail_url?: string | null;
  status: ValuationStatus;
  price_discrepancy_warning?: string | null;
  valid_used_offers_count: number;
  valid_new_offers_count: number;
  lowest_used_price_tnd: string | number | null;
  highest_used_price_tnd: string | number | null;
  unknown_condition_reference_tnd?: string | number | null;
  international_reference_tnd?: string | number | null;
  median_used_price_tnd: string | number | null;
  new_reference_price_tnd: string | number | null;
  estimated_unit_value_tnd: string | number | null;
  estimated_total_value_tnd: string | number | null;
  original_purchase_cost_tnd: string | number | null;
  accounting_book_value_tnd: string | number | null;
  user_declared_value_tnd?: string | number | null;
  documented_purchase_invoice_ref?: string | null;
  evidence_level?: ValuationEvidenceLevel;
  evidence_source_label?: string;
  accounting_transfer_eligible?: boolean;
  can_continue_onboarding?: boolean;
  confidence: ConfidenceLevel;
  explanation: string;
  used_offers: ExtractedOffer[];
  new_offers: ExtractedOffer[];
}

export interface PatrimonyAssetItem {
  asset_id: string;
  user_id?: string;
  account_id?: string;
  name: string;
  name_tn?: string | null;
  category: string;
  equipment_tier: string;
  brand?: string | null;
  model?: string | null;
  quantity: number;
  visible_condition: string;
  cropped_image_url?: string | null;
  cropped_thumbnail_url?: string | null;
  image_reference?: string | null;
  session_id?: string | null;
  bbox?: BoundingBox | null;
  valuation_status: string;
  valuation_confidence?: string;
  evidence_level: string;
  evidence_source_label?: string | null;
  selected_current_evidence?: 'auto' | 'market' | 'declared';
  purchase_cost_tnd?: string | null;
  purchase_date?: string | null;
  accounting_book_value_tnd?: string | null;
  market_estimated_unit_tnd?: string | null;
  market_estimated_value_tnd?: string | null;
  international_reference_tnd?: string | null;
  unknown_condition_reference_tnd?: string | null;
  new_reference_price_tnd?: string | null;
  market_offers?: ExtractedOffer[];
  user_declared_value_tnd?: string | null;
  documented_purchase_invoice_ref?: string | null;
  effective_unit_value_tnd?: string | null;
  effective_total_value_tnd?: string | null;
  effective_evidence_type?: string;
  effective_is_verified?: boolean;
  accounting_transfer_eligible: boolean;
  valued_at?: string | null;
  updated_at?: string | null;
}

export interface PatrimonySummary {
  total_items: number;
  valued_items_count: number;
  awaiting_valuation_count: number;
  valuation_coverage_pct: number;
  total_replacement_reference_tnd?: string | null;
  total_international_reference_tnd?: string | null;
  market_valued_count?: number;
  total_documented_purchase_tnd: string | null;
  total_market_estimates_tnd: string | null;
  total_user_declared_tnd: string | null;
  total_accounting_book_tnd: string | null;
  indicative_total_value_tnd: string | null;
  latest_valuation_at: string | null;
}
