from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from urllib.parse import urlsplit

import httpx

from models.schemas import ExtractedOffer
from services.deterministic_extractor import _infer_condition

COUNTRIES = {"fr": "FR", "de": "DE", "uk": "GB", "it": "IT", "es": "ES"}
CURRENCIES = {"EUR", "GBP", "USD"}


async def foreign_product_offers(results):
    references = []
    rates = {}
    async with httpx.AsyncClient(timeout=5) as client:
        for result in results:
            meta = result.structured_metadata or {}
            title = meta.get("jsonld_name")
            raw = meta.get("jsonld_price")
            currency = meta.get("jsonld_currency")
            country = COUNTRIES.get((urlsplit(result.url).hostname or "").split(".")[-1])
            if not (title and raw and country and currency in CURRENCIES):
                continue
            rate_url = f"https://open.er-api.com/v6/latest/{currency}"
            try:
                amount = Decimal(raw)
                if not amount.is_finite() or amount <= 0:
                    continue
                if currency not in rates:
                    response = await client.get(rate_url)
                    response.raise_for_status()
                    data = response.json()
                    now = datetime.now(timezone.utc).timestamp()
                    if data["base_code"] != currency or not 0 <= now - data["time_last_update_unix"] <= 3 * 86400:
                        continue
                    rates[currency] = (Decimal(str(data["rates"]["TND"])), datetime.fromtimestamp(data["time_last_update_unix"], timezone.utc).date().isoformat())
                rate, date = rates[currency]
                if not rate.is_finite() or rate <= 0:
                    continue
                references.append(ExtractedOffer(
                    offer_id=f"foreign_{len(references)}", title=title, price_tnd=(amount * rate).quantize(Decimal("0.001")),
                    raw_price_text=f"{raw} {currency}", original_price=amount, original_currency=currency,
                    exchange_rate=rate, exchange_rate_source=rate_url, conversion_date=date, source_country=country,
                    condition=_infer_condition(title, meta.get("jsonld_condition")), source=result.domain,
                    url=result.url, retrieved_at=result.retrieved_at, price_source_type="page_content",
                    price_evidence=f"{title} — {raw} {currency} (Product.offers.price) {result.snippet[:240]}"))
            except (httpx.HTTPError, KeyError, ValueError, TypeError, InvalidOperation):
                continue
    return references
