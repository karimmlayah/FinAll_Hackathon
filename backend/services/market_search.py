from __future__ import annotations

import asyncio
from urllib.parse import urlsplit
from services.product_evidence import product_excerpt
from services.equipment_profile import equipment_profile, search_levels
from services.international_prices import foreign_product_offers
from services.spec_comparator import is_generic_catalogue_or_search_url
import time
from datetime import datetime, timezone
from decimal import Decimal
from typing import Dict, List, Tuple

from config import Settings
from models.schemas import (
    AssetSearchResponse,
    ConfirmedEquipmentInput,
    ExtractedOffer,
    ProviderSearchSummary,
)
from services.market_cache import canonical_market_signature, shared_market_cache
from services.category_validator import semantic_validate_uncertain_offers
from services.matching_engine import filter_and_classify_offers
from services.page_fetcher import enrich_accessible_pages
from services.price_extractor import (
    extract_offers_hybrid,
)
from services.query_generator import (
    generate_exact_queries,
)
from services.sources.marketplace_source import search_facebook_marketplace_indexed
from services.sources.serpapi_source import search_serpapi_google
from services.sources.tavily_source import search_tavily

_TAVILY_SEM: asyncio.Semaphore | None = None
_SERPAPI_SEM: asyncio.Semaphore | None = None


def _get_tavily_sem(settings: Settings) -> asyncio.Semaphore:
    global _TAVILY_SEM
    if _TAVILY_SEM is None:
        _TAVILY_SEM = asyncio.Semaphore(max(1, settings.tavily_concurrency))
    return _TAVILY_SEM


def _get_serpapi_sem(settings: Settings) -> asyncio.Semaphore:
    global _SERPAPI_SEM
    if _SERPAPI_SEM is None:
        _SERPAPI_SEM = asyncio.Semaphore(max(1, settings.serpapi_concurrency))
    return _SERPAPI_SEM


async def _apply_semantic_review(
    equipment: ConfirmedEquipmentInput,
    accepted: List[ExtractedOffer],
    rejected: List[ExtractedOffer],
    settings: Settings,
) -> Tuple[List[ExtractedOffer], List[ExtractedOffer]]:
    kept = []
    for start in range(0, len(accepted), 4):
        group = accepted[start:start + 4]
        verdicts = await semantic_validate_uncertain_offers(equipment, group, settings)
        for offer in group:
            verdict = verdicts.get(offer.offer_id, {})
            if all(verdict.get(field) is True for field in (
                    "category_compatible", "specifications_compatible", "is_complete_equipment", "price_associated")):
                offer.acceptance_reason = str(verdict.get("reason") or "Compatibilité confirmée")
                if offer.match_type == "weak_match":
                    offer.match_type = "comparable_model"
                kept.append(offer)
            else:
                offer.match_type = "rejected"
                offer.rejection_reason = str(verdict.get("reason") or "semantic_review_unavailable")
                rejected.append(offer)
    return kept, rejected


