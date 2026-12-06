from __future__ import annotations

import base64
import hashlib
import io
import json
import re
import time
from typing import Dict, List, Literal, Optional, Tuple
from groq import AsyncGroq
from PIL import Image, ImageOps

from config import Settings
from models.schemas import (
    ActiveVisionProvider,
    BoundingBox,
    DetectedEquipment,
    DuplicateCandidate,
    ImagePayload,
    ManualCropRequest,
    ManualCropResponse,
    RefineAssetRequest,
    RefineAssetResponse,
    SecondPassComparison,
    StoredImageMeta,
    TokenUsageSummary,
    VisionDetectResponse,
    VisionProviderPreference,
)
from services.asset_crop_service import (
    STORAGE_ROOT,
    create_or_get_session,
    crop_equipment_from_original,
    save_original_image,
    validate_bbox,
)
from services.groq_rate_limiter import shared_groq_limiter
from services.vision_providers import (
    ProviderUnavailableError,
    VisionCallResult,
    prepare_square_padded_for_qwen,
    shared_vision_router,
    unpad_square_bbox_to_original,
)

ALLOWED_MIME_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
MAX_IMAGES_PER_REQUEST = 3

_PASS1_CACHE: Dict[str, List[dict]] = {}
_PASS2_CACHE: Dict[str, dict] = {}

VISION_SYSTEM_PROMPT = (
    "Identify and localize ALL visible professional workshop equipment: "
    "industrial machines, stationary machines, portable power tools, manual tools (hand planes, chisels, saws), "
    "workbenches, bench vises, clamps, and measuring instruments (squares, calipers). "
    "Exclude raw wood/materials, unfinished products, and unrelated clutter. "
    "Group similar small tools (e.g. 'Lot de serre-joints') with is_grouped_lot=true and quantity_uncertain=true if exact count is unclear. "
    "VISUAL DIFFERENTIATION RULES (do NOT rely on a single feature): "
    "- Bandsaw (Scie à ruban) vs Scroll saw (Scie à chantourner): Bandsaw has TWO enclosed wheel housings (upper/lower doors) + tall vertical column + continuous blade; Scroll saw has a low horizontal C-arm + exposed reciprocating blade clamps + NO wheel housings. "
    "- Table saw vs Miter saw: Table saw has flat rip-fence table; Miter saw has pivoting chop arm on rotating base. "
    "- Drill press vs Milling machine: Drill press has belt head + round column + quill handle; Milling machine has rigid box/dovetail column + X/Y handwheel cross-slide table. "
    "- Planer vs Jointer: Planer feeds boards under cutterhead; Jointer has long coplanar tables with fence above cutterhead. "
    "- Orbital sander vs Angle grinder: Sander has flat pad + dust port; Grinder has 90° bevel head + side handle + thin disc guard. "
    "If uncertain, list candidate labels in alternative_classifications. Never invent brand/model (use null). Never estimate prices. "
    "Return compact JSON: {\"equipment\":[{\"name\":str,\"name_tn\":str,\"category\":str,"
    "\"equipment_tier\":\"industrial_machine|stationary_machine|power_tool|manual_tool|workbench_fixture|measuring_tool\","
    "\"brand\":str|null,\"model\":str|null,\"quantity\":int,\"quantity_uncertain\":bool,\"is_grouped_lot\":bool,"
    "\"alternative_classifications\":[str],\"visible_condition\":\"new|like_new|good|fair|poor|unknown\","
    "\"identification_confidence\":\"high|medium|low\",\"requires_closer_photo\":bool,"
    "\"visible_evidence\":str,\"bbox\":{\"x_min\":int,\"y_min\":int,\"x_max\":int,\"y_max\":int}|null,"
    "\"bbox_confidence\":\"high|medium|low\"}]}"
)

SECOND_PASS_SYSTEM_PROMPT = (
    "Inspect each cropped equipment image INDEPENDENTLY without assuming any prior label. "
    "Verify visual differentiation carefully: "
    "Bandsaw has upper+lower enclosed wheel housings; Scroll saw has horizontal C-arm with no wheel housings. "
    "Drill press has round column+quill handle; Milling machine has X/Y cross-slide table. "
    "Set model ONLY if visibly readable. List alternative_classifications if ambiguous. "
    "Return compact JSON: {\"refinements\":[{\"asset_id\":str,\"name\":str,\"name_tn\":str,\"category\":str,"
    "\"brand\":str|null,\"model\":str|null,\"alternative_classifications\":[str],"
    "\"visible_condition\":\"new|like_new|good|fair|poor|unknown\",\"identification_confidence\":\"high|medium|low\","
    "\"readable_labels\":[str],\"distinguishing_evidence\":str}]}"
)


