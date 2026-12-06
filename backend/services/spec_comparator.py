from __future__ import annotations

import re
from typing import Dict, Optional, Tuple
from urllib.parse import urlparse

from models.schemas import ConfirmedEquipmentInput
from services.category_validator import resolve_target_category_key

_GENERIC_URL_PATTERNS = (
    "/listing/",
    "/liste-produit/",
    "/liste-",
    "/explore/",
    "/category/",
    "/categorie/",
    "/categories/",
    "/keyword/",
    "/search",
    "/recherche",
    "/marque/",
    "/brand/",
    "/achat/",
    "/cat/",
    "/boutique",
    "/catalogue",
    "/tag/",
    "/c/",
    "/s/",
)

_GENERIC_QUERY_PARAMS = ("page=", "orderby=", "filter_", "query=", "q=", "sort=", "action=search")

_GENERIC_TITLE_MARKERS = (
    "comparer les offres",
    "comparer les meilleurs",
    "boutique & promos",
    "acheter et vendre",
    "petites annonces",
    "toutes les annonces",
    "recherche :",
)


def is_generic_catalogue_or_search_url(url: str, title: str = "") -> Tuple[bool, Optional[str]]:
    """
    Strictly detect generic catalogue, brand, category, and search pages.
    Returns (is_generic, reason).
    """
    if not url:
        return True, "URL absente."
    low_url = url.lower().strip()
    if "demo-fixture-" in low_url:
        return False, None

    parsed = urlparse(low_url)
    path = parsed.path or "/"
    query = parsed.query or ""

    # Social media posts (Instagram/TikTok) lack structured product verification
    if any(soc in parsed.netloc for soc in ("instagram.com", "tiktok.com")):
        return True, "Publication réseau social non structurée (exclue)."

    # Facebook Marketplace search/category URLs vs individual /marketplace/item/<id>
    if "facebook.com" in parsed.netloc:
        if "/marketplace/item/" in path or "/groups/" in path and "/posts/" in path:
            return False, None
        return True, "Page générique de recherche Facebook Marketplace (non individuelle)."

    # Root homepage
    if path in ("", "/"):
        return True, "Page d'accueil générique (non produit individuel)."

    if any(p in path for p in _GENERIC_URL_PATTERNS):
        return True, "Page générique de catégorie, marque ou résultats de recherche."

    if any(qp in query for qp in _GENERIC_QUERY_PARAMS) or re.search(r"/page-\d+", path):
        return True, "Page paginée ou filtrée de catalogue (non produit individuel)."

    low_title = (title or "").lower()
    if any(m in low_title for m in _GENERIC_TITLE_MARKERS) or re.search(r"\bpage\s+\d+\b", low_title):
        return True, "Titre de page catalogue/comparateur générique."

    return False, None


def extract_technical_specs(text: str) -> Dict[str, str]:
    """Extract only explicitly present technical specifications from text (never invent)."""
    low = (text or "").lower()
    specs: Dict[str, str] = {}

    m_cap = re.search(r"\b(\d{1,4})\s*(?:l|litres?|liter)\b", low)
    if m_cap:
        specs["capacity_l"] = m_cap.group(1)

    m_bar = re.search(r"\b(\d{1,2}(?:[.,]\d)?)\s*bars?\b", low)
    if m_bar:
        specs["pressure_bar"] = m_bar.group(1).replace(",", ".")

    m_volt = re.search(r"\b(\d{1,2}(?:[.,]\d)?)\s*v(?:olts?)?\b", low)
    if m_volt:
        specs["voltage_v"] = m_volt.group(1).replace(",", ".")

    m_watt = re.search(r"\b(\d{3,5})\s*w(?:atts?)?\b", low)
    if m_watt:
        specs["power_w"] = m_watt.group(1)

    m_hp = re.search(r"\b(\d+(?:[.,]\d)?)\s*(?:hp|cv|ch)\b", low)
    if m_hp:
        specs["power_hp"] = m_hp.group(1).replace(",", ".")

    m_blade = re.search(r"\b(115|125|150|165|185|190|210|230|250|254|305|315)\s*mm\b", low)
    if m_blade:
        specs["diameter_mm"] = m_blade.group(1)

    m_amp = re.search(r"\b(\d{2,3})\s*a(?:mp(?:ère)?s?)?\b", low)
    if m_amp:
        specs["current_a"] = m_amp.group(1)

    if any(w in low for w in ("sans fil", "cordless", "batterie", "li-ion")):
        specs["power_source"] = "cordless"
    elif any(w in low for w in ("filaire", "220v", "230v", "380v", "triphasé")):
        specs["power_source"] = "corded"

    return specs