def _demo_search_fixture(
    eq: ConfirmedEquipmentInput, queries: List[str]
) -> AssetSearchResponse:
    now_iso = datetime.now(timezone.utc).isoformat()
    demo_offers = [
        ExtractedOffer(
            offer_id="demo_off_1",
            title=f"[DÉMO] {eq.brand or 'Jack'} {eq.model or 'F4'} {eq.name} occasion",
            brand=eq.brand or "Jack",
            model=eq.model or "F4",
            price_tnd=Decimal("780.000"),
            currency="TND",
            original_price=Decimal("780.000"),
            original_currency="TND",
            condition="used",
            source="Tayara (Démo)",
            url="https://www.tayara.tn/demo-fixture-1",
            location="Tunis",
            listing_date=None,
            retrieved_at=now_iso,
            price_evidence="[MODE DÉMO] Exemple fictif : 780 DT bon état Tunis",
            price_source_type="search_snippet",
            tunisian_seller_verified=True,
            match_type="exact_model",
            verification_status="demo_fixture",
        ),
        ExtractedOffer(
            offer_id="demo_off_2",
            title=f"[DÉMO] {eq.brand or 'Jack'} {eq.model or 'F4'} peu utilisée",
            brand=eq.brand or "Jack",
            model=eq.model or "F4",
            price_tnd=Decimal("820.000"),
            currency="TND",
            original_price=Decimal("820.000"),
            original_currency="TND",
            condition="used",
            source="Cava.tn (Démo)",
            url="https://www.cava.tn/demo-fixture-2",
            location="Sfax",
            listing_date=None,
            retrieved_at=now_iso,
            price_evidence="[MODE DÉMO] Exemple fictif : 820 TND Sfax",
            price_source_type="page_content",
            tunisian_seller_verified=True,
            match_type="exact_model",
            verification_status="demo_fixture",
        ),
        ExtractedOffer(
            offer_id="demo_off_3",
            title=f"[DÉMO] {eq.brand or 'Jack'} {eq.model or 'F4'} atelier",
            brand=eq.brand or "Jack",
            model=eq.model or "F4",
            price_tnd=Decimal("750.000"),
            currency="TND",
            original_price=Decimal("750.000"),
            original_currency="TND",
            condition="used",
            source="Facebook Marketplace (Démo)",
            url="https://www.facebook.com/marketplace/item/demo-fixture-3",
            location="Monastir",
            listing_date=None,
            retrieved_at=now_iso,
            price_evidence="[MODE DÉMO] Exemple fictif : 750 DT Monastir",
            price_source_type="search_snippet",
            tunisian_seller_verified=True,
            match_type="exact_model",
            verification_status="demo_fixture",
        ),
        ExtractedOffer(
            offer_id="demo_off_4",
            title=f"[DÉMO] {eq.brand or 'Jack'} {eq.model or 'F4'} neuve garantie",
            brand=eq.brand or "Jack",
            model=eq.model or "F4",
            price_tnd=Decimal("1350.000"),
            currency="TND",
            original_price=Decimal("1350.000"),
            original_currency="TND",
            condition="new",
            source="Détaillant Tunisie (Démo)",
            url="https://www.primini.tn/demo-fixture-4",
            location="Tunis",
            listing_date=None,
            retrieved_at=now_iso,
            price_evidence="[MODE DÉMO] Prix neuf indicatif : 1350 TND",
            price_source_type="page_content",
            tunisian_seller_verified=True,
            match_type="exact_model",
            verification_status="demo_fixture",
        ),
    ]
    return AssetSearchResponse(
        equipment_id=eq.id,
        queries_executed=queries,
        provider_summaries=[
            ProviderSearchSummary(
                provider="demo_fixture",
                label="Mode Démonstration (données fictives)",
                status="ok",
                results_count=4,
                usable_offers_count=4,
                note="Résultats fictifs — activez les clés API pour la recherche réelle.",
            )
        ],
        raw_results_count=4,
        offers=demo_offers,
        rejected_offers=[],
        request_count=0,
        cache_hit=False,
        search_stage_used="demo_fixture",
        tunisian_verified_count=4,
        international_filtered_count=0,
        stage_timings_ms={"total_ms": 12},
        analysis_mode="demo_fixture",
    )


def _merge_provider_summaries(
    first: List[ProviderSearchSummary], second: List[ProviderSearchSummary]
) -> List[ProviderSearchSummary]:
    by_key: Dict[str, ProviderSearchSummary] = {}
    for s in first + second:
        if s.provider not in by_key:
            by_key[s.provider] = s.model_copy()
        else:
            existing = by_key[s.provider]
            existing.results_count += s.results_count
            if s.status == "ok":
                existing.status = "ok"
            if s.note and not existing.note:
                existing.note = s.note
    return list(by_key.values())


