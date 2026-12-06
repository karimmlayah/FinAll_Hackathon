from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
from typing import List, Literal, Optional
from pydantic import BaseModel, Field


ProviderName = Literal["groq_vision", "gemini_vision", "tavily", "serpapi"]
VisionProviderPreference = Literal["auto", "groq_vision", "gemini_vision"]
ActiveVisionProvider = Literal["groq_vision", "gemini_vision", "demo_fixture"]
VisibleCondition = Literal["new", "like_new", "good", "fair", "poor", "unknown"]
ConfidenceLevel = Literal["high", "medium", "low"]
OfferCondition = Literal["new", "used", "refurbished", "unknown"]
MatchType = Literal["exact_model", "comparable_model", "weak_match", "rejected"]
PriceSourceType = Literal["page_content", "search_snippet", "user_evidence"]
CurrencyUnitStatus = Literal["confirmed", "inferred", "ambiguous"]
VerificationStatus = Literal[
    "source_observed", "user_provided_evidence", "demo_fixture"
]
ValuationStatus = Literal[
    "valued", "limited_reference", "insufficient_data", "manual_only"
]
ValuationEvidenceLevel = Literal[
    "documented_purchase_value",
    "market_estimated_value",
    "user_declared_value",
    "none",
]


class TokenUsageSummary(BaseModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0


class ProviderStatus(BaseModel):
    provider: ProviderName
    label: str
    configured: bool
    model: Optional[str] = None
    status: Literal["configured", "missing_key", "error", "rate_limited"]
    message: str
    cooldown_remaining_s: Optional[int] = None
    remaining_tokens: Optional[int] = None
    tpm_limit: Optional[int] = None
    last_latency_ms: Optional[int] = None
    last_error: Optional[str] = None


class ProvidersStatusResponse(BaseModel):
    providers: List[ProviderStatus]
    demo_mode_available: bool = True


class ProviderTestRequest(BaseModel):
    provider: ProviderName


class ProviderTestResponse(BaseModel):
    provider: ProviderName
    ok: bool
    status: Literal["connected", "missing_key", "invalid_key", "error"]
    model_checked: Optional[str] = None
    detail: str
    latency_ms: Optional[int] = None


class ImagePayload(BaseModel):
    image_id: str
    filename: str
    mime_type: str = "image/jpeg"
    base64_data: str


class VisionDetectRequest(BaseModel):
    images: List[ImagePayload] = Field(..., min_length=1, max_length=8)
    demo_mode: bool = False
    analysis_mode: Literal["fast", "deep"] = "fast"
    vision_provider: VisionProviderPreference = "auto"
    enable_second_pass: bool = False
    enable_tiled_scan: bool = False
    session_id: Optional[str] = None


class RefineAssetRequest(BaseModel):
    session_id: str
    image_id: str
    asset_id: str
    current_name: str
    current_category: str = "autre"
    current_brand: Optional[str] = None
    current_model: Optional[str] = None
    vision_provider: VisionProviderPreference = "auto"


class RefineAssetResponse(BaseModel):
    asset_id: str
    name: str
    name_tn: Optional[str] = None
    category: str
    brand: Optional[str] = None
    model: Optional[str] = None
    alternative_classifications: List[str] = Field(default_factory=list)
    visible_condition: VisibleCondition = "unknown"
    identification_confidence: ConfidenceLevel = "medium"
    second_pass_comparison: Optional[SecondPassComparison] = None
    warning: Optional[str] = None
    provider_used: Optional[ActiveVisionProvider] = None
    model_used: Optional[str] = None
    fallback_used: bool = False
    fallback_reason: Optional[str] = None
    latency_ms: Optional[int] = None
    token_usage: Optional[TokenUsageSummary] = None


class BoundingBox(BaseModel):
    x_min: int = Field(..., ge=0, le=1000)
    y_min: int = Field(..., ge=0, le=1000)
    x_max: int = Field(..., ge=0, le=1000)
    y_max: int = Field(..., ge=0, le=1000)


class SecondPassComparison(BaseModel):
    initial_name: str
    initial_brand: Optional[str] = None
    initial_model: Optional[str] = None
    refined_name: str
    refined_brand: Optional[str] = None
    refined_model: Optional[str] = None
    readable_labels: List[str] = Field(default_factory=list)
    correction_reason: str
    changed: bool = False


class StoredImageMeta(BaseModel):
    image_id: str
    filename: str
    width: int
    height: int
    image_url: str


class DetectedEquipment(BaseModel):
    id: str
    name: str
    name_tn: Optional[str] = None
    category: str
    equipment_tier: Literal[
        "industrial_machine",
        "stationary_machine",
        "power_tool",
        "manual_tool",
        "workbench_fixture",
        "measuring_tool",
    ] = "stationary_machine"
    brand: Optional[str] = None
    model: Optional[str] = None
    quantity: int = Field(default=1, ge=1)
    quantity_uncertain: bool = False
    is_grouped_lot: bool = False
    alternative_classifications: List[str] = Field(default_factory=list)
    exclude_from_valuation: bool = False
    visible_condition: VisibleCondition = "unknown"
    identification_confidence: ConfidenceLevel = "medium"
    requires_closer_photo: bool = False
    visible_evidence: str
    image_reference: str
    bbox: Optional[BoundingBox] = None
    bbox_confidence: Optional[ConfidenceLevel] = None
    localization_status: Literal[
        "localized", "pending_confirmation", "manual_adjusted"
    ] = "pending_confirmation"
    cropped_image_url: Optional[str] = None
    cropped_thumbnail_url: Optional[str] = None
    second_pass_applied: bool = False
    second_pass_comparison: Optional[SecondPassComparison] = None
    potential_duplicate_of: Optional[str] = None
    confirmed: bool = False
    manual_purchase_cost_tnd: Optional[Decimal] = None
    manual_book_value_tnd: Optional[Decimal] = None
    user_declared_value_tnd: Optional[Decimal] = None
    documented_purchase_invoice_ref: Optional[str] = None
    specifications: Optional[dict[str, str]] = None


class DuplicateCandidate(BaseModel):
    asset_id: str
    duplicate_of_id: str
    reason: str


class VisionDetectResponse(BaseModel):
    session_id: Optional[str] = None
    original_images: List[StoredImageMeta] = Field(default_factory=list)
    equipment: List[DetectedEquipment]
    duplicate_candidates: List[DuplicateCandidate] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    stage_timings_ms: dict[str, int] = Field(default_factory=dict)
    analysis_mode: Literal["live_groq_vision", "live_gemini_vision", "demo_fixture"]
    provider_used: Optional[ActiveVisionProvider] = None
    model_used: Optional[str] = None
    fallback_used: bool = False
    fallback_reason: Optional[str] = None
    token_usage: Optional[TokenUsageSummary] = None


class ManualCropRequest(BaseModel):
    session_id: str
    image_id: str
    asset_id: str
    bbox: BoundingBox
    run_second_pass: bool = False


class ManualCropResponse(BaseModel):
    asset_id: str
    bbox: BoundingBox
    cropped_image_url: str
    cropped_thumbnail_url: str
    localization_status: Literal["manual_adjusted"] = "manual_adjusted"
    second_pass_comparison: Optional[SecondPassComparison] = None


class ConfirmedEquipmentInput(BaseModel):
    id: str
    name: str
    name_tn: Optional[str] = None
    category: str
    equipment_tier: Literal[
        "industrial_machine",
        "stationary_machine",
        "power_tool",
        "manual_tool",
        "workbench_fixture",
        "measuring_tool",
    ] = "stationary_machine"
    brand: Optional[str] = None
    model: Optional[str] = None
    quantity: int = Field(default=1, ge=1)
    quantity_uncertain: bool = False
    is_grouped_lot: bool = False
    alternative_classifications: List[str] = Field(default_factory=list)
    exclude_from_valuation: bool = False
    visible_condition: VisibleCondition = "unknown"
    identification_confidence: ConfidenceLevel = "medium"
    image_reference: Optional[str] = None
    cropped_image_url: Optional[str] = None
    cropped_thumbnail_url: Optional[str] = None
    manual_purchase_cost_tnd: Optional[Decimal] = None
    manual_book_value_tnd: Optional[Decimal] = None
    user_declared_value_tnd: Optional[Decimal] = None
    documented_purchase_invoice_ref: Optional[str] = None
    specifications: Optional[dict[str, str]] = None


class RawSearchResult(BaseModel):
    title: str
    snippet: str
    url: str
    source_provider: Literal["tavily", "serpapi", "facebook_marketplace", "user_import"]
    domain: str
    query_used: str
    page_excerpt: Optional[str] = None
    structured_metadata: Optional[dict] = None
    price_source_type: PriceSourceType = "search_snippet"
    retrieved_at: str = Field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )


class ProviderSearchSummary(BaseModel):
    provider: str
    label: str
    status: Literal["ok", "unavailable", "missing_key", "error", "rate_limited"]
    results_count: int = 0
    usable_offers_count: int = 0
    note: Optional[str] = None


class ExtractedOffer(BaseModel):
    source_country: Optional[str] = None
    exchange_rate: Optional[Decimal] = None
    exchange_rate_source: Optional[str] = None
    conversion_date: Optional[str] = None
    offer_id: str
    title: str
    brand: Optional[str] = None
    model: Optional[str] = None
    price_tnd: Optional[Decimal] = None
    currency: str = "TND"
    raw_price_text: Optional[str] = None
    original_price: Optional[Decimal] = None
    original_currency: Optional[str] = None
    currency_unit_status: CurrencyUnitStatus = "confirmed"
    ambiguous_currency: bool = False
    normalization_reason: Optional[str] = None
    manual_correction_audit: Optional[dict] = None
    condition: OfferCondition = "unknown"
    source: str
    url: str
    location: Optional[str] = None
    listing_date: Optional[str] = None
    retrieved_at: str
    price_evidence: str
    price_source_type: PriceSourceType = "search_snippet"
    tunisian_seller_verified: bool = False
    is_international_converted: bool = False
    price_discrepancy_flag: bool = False
    discrepancy_note: Optional[str] = None
    match_type: MatchType = "weak_match"
    verification_status: VerificationStatus = "source_observed"
    product_category: Optional[str] = None
    product_name: Optional[str] = None
    specifications: Optional[str] = None
    category_compatible: bool = False
    brand_match: bool = False
    model_match: bool = False
    specifications_compatible: bool = True
    is_generic_listing_page: bool = False
    extracted_specs: dict[str, str] = Field(default_factory=dict)
    acceptance_reason: Optional[str] = None
    rejection_reason: Optional[str] = None
    excluded_by_user: bool = False


