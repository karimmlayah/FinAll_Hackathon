from __future__ import annotations

import sys
from pathlib import Path
from decimal import Decimal
from unittest.mock import AsyncMock, patch
import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from config import Settings
from main import app
from models.schemas import (
    AssetEstimateRequest,
    ConfirmedEquipmentInput,
    DetectedEquipment,
    ExtractedOffer,
    ProviderSearchSummary,
    RawSearchResult,
    VisionDetectResponse,
)
from services.market_search import run_market_search_for_asset
from services.matching_engine import filter_and_classify_offers
from services.price_extractor import validate_extracted_offers
from services.valuation_engine import estimate_inventory_batch, estimate_single_asset
from services.vision_service import detect_duplicate_candidates


client = TestClient(app)


def _sample_equipment(
    asset_id: str = "asset_001",
    brand: str | None = "Jack",
    model: str | None = "F4",
    quantity: int = 1,
) -> ConfirmedEquipmentInput:
    return ConfirmedEquipmentInput(
        id=asset_id,
        name="Machine à coudre industrielle",
        category="couture",
        brand=brand,
        model=model,
        quantity=quantity,
        visible_condition="good",
        identification_confidence="high",
    )


def test_structured_vision_response_validation_and_missing_brand_model():
    item = DetectedEquipment(
        id="asset_001",
        name="Compresseur d'air",
        category="pneumatique",
        brand=None,
        model=None,
        quantity=1,
        visible_condition="fair",
        identification_confidence="low",
        requires_closer_photo=True,
        visible_evidence="Plaque signalétique illisible",
        image_reference="image_001",
    )
    resp = VisionDetectResponse(
        equipment=[item],
        analysis_mode="live_groq_vision",
        model_used="qwen/qwen3.8-27b",
    )
    assert resp.equipment[0].brand is None
    assert resp.equipment[0].model is None
    assert resp.equipment[0].requires_closer_photo is True


def test_duplicate_equipment_handling_across_images():
    items = [
        DetectedEquipment(
            id="asset_001",
            name="Machine à coudre industrielle",
            category="couture",
            brand="Jack",
            model="F4",
            quantity=1,
            visible_condition="good",
            identification_confidence="high",
            requires_closer_photo=False,
            visible_evidence="Vue large atelier",
            image_reference="image_001",
        ),
        DetectedEquipment(
            id="asset_002",
            name="Machine à coudre industrielle",
            category="couture",
            brand="Jack",
            model="F4",
            quantity=1,
            visible_condition="good",
            identification_confidence="high",
            requires_closer_photo=False,
            visible_evidence="Gros plan étiquette",
            image_reference="image_002",
        ),
    ]
    dups = detect_duplicate_candidates(items)
    assert len(dups) == 1
    assert dups[0].asset_id == "asset_002"
    assert dups[0].duplicate_of_id == "asset_001"
    assert items[1].potential_duplicate_of == "asset_001"


def test_price_extraction_validation_rejects_fabricated_urls():
    raw_results = [
        RawSearchResult(
            title="Jack F4 occasion",
            snippet="Prix 750 DT Tunis",
            url="https://www.tayara.tn/item/real-123",
            source_provider="tavily",
            domain="tayara.tn",
            query_used="Jack F4 Tunisie",
        )
    ]
    llm_offers = [
        {
            "title": "Jack F4 occasion",
            "brand": "Jack",
            "model": "F4",
            "price_tnd": 750,
            "currency": "TND",
            "condition": "used",
            "url": "https://www.tayara.tn/item/real-123",
            "price_evidence": "Prix 750 DT Tunis",
        },
        {
            "title": "Fake listing",
            "brand": "Jack",
            "model": "F4",
            "price_tnd": 900,
            "currency": "TND",
            "condition": "used",
            "url": "https://www.tayara.tn/item/invented-999",
            "price_evidence": "Invented",
        },
    ]
    validated = validate_extracted_offers(llm_offers, raw_results)
    assert len(validated) == 1
    assert validated[0].url == "https://www.tayara.tn/item/real-123"
    assert validated[0].price_tnd == Decimal("750")


def test_currency_filtering_and_matching_and_duplicate_removal():
    eq = _sample_equipment()
    offers = [
        ExtractedOffer(
            offer_id="o1",
            title="Machine à coudre Jack F4 occasion",
            brand="Jack",
            model="F4",
            price_tnd=Decimal("750"),
            currency="TND",
            condition="used",
            source="Tayara",
            url="https://www.tayara.tn/1",
            retrieved_at="2026-12-05T10:00:00Z",
            price_evidence="Jack F4 750 DT",
        ),
        ExtractedOffer(
            offer_id="o2",
            title="Machine Jack F4",
            brand="Jack",
            model="F4",
            price_tnd=Decimal("400"),
            currency="EUR",
            condition="used",
            source="Web",
            url="https://www.example.fr/2",
            retrieved_at="2026-12-05T10:00:00Z",
            price_evidence="400 EUR",
        ),
        ExtractedOffer(
            offer_id="o3",
            title="Machine à coudre Jack F4 occasion",
            brand="Jack",
            model="F4",
            price_tnd=Decimal("750"),
            currency="TND",
            condition="used",
            source="Tayara",
            url="https://www.tayara.tn/1",
            retrieved_at="2026-12-05T10:00:00Z",
            price_evidence="Jack F4 750 DT",
        ),
        ExtractedOffer(
            offer_id="o4",
            title="Pied presseur Jack F4 pièce de rechange",
            brand="Jack",
            model="F4",
            price_tnd=Decimal("25"),
            currency="TND",
            condition="new",
            source="Web",
            url="https://www.cava.tn/4",
            retrieved_at="2026-12-05T10:00:00Z",
            price_evidence="Pièce de rechange 25 DT",
        ),
    ]
    accepted, rejected = filter_and_classify_offers(eq, offers)
    assert len(accepted) == 1
    assert accepted[0].match_type == "exact_model"
    assert len(rejected) == 3


def test_new_and_used_separation_median_and_quantity_calculation():
    eq = _sample_equipment(quantity=2)
    offers = [
        ExtractedOffer(
            offer_id="u1",
            title="Jack F4 occasion",
            brand="Jack",
            model="F4",
            price_tnd=Decimal("700"),
            currency="TND",
            condition="used",
            source="Tayara",
            url="https://www.tayara.tn/u1",
            retrieved_at="2026-12-05T10:00:00Z",
            price_evidence="700 DT",
            match_type="exact_model",
        ),
        ExtractedOffer(
            offer_id="u2",
            title="Jack F4 occasion",
            brand="Jack",
            model="F4",
            price_tnd=Decimal("800"),
            currency="TND",
            condition="used",
            source="Cava",
            url="https://www.cava.tn/u2",
            retrieved_at="2026-12-05T10:00:00Z",
            price_evidence="800 DT",
            match_type="exact_model",
        ),
        ExtractedOffer(
            offer_id="u3",
            title="Jack F4 occasion",
            brand="Jack",
            model="F4",
            price_tnd=Decimal("900"),
            currency="TND",
            condition="used",
            source="Marketplace",
            url="https://www.facebook.com/marketplace/item/u3",
            retrieved_at="2026-12-05T10:00:00Z",
            price_evidence="900 DT",
            match_type="exact_model",
        ),
        ExtractedOffer(
            offer_id="n1",
            title="Jack F4 neuve",
            brand="Jack",
            model="F4",
            price_tnd=Decimal("1400"),
            currency="TND",
            condition="new",
            source="Primini",
            url="https://www.primini.tn/n1",
            retrieved_at="2026-12-05T10:00:00Z",
            price_evidence="1400 DT neuf",
            match_type="exact_model",
        ),
    ]
    val = estimate_single_asset(AssetEstimateRequest(equipment=eq, offers=offers))
    assert val.status == "valued"
    assert val.median_used_price_tnd == Decimal("800.000")
    assert val.new_reference_price_tnd == Decimal("1400.000")
    assert val.estimated_unit_value_tnd == Decimal("800.000")
    assert val.estimated_total_value_tnd == Decimal("1600.000")


