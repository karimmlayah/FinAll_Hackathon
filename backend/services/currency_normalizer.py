from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Literal, Optional
from pydantic import BaseModel

UnitStatus = Literal["confirmed", "inferred", "ambiguous"]

ARABIC_DIGITS_TRANS = str.maketrans("٠١٢٣٤٥٦٧٨٩٫٬", "0123456789.,")

MILLIME_PATTERN = re.compile(
    r"(millimes?|mil\.?|مليمات|مليم|مل)\b", re.IGNORECASE
)
TND_PATTERN = re.compile(
    r"(tnd|d\.?\s*t\.?|dinars?|د\.?\s*ت|دينار|دنانير)", re.IGNORECASE
)
FOREIGN_CURRENCY_PATTERN = re.compile(
    r"(€|eur|euros?|\$|usd|dollars?|uzs|£|gbp)", re.IGNORECASE
)


class NormalizationResult(BaseModel):
    raw_price_text: str
    normalized_price_tnd: Optional[Decimal] = None
    original_price: Optional[Decimal] = None
    original_currency: Optional[str] = None
    unit_status: UnitStatus
    ambiguous_currency: bool
    reason: str


def _quantize_3(val: Decimal) -> Decimal:
    return val.quantize(Decimal("0.001"), rounding=ROUND_HALF_UP)


def _to_ascii_digits(text: str) -> str:
    return text.translate(ARABIC_DIGITS_TRANS)


def extract_price_fragment(text: str) -> Optional[str]:
    """Extract the most relevant price+unit substring from a snippet/evidence string."""
    cleaned = _to_ascii_digits(text)
    amount = r"(?<![\d.,])(?:\d{1,3}(?:[ \u00a0.,]\d{3})+|\d+)(?:[.,]\d{1,3})?(?![\d.,]\d)"
    unit = r"(?:tnd|d\.?\s*t\.?|dinars?|millimes?|mil\.?|د\.?\s*ت|دينار|مليمات|مليم|مل|€|eur|\$|usd)"
    patterns = [rf"{amount}\s*{unit}", rf"{unit}\s*{amount}"]
    for pat in patterns:
        m = re.search(pat, cleaned, re.IGNORECASE)
        if m:
            return " ".join(m.group(0).split())
    return None


def _parse_number_token(num_str: str, decimal_comma_confirmed: bool) -> tuple[Optional[Decimal], bool]:
    """Parse French/Tunisian numeric token. Returns (Decimal, is_ambiguous)."""
    s = num_str.replace("\u00a0", " ").strip()
    s = re.sub(r"\s+", " ", s)

    # Case 1: Space thousands separator, e.g. "1 200,000" or "1 200.500" or "1 200"
    if " " in s:
        no_space = s.replace(" ", "")
        if "," in no_space and "." not in no_space:
            no_space = no_space.replace(",", ".")
        try:
            return Decimal(no_space), False
        except InvalidOperation:
            return None, True

    # Case 2: Both '.' and ',' present -> e.g. "1.200,000" (EU/TN) or "1,200.000" (US)
    if "." in s and "," in s:
        if s.rfind(",") > s.rfind("."):
            normalized = s.replace(".", "").replace(",", ".")
        else:
            normalized = s.replace(",", "")
        try:
            return Decimal(normalized), False
        except InvalidOperation:
            return None, True

    # Case 3: Only comma present
    if "," in s:
        parts = s.split(",")
        if len(parts) == 2:
            int_p, frac_p = parts
            if len(frac_p) in (1, 2):
                try:
                    return Decimal(f"{int_p}.{frac_p}"), False
                except InvalidOperation:
                    return None, True
            if len(frac_p) == 3:
                if decimal_comma_confirmed:
                    try:
                        return Decimal(f"{int_p}.{frac_p}"), False
                    except InvalidOperation:
                        return None, True
                return None, True
        # Multiple commas like 1,200,000
        try:
            return Decimal(s.replace(",", "")), False
        except InvalidOperation:
            return None, True

    # Case 4: Only dot present
    if "." in s:
        parts = s.split(".")
        if len(parts) == 2:
            int_p, frac_p = parts
            if len(frac_p) in (1, 2, 3):
                try:
                    return Decimal(f"{int_p}.{frac_p}"), False
                except InvalidOperation:
                    return None, True
        try:
            return Decimal(s.replace(".", "")), False
        except InvalidOperation:
            return None, True

    # Case 5: Plain integer
    try:
        return Decimal(s), False
    except InvalidOperation:
        return None, True