class AssetSearchRequest(BaseModel):
    equipment: ConfirmedEquipmentInput
    search_mode: Literal["fast", "deep"] = "fast"
    include_facebook_marketplace: bool = True
    broaden_search: bool = False
    max_api_budget: Optional[int] = None
    demo_mode: bool = False


class AssetSearchResponse(BaseModel):
    identity: dict = Field(default_factory=dict)
    search_trace: List[dict] = Field(default_factory=list)
    diagnostic_reasons: List[str] = Field(default_factory=list)
    equipment_id: str
    queries_executed: List[str]
    provider_summaries: List[ProviderSearchSummary]
    raw_results_count: int
    offers: List[ExtractedOffer]
    rejected_offers: List[ExtractedOffer]
    request_count: int
    cache_hit: bool = False
    cached_at: Optional[str] = None
    search_mode: Literal["fast", "deep"] = "fast"
    search_stage_used: Literal["exact_only", "adaptive_broadened", "demo_fixture"] = "exact_only"
    tunisian_verified_count: int = 0
    international_filtered_count: int = 0
    deterministic_offers_count: int = 0
    llm_offers_count: int = 0
    extraction_provider_used: Optional[str] = None
    stage_timings_ms: dict[str, int] = Field(default_factory=dict)
    extraction_warnings: List[str] = Field(default_factory=list)
    analysis_mode: Literal["live_search", "demo_fixture"]


class AssetEstimateRequest(BaseModel):
    equipment: ConfirmedEquipmentInput
    offers: List[ExtractedOffer]
    excluded_offer_ids: List[str] = Field(default_factory=list)