async def run_market_search_for_asset(
    equipment: ConfirmedEquipmentInput,
    settings: Settings,
    include_facebook_marketplace: bool = True,
    broaden_search: bool = False,
    max_api_budget: int | None = None,
    demo_mode: bool = False,
    search_mode: str = "fast",
) -> AssetSearchResponse:
    started = time.perf_counter()
    mode = "deep" if broaden_search or search_mode == "deep" else "fast"
    if demo_mode:
        return _demo_search_fixture(equipment, generate_exact_queries(equipment))
    simple = equipment.equipment_tier in ("manual_tool", "measuring_tool")
    budget = max(0, max_api_budget if max_api_budget is not None else
                 min(settings.default_search_api_budget, 3 if simple and mode == "fast" else 8))
    key = canonical_market_signature(equipment, mode, include_facebook_marketplace) + f":{budget}"
    cached = shared_market_cache.get(key)
    if cached:
        return cached[0].model_copy(update={"equipment_id": equipment.id, "cache_hit": True, "request_count": 0})
    identity = await equipment_profile(equipment, settings)
    comparison_equipment = equipment.model_copy(update={
        "name": f"{equipment.name} / {identity['fr']}",
        "specifications": {**(equipment.specifications or {}), "mounting": identity["mounting"]},
    })
    queries, trace, summaries, accepted, rejected, warnings = [], [], [], [], [], []
    attempts = 0
    seen = set()
    deterministic = llm = 0
    extraction_provider = None
    providers = []
    if settings.has_tavily_key():
        providers.append(("tavily", search_tavily, _get_tavily_sem(settings)))
    if settings.has_serpapi_key():
        providers.append(("serpapi", search_serpapi_google, _get_serpapi_sem(settings)))
    disabled = set()
    reasons = []
    for level, query in search_levels(identity, include_facebook_marketplace):
        available = [p for p in providers if p[0] not in disabled]
        if not available or attempts >= budget:
            break
        name, search, sem = available[attempts % len(available)]
        attempts += 1
        queries.append(" ".join(query.split()))
        try:
            async with sem:
                raw, summary = await asyncio.wait_for(search([queries[-1]], settings), timeout=12)
        except Exception as exc:
            raw = []
            summary = ProviderSearchSummary(provider=name, label=name, status="error", note=type(exc).__name__)
        if summary.status in ("rate_limited", "missing_key"):
            disabled.add(name)
        summaries = _merge_provider_summaries(summaries, [summary])
        entry = {"level": level, "query": queries[-1], "provider": name, "status": summary.status,
                 "note": summary.note, "urls": [r.url for r in raw]}
        trace.append(entry)
        raw = [r for r in raw if r.url not in seen]
        if not raw:
            continue
        raw = await enrich_accessible_pages(raw, max_pages=3, concurrency=settings.page_fetch_concurrency)
        seen.update(r.url for r in raw)
        entry["discovered_urls"] = [r.url for r in raw if r.url not in entry["urls"]]
        products = [r for r in raw if not is_generic_catalogue_or_search_url(r.url, r.title)[0]
                    and not (r.structured_metadata or {}).get("multiple_products")]
        entry["individual_pages"] = len(products)
        candidates, notes, d, l, provider = await extract_offers_hybrid(comparison_equipment, products, settings, search_mode=mode)
        candidates.extend(await foreign_product_offers(products))
        deterministic += d
        llm += l
        extraction_provider = provider or extraction_provider
        warnings.extend(notes)
        entry['extraction_warnings'] = notes
        by_url = {r.url: r for r in products}
        grounded, ungrounded = [], []
        for offer in candidates:
            source = by_url.get(offer.url)
            excerpt = product_excerpt(source, offer) if source else None
            description = (source.structured_metadata or {}).get("product_description", "") if source else ""
            hobby_scale = any(term in description.casefold() for term in ("aux amateurs", "hobbyist", "hobby use"))
            if hobby_scale and equipment.equipment_tier in ("stationary_machine", "industrial_machine") and not equipment.model:
                offer.match_type = "rejected"
                offer.rejection_reason = "professional_scale_unconfirmed"
                ungrounded.append(offer)
            elif excerpt:
                offer.price_evidence = excerpt
                grounded.append(offer)
            else:
                offer.match_type = "rejected"
                offer.rejection_reason = "product_price_association_unverified"
                ungrounded.append(offer)
        good, bad = filter_and_classify_offers(comparison_equipment, grounded)
        bad.extend(ungrounded)
        local_or_foreign = []
        for o in good:
            if o.ambiguous_currency or not o.raw_price_text or not (o.tunisian_seller_verified or o.exchange_rate):
                o.match_type = "rejected"
                o.rejection_reason = "currency_or_market_unverified"
                bad.append(o)
            else:
                o.source_country = o.source_country or "TN"
                local_or_foreign.append(o)
        good, bad = await _apply_semantic_review(comparison_equipment, local_or_foreign, bad, settings)
        entry["semantic_review_error"] = any((o.rejection_reason or "").startswith(("gemini_review_http_", "semantic_review_unavailable")) for o in bad)
        rejected.extend(bad)
        accepted.extend(good)
        sellers = {urlsplit(o.url).hostname for o in accepted if o.condition == "used" and o.source_country == "TN"}
        if len(sellers) >= 3:
            break
    independent = []
    identities = set()
    for offer in accepted:
        identity_key = (" ".join(offer.title.casefold().split()), offer.price_tnd, offer.source_country)
        if identity_key in identities:
            offer.match_type = "rejected"
            offer.rejection_reason = "duplicate_offer"
            rejected.append(offer)
        else:
            independent.append(offer)
            identities.add(identity_key)
    accepted = independent
    from services.matching_engine import _flag_price_discrepancies
    _flag_price_discrepancies([o for o in accepted if not o.is_international_converted])
    if not any(o.condition == "used" and not o.is_international_converted for o in accepted):
        if not providers:
            reasons.append("provider_keys_missing")
        for row in trace:
            if row["status"] != "ok":
                reasons.append(f"{row['provider']}.{row['status']}.{row['note'] or 'no_detail'}")
        if attempts >= budget:
            reasons.append("search_budget_exhausted")
        if not seen and providers:
            reasons.append("no_indexed_results")
        elif seen and not any(row.get("individual_pages") for row in trace):
            reasons.append("catalogue_only")
        elif seen and not (accepted or rejected):
            reasons.append("no_observed_product_price")
        reasons.extend(warnings)
        reasons.extend(o.rejection_reason for o in rejected if o.rejection_reason)
        reasons.extend(f"reference_only.{o.condition}" for o in accepted)
        trace.append({"level": 6, "status": "no_documented_used_value_adjustment"})
    result = AssetSearchResponse(equipment_id=equipment.id, identity=identity, queries_executed=queries,
        search_trace=trace, diagnostic_reasons=list(dict.fromkeys(reasons)), raw_results_count=len(seen),
        offers=accepted, rejected_offers=rejected, request_count=attempts, provider_summaries=summaries,
        search_mode=mode, search_stage_used="adaptive_broadened" if len(trace)>1 else "exact_only",
        deterministic_offers_count=deterministic, llm_offers_count=llm, extraction_provider_used=extraction_provider,
        extraction_warnings=warnings, tunisian_verified_count=sum(o.source_country=="TN" for o in accepted),
        international_filtered_count=sum(o.is_international_converted for o in rejected),
        cached_at=datetime.now(timezone.utc).isoformat(), analysis_mode="live_search",
        stage_timings_ms={"total_ms": round((time.perf_counter()-started)*1000)})
    if accepted and not any(r.get("semantic_review_error") for r in trace):
        shared_market_cache.set(key, equipment.name, result, settings.cache_ttl_seconds)
    return result
