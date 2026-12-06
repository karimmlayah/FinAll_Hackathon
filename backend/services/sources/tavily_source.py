from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from typing import List, Tuple
from urllib.parse import urlparse
from tavily import TavilyClient

from config import Settings
from models.schemas import ProviderSearchSummary, RawSearchResult

TUNISIAN_EQUIPMENT_DOMAINS = [
    "tayara.tn",
    "cava.tn",
    "primini.tn",
    "global-distribution.tn",
    "tunisianet.com.tn",
    "mytek.tn",
    "jumia.com.tn",
]


async def search_tavily(
    queries: List[str],
    settings: Settings,
) -> Tuple[List[RawSearchResult], ProviderSearchSummary]:
    if not settings.has_tavily_key():
        return [], ProviderSearchSummary(
            provider="tavily",
            label="Tavily (Tayara, Cava, Primini, détaillants TN)",
            status="missing_key",
            results_count=0,
            note="Clé TAVILY_API_KEY manquante.",
        )

    client = TavilyClient(api_key=settings.tavily_api_key)
    results: List[RawSearchResult] = []
    seen_urls = set()
    errors: List[str] = []

    async def _run_one(query: str) -> None:
        try:
            resp = await asyncio.wait_for(
                asyncio.to_thread(
                    client.search,
                    query=query,
                    search_depth="advanced",
                    max_results=6,
                ),
                timeout=settings.request_timeout_seconds,
            )
            now_iso = datetime.now(timezone.utc).isoformat()
            for item in resp.get("results", []):
                url = item.get("url") or ""
                if not url or url in seen_urls:
                    continue
                seen_urls.add(url)
                domain = urlparse(url).netloc.replace("www.", "")
                results.append(
                    RawSearchResult(
                        title=item.get("title") or "Annonce sans titre",
                        snippet=item.get("content") or "",
                        url=url,
                        source_provider="tavily",
                        domain=domain,
                        query_used=query,
                        retrieved_at=now_iso,
                    )
                )
        except asyncio.TimeoutError:
            errors.append("Délai dépassé sur Tavily")
        except Exception as exc:
            errors.append(type(exc).__name__)

    await asyncio.gather(*[_run_one(q) for q in queries[:3]])

    if errors and not results:
        return [], ProviderSearchSummary(
            provider="tavily",
            label="Tavily (Tayara, Cava, Primini, détaillants TN)",
            status="error",
            results_count=0,
            note=errors[0][:140],
        )

    return results, ProviderSearchSummary(
        provider="tavily",
        label="Tavily (Tayara, Cava, Primini, détaillants TN)",
        status="ok",
        results_count=len(results),
        note="Partiel" if errors else None,
    )