def validate_and_compress_image(
    payload: ImagePayload, max_size_mb: float = 10.0
) -> Tuple[str, str]:
    mime = payload.mime_type.lower().strip()
    if mime not in ALLOWED_MIME_TYPES:
        raise ValueError(
            f"Format d'image non supporté ({payload.mime_type}). Formats acceptés : JPEG, PNG, WEBP."
        )

    raw_b64 = payload.base64_data
    if "," in raw_b64 and raw_b64.startswith("data:"):
        raw_b64 = raw_b64.split(",", 1)[1]

    try:
        raw_bytes = base64.b64decode(raw_b64, validate=True)
    except Exception as exc:
        raise ValueError(f"Données image base64 invalides pour {payload.filename}.") from exc

    max_bytes = int(max_size_mb * 1024 * 1024)
    if len(raw_bytes) > max_bytes:
        raise ValueError(
            f"L'image {payload.filename} dépasse la taille maximale autorisée ({max_size_mb:.0f} Mo)."
        )

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            img = ImageOps.exif_transpose(img)
            if img.mode not in ("RGB", "L"):
                img = img.convert("RGB")
            elif img.mode == "L":
                img = img.convert("RGB")

            max_dim = 1280
            if max(img.size) > max_dim:
                img.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)

            out_buf = io.BytesIO()
            img.save(out_buf, format="JPEG", quality=82, optimize=True)
            compressed_b64 = base64.b64encode(out_buf.getvalue()).decode("ascii")
            return compressed_b64, "image/jpeg"
    except Exception as exc:
        raise ValueError(f"Impossible de décoder l'image {payload.filename}.") from exc


def _prepare_square_padded_for_qwen(
    b64_data: str, target_max_dim: int = 896
) -> Tuple[str, int, int, int]:
    raw = base64.b64decode(b64_data)
    with Image.open(io.BytesIO(raw)) as img:
        w, h = img.size
        side = max(w, h)
        square = Image.new("RGB", (side, side), (240, 240, 240))
        square.paste(img, (0, 0))
        if side > target_max_dim:
            square.thumbnail((target_max_dim, target_max_dim), Image.Resampling.LANCZOS)
        out = io.BytesIO()
        square.save(out, format="JPEG", quality=80, optimize=True)
        return base64.b64encode(out.getvalue()).decode("ascii"), w, h, side


def _downscale_crop_for_pass2(crop_b64: str, max_dim: int = 512) -> str:
    raw = base64.b64decode(crop_b64)
    with Image.open(io.BytesIO(raw)) as img:
        if max(img.size) > max_dim:
            img.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
        out = io.BytesIO()
        img.save(out, format="JPEG", quality=80, optimize=True)
        return base64.b64encode(out.getvalue()).decode("ascii")


def _unpad_square_bbox_to_original(
    raw_bbox: object, orig_w: int, orig_h: int
) -> Optional[BoundingBox]:
    if not raw_bbox:
        return None
    if isinstance(raw_bbox, list) and len(raw_bbox) == 4:
        x1, y1, x2, y2 = [float(v) for v in raw_bbox]
    elif isinstance(raw_bbox, dict):
        try:
            x1 = float(raw_bbox["x_min"])
            y1 = float(raw_bbox["y_min"])
            x2 = float(raw_bbox["x_max"])
            y2 = float(raw_bbox["y_max"])
        except (KeyError, TypeError, ValueError):
            return None
    else:
        return None

    side = max(orig_w, orig_h)
    if side <= 0 or orig_w <= 0 or orig_h <= 0:
        return None

    px1 = (x1 / 1000.0) * side
    py1 = (y1 / 1000.0) * side
    px2 = (x2 / 1000.0) * side
    py2 = (y2 / 1000.0) * side

    ox1 = max(0, min(1000, int(round((px1 / orig_w) * 1000.0))))
    oy1 = max(0, min(1000, int(round((py1 / orig_h) * 1000.0))))
    ox2 = max(0, min(1000, int(round((px2 / orig_w) * 1000.0))))
    oy2 = max(0, min(1000, int(round((py2 / orig_h) * 1000.0))))

    candidate = BoundingBox(x_min=ox1, y_min=oy1, x_max=ox2, y_max=oy2)
    return candidate if validate_bbox(candidate) else None


def compute_bbox_iou(a: BoundingBox, b: BoundingBox) -> float:
    ix1 = max(a.x_min, b.x_min)
    iy1 = max(a.y_min, b.y_min)
    ix2 = min(a.x_max, b.x_max)
    iy2 = min(a.y_max, b.y_max)
    if ix2 <= ix1 or iy2 <= iy1:
        return 0.0
    inter = (ix2 - ix1) * (iy2 - iy1)
    area_a = (a.x_max - a.x_min) * (a.y_max - a.y_min)
    area_b = (b.x_max - b.x_min) * (b.y_max - b.y_min)
    union = area_a + area_b - inter
    return inter / union if union > 0 else 0.0


