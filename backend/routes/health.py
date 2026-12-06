from __future__ import annotations

import time
from fastapi import APIRouter, Depends
import httpx
from groq import AsyncGroq
from tavily import TavilyClient

from config import Settings, get_settings
from models.schemas import (
    ProviderStatus,
    ProvidersStatusResponse,
    ProviderTestRequest,
    ProviderTestResponse,
)
from services.vision_providers import (
    shared_vision_router,
    verify_gemini_model_connectivity,
)

router = APIRouter(tags=["Health & Providers"])


@router.get("/health")
async def health_check():
    return {"status": "ok", "service": "mizen-asset-vision-lab"}


@router.get("/providers/status", response_model=ProvidersStatusResponse)
async def get_providers_status(settings: Settings = Depends(get_settings)):
    telemetry = shared_vision_router.get_all_telemetry(settings)
    groq_t = telemetry["groq_vision"]
    gem_t = telemetry["gemini_vision"]

    groq_status = (
        "missing_key"
        if not settings.has_groq_key()
        else ("rate_limited" if groq_t.cooldown_remaining_s > 0 else "configured")
    )
    gem_status = (
        "missing_key"
        if not settings.has_gemini_key()
        else ("rate_limited" if gem_t.cooldown_remaining_s > 0 else "configured")
    )

    providers = [
        ProviderStatus(
            provider="groq_vision",
            label="Groq Vision (Principal)",
            configured=settings.has_groq_key(),
            model=settings.groq_vision_model,
            status=groq_status,
            message=(
                f"Pause quota ({groq_t.cooldown_remaining_s}s) — {settings.groq_vision_model}"
                if groq_status == "rate_limited"
                else (
                    f"Clé configurée ({settings.groq_vision_model})"
                    if settings.has_groq_key()
                    else "Clé GROQ_API_KEY manquante dans backend/.env"
                )
            ),
            cooldown_remaining_s=groq_t.cooldown_remaining_s,
            remaining_tokens=groq_t.remaining_tokens,
            tpm_limit=groq_t.tpm_limit,
            last_latency_ms=groq_t.last_latency_ms,
            last_error=groq_t.last_error,
        ),
        ProviderStatus(
            provider="gemini_vision",
            label="Google Gemini Vision (Secondaire)",
            configured=settings.has_gemini_key(),
            model=settings.gemini_vision_model,
            status=gem_status,
            message=(
                f"Pause quota ({gem_t.cooldown_remaining_s}s) — {settings.gemini_vision_model}"
                if gem_status == "rate_limited"
                else (
                    f"Clé configurée ({settings.gemini_vision_model})"
                    if settings.has_gemini_key()
                    else "Optionnel : ajoutez GEMINI_API_KEY dans backend/.env"
                )
            ),
            cooldown_remaining_s=gem_t.cooldown_remaining_s,
            last_latency_ms=gem_t.last_latency_ms,
            last_error=gem_t.last_error,
        ),
        ProviderStatus(
            provider="tavily",
            label="Tavily Search",
            configured=settings.has_tavily_key(),
            model=None,
            status="configured" if settings.has_tavily_key() else "missing_key",
            message=(
                "Clé configurée pour recherche web Tunisie"
                if settings.has_tavily_key()
                else "Clé TAVILY_API_KEY manquante dans backend/.env"
            ),
        ),
        ProviderStatus(
            provider="serpapi",
            label="SerpAPI Google (gl=tn)",
            configured=settings.has_serpapi_key(),
            model=None,
            status="configured" if settings.has_serpapi_key() else "missing_key",
            message=(
                "Clé configurée pour Google Tunisie & Marketplace indexé"
                if settings.has_serpapi_key()
                else "Clé SERPAPI_API_KEY manquante dans backend/.env"
            ),
        ),
    ]
    return ProvidersStatusResponse(providers=providers, demo_mode_available=True)


