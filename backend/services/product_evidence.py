"""Bind an amount to the advertised product before semantic comparison."""
import re
import unicodedata
from services.currency_normalizer import extract_price_fragment, normalize_tunisian_price


def normalized(text):
    folded = unicodedata.normalize("NFKD", text.casefold())
    return " ".join(re.findall(r"\w+", "".join(c for c in folded if not unicodedata.combining(c))))


def product_excerpt(result, offer):
    meta = result.structured_metadata or {}
    if meta.get("multiple_products"):
        return None
    for prefix in ("jsonld", "meta"):
        raw, currency = meta.get(prefix + "_price"), meta.get(prefix + "_currency")
        if not raw or not currency:
            continue
        fragment = f"{raw} {currency}"
        if normalize_tunisian_price(fragment).normalized_price_tnd == offer.price_tnd or (
                offer.exchange_rate and offer.raw_price_text == fragment):
            name = meta.get("jsonld_name") or result.title
            if normalized(name) == normalized(offer.title):
                return f"{name} — {fragment} ({prefix} product price). {meta.get(prefix + '_condition', '')} {meta.get('product_description', '')}"
    title = normalized(result.title.split(" | ")[0].split(" - ")[0])
    if len(title) < 8:
        return None
    for passage in (result.title, result.snippet, result.page_excerpt or ""):
        fragment = extract_price_fragment(passage)
        if not fragment or normalize_tunisian_price(fragment).normalized_price_tnd != offer.price_tnd:
            continue
        text = normalized(passage)
        pos = text.find(title)
        if pos < 0:
            continue
        before, sep, after = text[pos:].partition(normalized(fragment))
        if not sep or len(before) > len(title) + 65:
            continue
        between = before[len(title):].strip()
        if between and not re.fullmatch(r"(?:(?:prix|price|tnd|dt|eur|occasion|neuf|neuve|promo|ttc|ht|for sale|used|new|bon etat|en stock|garantie|[0-9]+ ans?)\s*)+", between):
            continue
        return passage[:600]
    return None