def map_tile_bbox_to_full_image(
    tile_bbox: BoundingBox,
    tile_x_range: Tuple[int, int],
    tile_y_range: Tuple[int, int],
) -> Optional[BoundingBox]:
    """Map [0..1000] bbox from a tile back to full-image [0..1000] coords."""
    tx0, tx1 = tile_x_range
    ty0, ty1 = tile_y_range
    tw = tx1 - tx0
    th = ty1 - ty0
    ox1 = max(0, min(1000, int(round(tx0 + (tile_bbox.x_min / 1000.0) * tw))))
    oy1 = max(0, min(1000, int(round(ty0 + (tile_bbox.y_min / 1000.0) * th))))
    ox2 = max(0, min(1000, int(round(tx0 + (tile_bbox.x_max / 1000.0) * tw))))
    oy2 = max(0, min(1000, int(round(ty0 + (tile_bbox.y_max / 1000.0) * th))))
    cand = BoundingBox(x_min=ox1, y_min=oy1, x_max=ox2, y_max=oy2)
    return cand if validate_bbox(cand) else None


def merge_overlapping_detections(
    items: List[DetectedEquipment], iou_threshold: float = 0.45
) -> List[DetectedEquipment]:
    """Deduplicate overlapping detections from tiled + global passes."""
    merged: List[DetectedEquipment] = []
    for item in items:
        is_dup = False
        if item.bbox is not None:
            for existing in merged:
                if (
                    existing.image_reference == item.image_reference
                    and existing.bbox is not None
                ):
                    iou = compute_bbox_iou(existing.bbox, item.bbox)
                    same_cat = existing.category.lower() == item.category.lower()
                    same_name = existing.name.lower() == item.name.lower()
                    if iou >= iou_threshold and (same_cat or same_name):
                        is_dup = True
                        break
        if not is_dup:
            merged.append(item)
    return merged


def _extract_json_block(text: str) -> dict:
    cleaned = text.strip()
    fence_match = re.search(r"```(?:json)?\s*(\{.*\})\s*```", cleaned, re.DOTALL)
    if fence_match:
        cleaned = fence_match.group(1)
    else:
        brace_match = re.search(r"\{.*\}", cleaned, re.DOTALL)
        if brace_match:
            cleaned = brace_match.group(0)
    return json.loads(cleaned)


def detect_duplicate_candidates(
    items: List[DetectedEquipment],
) -> List[DuplicateCandidate]:
    duplicates: List[DuplicateCandidate] = []
    for idx, item in enumerate(items):
        brand_a = (item.brand or "").strip().lower()
        model_a = (item.model or "").strip().lower()
        name_a = item.name.strip().lower()
        for prev in items[:idx]:
            if prev.image_reference == item.image_reference:
                continue
            brand_b = (prev.brand or "").strip().lower()
            model_b = (prev.model or "").strip().lower()
            name_b = prev.name.strip().lower()

            same_brand_model = bool(
                brand_a and model_a and brand_a == brand_b and model_a == model_b
            )
            same_name_cat = (
                item.category.lower() == prev.category.lower() and name_a == name_b
            )
            if same_brand_model or same_name_cat:
                reason = (
                    f"Même marque/référence ({item.brand} {item.model}) détectée sur {prev.image_reference} et {item.image_reference}."
                    if same_brand_model
                    else f"Équipement similaire ({item.name}) détecté sur {prev.image_reference} et {item.image_reference}."
                )
                item.potential_duplicate_of = prev.id
                duplicates.append(
                    DuplicateCandidate(
                        asset_id=item.id,
                        duplicate_of_id=prev.id,
                        reason=reason,
                    )
                )
                break
    return duplicates