@router.post("/providers/test", response_model=ProviderTestResponse)
async def test_provider(
    req: ProviderTestRequest,
    settings: Settings = Depends(get_settings),
):
    start = time.perf_counter()

    if req.provider == "groq_vision":
        if not settings.has_groq_key():
            return ProviderTestResponse(
                provider="groq_vision",
                ok=False,
                status="missing_key",
                model_checked=settings.groq_vision_model,
                detail="GROQ_API_KEY non configurée dans backend/.env.",
            )
        try:
            client = AsyncGroq(
                api_key=settings.groq_api_key,
                timeout=settings.request_timeout_seconds,
            )
            models_resp = await client.models.list()
            model_ids = {m.id for m in getattr(models_resp, "data", [])}
            latency = int((time.perf_counter() - start) * 1000)
            if settings.groq_vision_model not in model_ids:
                return ProviderTestResponse(
                    provider="groq_vision",
                    ok=False,
                    status="error",
                    model_checked=settings.groq_vision_model,
                    detail=f"Clé valide, mais le modèle '{settings.groq_vision_model}' n'est pas listé sur votre compte Groq.",
                    latency_ms=latency,
                )
            return ProviderTestResponse(
                provider="groq_vision",
                ok=True,
                status="connected",
                model_checked=settings.groq_vision_model,
                detail=f"Connecté à Groq. Modèle vision '{settings.groq_vision_model}' vérifié.",
                latency_ms=latency,
            )
        except Exception as exc:
            msg = str(exc)
            is_auth = "401" in msg or "invalid_api_key" in msg.lower()
            return ProviderTestResponse(
                provider="groq_vision",
                ok=False,
                status="invalid_key" if is_auth else "error",
                model_checked=settings.groq_vision_model,
                detail="Clé GROQ_API_KEY invalide." if is_auth else f"Erreur Groq : {msg[:140]}",
            )

    if req.provider == "gemini_vision":
        ok, status_lbl, detail, latency = await verify_gemini_model_connectivity(
            settings
        )
        return ProviderTestResponse(
            provider="gemini_vision",
            ok=ok,
            status=status_lbl,  # type: ignore[arg-type]
            model_checked=settings.gemini_vision_model,
            detail=detail,
            latency_ms=latency,
        )

    if req.provider == "tavily":
        if not settings.has_tavily_key():
            return ProviderTestResponse(
                provider="tavily",
                ok=False,
                status="missing_key",
                detail="TAVILY_API_KEY non configurée dans backend/.env.",
            )
        try:
            client = TavilyClient(api_key=settings.tavily_api_key)
            client.search(query="tayara.tn machine", max_results=1)
            latency = int((time.perf_counter() - start) * 1000)
            return ProviderTestResponse(
                provider="tavily",
                ok=True,
                status="connected",
                detail="Connexion Tavily Search opérationnelle.",
                latency_ms=latency,
            )
        except Exception as exc:
            msg = str(exc)
            is_auth = "401" in msg or "unauthorized" in msg.lower() or "invalid" in msg.lower()
            return ProviderTestResponse(
                provider="tavily",
                ok=False,
                status="invalid_key" if is_auth else "error",
                detail="Clé TAVILY_API_KEY invalide." if is_auth else f"Erreur Tavily : {msg[:140]}",
            )

    if req.provider == "serpapi":
        if not settings.has_serpapi_key():
            return ProviderTestResponse(
                provider="serpapi",
                ok=False,
                status="missing_key",
                detail="SERPAPI_API_KEY non configurée dans backend/.env.",
            )
        try:
            async with httpx.AsyncClient(timeout=settings.request_timeout_seconds) as client:
                resp = await client.get(
                    "https://serpapi.com/account.json",
                    params={"api_key": settings.serpapi_api_key},
                )
                latency = int((time.perf_counter() - start) * 1000)
                if resp.status_code in (401, 403):
                    return ProviderTestResponse(
                        provider="serpapi",
                        ok=False,
                        status="invalid_key",
                        detail="Clé SERPAPI_API_KEY invalide.",
                        latency_ms=latency,
                    )
                resp.raise_for_status()
                return ProviderTestResponse(
                    provider="serpapi",
                    ok=True,
                    status="connected",
                    detail="Connexion SerpAPI Google (gl=tn) opérationnelle.",
                    latency_ms=latency,
                )
        except Exception as exc:
            return ProviderTestResponse(
                provider="serpapi",
                ok=False,
                status="error",
                detail=f"Erreur SerpAPI : {str(exc)[:140]}",
            )

    return ProviderTestResponse(
        provider=req.provider,
        ok=False,
        status="error",
        detail="Fournisseur inconnu.",
    )