def test_insufficient_and_limited_market_data():
    eq = _sample_equipment()
    empty_val = estimate_single_asset(AssetEstimateRequest(equipment=eq, offers=[]))
    assert empty_val.status == "insufficient_data"
    assert empty_val.estimated_total_value_tnd is None

    one_offer = [
        ExtractedOffer(
            offer_id="u1",
            title="Jack F4 occasion",
            brand="Jack",
            model="F4",
            price_tnd=Decimal("750"),
            currency="TND",
            condition="used",
            source="Tayara",
            url="https://www.tayara.tn/u1",
            retrieved_at="2026-12-05T10:00:00Z",
            price_evidence="750 DT",
            match_type="exact_model",
        )
    ]
    limited_val = estimate_single_asset(
        AssetEstimateRequest(equipment=eq, offers=one_offer)
    )
    assert limited_val.status == "limited_reference"
    assert limited_val.estimated_total_value_tnd is None

    batch = estimate_inventory_batch(
        [AssetEstimateRequest(equipment=eq, offers=one_offer)]
    )
    assert batch.total_valued == 0
    assert batch.awaiting_valuation == 1
    assert batch.total_estimated_market_value_tnd == Decimal("0.000")


@pytest.mark.asyncio
async def test_search_provider_failure_returns_partial_results():
    eq = _sample_equipment(asset_id="asset_partial")
    fake_settings = Settings(
        groq_api_key="test-key",
        tavily_api_key="test-tavily",
        serpapi_api_key="test-serp",
    )
    tavily_results = [
        RawSearchResult(
            title="Jack F4 occasion Tunis",
            snippet="Jack F4 occasion Tunis 780 DT",
            url="https://www.tayara.tn/partial-1",
            source_provider="tavily",
            domain="tayara.tn",
            query_used="Jack F4 occasion Tunisie",
        )
    ]
    tavily_summary = ProviderSearchSummary(
        provider="tavily",
        label="Tavily",
        status="ok",
        results_count=1,
    )
    extracted = [
        ExtractedOffer(
            offer_id="p1",
            title="Jack F4 occasion Tunis",
            brand="Jack",
            model="F4",
            price_tnd=Decimal("780"),
            currency="TND",
            condition="used",
            source="Tayara",
            url="https://www.tayara.tn/partial-1",
            retrieved_at="2026-12-05T10:00:00Z",
            price_evidence="780 DT",
        )
    ]

    extracted[0].raw_price_text = "780 DT"
    with (
        patch("services.market_search.enrich_accessible_pages", new=AsyncMock(return_value=tavily_results)),
        patch("services.market_search.semantic_validate_uncertain_offers", new=AsyncMock(return_value={"p1": dict(category_compatible=True, specifications_compatible=True, is_complete_equipment=True, price_associated=True)})),
        patch(
            "services.market_search.search_tavily",
            new=AsyncMock(return_value=(tavily_results, tavily_summary)),
        ),
        patch(
            "services.market_search.search_serpapi_google",
            new=AsyncMock(side_effect=RuntimeError("SerpAPI timeout")),
        ),
        patch(
            "services.market_search.search_facebook_marketplace_indexed",
            new=AsyncMock(
                return_value=(
                    [],
                    ProviderSearchSummary(
                        provider="facebook_marketplace",
                        label="Facebook Marketplace",
                        status="unavailable",
                        results_count=0,
                    ),
                )
            ),
        ),
        patch(
            "services.market_search.extract_offers_hybrid",
            new=AsyncMock(return_value=(extracted, [], 0, 1, "groq")),
        ),
    ):
        resp = await run_market_search_for_asset(
            equipment=eq,
            settings=fake_settings,
            include_facebook_marketplace=True,
            demo_mode=False,
        )

    assert len(resp.offers) == 1
    assert any(s.status == "error" for s in resp.provider_summaries)
    assert any(s.status == "ok" for s in resp.provider_summaries)


def test_api_health_and_providers_status_endpoints():
    r_health = client.get("/health")
    assert r_health.status_code == 200
    assert r_health.json()["status"] == "ok"

    r_status = client.get("/providers/status")
    assert r_status.status_code == 200
    data = r_status.json()
    assert len(data["providers"]) == 4


@pytest.mark.skipif(
    not Settings().has_groq_key() or not (Settings().has_tavily_key() or Settings().has_serpapi_key()),
    reason="Live API credentials (GROQ_API_KEY + TAVILY_API_KEY/SERPAPI_API_KEY) not configured in backend/.env",
)
@pytest.mark.asyncio
async def test_e2e_live_pipeline_when_keys_configured():
    settings = Settings()
    eq = _sample_equipment(asset_id="e2e_live_001")
    search_resp = await run_market_search_for_asset(
        equipment=eq,
        settings=settings,
        include_facebook_marketplace=True,
        demo_mode=False,
    )
    assert search_resp.analysis_mode == "live_search"
    val = estimate_single_asset(
        AssetEstimateRequest(equipment=eq, offers=search_resp.offers)
    )
    assert val.equipment_id == "e2e_live_001"


def test_v2_international_tn_rejected_and_discrepancy_flagged_without_rejection():
    eq = _sample_equipment()
    offers = [
        ExtractedOffer(
            offer_id="int_1",
            title="Buy JACK F4 Industrial Sewing Machine Online Tunisia",
            brand="Jack",
            model="F4",
            price_tnd=Decimal("2450"),
            currency="TND",
            condition="new",
            source="Ubuy",
            url="https://www.ubuy.tn/fr/product/jack-f4",
            retrieved_at="2026-12-05T10:00:00Z",
            price_evidence="Livraison 5-9 jours ouvrés à Tunisia. 2450 TND",
        ),
        ExtractedOffer(
            offer_id="tn_1",
            title="Jack F4 occasion Tunis",
            brand="Jack",
            model="F4",
            price_tnd=Decimal("700"),
            currency="TND",
            condition="used",
            source="Tayara",
            url="https://www.tayara.tn/item/tn1",
            location="Tunis",
            retrieved_at="2026-12-05T10:00:00Z",
            price_evidence="700 DT Tunis",
        ),
        ExtractedOffer(
            offer_id="tn_2",
            title="Jack F4 occasion Sfax",
            brand="Jack",
            model="F4",
            price_tnd=Decimal("1900"),
            currency="TND",
            condition="used",
            source="Cava",
            url="https://www.cava.tn/item/tn2",
            location="Sfax",
            retrieved_at="2026-12-05T10:00:00Z",
            price_evidence="1900 DT Sfax",
        ),
    ]
    accepted, rejected = filter_and_classify_offers(eq, offers)
    assert len(rejected) == 1
    assert rejected[0].is_international_converted is True
    assert len(accepted) == 2
    assert all(o.tunisian_seller_verified for o in accepted)
    assert any(o.price_discrepancy_flag for o in accepted)