def _apply_refinement_safely(eq: DetectedEquipment, r: dict) -> None:
    """Do NOT overwrite Pass 1 without high confidence + distinguishing evidence."""
    ref_name = str(r.get("name") or eq.name)
    ref_tn = str(r.get("name_tn") or eq.name_tn or ref_name)
    ref_brand = r.get("brand") if r.get("brand") else eq.brand
    ref_model = r.get("model") if r.get("model") else eq.model
    ref_conf = r.get("identification_confidence") or "medium"
    distinguishing_ev = str(
        r.get("distinguishing_evidence")
        or r.get("correction_reason")
        or "Inspection visuelle sur recadrage."
    )
    alts = [str(a) for a in (r.get("alternative_classifications") or []) if a]

    name_differs = ref_name.strip().lower() != eq.name.strip().lower()
    can_overwrite_name = (
        not name_differs
        or (ref_conf == "high" and len(distinguishing_ev.strip()) >= 15)
    )

    final_name = ref_name if can_overwrite_name else eq.name
    if name_differs and not can_overwrite_name:
        if ref_name not in eq.alternative_classifications:
            alts.append(ref_name)
        distinguishing_ev = (
            f"Classification initiale conservée ({eq.name}) ; alternative proposée : {ref_name}. {distinguishing_ev}"
        )
    elif name_differs and can_overwrite_name and eq.name not in alts:
        alts.append(eq.name)

    changed = (
        final_name.lower() != eq.name.lower()
        or (ref_brand or "") != (eq.brand or "")
        or (ref_model or "") != (eq.model or "")
    )
    eq.second_pass_applied = True
    eq.second_pass_comparison = SecondPassComparison(
        initial_name=eq.name,
        initial_brand=eq.brand,
        initial_model=eq.model,
        refined_name=final_name,
        refined_brand=ref_brand,
        refined_model=ref_model,
        readable_labels=[
            str(lbl) for lbl in (r.get("readable_labels") or []) if lbl
        ],
        correction_reason=distinguishing_ev,
        changed=changed,
    )
    eq.name = final_name
    eq.name_tn = ref_tn if can_overwrite_name else eq.name_tn
    eq.category = str(r.get("category") or eq.category)
    eq.brand = ref_brand
    eq.model = ref_model
    # Merge unique alternative classifications
    merged_alts = list(dict.fromkeys(eq.alternative_classifications + alts))
    eq.alternative_classifications = [
        a for a in merged_alts if a.lower() != eq.name.lower()
    ]
    if r.get("visible_condition") in (
        "new",
        "like_new",
        "good",
        "fair",
        "poor",
        "unknown",
    ):
        eq.visible_condition = r["visible_condition"]
    if ref_conf in ("high", "medium", "low"):
        eq.identification_confidence = ref_conf
    eq.requires_closer_photo = not bool(eq.brand and eq.model)


async def _run_second_pass_on_crops(
    settings: Settings,
    items_with_crops: List[Tuple[DetectedEquipment, str]],
    warnings: List[str],
    vision_provider: VisionProviderPreference = "auto",
) -> Tuple[Optional[ActiveVisionProvider], Optional[str], bool, Optional[str], TokenUsageSummary]:
    """Independent 2nd-pass inspection on cropped equipment (1-2 crops per batch, cached)."""
    pending: List[Tuple[DetectedEquipment, str, str]] = []
    agg_usage = TokenUsageSummary()
    used_provider: Optional[ActiveVisionProvider] = None
    used_model: Optional[str] = None
    fallback_used = False
    fallback_reason: Optional[str] = None

    for eq, crop_b64 in items_with_crops:
        crop_hash = hashlib.sha256(crop_b64.encode("ascii")).hexdigest()
        cache_k = f"{crop_hash}:{vision_provider}"
        if cache_k in _PASS2_CACHE:
            _apply_refinement_safely(eq, _PASS2_CACHE[cache_k])
        else:
            pending.append((eq, _downscale_crop_for_pass2(crop_b64), cache_k))

    idx = 0
    while idx < len(pending):
        batch_size = 1 if shared_groq_limiter.remaining_tokens < 4800 else 2
        batch = pending[idx : idx + batch_size]
        idx += len(batch)

        # Do NOT pass Pass 1's label to avoid anchoring bias
        user_prompt = (
            "Identify each cropped item independently: "
            + ", ".join(
                f"{i + 1}=asset_id:'{eq.id}'" for i, (eq, _, _) in enumerate(batch)
            )
        )
        crop_items = [
            {"asset_id": eq.id, "crop_b64": small_b64}
            for eq, small_b64, _ in batch
        ]

        try:
            call_res, _ = await shared_vision_router.refine_crops(
                crop_items=crop_items,
                system_prompt=SECOND_PASS_SYSTEM_PROMPT,
                user_prompt=user_prompt,
                max_tokens=500,
                preference=vision_provider,
                settings=settings,
            )
            used_provider = call_res.provider_id
            used_model = call_res.model_used
            if call_res.fallback_used:
                fallback_used = True
                fallback_reason = call_res.fallback_reason or fallback_reason
            agg_usage.prompt_tokens += call_res.token_usage.prompt_tokens
            agg_usage.completion_tokens += call_res.token_usage.completion_tokens
            agg_usage.total_tokens += call_res.token_usage.total_tokens

            parsed = call_res.raw_json
            refs = {
                str(r.get("asset_id")): r
                for r in parsed.get("refinements", [])
                if isinstance(r, dict) and r.get("asset_id")
            }
            for eq, _, cache_k in batch:
                r = refs.get(eq.id)
                if r:
                    _PASS2_CACHE[cache_k] = r
                    _apply_refinement_safely(eq, r)
        except Exception:
            warnings.append(
                "Analyse individuelle partielle (fournisseurs IA temporairement limités) — les équipements et recadrages initiaux sont conservés."
            )
            continue

    return used_provider, used_model, fallback_used, fallback_reason, agg_usage


