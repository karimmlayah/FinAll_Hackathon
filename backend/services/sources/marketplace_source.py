from __future__ import annotations

from datetime import datetime, timezone
from typing import List, Tuple
import httpx

from config import Settings
from models.schemas import ConfirmedEquipmentInput, ProviderSearchSummary, RawSearchResult


async def search_facebook_marketplace_indexed(
    equipment: ConfirmedEquipmentInput,
    settings: Settings,
) -> Tuple[List[RawSearchResult], ProviderSearchSummary]:
    """Search publicly Google-indexed Facebook Marketplace listings via SerpAPI.
    Never bypasses authentication, CAPTCHAs, or platform protections.
    """
    if not settings.has_serpapi_key():
        return [], ProviderSearchSummary(
            provider="facebook_marketplace",
            label="Facebook Marketplace (annonces indexées)",
            status="missing_key",
            results_count=0,
            note="Nécessite SERPAPI_API_KEY. Utilisez l'import manuel de capture si besoin.",
        )

    ref = " ".join(p for p in [equipment.brand or "", equipment.model or ""] if p).strip()
    base = ref if ref else equipment.name
    query = f"site:facebook.com/marketplace/item {base} Tunisie prix"

    results: List[RawSearchResult] = []
    try:
        async with httpx.AsyncClient(timeout=settings.request_timeout_seconds) as client:
            resp = await client.get(
                "https://serpapi.com/search.json",
                params={
                    "engine": "google",
                    "q": query,
                    "gl": "tn",
                    "hl": "fr",
                    "num": 6,
                    "api_key": settings.serpapi_api_key,
                },
            )
            if resp.status_code == 429:
                return [], ProviderSearchSummary(
                    provider="facebook_marketplace",
                    label="Facebook Marketplace (annonces indexées)",
                    status="rate_limited",
                    results_count=0,
                    note="Limite SerpAPI atteinte. Utilisez l'import de capture.",
                )
            resp.raise_for_status()
            payload = resp.json()
            now_iso = datetime.now(timezone.utc).isoformat()
            for item in payload.get("organic_results", []):
                url = item.get("link") or ""
                if "facebook.com/marketplace" not in url:
                    continue
                results.append(
                    RawSearchResult(
                        title=item.get("title") or "Annonce Facebook Marketplace",
                        snippet=item.get("snippet") or "",
                        url=url,
                        source_provider="facebook_marketplace",
                        domain="facebook.com",
                        query_used=query,
                        retrieved_at=now_iso,
                    )
                )
    except Exception as exc:
        return [], ProviderSearchSummary(
            provider="facebook_marketplace",
            label="Facebook Marketplace (annonces indexées)",
            status="unavailable",
            results_count=0,
            note=f"Source indisponible ({str(exc)[:90]}). Import manuel disponible.",
        )

    note = (
        None
        if results
        else "Aucune annonce publique indexée trouvée (Marketplace peut nécessiter une connexion)."
    )
    return results, ProviderSearchSummary(
        provider="facebook_marketplace",
        label="Facebook Marketplace (annonces indexées)",
        status="ok" if results else "unavailable",
        results_count=len(results),
        note=note,
    )