@pytest.mark.asyncio
async def test_extraction_empty_results_and_partial_recovery():
    from groq import APIStatusError
    import httpx as _httpx
    from services.price_extractor import extract_offers_with_warnings

    eq = _sample_equipment()
    fake_settings = Settings(groq_api_key="test-key", gemini_api_key="")

    # 1. Empty search results
    empty_offers, empty_warns = await extract_offers_with_warnings(eq, [], fake_settings)
    assert empty_offers == []
    assert empty_warns == []

    # 2. Invalid JSON / 400 on batch isolates failing item and preserves successful item
    r_good = RawSearchResult(
        title="Jack F4 occasion 780 DT",
        snippet="780 DT Tunis",
        url="https://www.tayara.tn/good-1",
        source_provider="tavily",
        domain="tayara.tn",
        query_used="Jack F4",
    )
    r_bad = RawSearchResult(
        title="Jack F4 malformed",
        snippet="Prix 800 DT",
        url="https://www.cava.tn/bad-1",
        source_provider="tavily",
        domain="cava.tn",
        query_used="Jack F4",
    )

    call_count = 0

    async def fake_structured(client, model_id, prompt, payload):
        nonlocal call_count
        call_count += 1
        if "bad-1" in payload and "good-1" in payload:
            raise ValueError("Invalid JSON")
        if "bad-1" in payload:
            req = _httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
            resp = _httpx.Response(400, request=req)
            raise APIStatusError("Failed to generate JSON", response=resp, body={})
        return [
            {
                "title": "Jack F4 occasion 780 DT",
                "brand": "Jack",
                "model": "F4",
                "price_tnd": 780,
                "currency": "TND",
                "original_price": 780,
                "original_currency": "TND",
                "condition": "used",
                "url": "https://www.tayara.tn/good-1",
                "location": "Tunis",
                "price_evidence": "780 DT Tunis",
            }
        ]

    # Patch json.JSONDecodeError path cleanly
    import json as _json

    async def fake_structured_json_err(client, model_id, prompt, payload):
        if "bad-1" in payload and "good-1" in payload:
            raise _json.JSONDecodeError("Expecting value", "bad", 0)
        return await fake_structured(client, model_id, prompt, payload)

    with patch(
        "services.price_extractor._call_groq_structured",
        new=AsyncMock(side_effect=fake_structured_json_err),
    ):
        offers, warns = await extract_offers_with_warnings(
            eq, [r_good, r_bad], fake_settings
        )

    assert len(offers) == 1
    assert offers[0].url == "https://www.tayara.tn/good-1"
    assert len(warns) >= 1


@pytest.mark.asyncio
async def test_extraction_rate_limit_429_recovery():
    from groq import APIStatusError
    import httpx as _httpx
    from services.price_extractor import extract_offers_with_warnings

    eq = _sample_equipment()
    fake_settings = Settings(groq_api_key="test-key", gemini_api_key="")
    r_one = RawSearchResult(
        title="Jack F4 750 DT",
        snippet="750 DT Tunis",
        url="https://www.tayara.tn/rl-1",
        source_provider="tavily",
        domain="tayara.tn",
        query_used="Jack F4",
    )

    attempts = 0

    async def fake_rl(client, model_id, prompt, payload):
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            req = _httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
            resp = _httpx.Response(429, headers={"retry-after": "0"}, request=req)
            raise APIStatusError("Rate limit", response=resp, body={})
        return [
            {
                "title": "Jack F4 750 DT",
                "brand": "Jack",
                "model": "F4",
                "price_tnd": 750,
                "currency": "TND",
                "original_price": 750,
                "original_currency": "TND",
                "condition": "used",
                "url": "https://www.tayara.tn/rl-1",
                "location": "Tunis",
                "price_evidence": "750 DT Tunis",
            }
        ]

    with patch(
        "services.price_extractor._call_groq_structured",
        new=AsyncMock(side_effect=fake_rl),
    ):
        offers, warns = await extract_offers_with_warnings(eq, [r_one], fake_settings)

    assert attempts == 2
    assert len(offers) == 1
    assert warns == []


def test_currency_normalizer_and_ambiguous_exclusion():
    from services.currency_normalizer import normalize_tunisian_price

    # 345500 millimes -> 345.500 TND
    r1 = normalize_tunisian_price("345500 millimes")
    assert r1.normalized_price_tnd == Decimal("345.500")
    assert r1.unit_status == "confirmed"
    assert r1.ambiguous_currency is False

    # 345,500 DT -> 345.500 TND under confirmed decimal-comma formatting
    r2 = normalize_tunisian_price("345,500 DT", decimal_comma_confirmed=True)
    assert r2.normalized_price_tnd == Decimal("345.500")
    assert r2.ambiguous_currency is False

    # 1 200,000 DT -> 1200.000 TND
    r3 = normalize_tunisian_price("1 200,000 DT")
    assert r3.normalized_price_tnd == Decimal("1200.000")

    # 1200 TND -> 1200.000 TND
    r4 = normalize_tunisian_price("1200 TND")
    assert r4.normalized_price_tnd == Decimal("1200.000")

    # Ambiguous price formats (no unit / unconfirmed comma)
    r5 = normalize_tunisian_price("345500")
    assert r5.ambiguous_currency is True
    assert r5.normalized_price_tnd is None

    r6 = normalize_tunisian_price("1,200 DT", decimal_comma_confirmed=False)
    assert r6.ambiguous_currency is True
    assert r6.normalized_price_tnd is None

    # Arabic numerals & Arabic currency notation
    r7 = normalize_tunisian_price("١٢٠٠ د.ت")
    assert r7.normalized_price_tnd == Decimal("1200.000")
    r8 = normalize_tunisian_price("٣٤٥٥٠٠ مليم")
    assert r8.normalized_price_tnd == Decimal("345.500")

    # Expensive industrial equipment with legitimately high price (never divided by 1000)
    r9 = normalize_tunisian_price("45000 TND")
    assert r9.normalized_price_tnd == Decimal("45000.000")
    assert r9.ambiguous_currency is False

    # Exclusion of ambiguous prices from automatic median calculation
    eq = _sample_equipment()
    offers = [
        ExtractedOffer(
            offer_id="ok1",
            title="Jack F4 700 DT",
            brand="Jack",
            model="F4",
            price_tnd=Decimal("700.000"),
            currency="TND",
            condition="used",
            source="Tayara",
            url="https://www.tayara.tn/1",
            retrieved_at="2026-12-05T10:00:00Z",
            price_evidence="700 DT",
            match_type="exact_model",
        ),
        ExtractedOffer(
            offer_id="ok2",
            title="Jack F4 800 DT",
            brand="Jack",
            model="F4",
            price_tnd=Decimal("800.000"),
            currency="TND",
            condition="used",
            source="Cava",
            url="https://www.cava.tn/2",
            retrieved_at="2026-12-05T10:00:00Z",
            price_evidence="800 DT",
            match_type="exact_model",
        ),
        ExtractedOffer(
            offer_id="ok3",
            title="Jack F4 900 DT",
            brand="Jack",
            model="F4",
            price_tnd=Decimal("900.000"),
            currency="TND",
            condition="used",
            source="Primini",
            url="https://www.primini.tn/3",
            retrieved_at="2026-12-05T10:00:00Z",
            price_evidence="900 DT",
            match_type="exact_model",
        ),
        ExtractedOffer(
            offer_id="amb1",
            title="Jack F4 750000",
            brand="Jack",
            model="F4",
            price_tnd=None,
            currency="TND",
            raw_price_text="750000",
            currency_unit_status="ambiguous",
            ambiguous_currency=True,
            condition="used",
            source="Web",
            url="https://www.tayara.tn/amb",
            retrieved_at="2026-12-05T10:00:00Z",
            price_evidence="750000",
            match_type="exact_model",
        ),
    ]
    val = estimate_single_asset(AssetEstimateRequest(equipment=eq, offers=offers))
    assert val.status == "valued"
    assert val.median_used_price_tnd == Decimal("800.000")
    assert val.ambiguous_offers_count == 1