async def _run_tiled_scan_for_image(
    settings: Settings,
    sid: str,
    image_id: str,
    warnings: List[str],
    vision_provider: VisionProviderPreference = "auto",
) -> List[DetectedEquipment]:
    """Optional 2x2 overlapping tile scan for smaller tools missed in global view."""
    safe_img_id = re.sub(r"[^a-zA-Z0-9_-]", "_", image_id)
    orig_path = STORAGE_ROOT / sid / f"orig_{safe_img_id}.jpg"
    if not orig_path.exists():
        return []

    tile_ranges = [
        ((0, 550), (0, 550)),
        ((450, 1000), (0, 550)),
        ((0, 550), (450, 1000)),
        ((450, 1000), (450, 1000)),
    ]

    found: List[DetectedEquipment] = []
    with Image.open(orig_path) as orig:
        for t_idx, (xr, yr) in enumerate(tile_ranges):
            w, h = orig.size
            px1, py1 = int(xr[0] / 1000 * w), int(yr[0] / 1000 * h)
            px2, py2 = int(xr[1] / 1000 * w), int(yr[1] / 1000 * h)
            tile = orig.crop((px1, py1, px2, py2))
            buf = io.BytesIO()
            tile.save(buf, format="JPEG", quality=80)
            tile_b64 = base64.b64encode(buf.getvalue()).decode("ascii")
            tw, th = tile.size
            try:
                call_res, provider = await shared_vision_router.detect_objects(
                    images=[
                        {
                            "image_id": f"{image_id}_tile_{t_idx}",
                            "base64_data": tile_b64,
                            "mime_type": "image/jpeg",
                        }
                    ],
                    system_prompt=VISION_SYSTEM_PROMPT,
                    user_prompt=f"Detect smaller workshop tools, clamps, vises, planes, chisels, measuring tools in tile {t_idx + 1}.",
                    max_tokens=700,
                    preference=vision_provider,
                    settings=settings,
                )
                for raw in call_res.raw_json.get("equipment", []):
                    if not isinstance(raw, dict):
                        continue
                    tile_box = provider.normalize_bbox(
                        raw.get("bbox") or raw.get("box_2d"), tw, th
                    )
                    full_box = (
                        map_tile_bbox_to_full_image(tile_box, xr, yr)
                        if tile_box
                        else None
                    )
                    found.append(
                        _raw_dict_to_equipment(
                            raw, asset_id="tile_tmp", image_ref=image_id, bbox=full_box
                        )
                    )
            except Exception:
                warnings.append(
                    "Analyse en tuiles interrompue partiellement pour respecter le quota IA."
                )
                break
    return found


def _raw_dict_to_equipment(
    raw: dict, asset_id: str, image_ref: str, bbox: Optional[BoundingBox]
) -> DetectedEquipment:
    bbox_conf = raw.get("bbox_confidence")
    if bbox_conf not in ("high", "medium", "low"):
        bbox_conf = "medium" if bbox else "low"

    tier = raw.get("equipment_tier")
    if tier not in (
        "industrial_machine",
        "stationary_machine",
        "power_tool",
        "manual_tool",
        "workbench_fixture",
        "measuring_tool",
    ):
        tier = "stationary_machine"

    is_grouped = bool(raw.get("is_grouped_lot", False))
    low_val_default = tier in ("manual_tool", "measuring_tool")

    return DetectedEquipment(
        id=asset_id,
        name=str(raw.get("name") or "Équipement professionnel"),
        name_tn=str(raw.get("name_tn")) if raw.get("name_tn") else None,
        category=str(raw.get("category") or "autre"),
        equipment_tier=tier,
        brand=raw.get("brand") if raw.get("brand") else None,
        model=raw.get("model") if raw.get("model") else None,
        quantity=max(1, int(raw.get("quantity") or 1)),
        quantity_uncertain=bool(raw.get("quantity_uncertain", False)),
        is_grouped_lot=is_grouped,
        alternative_classifications=[
            str(a) for a in (raw.get("alternative_classifications") or []) if a
        ],
        exclude_from_valuation=low_val_default,
        visible_condition=raw.get("visible_condition") or "unknown",
        identification_confidence=raw.get("identification_confidence") or "medium",
        requires_closer_photo=bool(
            raw.get("requires_closer_photo", False)
            or (tier in ("industrial_machine", "stationary_machine", "power_tool") and (not raw.get("brand") or not raw.get("model")))
        ),
        visible_evidence=str(
            raw.get("visible_evidence") or "Visuel détecté sur la photographie fournie"
        ),
        image_reference=image_ref,
        bbox=bbox,
        bbox_confidence=bbox_conf if bbox else None,
        localization_status="localized" if bbox else "pending_confirmation",
    )


