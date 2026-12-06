from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException

from config import Settings, get_settings
from models.schemas import (
    AssetEstimateRequest,
    AssetSearchRequest,
    AssetSearchResponse,
    AssetValuation,
    BatchEstimateRequest,
    BatchEstimateResponse,
    InventoryExportRequest,
    InventoryExportResponse,
    ListingImportRequest,
    ListingImportResponse,
    SearchJobCreateRequest,
    SearchJobCreateResponse,
    SearchJobStatusResponse,
)
from services.market_search import run_market_search_for_asset
from services.search_job_manager import shared_search_job_manager
from services.sources.manual_listing_source import import_manual_or_screenshot_listing
from services.valuation_engine import estimate_inventory_batch, estimate_single_asset

router = APIRouter(tags=["Market Search & Valuation"])


@router.post("/assets/search", response_model=AssetSearchResponse)
async def search_asset_market(
    req: AssetSearchRequest,
    settings: Settings = Depends(get_settings),
):
    try:
        return await run_market_search_for_asset(
            equipment=req.equipment,
            settings=settings,
            include_facebook_marketplace=req.include_facebook_marketplace,
            broaden_search=req.broaden_search,
            max_api_budget=req.max_api_budget,
            demo_mode=req.demo_mode,
            search_mode=req.search_mode,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        msg = str(exc)
        if "429" in msg or "rate_limit" in msg.lower():
            detail = "Limite temporaire de requêtes atteinte. Réessayez dans quelques secondes (les résultats de recherche sont en cache)."
        elif "400" in msg or "json" in msg.lower():
            detail = "Erreur de formatage lors de l'extraction des prix. Cliquez sur Réessayer pour relancer l'extraction."
        else:
            detail = f"Erreur lors de la recherche marché : {msg[:140]}"
        raise HTTPException(status_code=502, detail=detail) from exc


@router.post("/assets/estimate", response_model=AssetValuation)
async def estimate_asset(req: AssetEstimateRequest):
    return estimate_single_asset(req)


@router.post("/assets/estimate/batch", response_model=BatchEstimateResponse)
async def estimate_assets_batch(req: BatchEstimateRequest):
    return estimate_inventory_batch(req.items)


@router.post("/listings/import", response_model=ListingImportResponse)
async def import_listing(
    req: ListingImportRequest,
    settings: Settings = Depends(get_settings),
):
    if (
        not req.screenshot_base64
        and req.advertised_price_tnd is None
        and not req.url
    ):
        raise HTTPException(
            status_code=400,
            detail="Fournissez une URL, un prix avec justificatif ou une capture d'écran.",
        )
    try:
        return await import_manual_or_screenshot_listing(req, settings)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post("/inventory/export", response_model=InventoryExportResponse)
async def export_inventory(req: InventoryExportRequest):
    valued = [
        v
        for v in req.valuations
        if v.status == "valued" and v.estimated_total_value_tnd is not None
    ]
    total_val = sum(
        (v.estimated_total_value_tnd for v in valued if v.estimated_total_value_tnd is not None),
        start=Decimal("0.000"),
    )
    now_iso = datetime.now(timezone.utc).isoformat()
    return InventoryExportResponse(
        generated_at=now_iso,
        workshop_name=req.workshop_name,
        governorate=req.governorate,
        total_estimated_market_value_tnd=total_val,
        valued_count=len(valued),
        unvalued_count=len(req.valuations) - len(valued),
        items=req.valuations,
        mizen_onboarding_payload={
            "module": "mizen-asset-vision-lab",
            "equipment_total_market_value_tnd": float(total_val),
            "valued_equipment_count": len(valued),
            "unvalued_equipment_count": len(req.valuations) - len(valued),
            "generated_at": now_iso,
        },
    )


@router.post("/assets/search/jobs", response_model=SearchJobCreateResponse)
async def create_market_search_job(
    req: SearchJobCreateRequest,
    settings: Settings = Depends(get_settings),
):
    return shared_search_job_manager.create_job(req, settings)


@router.get("/assets/search/jobs/{job_id}", response_model=SearchJobStatusResponse)
async def get_market_search_job(job_id: str):
    try:
        return shared_search_job_manager.get_status(job_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/assets/search/jobs/{job_id}/cancel", response_model=SearchJobStatusResponse)
async def cancel_market_search_job(job_id: str):
    try:
        return shared_search_job_manager.cancel_job(job_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post(
    "/assets/search/jobs/{job_id}/retry/{asset_id}",
    response_model=SearchJobStatusResponse,
)
async def retry_market_search_job_item(job_id: str, asset_id: str):
    try:
        return await shared_search_job_manager.retry_asset(job_id, asset_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