def test_smart_asset_crop_bbox_exif_security_and_manual_recrop():
    import base64
    import io
    from PIL import Image
    from models.schemas import BoundingBox, ImagePayload, ManualCropRequest
    from services.asset_crop_service import (
        create_or_get_session,
        crop_equipment_from_original,
        normalized_to_pixel_coords,
        save_original_image,
        validate_bbox,
        verify_session_media_access,
    )
    from services.vision_service import _unpad_square_bbox_to_original, manual_recrop_asset

    # 1. Invalid bounding boxes
    assert validate_bbox(BoundingBox(x_min=500, y_min=100, x_max=400, y_max=500)) is False
    assert validate_bbox(BoundingBox(x_min=10, y_min=10, x_max=20, y_max=20)) is False
    assert validate_bbox(BoundingBox(x_min=50, y_min=50, x_max=300, y_max=300)) is True

    # 2. Coordinate conversion + 8% padding + boundary clipping
    px1, py1, px2, py2 = normalized_to_pixel_coords(
        BoundingBox(x_min=0, y_min=0, x_max=1000, y_max=1000), 1200, 800
    )
    assert (px1, py1, px2, py2) == (0, 0, 1200, 800)

    # 3. EXIF orientation handling (600x400 with EXIF Orientation=6 -> saved as 400x600)
    img = Image.new("RGB", (600, 400), (20, 120, 90))
    exif = img.getexif()
    exif[274] = 6  # Orientation 6 = 90 deg CW
    buf = io.BytesIO()
    img.save(buf, format="JPEG", exif=exif.tobytes())
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")

    sid, token = create_or_get_session("test_crop_sess")
    meta = save_original_image(
        sid,
        token,
        ImagePayload(image_id="img_exif", filename="workshop.jpg", base64_data=b64),
    )
    assert meta.width == 400 and meta.height == 600

    # 4. Multiple crops from one image + crop-to-asset association
    c1, t1, _ = crop_equipment_from_original(
        sid, token, "img_exif", "asset_001", BoundingBox(x_min=50, y_min=50, x_max=450, y_max=450)
    )
    c2, t2, _ = crop_equipment_from_original(
        sid, token, "img_exif", "asset_002", BoundingBox(x_min=500, y_min=500, x_max=950, y_max=950)
    )
    assert "asset_001_crop.jpg" in c1 and "asset_001_thumb.jpg" in t1
    assert "asset_002_crop.jpg" in c2 and "asset_002_thumb.jpg" in t2

    # 5. Image access security (wrong token / traversal -> 403 / PermissionError)
    with pytest.raises(PermissionError):
        verify_session_media_access(sid, "asset_001_crop.jpg", "wrong_token")
    with pytest.raises(PermissionError):
        verify_session_media_access(sid, "../secret.txt", token)
    r_unauth = client.get(f"/assets/media/{sid}/asset_001_crop.jpg?token=bad")
    assert r_unauth.status_code == 403
    r_ok = client.get(f"/assets/media/{sid}/asset_001_crop.jpg?token={token}")
    assert r_ok.status_code == 200

    # 6. Failed localization returns None (never invents bbox)
    assert _unpad_square_bbox_to_original(None, 400, 600) is None
    assert _unpad_square_bbox_to_original({"x_min": 500, "y_min": 500, "x_max": 200, "y_max": 600}, 400, 600) is None

    # 7. Manual bounding box correction
    import asyncio as _asyncio

    recrop = _asyncio.run(
        manual_recrop_asset(
            ManualCropRequest(
                session_id=sid,
                image_id="img_exif",
                asset_id="asset_001",
                bbox=BoundingBox(x_min=100, y_min=100, x_max=600, y_max=600),
                run_second_pass=False,
            ),
            Settings(),
        )
    )
    assert recrop.localization_status == "manual_adjusted"
    assert "asset_001_crop.jpg" in recrop.cropped_image_url

    # 8. Excessively large crop rejected when multiple items exist
    with pytest.raises(ValueError):
        crop_equipment_from_original(
            sid,
            token,
            "img_exif",
            "asset_003",
            BoundingBox(x_min=0, y_min=0, x_max=1000, y_max=1000),
            reject_full_frame_when_multi=True,
        )


@pytest.mark.asyncio
async def test_groq_rate_limit_manager_429_and_budget_adaptation():
    from types import SimpleNamespace
    from groq import APIStatusError
    import httpx as _httpx
    from services.groq_rate_limiter import GroqRateLimitManager

    limiter = GroqRateLimitManager(default_tpm_limit=8000)
    budgets_seen = []
    calls = 0

    class FakeRawResp:
        def __init__(self, headers, parsed):
            self.headers = headers
            self._parsed = parsed

        def parse(self):
            return self._parsed

    class FakeWithRaw:
        async def create(self, **kwargs):
            nonlocal calls
            calls += 1
            budgets_seen.append(kwargs["max_tokens"])
            if calls == 1:
                req = _httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
                resp = _httpx.Response(
                    429,
                    headers={"retry-after": "0", "x-ratelimit-remaining-tokens": "2000"},
                    request=req,
                )
                raise APIStatusError(
                    "Request too large for model on output tokens",
                    response=resp,
                    body={},
                )
            return FakeRawResp(
                {"x-ratelimit-limit-tokens": "8000", "x-ratelimit-remaining-tokens": "7200"},
                SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="{}"))]),
            )

    fake_client = SimpleNamespace(
        chat=SimpleNamespace(completions=SimpleNamespace(with_raw_response=FakeWithRaw()))
    )

    await limiter.execute_with_retry(
        fake_client,
        lambda b: {"model": "qwen/qwen3.8-27b", "max_tokens": b, "messages": []},
        desired_max_tokens=1000,
        min_max_tokens=250,
        max_retries=2,
    )
    assert calls == 2
    assert budgets_seen[1] < budgets_seen[0]