def _demo_fixture_detection(images: List[ImagePayload]) -> VisionDetectResponse:
    first_ref = images[0].image_id if images else "image_001"
    items = [
        DetectedEquipment(
            id="asset_001",
            name="Machine à coudre industrielle",
            name_tn="ماكينة خياطة صناعية",
            category="couture",
            equipment_tier="industrial_machine",
            brand="Jack",
            model="F4",
            quantity=1,
            visible_condition="good",
            identification_confidence="high",
            requires_closer_photo=False,
            visible_evidence="[MODE DÉMO] Exemple de démonstration — Jack F4",
            image_reference=first_ref,
            bbox=BoundingBox(x_min=80, y_min=150, x_max=480, y_max=780),
            bbox_confidence="high",
            localization_status="localized",
        ),
    ]
    return VisionDetectResponse(
        equipment=items,
        duplicate_candidates=[],
        warnings=[
            "Mode démonstration actif : ces détections sont des exemples fictifs pour tester l'interface sans clé API."
        ],
        analysis_mode="demo_fixture",
        model_used="demo-fixture",
    )


def should_run_second_pass(eq: DetectedEquipment) -> bool:
    """Adaptive 2nd-pass gate: skip clear detections, refine only uncertain/conflicting/labeled items."""
    if eq.equipment_tier in ("manual_tool", "workbench_fixture", "measuring_tool"):
        return False
    if eq.alternative_classifications:
        return True
    if eq.identification_confidence != "high":
        return True
    # Skip if high confidence and either brand+model already known or no brand label visible
    if eq.brand and not eq.model and eq.requires_closer_photo:
        return True
    return False