def check_technical_comparability(
    equipment: ConfirmedEquipmentInput,
    offer_text: str,
    offer_specs: Dict[str, str],
) -> Tuple[bool, Optional[str]]:
    """
    Validate technical comparability within the same category.
    Rejects technically incompatible products even if category and brand match.
    """
    cat_key = resolve_target_category_key(equipment)
    target_text = f"{equipment.name} {equipment.model or ''}".lower()
    target_specs = dict(equipment.specifications or {})
    if not target_specs:
        target_specs = extract_technical_specs(target_text)

    low_offer = (offer_text or "").lower()

    if cat_key == "air_compressor":
        if any(m in low_offer for m in ("mini compresseur", "12v", "allume-cigare", "gonfleur pneu")):
            return False, "Mini compresseur 12V automobile incompatible avec un compresseur d'atelier."
        if "à vis" in low_offer and "à vis" not in target_text and "screw" not in target_text:
            return False, "Compresseur industriel à vis incompatible avec un compresseur à piston/atelier."
        if "capacity_l" in target_specs and "capacity_l" in offer_specs:
            try:
                t_cap = float(target_specs["capacity_l"])
                o_cap = float(offer_specs["capacity_l"])
            except (TypeError, ValueError):
                return False, "Capacité cuve non vérifiable."
            if max(t_cap, o_cap) / max(1, min(t_cap, o_cap)) >= 3.0:
                return False, f"Capacité cuve incompatible ({o_cap}L vs {t_cap}L)."

    elif cat_key == "drill":
        if ("sans fil" in target_text or "cordless" in target_text) and any(
            c in low_offer for c in ("filaire", "gsb 400", "gsb 13", "400w", "500w", "600w")
        ):
            return False, "Perceuse filaire incompatible avec une perceuse sans fil."
        if "à colonne" in low_offer and "colonne" not in target_text:
            return False, "Perceuse à colonne stationnaire incompatible avec une perceuse portative."
        if "sds max" in low_offer and "sds" not in target_text:
            return False, "Marteau perforateur SDS-Max incompatible avec une perceuse-visseuse."
        if "voltage_v" in target_specs and "voltage_v" in offer_specs:
            try:
                tv = float(target_specs["voltage_v"])
                ov = float(offer_specs["voltage_v"])
            except (TypeError, ValueError):
                return False, "Tension non vérifiable."
            if abs(tv - ov) >= 12.0:
                return False, f"Tension incompatible ({ov}V vs {tv}V)."

    elif cat_key == "sander":
        if "polisseuse" in low_offer and "polisseuse" not in target_text:
            return False, "Polisseuse rotative incompatible avec une ponceuse orbitale/excentrique."
        if "girafe" in low_offer and "girafe" not in target_text:
            return False, "Ponceuse girafe murale incompatible avec une ponceuse orbitale."
        if "à bande" in low_offer and "orbit" in target_text:
            return False, "Ponceuse à bande incompatible avec une ponceuse orbitale."

    elif cat_key == "saw":
        is_table_target = any(w in target_text for w in ("table", "sur table", "format"))
        is_miter_target = any(w in target_text for w in ("miter", "onglet", "radiale"))
        is_band_target = any(w in target_text for w in ("band", "ruban"))
        if is_table_target:
            if any(w in low_offer for w in ("sauteuse", "jigsaw", "à main", "sabre", "circulaire portative", "110 volts", "scie à béton", "scie a beton")):
                return False, "Scie portative ou de chantier béton incompatible avec une scie sur table."
            if "ruban" in low_offer or "bandsaw" in low_offer:
                return False, "Scie à ruban incompatible avec une scie sur table."
        if is_miter_target and any(w in low_offer for w in ("sabre", "à sabre", "sauteuse", "ruban")):
            return False, "Scie sabre/sauteuse incompatible avec une scie à onglet radiale."
        if is_band_target and any(w in low_offer for w in ("sauteuse", "sabre", "onglet")):
            return False, "Scie portative incompatible avec une scie à ruban."
        if "sauteuse" in target_text and any(w in low_offer for w in ("sur table", "à ruban", "à onglet")):
            return False, "Scie stationnaire incompatible avec une scie sauteuse."

    elif cat_key == "sewing_machine":
        if "surjeteuse" in low_offer and "surjeteuse" not in target_text:
            return False, "Surjeteuse incompatible avec une piqueuse plate."
        if "brodeuse" in low_offer and "brodeuse" not in target_text:
            return False, "Machine à broder incompatible avec une piqueuse plate."

    return True, None