def test_bandsaw_vs_scroll_saw_non_overwrite_and_tiled_iou_merging():
    from models.schemas import BoundingBox
    from services.vision_service import (
        _apply_refinement_safely,
        _raw_dict_to_equipment,
        map_tile_bbox_to_full_image,
        merge_overlapping_detections,
    )

    # 1. Pass 2 with medium confidence must NOT overwrite Pass 1 Bandsaw -> Scroll Saw
    bandsaw = DetectedEquipment(
        id="asset_001",
        name="Scie à ruban",
        name_tn="منشار شريطي",
        category="menuiserie",
        equipment_tier="stationary_machine",
        brand="Delta",
        model=None,
        quantity=1,
        visible_condition="good",
        identification_confidence="high",
        requires_closer_photo=True,
        visible_evidence="Deux carters de volant haut et bas",
        image_reference="img_01",
        bbox=BoundingBox(x_min=60, y_min=100, x_max=340, y_max=820),
    )
    _apply_refinement_safely(
        bandsaw,
        {
            "name": "Scie à chantourner",
            "category": "menuiserie",
            "identification_confidence": "medium",
            "distinguishing_evidence": "Forme en C",
        },
    )
    assert bandsaw.name == "Scie à ruban"
    assert "Scie à chantourner" in bandsaw.alternative_classifications

    # 2. Small workshop tools default to exclude_from_valuation=True & preserve grouping
    clamps = _raw_dict_to_equipment(
        {
            "name": "Lot de serre-joints",
            "name_tn": "مجموعة سيراجات",
            "category": "outillage",
            "equipment_tier": "manual_tool",
            "quantity": 6,
            "quantity_uncertain": True,
            "is_grouped_lot": True,
            "visible_evidence": "Serre-joints suspendus au mur",
        },
        asset_id="asset_002",
        image_ref="img_01",
        bbox=BoundingBox(x_min=700, y_min=100, x_max=880, y_max=350),
    )
    assert clamps.exclude_from_valuation is True
    assert clamps.is_grouped_lot is True
    assert clamps.quantity_uncertain is True

    # 3. Tiled bbox mapping + IoU duplicate merging
    full_box = map_tile_bbox_to_full_image(
        BoundingBox(x_min=100, y_min=200, x_max=600, y_max=800),
        (0, 550),
        (0, 550),
    )
    assert full_box is not None
    assert full_box.x_min == 55 and full_box.x_max == 330

    dup_item = bandsaw.model_copy(update={"id": "asset_dup"})
    merged = merge_overlapping_detections([bandsaw, dup_item, clamps])
    assert len(merged) == 2


def test_adaptive_second_pass_gate_skips_clear_items():
    from services.vision_service import should_run_second_pass

    clear_workbench = DetectedEquipment(
        id="a1",
        name="Workbench",
        category="menuiserie",
        equipment_tier="workbench_fixture",
        identification_confidence="high",
        visible_evidence="Wooden bench",
        image_reference="img1",
    )
    assert should_run_second_pass(clear_workbench) is False

    clear_unlabeled_machine = DetectedEquipment(
        id="a2",
        name="Drill press",
        category="menuiserie",
        equipment_tier="stationary_machine",
        brand=None,
        model=None,
        identification_confidence="high",
        alternative_classifications=[],
        visible_evidence="Column + quill",
        image_reference="img1",
    )
    assert should_run_second_pass(clear_unlabeled_machine) is False

    uncertain_saw = DetectedEquipment(
        id="a3",
        name="Scie à ruban",
        category="menuiserie",
        equipment_tier="stationary_machine",
        brand="Delta",
        model=None,
        identification_confidence="medium",
        alternative_classifications=["Scie à chantourner"],
        visible_evidence="C-frame",
        image_reference="img1",
    )
    assert should_run_second_pass(uncertain_saw) is True









def test_gemini_bbox_normalization_handles_ymin_xmin_and_dict():
    from services.vision_providers import normalize_gemini_bbox

    # Gemini native [y_min, x_min, y_max, x_max] 0..1000
    b1 = normalize_gemini_bbox([100, 200, 800, 600])
    assert b1 is not None
    assert (b1.x_min, b1.y_min, b1.x_max, b1.y_max) == (200, 100, 600, 800)

    # box_2d wrapper
    b2 = normalize_gemini_bbox({"box_2d": [50, 150, 500, 750]})
    assert b2 is not None
    assert (b2.x_min, b2.y_min, b2.x_max, b2.y_max) == (150, 50, 750, 500)

    # 0..1 normalized floats
    b3 = normalize_gemini_bbox([0.1, 0.2, 0.9, 0.8])
    assert b3 is not None
    assert (b3.x_min, b3.y_min, b3.x_max, b3.y_max) == (200, 100, 800, 900)


@pytest.mark.asyncio
async def test_vision_router_auto_failover_groq_to_gemini():
    from models.schemas import TokenUsageSummary
    from services.vision_providers import (
        ProviderUnavailableError,
        VisionCallResult,
        VisionRouter,
    )

    router = VisionRouter()
    s = Settings(
        groq_api_key="groq-test",
        gemini_api_key="gemini-test",
        groq_vision_model="qwen/qwen3.8-27b",
        gemini_vision_model="gemini-2.5-flash",
    )

    async def groq_fail(*args, **kwargs):
        raise ProviderUnavailableError("groq_vision", "Groq HTTP 429", retry_after_s=60.0, status_code=429)

    async def gemini_ok(*args, **kwargs):
        return VisionCallResult(
            raw_json={"equipment": [{"name": "Scie à ruban", "category": "menuiserie", "quantity": 1, "visible_evidence": "wheel housings", "bbox": [100, 120, 900, 600]}]},
            provider_id="gemini_vision",
            model_used="gemini-2.5-flash",
            latency_ms=420,
            token_usage=TokenUsageSummary(prompt_tokens=300, completion_tokens=80, total_tokens=380),
        )

    with patch.object(router.groq, "detect_objects", new=AsyncMock(side_effect=groq_fail)), patch.object(
        router.gemini, "detect_objects", new=AsyncMock(side_effect=gemini_ok)
    ):
        res, prov = await router.detect_objects(
            images=[{"image_id": "img1", "base64_data": "", "mime_type": "image/jpeg"}],
            system_prompt="sys",
            user_prompt="usr",
            max_tokens=500,
            preference="auto",
            settings=s,
        )

    assert res.provider_id == "gemini_vision"
    assert prov.provider_id == "gemini_vision"
    assert res.fallback_used is True
    assert "429" in (res.fallback_reason or "")
    assert res.token_usage.total_tokens == 380


@pytest.mark.asyncio
async def test_vision_router_both_unavailable_preserves_empty_session_without_demo():
    import base64 as _b64
    import io as _io
    from PIL import Image as _Img
    from models.schemas import ImagePayload
    from services.vision_providers import ProviderUnavailableError, shared_vision_router
    from services.vision_service import detect_equipment_from_images

    buf = _io.BytesIO()
    _Img.new("RGB", (64, 64), (120, 120, 120)).save(buf, format="JPEG")
    img_b64 = _b64.b64encode(buf.getvalue()).decode("ascii")
    payload = [ImagePayload(image_id="i_unavail", filename="ws.jpg", mime_type="image/jpeg", base64_data=img_b64)]
    s = Settings(groq_api_key="g", gemini_api_key="m")

    with patch.object(
        shared_vision_router,
        "detect_objects",
        new=AsyncMock(side_effect=ProviderUnavailableError("router", "Groq 429 | Gemini 503")),
    ):
        res = await detect_equipment_from_images(payload, s, demo_mode=False, vision_provider="auto")

    assert res.equipment == []
    assert res.analysis_mode != "demo_fixture"
    assert res.provider_used is None
    assert any("indisponibles" in w.lower() for w in res.warnings)