async def detect_equipment_from_images(
    images: List[ImagePayload],
    settings: Settings,
    demo_mode: bool = False,
    analysis_mode: str = "fast",
    vision_provider: VisionProviderPreference = "auto",
    enable_second_pass: bool = False,
    enable_tiled_scan: bool = False,
    session_id: Optional[str] = None,
) -> VisionDetectResponse:
    if demo_mode:
        return _demo_fixture_detection(images)

    if not settings.has_groq_key() and not settings.has_gemini_key():
        raise RuntimeError(
            "Aucun fournisseur Vision configuré (GROQ_API_KEY ou GEMINI_API_KEY). Configurez backend/.env ou activez le mode démonstration."
        )

    t_start = time.perf_counter()
    timings: Dict[str, int] = {}

    sid, token = create_or_get_session(session_id)
    original_metas: List[StoredImageMeta] = []
    dims_by_img: Dict[str, Tuple[int, int]] = {}
    compressed_by_img: Dict[str, Tuple[str, str]] = {}
    hash_by_img: Dict[str, str] = {}

    for img_payload in images:
        compressed_b64, mime_out = validate_and_compress_image(
            img_payload, max_size_mb=settings.max_image_size_mb
        )
        meta = save_original_image(sid, token, img_payload)
        original_metas.append(meta)
        dims_by_img[img_payload.image_id] = (meta.width, meta.height)
        compressed_by_img[img_payload.image_id] = (compressed_b64, mime_out)
        hash_by_img[img_payload.image_id] = hashlib.sha256(
            compressed_b64.encode("ascii")
        ).hexdigest()

    all_items: List[DetectedEquipment] = []
    warnings: List[str] = []
    agg_usage = TokenUsageSummary()
    active_provider: Optional[ActiveVisionProvider] = None
    active_model: Optional[str] = None
    fallback_used = False
    fallback_reason: Optional[str] = None
    last_provider_err: Optional[Exception] = None

    t_p1 = time.perf_counter()
    for img_payload in images:
        ref = img_payload.image_id
        cache_key = f"{hash_by_img[ref]}:{vision_provider}"
        orig_w, orig_h = dims_by_img.get(ref, (1000, 1000))

        if cache_key in _PASS1_CACHE:
            cached_entry = _PASS1_CACHE[cache_key]
            # Backwards compatible with list cache entries
            if isinstance(cached_entry, dict):
                raw_list = cached_entry.get("equipment", [])
                c_provider = cached_entry.get("provider_id", "groq_vision")
                active_provider = c_provider
                active_model = cached_entry.get("model_used")
            else:
                raw_list = cached_entry
                c_provider = "groq_vision"
                active_provider = active_provider or "groq_vision"
                active_model = active_model or settings.groq_vision_model
            norm_provider = shared_vision_router.get_provider(c_provider)
        else:
            comp_b64, comp_mime = compressed_by_img[ref]
            try:
                call_res, norm_provider = await shared_vision_router.detect_objects(
                    images=[
                        {
                            "image_id": ref,
                            "base64_data": comp_b64,
                            "mime_type": comp_mime,
                        }
                    ],
                    system_prompt=VISION_SYSTEM_PROMPT,
                    user_prompt=(
                        f"Detect & localize ALL workshop equipment (machines, power tools, workbenches, vises, clamps, hand tools, measuring tools) on '{img_payload.filename}' with 0..1000 bbox."
                    ),
                    max_tokens=900,
                    preference=vision_provider,
                    settings=settings,
                )
            except ProviderUnavailableError as exc:
                last_provider_err = exc
                if all_items:
                    warnings.append(
                        f"Analyse interrompue sur {img_payload.filename} ({exc.reason}) — résultats partiels conservés pour confirmation manuelle."
                    )
                    break
                continue

            active_provider = call_res.provider_id
            active_model = call_res.model_used
            if call_res.fallback_used:
                fallback_used = True
                fallback_reason = call_res.fallback_reason or fallback_reason
            agg_usage.prompt_tokens += call_res.token_usage.prompt_tokens
            agg_usage.completion_tokens += call_res.token_usage.completion_tokens
            agg_usage.total_tokens += call_res.token_usage.total_tokens

            raw_list = call_res.raw_json.get("equipment", [])
            if isinstance(raw_list, list) and raw_list:
                _PASS1_CACHE[cache_key] = {
                    "equipment": raw_list,
                    "provider_id": call_res.provider_id,
                    "model_used": call_res.model_used,
                }

        if not isinstance(raw_list, list):
            warnings.append(
                f"Réponse inattendue du modèle vision pour {img_payload.filename}."
            )
            continue

        for raw in raw_list:
            if not isinstance(raw, dict):
                continue
            bbox = norm_provider.normalize_bbox(
                raw.get("bbox") or raw.get("box_2d"), orig_w, orig_h
            )
            all_items.append(
                _raw_dict_to_equipment(raw, asset_id="tmp", image_ref=ref, bbox=bbox)
            )

        if enable_tiled_scan and analysis_mode == "deep":
            tiled_items = await _run_tiled_scan_for_image(
                settings, sid, ref, warnings, vision_provider=vision_provider
            )
            all_items.extend(tiled_items)

    if not all_items and last_provider_err is not None:
        # Both providers unavailable and no partial detections: surface partial empty session with warning if requested, or raise
        warnings.append(
            f"Fournisseurs Vision IA temporairement indisponibles ({last_provider_err}). Vous pouvez ajouter vos équipements manuellement."
        )
        timings["pass1_localization_ms"] = int((time.perf_counter() - t_p1) * 1000)
        timings["total_ms"] = int((time.perf_counter() - t_start) * 1000)
        return VisionDetectResponse(
            session_id=sid,
            original_images=original_metas,
            equipment=[],
            duplicate_candidates=[],
            warnings=warnings,
            stage_timings_ms=timings,
            analysis_mode=(
                "live_gemini_vision"
                if vision_provider == "gemini_vision"
                else "live_groq_vision"
            ),
            provider_used=None,
            model_used=None,
            fallback_used=False,
            fallback_reason=str(last_provider_err),
            token_usage=agg_usage,
        )

    all_items = merge_overlapping_detections(all_items)
    for idx, item in enumerate(all_items):
        item.id = f"asset_{idx + 1:03d}"

    timings["pass1_localization_ms"] = int((time.perf_counter() - t_p1) * 1000)

    # Automatic Pillow cropping
    t_crop = time.perf_counter()
    counts_per_image: Dict[str, int] = {}
    for it in all_items:
        counts_per_image[it.image_reference] = (
            counts_per_image.get(it.image_reference, 0) + 1
        )

    items_for_second_pass: List[Tuple[DetectedEquipment, str]] = []
    for item in all_items:
        if item.bbox is None:
            continue
        is_multi = counts_per_image.get(item.image_reference, 1) > 1
        try:
            crop_url, thumb_url, crop_b64 = crop_equipment_from_original(
                session_id=sid,
                token=token,
                image_id=item.image_reference,
                asset_id=item.id,
                bbox=item.bbox,
                padding_ratio=0.06,
                reject_full_frame_when_multi=is_multi,
            )
            item.cropped_image_url = crop_url
            item.cropped_thumbnail_url = thumb_url
            # Adaptive 2nd-pass selection: only uncertain, alternative-laden, or labeled items
            if should_run_second_pass(item):
                items_for_second_pass.append((item, crop_b64))
        except Exception:
            item.bbox = None
            item.cropped_image_url = None
            item.cropped_thumbnail_url = None
            item.localization_status = "pending_confirmation"
            warnings.append(
                f"Recadrage nécessaire pour {item.name} — veuillez tracer le cadre manuellement dans Vue atelier."
            )
    timings["cropping_ms"] = int((time.perf_counter() - t_crop) * 1000)

    run_pass2 = (analysis_mode == "deep" or enable_second_pass) and settings.enable_second_pass_recognition
    if run_pass2 and items_for_second_pass:
        t_p2 = time.perf_counter()
        p2_prov, p2_model, p2_fb, p2_fb_reason, p2_usage = await _run_second_pass_on_crops(
            settings,
            items_for_second_pass,
            warnings,
            vision_provider=vision_provider,
        )
        timings["pass2_recognition_ms"] = int((time.perf_counter() - t_p2) * 1000)
        agg_usage.prompt_tokens += p2_usage.prompt_tokens
        agg_usage.completion_tokens += p2_usage.completion_tokens
        agg_usage.total_tokens += p2_usage.total_tokens
        if p2_fb:
            fallback_used = True
            fallback_reason = p2_fb_reason or fallback_reason
        if not active_provider and p2_prov:
            active_provider = p2_prov
            active_model = p2_model

    duplicates = detect_duplicate_candidates(all_items)
    if not all_items:
        warnings.append(
            "Aucun équipement professionnel clairement identifiable n'a été détecté. Essayez une photo plus nette ou ajoutez manuellement."
        )

    timings["total_ms"] = int((time.perf_counter() - t_start) * 1000)

    resolved_mode: Literal["live_groq_vision", "live_gemini_vision", "demo_fixture"] = (
        "live_gemini_vision"
        if active_provider == "gemini_vision"
        else "live_groq_vision"
    )

    return VisionDetectResponse(
        session_id=sid,
        original_images=original_metas,
        equipment=all_items,
        duplicate_candidates=duplicates,
        warnings=warnings,
        stage_timings_ms=timings,
        analysis_mode=resolved_mode,
        provider_used=active_provider,
        model_used=active_model,
        fallback_used=fallback_used,
        fallback_reason=fallback_reason,
        token_usage=agg_usage,
    )


