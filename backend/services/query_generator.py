from __future__ import annotations

from typing import List
from models.schemas import ConfirmedEquipmentInput
from services.category_validator import (
    CATEGORY_TAXONOMY,
    get_category_negative_keywords,
    resolve_target_category_key,
)

ARABIC_CATEGORY_TERMS = {
    "couture": "ماكينة خياطة",
    "menuiserie": "آلة نجارة",
    "soudure": "ماكينة لحام",
    "boulangerie": "فرن مهني",
    "froid": "ثلاجة مهنية",
    "pneumatique": "ضاغط هواء كمبريسور",
    "outillage": "أدوات مهنية",
    "informatique": "حاسوب مهني",
}

FRENCH_EQUIPMENT_ALIASES = {
    "air compressor": "Compresseur air",
    "orbital sander": "Ponceuse orbitale",
    "cordless drill": "Perceuse sans fil",
    "jigsaw": "Scie sauteuse",
    "bandsaw": "Scie à ruban",
    "scroll saw": "Scie à chantourner",
    "table saw": "Scie sur table",
    "drill press": "Perceuse à colonne",
    "angle grinder": "Meuleuse d'angle",
}


def _dedup_limit(queries: List[str], max_queries: int) -> List[str]:
    seen = set()
    out: List[str] = []
    for q in queries:
        norm = " ".join(q.split())
        if norm and norm.lower() not in seen:
            seen.add(norm.lower())
            out.append(norm)
        if len(out) >= max_queries:
            break
    return out


def _category_prefix(equipment: ConfirmedEquipmentInput) -> str:
    name_l = equipment.name.strip().lower()
    if name_l in FRENCH_EQUIPMENT_ALIASES:
        return FRENCH_EQUIPMENT_ALIASES[name_l]
    cat_key = resolve_target_category_key(equipment)
    if cat_key and cat_key in CATEGORY_TAXONOMY:
        qterms = CATEGORY_TAXONOMY[cat_key].get("query_terms")
        if qterms:
            return qterms[0]
    return equipment.name.strip()


def generate_exact_queries(
    equipment: ConfirmedEquipmentInput, max_queries: int = 4
) -> List[str]:
    """
    Stage 1: Every query MUST preserve the equipment category.
    Never generate brand-only queries (e.g. 'Hyundai occasion Tunisie').
    """
    brand = (equipment.brand or "").strip()
    model = (equipment.model or "").strip()
    cat_term = _category_prefix(equipment)
    neg_str = " ".join(get_category_negative_keywords(equipment))
    ar_term = ARABIC_CATEGORY_TERMS.get(equipment.category.strip().lower(), cat_term)

    queries: List[str] = []
    if brand and model:
        queries.append(f"{cat_term} {brand} {model} Tunisie prix {neg_str}".strip())
        queries.append(f"{cat_term} {brand} occasion Tunisie DT {neg_str}".strip())
        queries.append(f"{ar_term} {brand} {model} تونس للبيع".strip())
        queries.append(f"site:facebook.com/groups {cat_term} {brand} {model} Tunisie".strip())
    elif brand:
        queries.append(f"{cat_term} {brand} Tunisie prix TND {neg_str}".strip())
        queries.append(f"{cat_term} {brand} occasion Tunisie DT {neg_str}".strip())
        queries.append(f"{ar_term} {brand} مستعملة تونس للبيع".strip())
        queries.append(f"site:facebook.com/groups {cat_term} {brand} Tunisie".strip())
    else:
        queries.append(f"{cat_term} occasion Tunisie prix TND {neg_str}".strip())
        queries.append(f"{cat_term} neuf Tunisie prix TND {neg_str}".strip())
        queries.append(f"{ar_term} مستعملة تونس للبيع".strip())
        queries.append(f"site:facebook.com/groups {cat_term} Tunisie prix".strip())

    return _dedup_limit(queries, max_queries)


def generate_broadened_queries(
    equipment: ConfirmedEquipmentInput, max_queries: int = 4
) -> List[str]:
    """Stage 2: Multilingual & Tunisian terminology, always keeping the equipment category."""
    brand = (equipment.brand or "").strip()
    cat_term = _category_prefix(equipment)
    cat_key = resolve_target_category_key(equipment)
    neg_str = " ".join(get_category_negative_keywords(equipment))
    ar_term = ARABIC_CATEGORY_TERMS.get(equipment.category.strip().lower(), cat_term)

    synonyms = (
        list(CATEGORY_TAXONOMY[cat_key]["query_terms"])
        if cat_key and cat_key in CATEGORY_TAXONOMY
        else [cat_term]
    )

    queries: List[str] = []
    if brand:
        queries.append(f"{synonyms[0]} {brand} occasion Tunisie tayara cava {neg_str}".strip())
        queries.append(f"{synonyms[0]} {brand} neuf Tunisie prix {neg_str}".strip())
        queries.append(f"{ar_term} {brand} تونس السعر د.ت".strip())
    else:
        queries.append(f"{synonyms[0]} occasion Tunisie tayara materieltunisie {neg_str}".strip())
        queries.append(f"{ar_term} تونس السعر".strip())

    if len(synonyms) > 1:
        queries.append(f"{synonyms[1]} {brand} Tunisie prix {neg_str}".strip())

    return _dedup_limit(queries, max_queries)


def generate_market_queries(
    equipment: ConfirmedEquipmentInput, max_queries: int = 5
) -> List[str]:
    exact = generate_exact_queries(equipment, max_queries=3)
    broad = generate_broadened_queries(equipment, max_queries=2)
    return _dedup_limit(exact + broad, max_queries)