def test_providers_status_includes_gemini_vision():
    from fastapi.testclient import TestClient
    from main import app

    client = TestClient(app)
    r = client.get("/providers/status")
    assert r.status_code == 200
    ids = {p["provider"] for p in r.json()["providers"]}
    assert {"groq_vision", "gemini_vision", "tavily", "serpapi"}.issubset(ids)


def test_deterministic_extractor_jsonld_and_identity_guard():
    from models.schemas import ConfirmedEquipmentInput, RawSearchResult
    from services.deterministic_extractor import extract_deterministic_offers

    eq = ConfirmedEquipmentInput(
        id="e1",
        name="Perceuse sans fil",
        category="outillage",
        brand="Bosch",
        model="GSR 120-LI",
        quantity=1,
        visible_condition="good",
        confirmed=True,
    )
    r_jsonld = RawSearchResult(
        title="Bosch GSR 120-LI Tunisie",
        snippet="Perceuse visseuse Bosch",
        url="https://www.bricodirect.tn/bosch-gsr-120-li",
        source_provider="tavily",
        domain="bricodirect.tn",
        query_used="Bosch GSR 120-LI",
        structured_metadata={
            "jsonld_price": "389.000",
            "jsonld_currency": "TND",
            "jsonld_condition": "https://schema.org/NewCondition",
            "jsonld_brand": "Bosch",
        },
        page_excerpt="Bosch GSR 120-LI en stock à Tunis",
    )
    r_unrelated = RawSearchResult(
        title="Table de bureau 2024",
        snippet="Prix 999 TND",
        url="https://www.tayara.tn/table",
        source_provider="serpapi",
        domain="tayara.tn",
        query_used="Bosch GSR 120-LI",
    )

    offers, remaining = extract_deterministic_offers(eq, [r_jsonld, r_unrelated])
    assert len(offers) == 1
    assert offers[0].price_tnd == Decimal("389.000")
    assert offers[0].condition == "new"
    assert len(remaining) == 1
    assert remaining[0].url == r_unrelated.url


def test_persistent_sqlite_market_cache_and_expiration(tmp_path):
    from models.schemas import AssetSearchResponse
    from services.market_cache import PersistentMarketCache

    cache = PersistentMarketCache(db_path=tmp_path / "test_cache.db")
    resp = AssetSearchResponse(
        equipment_id="x1",
        queries_executed=["q1"],
        provider_summaries=[],
        raw_results_count=1,
        offers=[],
        rejected_offers=[],
        request_count=1,
        analysis_mode="live_search",
    )
    cache.set("k1", "desc", resp, ttl_seconds=60)
    hit = cache.get("k1")
    assert hit is not None
    assert hit[0].equipment_id == "x1"

    # Expired entry must not be reused
    cache.set("k_exp", "desc", resp, ttl_seconds=1)
    import sqlite3
    conn = sqlite3.connect(str(tmp_path / "test_cache.db"))
    conn.execute("UPDATE market_cache SET expires_at = 1 WHERE cache_key = 'k_exp'")
    conn.commit()
    conn.close()
    assert cache.get("k_exp") is None


def test_smart_search_planner_dedup_priority_and_accessory():
    from models.schemas import ConfirmedEquipmentInput
    from services.market_planner import build_search_plan

    items = [
        ConfirmedEquipmentInput(
            id="m1", name="Tuyau d'aspiration", category="menuiserie",
            equipment_tier="manual_tool", quantity=1, visible_condition="good",
        ),
        ConfirmedEquipmentInput(
            id="m2", name="Scie à ruban", category="menuiserie",
            equipment_tier="industrial_machine", brand="Delta", quantity=1, visible_condition="good",
        ),
        ConfirmedEquipmentInput(
            id="m3", name="Scie à ruban", category="menuiserie",
            equipment_tier="industrial_machine", brand="Delta", quantity=1, visible_condition="good",
        ),
        ConfirmedEquipmentInput(
            id="m4", name="Ancien établi cassé", category="menuiserie",
            equipment_tier="workbench_fixture", exclude_from_valuation=True, quantity=1, visible_condition="poor",
        ),
    ]
    plan = build_search_plan(items, search_mode="fast")
    assert plan[0].equipment_id == "m2"
    assert plan[0].action == "search"
    reused = next(p for p in plan if p.equipment_id == "m3")
    assert reused.action == "reuse_signature"
    assert reused.shared_with_id == "m2"
    skipped = next(p for p in plan if p.equipment_id == "m4")
    assert skipped.action == "skip_excluded"
    acc = next(p for p in plan if p.equipment_id == "m1")
    assert acc.accessory_suggestion is not None


def test_strict_matching_v3_rejects_hyundai_cars_and_appliances_for_air_compressor():
    from models.schemas import AssetEstimateRequest, ConfirmedEquipmentInput, ExtractedOffer
    from services.matching_engine import filter_and_classify_offers
    from services.valuation_engine import estimate_single_asset

    eq = ConfirmedEquipmentInput(
        id="hy_comp",
        name="Air compressor",
        category="pneumatique",
        brand="Hyundai",
        model="HYAC2024F",
        quantity=1,
        visible_condition="good",
    )
    now = "2026-12-05T18:00:00Z"
    failed_dataset = [
        ExtractedOffer(
            offer_id="bad_i20", title="Hyundai i20 essence 2021", brand="Hyundai",
            price_tnd=Decimal("83950"), currency="TND", condition="used",
            source="Tayara", url="https://www.tayara.tn/hyundai-i20", retrieved_at=now,
            price_evidence="Hyundai i20 83 950 TND Tunis",
        ),
        ExtractedOffer(
            offer_id="bad_tucson", title="Hyundai Tucson SUV diesel", brand="Hyundai",
            price_tnd=Decimal("31000"), currency="TND", condition="used",
            source="Tayara", url="https://www.tayara.tn/hyundai-tucson", retrieved_at=now,
            price_evidence="Hyundai Tucson 31 000 TND Sfax",
        ),
        ExtractedOffer(
            offer_id="bad_used_car", title="Voiture Hyundai occasion 38000 DT", brand="Hyundai",
            price_tnd=Decimal("38000"), currency="TND", condition="used",
            source="Cava", url="https://www.cava.tn/hyundai-voiture", retrieved_at=now,
            price_evidence="Voiture Hyundai 38 000 DT",
        ),
        ExtractedOffer(
            offer_id="bad_dw", title="Lave-vaisselle Hyundai 12 couverts", brand="Hyundai",
            price_tnd=Decimal("1100"), currency="TND", condition="used",
            source="Tayara", url="https://www.tayara.tn/hyundai-dw", retrieved_at=now,
            price_evidence="Lave-vaisselle Hyundai 1 100 TND",
        ),
        ExtractedOffer(
            offer_id="bad_wm", title="Machine à laver Hyundai 8kg", brand="Hyundai",
            price_tnd=Decimal("1099"), currency="TND", condition="used",
            source="Mytek", url="https://www.mytek.tn/hyundai-wm", retrieved_at=now,
            price_evidence="Machine à laver Hyundai 1 099 TND",
        ),
        ExtractedOffer(
            offer_id="bad_ac_part", title="Compresseur de climatisation auto Hyundai i20", brand="Hyundai",
            price_tnd=Decimal("450"), currency="TND", condition="used",
            source="Tayara", url="https://www.tayara.tn/hyundai-clim", retrieved_at=now,
            price_evidence="Compresseur clim voiture Hyundai 450 TND",
        ),
    ]

    accepted, rejected = filter_and_classify_offers(eq, failed_dataset)
    assert len(accepted) == 0
    assert len(rejected) == 6
    assert all(r.match_type == "rejected" for r in rejected)

    val = estimate_single_asset(AssetEstimateRequest(equipment=eq, offers=accepted))
    assert val.status == "insufficient_data"
    assert val.estimated_unit_value_tnd is None
    assert val.estimated_total_value_tnd is None
    assert val.median_used_price_tnd is None


