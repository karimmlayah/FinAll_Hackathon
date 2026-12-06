from __future__ import annotations

import re
from urllib.parse import urlsplit
from decimal import Decimal
from statistics import median
from typing import List, Tuple
from models.schemas import ConfirmedEquipmentInput, ExtractedOffer, MatchType
from services.category_validator import validate_offer_category_deterministically
from services.spec_comparator import (
    check_technical_comparability,
    extract_technical_specs,
    is_generic_catalogue_or_search_url,
)

RENTAL_KEYWORDS = ("location", "louer", "à louer", "par jour", "par mois", "كراء")
INSTALLMENT_KEYWORDS = (
    "par mois",
    "mensualité",
    "/mois",
    "facilité",
    "crédit",
    "شهريا",
)
SPARE_PART_KEYWORDS = (
    "pièce de rechange",
    "pièces détachées",
    "accessoire",
    "aiguille",
    "courroie",
    "bobine",
    "canette",
    "pied presseur",
    "lame seule",
    "charbon",
    "réparation",
    "قطع غيار",
)
BULK_LOT_KEYWORDS = ("lot de", "ensemble de", "pack de", "atelier complet")
FOREIGN_DOMAIN_HINTS = (".fr/", ".de/", ".es/", ".it/", ".uk/", "ebay.", "amazon.")
INTERNATIONAL_CONVERTED_DOMAINS = ("ubuy.tn", "desertcart.", "aliexpress.")
INTERNATIONAL_CONVERSION_MARKERS = (
    "uzs",
    "≈ €",
    "≈ $",
    "boutiques internationales",
    "livraison 5-9 jours",
    "shipping from",
    "international seller",
    "imported from",
)
TUNISIAN_LOCATION_MARKERS = (
    "tunis",
    "sfax",
    "sousse",
    "nabeul",
    "monastir",
    "bizerte",
    "ariana",
    "ben arous",
    "manouba",
    "kairouan",
    "gabès",
    "gabes",
    "médenine",
    "medenine",
    "mahdia",
    "béja",
    "beja",
    "jendouba",
    "kef",
    "siliana",
    "zaghouan",
    "kasserine",
    "sidi bouzid",
    "gafsa",
    "tozeur",
    "tataouine",
    "kébili",
    "kebili",
    "hammamet",
    "la marsa",
    "megrine",
    "rades",
    "+216",
    "تونس",
    "صفاقس",
    "سوسة",
    "المنستير",
    "نابل",
)


def _normalize(text: str | None) -> str:
    if not text:
        return ""
    return re.sub(r"[^a-z0-9\u0600-\u06ff]+", " ", text.lower()).strip()


def _detect_tunisian_seller(offer: ExtractedOffer) -> bool:
    blob = f"{offer.location or ''} {offer.title} {offer.price_evidence}".lower()
    return (urlsplit(offer.url).hostname or "").endswith(".tn") or any(marker in blob for marker in TUNISIAN_LOCATION_MARKERS)


def _detect_international_converted(offer: ExtractedOffer) -> bool:
    url_l = offer.url.lower()
    if any(dom in url_l for dom in INTERNATIONAL_CONVERTED_DOMAINS):
        return True
    blob = f"{offer.title} {offer.price_evidence}".lower()
    if any(marker in blob for marker in INTERNATIONAL_CONVERSION_MARKERS):
        return True
    if offer.original_currency and offer.original_currency.upper() not in ("TND", "DT", "MILLIMES"):
        return True
    return False


def _flag_price_discrepancies(accepted: List[ExtractedOffer]) -> None:
    """Flag unusually wide price spreads for manual review without auto-rejecting."""
    for cond in ("used", "new", "refurbished"):
        group = [
            o for o in accepted if o.condition == cond and o.price_tnd is not None
        ]
        if len(group) < 2:
            continue
        prices = sorted(float(o.price_tnd) for o in group if o.price_tnd is not None)
        med = median(prices)
        if med <= 0:
            continue
        ratio = prices[-1] / max(0.01, prices[0])
        for o in group:
            p = float(o.price_tnd or 0)
            deviation = abs(p - med) / med
            if ratio >= 2.2 or deviation >= 0.55:
                o.price_discrepancy_flag = True
                o.discrepancy_note = (
                    f"Écart de prix important vs médiane ({med:.0f} TND) — à vérifier manuellement."
                )


