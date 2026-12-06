from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from services.auth_service import AuthenticatedArtisan, get_current_artisan
from services.patrimony_db import shared_patrimony_db

router = APIRouter(prefix="/patrimony", tags=["Patrimoine Professionnel"])


class PatrimonyAssetItem(BaseModel):
    asset_id: str
    name: str
    name_tn: Optional[str] = None
    category: str = "autre"
    equipment_tier: str = "stationary_machine"
    brand: Optional[str] = None
    model: Optional[str] = None
    quantity: int = Field(default=1, ge=1)
    visible_condition: str = "unknown"
    cropped_image_url: Optional[str] = None
    cropped_thumbnail_url: Optional[str] = None
    image_reference: Optional[str] = None
    session_id: Optional[str] = None
    bbox: Optional[Dict[str, Any]] = None
    valuation_status: str = "insufficient_data"
    valuation_confidence: str = "low"
    evidence_level: str = "none"
    evidence_source_label: Optional[str] = None
    selected_current_evidence: Literal["auto", "market", "declared"] = "auto"
    purchase_cost_tnd: Optional[str] = None
    purchase_date: Optional[str] = None
    documented_purchase_invoice_ref: Optional[str] = None
    invoice_image_base64: Optional[str] = None
    accounting_book_value_tnd: Optional[str] = None
    market_estimated_unit_tnd: Optional[str] = None
    market_estimated_value_tnd: Optional[str] = None
    international_reference_tnd: Optional[str] = None
    unknown_condition_reference_tnd: Optional[str] = None
    new_reference_price_tnd: Optional[str] = None
    market_offers: List[Dict[str, Any]] = Field(default_factory=list)
    user_declared_value_tnd: Optional[str] = None
    accounting_transfer_eligible: bool = False
    valued_at: Optional[str] = None
    updated_at: Optional[str] = None


class PatrimonyAssetPatch(BaseModel):
    name: Optional[str] = None
    brand: Optional[str] = None
    model: Optional[str] = None
    quantity: Optional[int] = Field(default=None, ge=1)
    visible_condition: Optional[str] = None
    cropped_image_url: Optional[str] = None
    cropped_thumbnail_url: Optional[str] = None
    bbox: Optional[Dict[str, Any]] = None
    valuation_status: Optional[str] = None
    valuation_confidence: Optional[str] = None
    evidence_level: Optional[str] = None
    evidence_source_label: Optional[str] = None
    selected_current_evidence: Optional[Literal["auto", "market", "declared"]] = None
    purchase_cost_tnd: Optional[str] = None
    purchase_date: Optional[str] = None
    documented_purchase_invoice_ref: Optional[str] = None
    invoice_image_base64: Optional[str] = None
    accounting_book_value_tnd: Optional[str] = None
    market_estimated_unit_tnd: Optional[str] = None
    market_estimated_value_tnd: Optional[str] = None
    international_reference_tnd: Optional[str] = None
    unknown_condition_reference_tnd: Optional[str] = None
    new_reference_price_tnd: Optional[str] = None
    market_offers: Optional[List[Dict[str, Any]]] = None
    user_declared_value_tnd: Optional[str] = None


class PatrimonyBatchSaveRequest(BaseModel):
    assets: List[PatrimonyAssetItem] = Field(default_factory=list)


class PatrimonyListResponse(BaseModel):
    account_id: str
    user_id: str
    assets: List[Dict[str, Any]]
    summary: Dict[str, Any]
    count: int


@router.get("/assets", response_model=PatrimonyListResponse)
async def list_patrimony_assets(
    artisan: AuthenticatedArtisan = Depends(get_current_artisan),
):
    assets, summary = shared_patrimony_db.list_assets_with_summary(artisan.account_id)
    return PatrimonyListResponse(
        account_id=artisan.account_id,
        user_id=artisan.user_id,
        assets=assets,
        summary=summary,
        count=len(assets),
    )


@router.post("/assets/batch", response_model=PatrimonyListResponse)
async def save_patrimony_assets(
    req: PatrimonyBatchSaveRequest,
    artisan: AuthenticatedArtisan = Depends(get_current_artisan),
):
    assets, summary = shared_patrimony_db.upsert_assets(
        artisan.user_id,
        artisan.account_id,
        [a.model_dump() for a in req.assets],
    )
    return PatrimonyListResponse(
        account_id=artisan.account_id,
        user_id=artisan.user_id,
        assets=assets,
        summary=summary,
        count=len(assets),
    )


@router.patch("/assets/{asset_id}")
async def update_patrimony_asset(
    asset_id: str,
    patch: PatrimonyAssetPatch,
    artisan: AuthenticatedArtisan = Depends(get_current_artisan),
):
    updated = shared_patrimony_db.patch_asset(
        artisan.user_id,
        artisan.account_id,
        asset_id,
        patch.model_dump(exclude_unset=True),
    )
    if updated is None:
        raise HTTPException(
            status_code=404,
            detail="Équipement introuvable pour ce compte artisan.",
        )
    assets, summary = shared_patrimony_db.list_assets_with_summary(artisan.account_id)
    return {"asset": updated, "summary": summary, "count": len(assets)}


@router.delete("/assets/{asset_id}")
async def delete_patrimony_asset(
    asset_id: str,
    artisan: AuthenticatedArtisan = Depends(get_current_artisan),
):
    ok = shared_patrimony_db.delete_asset(artisan.account_id, asset_id)
    if not ok:
        raise HTTPException(
            status_code=404,
            detail="Équipement introuvable pour ce compte artisan.",
        )
    _, summary = shared_patrimony_db.list_assets_with_summary(artisan.account_id)
    return {"deleted": True, "asset_id": asset_id, "summary": summary}


@router.get("/assets/{asset_id}/history")
async def get_patrimony_asset_history(
    asset_id: str,
    artisan: AuthenticatedArtisan = Depends(get_current_artisan),
):
    return {
        "asset_id": asset_id,
        "history": shared_patrimony_db.get_history(artisan.account_id, asset_id),
    }