class AssetValuation(BaseModel):
    reference_types: List[str] = Field(default_factory=list)
    unknown_condition_reference_tnd: Optional[Decimal] = None
    international_reference_tnd: Optional[Decimal] = None
    equipment_id: str
    name: str
    brand: Optional[str] = None
    model: Optional[str] = None
    quantity: int
    cropped_image_url: Optional[str] = None
    cropped_thumbnail_url: Optional[str] = None
    status: ValuationStatus
    valid_used_offers_count: int
    valid_new_offers_count: int
    refurbished_offers_count: int = 0
    exact_match_used_count: int = 0
    comparable_match_used_count: int = 0
    weak_match_count: int = 0
    ambiguous_offers_count: int = 0
    lowest_used_price_tnd: Optional[Decimal] = None
    highest_used_price_tnd: Optional[Decimal] = None
    median_used_price_tnd: Optional[Decimal] = None
    new_reference_price_tnd: Optional[Decimal] = None
    estimated_unit_value_tnd: Optional[Decimal] = None
    estimated_total_value_tnd: Optional[Decimal] = None
    original_purchase_cost_tnd: Optional[Decimal] = None
    accounting_book_value_tnd: Optional[Decimal] = None
    user_declared_value_tnd: Optional[Decimal] = None
    documented_purchase_invoice_ref: Optional[str] = None
    evidence_level: ValuationEvidenceLevel = "none"
    evidence_source_label: str = "Aucune preuve vérifiée"
    accounting_transfer_eligible: bool = False
    can_continue_onboarding: bool = True
    confidence: ConfidenceLevel
    price_discrepancy_warning: Optional[str] = None
    condition_note: str
    explanation: str
    valued_at: str = Field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )
    used_offers: List[ExtractedOffer] = Field(default_factory=list)
    new_offers: List[ExtractedOffer] = Field(default_factory=list)
    refurbished_offers: List[ExtractedOffer] = Field(default_factory=list)
    ambiguous_offers: List[ExtractedOffer] = Field(default_factory=list)


class BatchEstimateRequest(BaseModel):
    items: List[AssetEstimateRequest]


class BatchEstimateResponse(BaseModel):
    valuations: List[AssetValuation]
    total_detected: int
    total_confirmed: int
    total_valued: int
    awaiting_valuation: int
    total_estimated_market_value_tnd: Decimal
    market_data_coverage_pct: float


class ListingImportRequest(BaseModel):
    equipment: ConfirmedEquipmentInput
    url: Optional[str] = None
    advertised_price_tnd: Optional[Decimal] = None
    condition: OfferCondition = "used"
    source_name: str = "Facebook Marketplace (Import utilisateur)"
    note: Optional[str] = None
    screenshot_base64: Optional[str] = None
    screenshot_mime_type: str = "image/jpeg"


class ListingImportResponse(BaseModel):
    offer: ExtractedOffer
    extracted_from_screenshot: bool = False


class InventoryExportRequest(BaseModel):
    workshop_name: Optional[str] = None
    governorate: Optional[str] = None
    valuations: List[AssetValuation]


class InventoryExportResponse(BaseModel):
    export_version: str = "1.0"
    generated_at: str
    workshop_name: Optional[str] = None
    governorate: Optional[str] = None
    currency: str = "TND"
    total_estimated_market_value_tnd: Decimal
    valued_count: int
    unvalued_count: int
    items: List[AssetValuation]
    mizen_onboarding_payload: dict


class SearchPlanItem(BaseModel):
    equipment_id: str
    name: str
    priority_rank: int
    canonical_signature: str
    action: Literal["search", "reuse_signature", "skip_excluded"]
    shared_with_id: Optional[str] = None
    accessory_suggestion: Optional[str] = None


class SearchJobCreateRequest(BaseModel):
    equipment: List[ConfirmedEquipmentInput] = Field(..., min_length=1, max_length=50)
    search_mode: Literal["fast", "deep"] = "fast"
    include_facebook_marketplace: bool = False
    demo_mode: bool = False


class SearchJobCreateResponse(BaseModel):
    job_id: str
    total_assets: int
    planned_searches: int
    skipped_assets: int
    plan: List[SearchPlanItem]


class SearchJobItemState(BaseModel):
    equipment_id: str
    name: str
    status: Literal["pending", "running", "completed", "failed", "cancelled", "skipped"]
    stage: str = "En attente"
    offers_count: int = 0
    cache_hit: bool = False
    cached_at: Optional[str] = None
    error: Optional[str] = None
    valuation_status: Optional[ValuationStatus] = None


class SearchJobStatusResponse(BaseModel):
    job_id: str
    status: Literal["running", "completed", "cancelled", "partial"]
    search_mode: Literal["fast", "deep"] = "fast"
    total_count: int
    completed_count: int
    failed_count: int
    current_asset_name: Optional[str] = None
    current_stage: str = ""
    elapsed_ms: int = 0
    time_to_first_result_ms: Optional[int] = None
    items: List[SearchJobItemState] = Field(default_factory=list)
    results_by_asset_id: dict[str, AssetSearchResponse] = Field(default_factory=dict)
    valuations_by_asset_id: dict[str, AssetValuation] = Field(default_factory=dict)
    warnings: List[str] = Field(default_factory=list)
    metrics: dict[str, int] = Field(default_factory=dict)