def normalize_tunisian_price(
    raw_text: str,
    *,
    decimal_comma_confirmed: bool = True,
    source_uses_millimes: bool = False,
) -> NormalizationResult:
    """Deterministically normalize Tunisian dinar / millime prices using Decimal."""
    raw_clean = " ".join((raw_text or "").split())
    if not raw_clean:
        return NormalizationResult(
            raw_price_text="",
            normalized_price_tnd=None,
            unit_status="ambiguous",
            ambiguous_currency=True,
            reason="Texte de prix vide.",
        )

    ascii_text = _to_ascii_digits(raw_clean)

    # Check foreign currency first
    foreign_match = FOREIGN_CURRENCY_PATTERN.search(ascii_text)
    if foreign_match and not TND_PATTERN.search(ascii_text) and not MILLIME_PATTERN.search(ascii_text):
        num_m = re.search(r"\d[\d\s.,]*", ascii_text)
        orig = None
        if num_m:
            orig, _ = _parse_number_token(num_m.group(0), decimal_comma_confirmed)
        return NormalizationResult(
            raw_price_text=raw_clean,
            normalized_price_tnd=None,
            original_price=orig,
            original_currency=foreign_match.group(1).upper(),
            unit_status="confirmed",
            ambiguous_currency=False,
            reason=f"Devise étrangère détectée ({foreign_match.group(1).upper()}) — non convertie en TND.",
        )

    has_millimes = bool(MILLIME_PATTERN.search(ascii_text))
    has_tnd = bool(TND_PATTERN.search(ascii_text))

    num_match = re.search(r"\d[\d\s\u00a0.,]*\d|\d+", ascii_text)
    if not num_match:
        return NormalizationResult(
            raw_price_text=raw_clean,
            normalized_price_tnd=None,
            unit_status="ambiguous",
            ambiguous_currency=True,
            reason="Aucun montant numérique exploitable trouvé.",
        )

    num_token = num_match.group(0).strip()
    parsed_val, num_ambiguous = _parse_number_token(num_token, decimal_comma_confirmed)
    if parsed_val is None or parsed_val <= Decimal("0"):
        return NormalizationResult(
            raw_price_text=raw_clean,
            normalized_price_tnd=None,
            unit_status="ambiguous",
            ambiguous_currency=True,
            reason=f"Format numérique ambigu dans '{raw_clean}'.",
        )

    # Explicit millimes or independently established millimes source
    if has_millimes or source_uses_millimes:
        tnd_val = _quantize_3(parsed_val / Decimal("1000"))
        status: UnitStatus = "confirmed" if has_millimes else "inferred"
        why = (
            f"Conversion explicite millimes → TND ({parsed_val} ÷ 1000 = {tnd_val} TND)."
            if has_millimes
            else f"Source établie en millimes : {parsed_val} ÷ 1000 = {tnd_val} TND."
        )
        return NormalizationResult(
            raw_price_text=raw_clean,
            normalized_price_tnd=tnd_val,
            original_price=parsed_val,
            original_currency="MILLIMES",
            unit_status=status,
            ambiguous_currency=False,
            reason=why,
        )

    # Ambiguous number format (e.g. unconfirmed comma with 3 decimals)
    if num_ambiguous:
        return NormalizationResult(
            raw_price_text=raw_clean,
            normalized_price_tnd=None,
            original_price=parsed_val,
            original_currency="TND" if has_tnd else None,
            unit_status="ambiguous",
            ambiguous_currency=True,
            reason=f"Séparateur ambigu dans '{raw_clean}' — confirmation manuelle requise.",
        )

    # Explicit TND / DT / د.ت currency label
    if has_tnd:
        tnd_val = _quantize_3(parsed_val)
        return NormalizationResult(
            raw_price_text=raw_clean,
            normalized_price_tnd=tnd_val,
            original_price=parsed_val,
            original_currency="TND",
            unit_status="confirmed",
            ambiguous_currency=False,
            reason=f"Montant confirmé en dinars tunisiens ({tnd_val} TND).",
        )

    # No currency unit at all -> mark ambiguous_currency (never guess or divide by 1000)
    return NormalizationResult(
        raw_price_text=raw_clean,
        normalized_price_tnd=None,
        original_price=parsed_val,
        original_currency=None,
        unit_status="ambiguous",
        ambiguous_currency=True,
        reason=f"Unité absente dans '{raw_clean}' (TND ou millimes ?) — exclu jusqu'à confirmation.",
    )