def test_strict_matching_v3_bosch_makita_unknown_condition_and_compatible_acceptance():
    from models.schemas import AssetEstimateRequest, ConfirmedEquipmentInput, ExtractedOffer
    from services.matching_engine import filter_and_classify_offers
    from services.valuation_engine import estimate_single_asset

    now = "2026-12-05T18:00:00Z"

    # 1. Bosch washing machine rejected for Bosch drill
    bosch_drill = ConfirmedEquipmentInput(
        id="b1", name="Perceuse sans fil", category="outillage", brand="Bosch", model="GSR 120-LI",
        quantity=1, visible_condition="good",
    )
    bad_bosch = ExtractedOffer(
        offer_id="bwm", title="Machine à laver Bosch 8kg", brand="Bosch",
        price_tnd=Decimal("1400"), currency="TND", condition="used",
        source="Tayara", url="https://www.tayara.tn/bosch-wm", retrieved_at=now,
        price_evidence="Lave-linge Bosch 1400 DT",
    )
    good_bosch = ExtractedOffer(
        offer_id="bdr", title="Perceuse visseuse Bosch GSR 120-LI", brand="Bosch", model="GSR 120-LI",
        price_tnd=Decimal("320"), currency="TND", condition="used",
        source="Tayara", url="https://www.tayara.tn/bosch-gsr", retrieved_at=now,
        price_evidence="Perceuse Bosch GSR 120-LI 320 DT Tunis",
    )
    unk_cond_bosch = ExtractedOffer(
        offer_id="bunk", title="Perceuse Bosch GSR 18V", brand="Bosch",
        price_tnd=Decimal("450"), currency="TND", condition="unknown",
        source="Cava", url="https://www.cava.tn/bosch-gsr18", retrieved_at=now,
        price_evidence="Perceuse Bosch 450 DT",
    )
    acc, rej = filter_and_classify_offers(bosch_drill, [bad_bosch, good_bosch, unk_cond_bosch])
    assert len(rej) == 1
    assert rej[0].offer_id == "bwm"
    assert len(acc) == 2
    assert acc[0].match_type == "exact_model"
    assert acc[1].match_type == "comparable_model"

    # Unknown condition must NOT enter used or new medians
    val = estimate_single_asset(AssetEstimateRequest(equipment=bosch_drill, offers=acc))
    assert val.valid_used_offers_count == 1
    assert val.median_used_price_tnd == Decimal("320.000")

    # 2. Makita accessories rejected for complete power tool
    makita_sander = ConfirmedEquipmentInput(
        id="m1", name="Ponceuse orbitale", category="outillage", brand="Makita", model="BO4841",
        quantity=1, visible_condition="good",
    )
    acc_m, rej_m = filter_and_classify_offers(
        makita_sander,
        [
            ExtractedOffer(
                offer_id="m_pad", title="Papier abrasif disque abrasif Makita 125mm", brand="Makita",
                price_tnd=Decimal("25"), currency="TND", condition="new",
                source="BricoDirect", url="https://www.bricodirect.tn/disque-makita", retrieved_at=now,
                price_evidence="Disque abrasif Makita 25 DT",
            )
        ],
    )
    assert len(acc_m) == 0
    assert len(rej_m) == 1

    # 3. Unknown category excluded in valuation_engine even if passed directly
    unk_cat_offer = ExtractedOffer(
        offer_id="uc1", title="Produit divers Hyundai", brand="Hyundai",
        price_tnd=Decimal("5000"), currency="TND", condition="used",
        source="Tayara", url="https://www.tayara.tn/hyundai-divers", retrieved_at=now,
        price_evidence="Hyundai 5000 DT", match_type="comparable_model",
    )
    hy_comp = ConfirmedEquipmentInput(
        id="hc", name="Compresseur d'air", category="pneumatique", brand="Hyundai",
        quantity=1, visible_condition="good",
    )
    val_unk = estimate_single_asset(AssetEstimateRequest(equipment=hy_comp, offers=[unk_cat_offer]))
    assert val_unk.status == "insufficient_data"
    assert val_unk.estimated_unit_value_tnd is None


def test_query_generator_never_emits_brand_only_queries():
    from models.schemas import ConfirmedEquipmentInput
    from services.query_generator import generate_broadened_queries, generate_exact_queries

    eq = ConfirmedEquipmentInput(
        id="hc2", name="Air compressor", category="pneumatique", brand="Hyundai", model="HYAC2024F",
        quantity=1, visible_condition="good",
    )
    all_q = generate_exact_queries(eq, max_queries=4) + generate_broadened_queries(eq, max_queries=4)
    assert len(all_q) >= 4
    for q in all_q:
        low = q.lower()
        assert any(cat_w in low for cat_w in ("compresseur", "ضاغط", "compressor"))


def test_generic_catalogue_rejection_and_spec_profiles_and_evidence_levels():
    from models.schemas import AssetEstimateRequest, ConfirmedEquipmentInput, ExtractedOffer
    from services.matching_engine import filter_and_classify_offers
    from services.valuation_engine import estimate_single_asset

    now = "2026-12-05T18:30:00Z"
    table_saw = ConfirmedEquipmentInput(
        id="ts1", name="Scie sur table", category="menuiserie",
        equipment_tier="stationary_machine", quantity=1, visible_condition="good",
    )
    generic_offer = ExtractedOffer(
        offer_id="gen1", title="Boutique - Global Distribution Tunisie",
        price_tnd=Decimal("8000"), currency="TND", condition="used",
        source="Web", url="https://global-distribution.tn/boutique?orderby=date&page=1",
        retrieved_at=now, price_evidence="Scie sur table 8000 TND",
    )
    jigsaw_offer = ExtractedOffer(
        offer_id="jig1", title="Scie sauteuse portative 600W",
        price_tnd=Decimal("199"), currency="TND", condition="new",
        source="BricoDirect", url="https://www.bricodirect.tn/produit/scie-sauteuse-600w",
        retrieved_at=now, price_evidence="Scie sauteuse 199 TND",
    )
    acc, rej = filter_and_classify_offers(table_saw, [generic_offer, jigsaw_offer])
    assert len(acc) == 0
    assert len(rej) == 2

    # 3 distinct valuation evidence levels + non-transfer of user_declared_value
    eq_decl = ConfirmedEquipmentInput(
        id="d1", name="Compresseur d'air", category="pneumatique", brand="Hyundai",
        model="HYAC2024F", quantity=1, visible_condition="good",
        user_declared_value_tnd=Decimal("650"),
    )
    val_decl = estimate_single_asset(AssetEstimateRequest(equipment=eq_decl, offers=[]))
    assert val_decl.status == "insufficient_data"
    assert val_decl.evidence_level == "user_declared_value"
    assert val_decl.accounting_transfer_eligible is False
    assert val_decl.can_continue_onboarding is True
    assert val_decl.estimated_unit_value_tnd is None

    eq_doc = ConfirmedEquipmentInput(
        id="d2", name="Compresseur d'air", category="pneumatique", brand="Hyundai",
        quantity=1, visible_condition="good",
        manual_purchase_cost_tnd=Decimal("1200"),
        documented_purchase_invoice_ref="FAC-2025-014",
    )
    val_doc = estimate_single_asset(AssetEstimateRequest(equipment=eq_doc, offers=[]))
    assert val_doc.evidence_level == "documented_purchase_value"
    assert val_doc.accounting_transfer_eligible is False


