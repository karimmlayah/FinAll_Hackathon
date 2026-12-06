from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from typing import List, Tuple
from urllib.parse import urlparse
import httpx

from config import Settings
from models.schemas import ProviderSearchSummary, RawSearchResult


def _has_arabic(text: str) -> bool:
    return any("\u0600" <= ch <= "\u06FF" for ch in text)


async def search_serpapi_google(
    queries: List[str],
    settings: Settings,
) -> Tuple[List[RawSearchResult], ProviderSearchSummary]:
    if not settings.has_serpapi_key():
        return [], ProviderSearchSummary(
            provider="serpapi",
            label="SerpAPI Google Tunisie (gl=tn)",
            status="missing_key",
            results_count=0,
            note="Clé SERPAPI_API_KEY manquante.",
        )

    results: List[RawSearchResult] = []
    seen_urls = set()
    errors: List[str] = []
    rate_limited = False

    async with httpx.AsyncClient(timeout=settings.request_timeout_seconds) as client:
        async def _run_one(query: str) -> None:
            nonlocal rate_limited
            params = {
                "engine": "google",
                "q": query,
                "gl": "tn",
                "hl": "ar" if _has_arabic(query) else "fr",
                "num": 8,
                "api_key": settings.serpapi_api_key,
            }
            try:
                resp = await client.get("https://serpapi.com/search.json", params=params)
                if resp.status_code == 429:
                    rate_limited = True
                    errors.append("Limite de requêtes SerpAPI atteinte (429).")
                    return
                resp.raise_for_status()
                payload = resp.json()
                now_iso = datetime.now(timezone.utc).isoformat()
                for item in payload.get("organic_results", []):
                    url = item.get("link") or ""
                    if not url or url in seen_urls:
                        continue
                    seen_urls.add(url)
                    domain = urlparse(url).netloc.replace("www.", "")
                    results.append(
                        RawSearchResult(
                            title=item.get("title") or "Résultat Google Tunisie",
                            snippet=item.get("snippet") or "",
                            url=url,
                            source_provider="serpapi",
                            domain=domain,
                            query_used=query,
                            retrieved_at=now_iso,
                        )
                    )
            except Exception as exc:
                errors.append(type(exc).__name__)

        await asyncio.gather(*[_run_one(q) for q in queries[:3]])

    if rate_limited and not results:
        return [], ProviderSearchSummary(
            provider="serpapi",
            label="SerpAPI Google Tunisie (gl=tn)",
            status="rate_limited",
            results_count=0,
            note="Quota ou limite SerpAPI atteint.",
        )
    if errors and not results:
        return [], ProviderSearchSummary(
            provider="serpapi",
            label="SerpAPI Google Tunisie (gl=tn)",
            status="error",
            results_count=0,
            note=errors[0][:140],
        )

    return results, ProviderSearchSummary(
        provider="serpapi",
        label="SerpAPI Google Tunisie (gl=tn)",
        status="ok",
        results_count=len(results),
    )