async def manual_recrop_asset(
    req: ManualCropRequest,
    settings: Settings,
) -> ManualCropResponse:
    sid, token = create_or_get_session(req.session_id)
    crop_url, thumb_url, crop_b64 = crop_equipment_from_original(
        session_id=sid,
        token=token,
        image_id=req.image_id,
        asset_id=req.asset_id,
        bbox=req.bbox,
        padding_ratio=0.04,
        reject_full_frame_when_multi=False,
    )

    comparison: Optional[SecondPassComparison] = None
    if req.run_second_pass and (settings.has_groq_key() or settings.has_gemini_key()):
        dummy = DetectedEquipment(
            id=req.asset_id,
            name="Équipement recadré",
            category="autre",
            visible_evidence="Recadrage manuel",
            image_reference=req.image_id,
        )
        await _run_second_pass_on_crops(settings, [(dummy, crop_b64)], [])
        comparison = dummy.second_pass_comparison

    return ManualCropResponse(
        asset_id=req.asset_id,
        bbox=req.bbox,
        cropped_image_url=crop_url,
        cropped_thumbnail_url=thumb_url,
        localization_status="manual_adjusted",
        second_pass_comparison=comparison,
    )


async def refine_single_asset(
    req: RefineAssetRequest,
    settings: Settings,
) -> RefineAssetResponse:
    """Explicit single-equipment AI refinement triggered by the user ('Affiner avec IA')."""
    if not settings.has_groq_key() and not settings.has_gemini_key():
        raise RuntimeError("Aucun fournisseur Vision configuré.")

    sid, _ = create_or_get_session(req.session_id)
    safe_asset_id = re.sub(r"[^a-zA-Z0-9_-]", "_", req.asset_id)
    crop_path = STORAGE_ROOT / sid / f"{safe_asset_id}_crop.jpg"
    if not crop_path.exists():
        raise FileNotFoundError("Image recadrée introuvable pour cet équipement.")

    crop_b64 = base64.b64encode(crop_path.read_bytes()).decode("ascii")
    eq = DetectedEquipment(
        id=req.asset_id,
        name=req.current_name,
        category=req.current_category,
        brand=req.current_brand,
        model=req.current_model,
        visible_evidence="Affinement individuel demandé",
        image_reference=req.image_id,
    )
    warnings: List[str] = []
    t0 = time.perf_counter()
    used_prov, used_model, fb_used, fb_reason, usage = await _run_second_pass_on_crops(
        settings,
        [(eq, crop_b64)],
        warnings,
        vision_provider=req.vision_provider,
    )
    latency_ms = int((time.perf_counter() - t0) * 1000)

    return RefineAssetResponse(
        asset_id=req.asset_id,
        name=eq.name,
        name_tn=eq.name_tn,
        category=eq.category,
        brand=eq.brand,
        model=eq.model,
        alternative_classifications=eq.alternative_classifications,
        visible_condition=eq.visible_condition,
        identification_confidence=eq.identification_confidence,
        second_pass_comparison=eq.second_pass_comparison,
        warning=warnings[0] if warnings else None,
        provider_used=used_prov,
        model_used=used_model,
        fallback_used=fb_used,
        fallback_reason=fb_reason,
        latency_ms=latency_ms,
        token_usage=usage,
    )
