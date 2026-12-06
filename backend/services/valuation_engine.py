from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from statistics import median
from urllib.parse import urlsplit
from typing import List
from models.schemas import (
    AssetEstimateRequest,
    AssetValuation,
    BatchEstimateResponse,
    ConfidenceLevel,
    ExtractedOffer,
    ValuationEvidenceLevel,
    ValuationStatus,
)
from services.category_validator import validate_offer_category_deterministically
from services.matching_engine import _normalize
from services.spec_comparator import (
    check_technical_comparability,
    extract_technical_specs,
    is_generic_catalogue_or_search_url,
)


def _quantize_tnd(val: Decimal) -> Decimal:
    return val.quantize(Decimal("0.001"), rounding=ROUND_HALF_UP)


def _decimal_median(values: List[Decimal]) -> Decimal:
    sorted_vals = sorted(values)
    med = median(sorted_vals)
    return _quantize_tnd(Decimal(str(med)))


def estimate_single_asset(req: AssetEstimateRequest) -> AssetValuation:
    eq = req.equipment
    from services.equipment_profile import FALLBACK_TERMS
    translated = FALLBACK_TERMS.get(eq.name.lower())
    comparison_eq = eq.model_copy(update={"name": f"{eq.name} / {translated}"}) if translated else eq
    excluded = set(req.excluded_offer_ids)

    ambiguous_offers: List[ExtractedOffer] = [
        o
        for o in req.offers
        if o.offer_id not in excluded
        and not o.excluded_by_user
        and o.match_type != "rejected"
        and (o.ambiguous_currency or o.currency_unit_status == "ambiguous")
    ]

    # Revalidate category compatibility and deduplicate before computing any median
    seen_dedup = set()
    category_validated_offers: List[ExtractedOffer] = []
    for o in req.offers:
        if (
            o.offer_id in excluded
            or o.excluded_by_user
            or o.match_type == "rejected"
            or o.ambiguous_currency
            or o.currency_unit_status == "ambiguous"
            or o.price_tnd is None
            or o.price_tnd <= Decimal("0")
        ):
            continue
        cat_ok, _cat, _rej, _unc = validate_offer_category_deterministically(
            comparison_eq, o.title, o.price_evidence, o.url
        )
        if not cat_ok:
            continue
        if o.verification_status != "user_provided_evidence":
            is_gen, _ = is_generic_catalogue_or_search_url(o.url, o.title)
            if is_gen:
                continue
        specs = o.extracted_specs or extract_technical_specs(f"{o.title} {o.price_evidence}")
        spec_ok, _ = check_technical_comparability(eq, f"{o.title} {o.price_evidence}", specs)
        if not spec_ok:
            continue
        dedup_k = (_normalize(o.title), str(o.price_tnd))
        url_k = (o.url.lower().split("?")[0].rstrip("/"), str(o.price_tnd))
        if dedup_k in seen_dedup or url_k in seen_dedup:
            continue
        seen_dedup.add(dedup_k)
        seen_dedup.add(url_k)
        category_validated_offers.append(o)

    international_prices = [o.price_tnd for o in category_validated_offers
                            if o.is_international_converted and o.exchange_rate and o.exchange_rate_source
                            and o.conversion_date and o.original_price and o.source_country]
    active_offers = [o for o in category_validated_offers if not o.is_international_converted
                     and (o.original_currency or "TND").upper() in ("TND", "DT", "MILLIME", "MILLIMES")]

    # Strictly separate used, new, refurbished, and weak matches.
    # NEVER include condition == "unknown" in used or new medians.
    used_offers = [
        o
        for o in active_offers
        if o.condition == "used"
        and o.match_type in ("exact_model", "comparable_model")
    ]
    new_offers = [
        o
        for o in active_offers
        if o.condition == "new"
        and o.match_type in ("exact_model", "comparable_model")
    ]
    refurbished_offers = [
        o
        for o in active_offers
        if o.condition == "refurbished"
        and o.match_type in ("exact_model", "comparable_model")
    ]
    weak_match_count = sum(1 for o in active_offers if o.match_type == "weak_match")
    unknown_cond_offers = [
        o
        for o in active_offers
        if o.condition == "unknown"
        and o.match_type in ("exact_model", "comparable_model")
    ]
    unknown_cond_prices = [o.price_tnd for o in unknown_cond_offers if o.price_tnd is not None]
    indicative_unknown_med = _decimal_median(unknown_cond_prices) if unknown_cond_prices else None

    exact_match_used_count = sum(
        1 for o in used_offers if o.match_type == "exact_model"
    )
    comparable_match_used_count = sum(
        1 for o in used_offers if o.match_type == "comparable_model"
    )

    used_prices = [o.price_tnd for o in used_offers if o.price_tnd is not None]
    new_prices = [o.price_tnd for o in new_offers if o.price_tnd is not None]

    lowest_used = _quantize_tnd(min(used_prices)) if used_prices else None
    highest_used = _quantize_tnd(max(used_prices)) if used_prices else None
    median_used = _decimal_median(used_prices) if used_prices else None
    new_ref = _decimal_median(new_prices) if new_prices else None

    valid_used_count = len(used_prices)
    valid_new_count = len(new_prices)

    # Check for price discrepancies or inverted new vs used prices
    discrepancy_notes: List[str] = []
    if any(o.price_discrepancy_flag for o in active_offers):
        discrepancy_notes.append(
            "Écart de prix important détecté entre les annonces observées — vérification manuelle recommandée."
        )
    if median_used is not None and new_ref is not None and median_used > new_ref:
        discrepancy_notes.append(
            f"Attention : la médiane d'occasion ({median_used} TND) dépasse la référence neuf ({new_ref} TND)."
        )
    price_discrepancy_warning = (
        " ".join(discrepancy_notes) if discrepancy_notes else None
    )

    status: ValuationStatus
    estimated_unit: Decimal | None = None
    estimated_total: Decimal | None = None
    confidence: ConfidenceLevel
    explanation: str

    independent_domains = {urlsplit(o.url).hostname for o in used_offers}
    if valid_used_count >= 3 and len(independent_domains) >= 3 and median_used is not None:
        if price_discrepancy_warning:
            status = "limited_reference"
            confidence = "low"
            explanation = (
                f"{valid_used_count} annonces d'occasion trouvées, mais un écart de prix majeur nécessite "
                "une validation manuelle avant toute estimation automatique."
            )
        else:
            status = "valued"
            estimated_unit = median_used
            estimated_total = _quantize_tnd(median_used * Decimal(eq.quantity))
            confidence = "high" if exact_match_used_count >= 2 else "medium"
            explanation = (
                f"Médiane calculée sur {valid_used_count} annonces d'occasion comparables "
                f"({exact_match_used_count} modèle exact, {comparable_match_used_count} modèle comparable) "
                f"en Tunisie (fourchette {lowest_used} – {highest_used} TND)."
            )
    elif valid_used_count > 0:
        status = "limited_reference"
        confidence = "low"
        explanation = (
            f"Seulement {valid_used_count} référence(s) d'occasion trouvée(s). "
            "Trois sources indépendantes sont requises pour une estimation de marché."
        )
    elif len(unknown_cond_prices) >= 1 and indicative_unknown_med is not None and not price_discrepancy_warning:
        status = "limited_reference"
        confidence = "low"
        explanation = (
            f"Référence indicative basée sur {len(unknown_cond_prices)} annonce(s) compatible(s) "
            "sans précision neuf/occasion."
        )
    else:
        status = "insufficient_data"
        confidence = "low"
        if valid_new_count > 0:
            explanation = (
                f"Aucune offre d'occasion comparable trouvée ({valid_new_count} référence(s) neuve(s) observée(s)). "
                "Impossible d'estimer la valeur d'occasion sans données de marché."
            )
        else:
            explanation = (
                "Données de marché insuffisantes en Tunisie pour cet équipement. "
                "Utilisez « Élargir la recherche » ou importez une capture Marketplace."
            )

    condition_note = (
        f"État visible déclaré : {eq.visible_condition}. "
        "L'estimation suppose un état de fonctionnement comparable aux annonces observées (non testé techniquement)."
    )

    # Three distinct valuation evidence levels (never mix purchase, book, market, and declared)
    # Market estimates and unvalidated/declared values MUST NEVER be auto-transferred to accounting/scoring.
    evidence_level: ValuationEvidenceLevel = "none"
    evidence_source_label = "Aucune preuve de valeur suffisante"
    accounting_transfer_eligible = False

    if eq.manual_purchase_cost_tnd is not None and eq.documented_purchase_invoice_ref:
        evidence_level = "documented_purchase_value"
        evidence_source_label = (
            f"Facture / justificatif ({eq.documented_purchase_invoice_ref}) — validation comptable requise"
        )
        accounting_transfer_eligible = False
    elif status == "valued" and estimated_unit is not None:
        evidence_level = "market_estimated_value"
        evidence_source_label = (
            f"Marché tunisien vérifié ({valid_used_count} offres comparables) — indicatif non comptabilisé"
        )
        accounting_transfer_eligible = False
    elif eq.user_declared_value_tnd is not None:
        evidence_level = "user_declared_value"
        evidence_source_label = (
            "Valeur indicative déclarée par l'artisan (non vérifiée, non transférée au bilan/scoring)"
        )
        accounting_transfer_eligible = False

    return AssetValuation(
        equipment_id=eq.id,
        name=eq.name,
        brand=eq.brand,
        model=eq.model,
        quantity=eq.quantity,
        cropped_image_url=eq.cropped_image_url,
        cropped_thumbnail_url=eq.cropped_thumbnail_url,
        status=status,
        valid_used_offers_count=valid_used_count,
        valid_new_offers_count=valid_new_count,
        refurbished_offers_count=len(refurbished_offers),
        exact_match_used_count=exact_match_used_count,
        comparable_match_used_count=comparable_match_used_count,
        weak_match_count=weak_match_count,
        ambiguous_offers_count=len(ambiguous_offers),
        lowest_used_price_tnd=lowest_used,
        highest_used_price_tnd=highest_used,
        median_used_price_tnd=median_used,
        new_reference_price_tnd=new_ref,
        reference_types=[label for valid, label in (
            (bool(used_prices), confidence + "_confidence"), (bool(new_prices), "new_price_reference"),
            (bool(international_prices), "international_reference"), (bool(unknown_cond_prices), "unknown_condition_reference"),
            (not any((used_prices, new_prices, international_prices, unknown_cond_prices)), "unavailable")
        ) if valid],
        unknown_condition_reference_tnd=indicative_unknown_med,
        international_reference_tnd=_decimal_median(international_prices) if international_prices else None,
        estimated_unit_value_tnd=estimated_unit,
        estimated_total_value_tnd=estimated_total,
        original_purchase_cost_tnd=eq.manual_purchase_cost_tnd,
        accounting_book_value_tnd=eq.manual_book_value_tnd,
        user_declared_value_tnd=eq.user_declared_value_tnd,
        documented_purchase_invoice_ref=eq.documented_purchase_invoice_ref,
        evidence_level=evidence_level,
        evidence_source_label=evidence_source_label,
        accounting_transfer_eligible=accounting_transfer_eligible,
        can_continue_onboarding=True,
        confidence=confidence,
        price_discrepancy_warning=price_discrepancy_warning,
        condition_note=condition_note,
        explanation=explanation,
        valued_at=datetime.now(timezone.utc).isoformat(),
        used_offers=used_offers,
        new_offers=new_offers,
        refurbished_offers=refurbished_offers,
        ambiguous_offers=ambiguous_offers,
    )


def estimate_inventory_batch(
    items: List[AssetEstimateRequest],
    total_detected: int | None = None,
) -> BatchEstimateResponse:
    valuations = [estimate_single_asset(item) for item in items]
    confirmed_count = len(valuations)
    valued_items = [
        v
        for v in valuations
        if v.status == "valued" and v.estimated_total_value_tnd is not None
    ]
    total_value = sum(
        (
            v.estimated_total_value_tnd
            for v in valued_items
            if v.estimated_total_value_tnd is not None
        ),
        start=Decimal("0.000"),
    )
    total_value = _quantize_tnd(total_value)
    coverage = (len(valued_items) / confirmed_count * 100.0) if confirmed_count else 0.0

    return BatchEstimateResponse(
        valuations=valuations,
        total_detected=total_detected if total_detected is not None else confirmed_count,
        total_confirmed=confirmed_count,
        total_valued=len(valued_items),
        awaiting_valuation=confirmed_count - len(valued_items),
        total_estimated_market_value_tnd=total_value,
        market_data_coverage_pct=round(coverage, 1),
    )