def test_main_mizen_patrimony_sqlite_persistence_and_separation(tmp_path):
    from fastapi.testclient import TestClient
    from main import app
    from services.patrimony_db import PatrimonyDatabase

    db = PatrimonyDatabase(db_path=tmp_path / "patrimony_test.db")
    db.upsert_assets(
        "usr_1",
        "acc_1",
        [
            {
                "asset_id": "pat_1",
                "name": "Compresseur Hyundai",
                "category": "pneumatique",
                "brand": "Hyundai",
                "model": "HYAC2024F",
                "quantity": 1,
                "visible_condition": "good",
                "valuation_status": "insufficient_data",
                "evidence_level": "user_declared_value",
                "purchase_cost_tnd": None,
                "accounting_book_value_tnd": None,
                "market_estimated_value_tnd": None,
                "user_declared_value_tnd": "750",
                "accounting_transfer_eligible": False,
            }
        ],
    )
    rows, summary = db.list_assets_with_summary("acc_1")
    assert len(rows) == 1
    assert rows[0]["purchase_cost_tnd"] is None
    assert rows[0]["market_estimated_value_tnd"] is None
    assert rows[0]["user_declared_value_tnd"] == "750.000"
    assert rows[0]["accounting_transfer_eligible"] is False
    assert summary["indicative_total_value_tnd"] == "750.000"

    client = TestClient(app)
    r = client.get("/patrimony/assets")
    assert r.status_code == 401


def test_authenticated_patrimony_isolation_effective_policy_and_history():
    from fastapi.testclient import TestClient
    from main import app

    client = TestClient(app)

    # 1. Unauthenticated access must fail with 401
    r_unauth = client.get("/patrimony/assets")
    assert r_unauth.status_code == 401

    # 2. Artisan A logs in
    s_a = client.post("/auth/session", json={"phone": "24819305", "full_name": "Salma Artisan A", "is_demo": True}).json()
    hdr_a = {"Authorization": f"Bearer {s_a['token']}"}

    # Save equipment with insufficient market data (unknown value)
    aid = "e2e_test_asset_001"
    r_save = client.post(
        "/patrimony/assets/batch",
        headers=hdr_a,
        json={
            "assets": [
                {
                    "asset_id": aid,
                    "name": "Air compressor",
                    "category": "pneumatique",
                    "brand": "Hyundai",
                    "model": "HYAC2024F",
                    "quantity": 2,
                    "visible_condition": "good",
                    "valuation_status": "insufficient_data",
                    "evidence_level": "none",
                }
            ]
        },
    )
    assert r_save.status_code == 200
    assert r_save.json()["summary"]["indicative_total_value_tnd"] is None

    # 3. Artisan A enters manual indicative current value (850 TND * qty 2 = 1700.000 TND)
    r_patch = client.patch(
        f"/patrimony/assets/{aid}",
        headers=hdr_a,
        json={"user_declared_value_tnd": "850", "selected_current_evidence": "declared"},
    )
    assert r_patch.status_code == 200
    patched = r_patch.json()["asset"]
    assert patched["effective_unit_value_tnd"] == "850.000"
    assert patched["effective_total_value_tnd"] == "1700.000"
    assert patched["effective_is_verified"] is False
    assert patched["accounting_transfer_eligible"] is False
    assert r_patch.json()["summary"]["indicative_total_value_tnd"] == "1700.000"
    assert r_patch.json()["summary"]["valuation_coverage_pct"] == 100.0

    # 4. Artisan B logs in -> must NOT see or modify Artisan A's asset
    s_b = client.post("/auth/session", json={"phone": "55123456", "full_name": "Karim Artisan B", "is_demo": True}).json()
    hdr_b = {"Authorization": f"Bearer {s_b['token']}"}
    r_b_list = client.get("/patrimony/assets", headers=hdr_b)
    assert r_b_list.status_code == 200
    assert all(a["asset_id"] != aid for a in r_b_list.json()["assets"])
    r_b_patch = client.patch(f"/patrimony/assets/{aid}", headers=hdr_b, json={"quantity": 99})
    assert r_b_patch.status_code == 404

    # 5. Artisan A logs back in -> inventory & history restored, then clean up
    r_a_list = client.get("/patrimony/assets", headers=hdr_a)
    assert any(a["asset_id"] == aid and a["effective_total_value_tnd"] == "1700.000" for a in r_a_list.json()["assets"])
    r_hist = client.get(f"/patrimony/assets/{aid}/history", headers=hdr_a)
    assert r_hist.status_code == 200
    assert len(r_hist.json()["history"]) >= 2
    client.delete(f"/patrimony/assets/{aid}", headers=hdr_a)


def test_extract_json_block_recovers_truncated_equipment_array():
    from services.vision_providers import extract_json_block

    truncated = (
        '{"equipment":[{"name":"Ponceuse orbitale","category":"outillage","quantity":1,"visible_evidence":"Makita"},'
        '{"name":"Scie à ruban","category":"menuiserie","quantity":1,"visible_evidence":"Delta"},'
        '{"name":"Étau","category":"menuiserie","quantity":1'
    )
    recovered = extract_json_block(truncated)
    assert "equipment" in recovered
    assert len(recovered["equipment"]) == 2
    assert recovered["equipment"][0]["name"] == "Ponceuse orbitale"
    assert recovered["equipment"][1]["name"] == "Scie à ruban"

def test_four_digit_amount_and_unrelated_price_snippet():
    from services.currency_normalizer import extract_price_fragment
    from services.product_evidence import product_excerpt
    assert extract_price_fragment("prix 1800 DT") == "1800 DT"
    assert extract_price_fragment("TND 12345") == "TND 12345"
    raw = RawSearchResult(title="Kit de gravure", snippet="Perceuse Bosch 349 DT", url="https://example.tn/tool",
                          source_provider="tavily", domain="example.tn", query_used="perceuse")
    offer = ExtractedOffer(offer_id="x", title=raw.title, price_tnd=Decimal(349), raw_price_text="349 DT",
                           url=raw.url, source=raw.domain, price_evidence=raw.snippet, retrieved_at=raw.retrieved_at)
    assert product_excerpt(raw, offer) is None


def test_unknown_condition_has_separate_reference():
    eq = _sample_equipment()
    offer = ExtractedOffer(offer_id="u", title="Jack F4 machine à coudre", price_tnd=Decimal("780"),
                           match_type="exact_model", source="Tayara", url="https://tayara.tn/item/f4",
                           retrieved_at="2026-12-05", price_evidence="Jack F4 780 DT", condition="unknown")
    val = estimate_single_asset(AssetEstimateRequest(equipment=eq, offers=[offer]))
    assert val.unknown_condition_reference_tnd == Decimal("780")
    assert val.median_used_price_tnd is None
    assert val.estimated_total_value_tnd is None
