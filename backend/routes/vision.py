from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from config import Settings, get_settings
from models.schemas import (
    ManualCropRequest,
    ManualCropResponse,
    RefineAssetRequest,
    RefineAssetResponse,
    VisionDetectRequest,
    VisionDetectResponse,
)
from services.asset_crop_service import verify_session_media_access
from services.vision_service import (
    detect_equipment_from_images,
    manual_recrop_asset,
    refine_single_asset,
)

router = APIRouter(prefix="/assets", tags=["Vision Detection & Cropping"])


@router.post("/detect", response_model=VisionDetectResponse)
async def detect_assets(
    req: VisionDetectRequest,
    settings: Settings = Depends(get_settings),
):
    try:
        return await detect_equipment_from_images(
            images=req.images,
            settings=settings,
            demo_mode=req.demo_mode,
            analysis_mode=req.analysis_mode,
            vision_provider=req.vision_provider,
            enable_second_pass=req.enable_second_pass,
            enable_tiled_scan=req.enable_tiled_scan,
            session_id=req.session_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        msg = str(exc).lower()
        if "429" in msg or "rate_limit" in msg or "too large" in msg:
            detail = "Limite temporaire de l'IA atteinte. Veuillez patienter quelques secondes et réessayer."
        else:
            detail = "Impossible d'analyser les photos pour le moment. Veuillez réessayer."
        raise HTTPException(status_code=502, detail=detail) from exc


@router.post("/crop", response_model=ManualCropResponse)
async def recrop_asset(
    req: ManualCropRequest,
    settings: Settings = Depends(get_settings),
):
    try:
        return await manual_recrop_asset(req, settings)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Erreur lors du recadrage : {str(exc)[:180]}",
        ) from exc


@router.post("/refine", response_model=RefineAssetResponse)
async def refine_asset_route(
    req: RefineAssetRequest,
    settings: Settings = Depends(get_settings),
):
    try:
        return await refine_single_asset(req, settings)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        msg = str(exc).lower()
        if "429" in msg or "rate_limit" in msg:
            detail = "Limite temporaire de l'IA atteinte. Réessayez dans quelques secondes."
        else:
            detail = "Impossible d'affiner cet équipement pour le moment."
        raise HTTPException(status_code=502, detail=detail) from exc


@router.get("/media/{session_id}/{filename}")
async def get_session_media(
    session_id: str,
    filename: str,
    token: str | None = Query(default=None),
):
    try:
        path = verify_session_media_access(session_id, filename, token)
        return FileResponse(path, media_type="image/jpeg")
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
