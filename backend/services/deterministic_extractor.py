from __future__ import annotations

import re
from datetime import datetime, timezone
from decimal import Decimal
from typing import List, Optional, Tuple

from models.schemas import (
    ConfirmedEquipmentInput,
    ExtractedOffer,
    RawSearchResult,
)
from services.category_validator import validate_offer_category_deterministically
from services.currency_normalizer import (
    extract_price_fragment,
    normalize_tunisian_price,
)
from services.spec_comparator import (
    extract_technical_specs,
    is_generic_catalogue_or_search_url,
)

TUNISIAN_CITIES = (
    "tunis",
    "sfax",
    "sousse",
    "ariana",
    "ben arous",
    "nabeul",
    "monastir",
    "bizerte",
    "gabes",
    "gabès",
    "kairouan",
    "gafsa",
    "hammamet",
    "manouba",
    "medenine",
    "médenine",
)

_USED_WORDS = ("occasion", "usagé", "utilisé", "مستعمل", "مستعملة", "2eme main", "used", "bon état")
_NEW_WORDS = ("neuf", "neuve", "جديد", "جديدة", "new")
_REFURB_WORDS = ("reconditionné", "révisé", "refurbished")


def _infer_source_label(domain: str) -> str:
    d = domain.lower()
    if "tayara" in d:
        return "Tayara"
    if "cava" in d:
        return "Cava.tn"
    if "primini" in d:
        return "Primini"
    if "facebook" in d:
        return "Facebook Marketplace"
    if "global-distribution" in d:
        return "Global Distribution"
    if "tunisianet" in d:
        return "Tunisianet"
    if "mytek" in d:
        return "Mytek"
    if "bricodirect" in d:
        return "BricoDirect"
    return domain or "Web Tunisie"


def _infer_condition(text: str, meta_cond: Optional[str] = None) -> str:
    if meta_cond:
        explicit = {"usedcondition": "used", "newcondition": "new", "refurbishedcondition": "refurbished"}
        condition = explicit.get(meta_cond.lower().split("/")[-1])
        if condition:
            return condition
    combined = text.lower()
    if any(w in combined for w in _USED_WORDS) and any(w in combined for w in _NEW_WORDS):
        return "unknown"
    if "usedcondition" in combined or any(w in combined for w in _USED_WORDS):
        return "used"
    if "refurbished" in combined or any(w in combined for w in _REFURB_WORDS):
        return "refurbished"
    if "newcondition" in combined or any(w in combined for w in _NEW_WORDS):
        return "new"
    return "unknown"


def _infer_location(text: str) -> Optional[str]:
    low = text.lower()
    for city in TUNISIAN_CITIES:
        if city in low:
            return city.title()
    return None


def _identity_matches_equipment(
    equipment: ConfirmedEquipmentInput, title: str, text: str, url: str
) -> bool:
    """Reject unrelated categories/products even when the brand name matches."""
    cat_ok, _cat, _rej, _unc = validate_offer_category_deterministically(
        equipment, title, text, url
    )
    return cat_ok


def extract_deterministic_offers(
    equipment: ConfirmedEquipmentInput,
    raw_results: List[RawSearchResult],
) -> Tuple[List[ExtractedOffer], List[RawSearchResult]]:
    """
    Deterministic extraction first:
    1) Schema.org Product/Offer JSON-LD & meta tags from fetched HTML.
    2) Explicit currency-aware regex + currency_normalizer on page_excerpt / snippet.
    Returns (extracted_offers, remaining_results_for_llm).
    """
    extracted: List[ExtractedOffer] = []
    remaining: List[RawSearchResult] = []
    now_iso = datetime.now(timezone.utc).isoformat()

    for idx, res in enumerate(raw_results):
        is_gen, _ = is_generic_catalogue_or_search_url(res.url, res.title)
        if is_gen:
            continue

        combined_text = f"{res.title} {res.snippet} {res.page_excerpt or ''}"
        if not _identity_matches_equipment(equipment, res.title, combined_text, res.url):
            remaining.append(res)
            continue

        meta = res.structured_metadata or {}
        if meta.get("multiple_products"):
            continue
        frag: Optional[str] = None
        source_type = res.price_source_type

        # Reject multi-price category/listing snippets unless JSON-LD isolates one product
        if not meta.get("jsonld_price") and not meta.get("meta_price"):
            price_hits = re.findall(
                r"\b\d[\d\s.,]{1,10}\s*(?:tnd|dt|د\.ت|dinars?)\b",
                f"{res.title} {res.snippet}",
                flags=re.IGNORECASE,
            )
            if len(set(price_hits)) >= 2:
                remaining.append(res)
                continue

        # 1) Schema.org JSON-LD or product meta price
        raw_meta_price = meta.get("jsonld_price") or meta.get("meta_price")
        raw_meta_curr = meta.get("jsonld_currency") or meta.get("meta_currency")
        if raw_meta_price and raw_meta_curr:
            frag = f"{raw_meta_price} {raw_meta_curr}"
            source_type = "page_content"

        # 2) Explicit currency fragment in page_excerpt or snippet/title
        if not frag and res.page_excerpt:
            frag = extract_price_fragment(res.page_excerpt)
        if not frag:
            frag = extract_price_fragment(f"{res.title} {res.snippet}")

        if not frag:
            remaining.append(res)
            continue

        norm = normalize_tunisian_price(frag)
        if norm.ambiguous_currency or norm.normalized_price_tnd is None:
            # Keep for LLM or ambiguous handling if deterministic unit is unclear
            remaining.append(res)
            continue

        if norm.normalized_price_tnd <= Decimal("1"):
            remaining.append(res)
            continue

        cond = _infer_condition(
            combined_text,
            meta.get("jsonld_condition") or meta.get("meta_condition"),
        )
        loc = _infer_location(combined_text)
        brand = meta.get("jsonld_brand") or (
            equipment.brand
            if equipment.brand and equipment.brand.lower() in combined_text.lower()
            else None
        )
        model = (
            equipment.model
            if equipment.model and equipment.model.lower() in combined_text.lower()
            else None
        )

        extracted.append(
            ExtractedOffer(
                offer_id=f"det_{idx + 1:03d}_{abs(hash(res.url)) % 10000}",
                title=str(meta.get("jsonld_name") or res.title)[:180],
                brand=brand,
                model=model,
                price_tnd=norm.normalized_price_tnd,
                currency="TND",
                raw_price_text=norm.raw_price_text,
                original_price=norm.original_price,
                original_currency=norm.original_currency,
                currency_unit_status=norm.unit_status,
                ambiguous_currency=norm.ambiguous_currency,
                normalization_reason=f"[Déterministe] {norm.reason}",
                condition=cond,  # type: ignore[arg-type]
                source=_infer_source_label(res.domain),
                url=res.url,
                location=loc,
                listing_date=None,
                retrieved_at=res.retrieved_at or now_iso,
                price_evidence=f"{norm.raw_price_text} — {res.title} {meta.get('jsonld_name') or ''} {(res.page_excerpt or res.snippet)[:400]}",
                price_source_type=source_type,
                verification_status="source_observed",
            )
        )

    return extracted, remaining