def filter_and_classify_offers(
    equipment: ConfirmedEquipmentInput,
    offers: List[ExtractedOffer],
) -> Tuple[List[ExtractedOffer], List[ExtractedOffer]]:
    """Classify offers into (accepted, rejected) with Tunisian verification & discrepancy flags."""
    accepted: List[ExtractedOffer] = []
    rejected: List[ExtractedOffer] = []
    seen_keys = set()

    target_brand = _normalize(equipment.brand)
    target_model = _normalize(equipment.model)

    for offer in offers:
        copy = offer.model_copy()
        text_blob = _normalize(f"{copy.title} {copy.price_evidence}")
        url_lower = copy.url.lower()

        copy.tunisian_seller_verified = _detect_tunisian_seller(copy)
        copy.is_international_converted = _detect_international_converted(copy)

        # 1. Currency check
        if copy.currency.upper() not in ("TND", "DT"):
            copy.match_type = "rejected"
            copy.rejection_reason = f"Devise étrangère exclue ({copy.currency})."
            rejected.append(copy)
            continue

        # 2. Foreign domain or international converted listing check
        if copy.verification_status != "user_provided_evidence":
            is_gen, gen_reason = is_generic_catalogue_or_search_url(copy.url, copy.title)
            if is_gen:
                copy.is_generic_listing_page = True
                copy.match_type = "rejected"
                copy.rejection_reason = (
                    gen_reason or "Page générique de catalogue/recherche exclue."
                )
                rejected.append(copy)
                continue
            foreign_reference = bool(copy.exchange_rate and copy.exchange_rate_source and copy.conversion_date and copy.source_country and copy.original_price)
            if not foreign_reference and any(hint in url_lower for hint in FOREIGN_DOMAIN_HINTS):
                copy.match_type = "rejected"
                copy.rejection_reason = "Annonce hors marché tunisien."
                rejected.append(copy)
                continue
            if copy.is_international_converted and not foreign_reference:
                copy.match_type = "rejected"
                copy.rejection_reason = (
                    "Annonce internationale avec conversion de devise (vendeur hors Tunisie)."
                )
                rejected.append(copy)
                continue

        # 3. Usable price & placeholder check (preserve ambiguous_currency for manual confirmation)
        if not copy.ambiguous_currency and (
            copy.price_tnd is None or copy.price_tnd <= Decimal("5")
        ):
            copy.match_type = "rejected"
            copy.rejection_reason = "Prix absent ou non crédible (ex: 1 DT)."
            rejected.append(copy)
            continue

        # 4. Rental / Installment / Spare parts / Bulk lot exclusions
        if any(kw in text_blob for kw in RENTAL_KEYWORDS):
            copy.match_type = "rejected"
            copy.rejection_reason = "Annonce de location exclue."
            rejected.append(copy)
            continue

        if any(kw in text_blob for kw in INSTALLMENT_KEYWORDS):
            copy.match_type = "rejected"
            copy.rejection_reason = "Prix en mensualité / facilité exclu."
            rejected.append(copy)
            continue

        if any(kw in text_blob for kw in SPARE_PART_KEYWORDS):
            copy.match_type = "rejected"
            copy.rejection_reason = "Pièce détachée ou accessoire exclu."
            rejected.append(copy)
            continue

        if any(kw in text_blob for kw in BULK_LOT_KEYWORDS) and equipment.quantity == 1:
            copy.match_type = "rejected"
            copy.rejection_reason = "Lot groupé exclu pour un équipement unitaire."
            rejected.append(copy)
            continue

        # 5. Cross-provider duplicate detection
        dedup_url = url_lower.split("?")[0].rstrip("/")
        dedup_key = (dedup_url, str(copy.price_tnd))
        title_price_key = (_normalize(copy.title), str(copy.price_tnd))
        if dedup_key in seen_keys or title_price_key in seen_keys:
            copy.match_type = "rejected"
            copy.rejection_reason = "Annonce en double supprimée (multi-fournisseurs)."
            rejected.append(copy)
            continue
        seen_keys.add(dedup_key)
        seen_keys.add(title_price_key)

        # 6. Mandatory Category Compatibility Gate (brand NEVER overrides incompatible category)
        cat_ok, detected_cat, cat_rej_reason, _uncertain = (
            validate_offer_category_deterministically(
                equipment, copy.title, copy.price_evidence, copy.url
            )
        )
        copy.product_category = detected_cat
        copy.product_name = copy.product_name or copy.title
        copy.category_compatible = cat_ok

        offer_brand = _normalize(copy.brand)
        offer_model = _normalize(copy.model)
        brand_match = bool(
            target_brand
            and (target_brand == offer_brand or target_brand in text_blob)
        )
        model_match = bool(
            target_model
            and (target_model == offer_model or target_model in text_blob)
        )
        copy.brand_match = brand_match
        copy.model_match = model_match

        if not cat_ok:
            copy.match_type = "rejected"
            copy.rejection_reason = (
                cat_rej_reason or "Catégorie incompatible ou non vérifiée."
            )
            rejected.append(copy)
            continue

        # 6b. Technical Comparability Profile Check (reject incompatible specs even if brand & category match)
        specs = extract_technical_specs(f"{copy.title} {copy.price_evidence}")
        copy.extracted_specs = specs
        spec_ok, spec_rej = check_technical_comparability(
            equipment, f"{copy.title} {copy.price_evidence}", specs
        )
        copy.specifications_compatible = spec_ok
        if not spec_ok:
            copy.match_type = "rejected"
            copy.rejection_reason = (
                spec_rej or "Spécifications techniques incompatibles."
            )
            rejected.append(copy)
            continue

        # 7. Strict Matching Tiers (V3)
        name_tokens = [t for t in _normalize(equipment.name).split() if len(t) > 3]
        overlap = sum(1 for tok in name_tokens if tok in text_blob)

        match_type: MatchType
        if target_brand and target_model and brand_match and model_match:
            match_type = "exact_model"
            copy.acceptance_reason = (
                f"Modèle exact vérifié ({equipment.brand} {equipment.model}, catégorie {detected_cat})."
            )
        elif brand_match or overlap >= 1:
            match_type = "comparable_model"
            copy.acceptance_reason = (
                f"Modèle comparable compatible (catégorie {detected_cat}"
                + (f", marque {equipment.brand}" if brand_match else "")
                + ")."
            )
        else:
            match_type = "weak_match"
            copy.acceptance_reason = (
                f"Correspondance faible (catégorie {detected_cat}, preuves limitées)."
            )

        copy.match_type = match_type
        accepted.append(copy)

    _flag_price_discrepancies(accepted)
    return accepted, rejected
