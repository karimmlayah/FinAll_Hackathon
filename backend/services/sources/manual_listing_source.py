from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from decimal import Decimal
from groq import AsyncGroq

from config import Settings
from models.schemas import (
    ExtractedOffer,
    ImagePayload,
    ListingImportRequest,
    ListingImportResponse,
)
from services.vision_service import validate_and_compress_image


SCREENSHOT_EXTRACT_PROMPT = """Extract ONLY the visibly displayed listing details from this marketplace screenshot.
Return valid JSON:
{
  "title": "string",
  "brand": "string or null",
  "model": "string or null",
  "price_tnd": number or null,
  "condition": "new" | "used" | "unknown",
  "location": "string or null",
  "price_evidence": "exact visible text showing the price"
}
Never invent prices or details not visible in the screenshot."""


async def import_manual_or_screenshot_listing(
    req: ListingImportRequest,
    settings: Settings,
) -> ListingImportResponse:
    now_iso = datetime.now(timezone.utc).isoformat()
    extracted_from_screenshot = False

    title = f"{req.equipment.brand or ''} {req.equipment.model or ''} {req.equipment.name}".strip()
    brand = req.equipment.brand
    model = req.equipment.model
    price_tnd = req.advertised_price_tnd
    condition = req.condition
    location = None
    evidence = req.note or (
        f"Prix saisi par l'utilisateur : {price_tnd} TND"
        if price_tnd is not None
        else "Preuve fournie par l'utilisateur"
    )

    if req.screenshot_base64:
        if not settings.has_groq_key():
            raise RuntimeError(
                "GROQ_API_KEY requis pour analyser une capture d'écran Marketplace."
            )
        b64, mime = validate_and_compress_image(
            ImagePayload(
                image_id="screenshot_import",
                filename="marketplace_screenshot.jpg",
                mime_type=req.screenshot_mime_type,
                base64_data=req.screenshot_base64,
            ),
            max_size_mb=settings.max_image_size_mb,
        )
        client = AsyncGroq(
            api_key=settings.groq_api_key,
            timeout=settings.request_timeout_seconds,
        )
        completion = await client.chat.completions.create(
            model=settings.groq_vision_model,
            temperature=0.1,
            max_tokens=600,
            messages=[
                {"role": "system", "content": SCREENSHOT_EXTRACT_PROMPT},
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": "Extrais l'annonce visible."},
                        {
                            "type": "image_url",
                            "image_url": {"url": f"data:{mime};base64,{b64}"},
                        },
                    ],
                },
            ],
        )
        raw = completion.choices[0].message.content or "{}"
        match = re.search(r"\{.*\}", raw, re.DOTALL)
        parsed = json.loads(match.group(0) if match else "{}")
        extracted_from_screenshot = True
        title = str(parsed.get("title") or title)
        brand = parsed.get("brand") or brand
        model = parsed.get("model") or model
        if parsed.get("price_tnd") is not None and price_tnd is None:
            price_tnd = Decimal(str(parsed["price_tnd"]))
        condition = parsed.get("condition") or condition
        location = parsed.get("location")
        evidence = str(parsed.get("price_evidence") or evidence)

    offer = ExtractedOffer(
        offer_id=f"usr_{int(datetime.now(timezone.utc).timestamp() * 1000)}",
        title=title,
        brand=brand,
        model=model,
        price_tnd=price_tnd,
        currency="TND",
        condition=condition,
        source=req.source_name,
        url=req.url or "user://manual-evidence",
        location=location,
        listing_date=None,
        retrieved_at=now_iso,
        price_evidence=f"[Preuve fournie par l'utilisateur] {evidence}",
        match_type="comparable_model",
        verification_status="user_provided_evidence",
    )
    return ListingImportResponse(
        offer=offer,
        extracted_from_screenshot=extracted_from_screenshot,
    )
