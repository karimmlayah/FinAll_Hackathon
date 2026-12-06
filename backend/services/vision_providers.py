from __future__ import annotations

import asyncio
import base64
import io
import json
import re
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Dict, List, Literal, Optional, Tuple

import httpx
from groq import APIStatusError, AsyncGroq
from PIL import Image

from config import Settings
from models.schemas import (
    BoundingBox,
    TokenUsageSummary,
    VisionProviderPreference,
)
from services.asset_crop_service import validate_bbox
from services.groq_rate_limiter import shared_groq_limiter

GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta"


class ProviderUnavailableError(RuntimeError):
    """Raised when a vision provider is rate-limited, unconfigured, or unreachable."""

    def __init__(
        self,
        provider_id: str,
        reason: str,
        retry_after_s: Optional[float] = None,
        status_code: Optional[int] = None,
    ) -> None:
        super().__init__(reason)
        self.provider_id = provider_id
        self.reason = reason
        self.retry_after_s = retry_after_s
        self.status_code = status_code


@dataclass
class ProviderRateLimitState:
    provider_id: str
    configured: bool
    available_for_routing: bool
    cooldown_remaining_s: int = 0
    remaining_tokens: Optional[int] = None
    tpm_limit: Optional[int] = None
    last_latency_ms: Optional[int] = None
    last_error: Optional[str] = None
    total_requests: int = 0
    total_tokens_used: int = 0


@dataclass
class VisionCallResult:
    raw_json: dict
    provider_id: Literal["groq_vision", "gemini_vision"]
    model_used: str
    latency_ms: int
    token_usage: TokenUsageSummary = field(default_factory=TokenUsageSummary)
    fallback_used: bool = False
    fallback_reason: Optional[str] = None
    # For coordinate normalization: map image_id -> (orig_w, orig_h)
    image_dimensions: Dict[str, Tuple[int, int]] = field(default_factory=dict)


def _recover_complete_objects_from_truncated_json(text: str) -> Optional[dict]:
    """Recover complete JSON objects from a truncated {\"equipment\": [...]} or {\"refinements\": [...]} payload."""
    for key in ("equipment", "refinements", "offers"):
        m = re.search(rf'"{key}"\s*:\s*\[', text)
        if not m:
            continue
        idx = m.end()
        items: List[dict] = []
        depth = 0
        in_str = False
        escape = False
        obj_start: Optional[int] = None
        while idx < len(text):
            ch = text[idx]
            if escape:
                escape = False
            elif ch == "\\" and in_str:
                escape = True
            elif ch == '"':
                in_str = not in_str
            elif not in_str:
                if ch == "{":
                    if depth == 0:
                        obj_start = idx
                    depth += 1
                elif ch == "}":
                    depth -= 1
                    if depth == 0 and obj_start is not None:
                        chunk = text[obj_start : idx + 1]
                        try:
                            items.append(json.loads(chunk))
                        except Exception:
                            pass
                        obj_start = None
            idx += 1
        if items:
            return {key: items}
    return None


def extract_json_block(text: str) -> dict:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
        if match:
            try:
                return json.loads(match.group(0))
            except json.JSONDecodeError:
                pass
        recovered = _recover_complete_objects_from_truncated_json(cleaned)
        if recovered is not None:
            return recovered
        raise


def prepare_square_padded_for_qwen(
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


def get_image_dimensions(b64_data: str) -> Tuple[int, int]:
    raw = base64.b64decode(b64_data)
    with Image.open(io.BytesIO(raw)) as img:
        return img.size


def unpad_square_bbox_to_original(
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


def normalize_gemini_bbox(raw_bbox: object) -> Optional[BoundingBox]:
    """
    Normalize Gemini bounding boxes to [0..1000] BoundingBox(x_min, y_min, x_max, y_max).
    Gemini native object detection returns [y_min, x_min, y_max, x_max] (0..1000).
    Also handles dict formats ({y_min, x_min, y_max, x_max} or {box_2d: [...]}).
    """
    if not raw_bbox:
        return None

    if isinstance(raw_bbox, dict) and "box_2d" in raw_bbox:
        raw_bbox = raw_bbox["box_2d"]

    if isinstance(raw_bbox, list) and len(raw_bbox) == 4:
        try:
            y1, x1, y2, x2 = [float(v) for v in raw_bbox]
        except (TypeError, ValueError):
            return None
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

    # Handle 0..1 normalized floats just in case
    if max(x1, y1, x2, y2) <= 1.0 and min(x1, y1, x2, y2) >= 0.0:
        x1, y1, x2, y2 = x1 * 1000.0, y1 * 1000.0, x2 * 1000.0, y2 * 1000.0

    cand = BoundingBox(
        x_min=max(0, min(1000, int(round(x1)))),
        y_min=max(0, min(1000, int(round(y1)))),
        x_max=max(0, min(1000, int(round(x2)))),
        y_max=max(0, min(1000, int(round(y2)))),
    )
    return cand if validate_bbox(cand) else None


class VisionProvider(ABC):
    provider_id: Literal["groq_vision", "gemini_vision"]

    @abstractmethod
    def is_configured(self, settings: Settings) -> bool: ...

    @abstractmethod
    def is_available(self, settings: Settings) -> bool: ...

    @abstractmethod
    def get_rate_limit_state(self, settings: Settings) -> ProviderRateLimitState: ...

    @abstractmethod
    async def detect_objects(
        self,
        images: List[dict],
        system_prompt: str,
        user_prompt: str,
        max_tokens: int,
        settings: Settings,
    ) -> VisionCallResult: ...

    @abstractmethod
    async def refine_crops(
        self,
        crop_items: List[dict],
        system_prompt: str,
        user_prompt: str,
        max_tokens: int,
        settings: Settings,
    ) -> VisionCallResult: ...

    @abstractmethod
    def normalize_bbox(
        self, raw_bbox: object, orig_w: int, orig_h: int
    ) -> Optional[BoundingBox]: ...


class GroqVisionProvider(VisionProvider):
    provider_id: Literal["groq_vision", "gemini_vision"] = "groq_vision"

    def __init__(self) -> None:
        self.cooldown_until_monotonic: float = 0.0
        self.last_latency_ms: Optional[int] = None
        self.last_error: Optional[str] = None
        self.total_requests: int = 0
        self.total_tokens_used: int = 0

    def is_configured(self, settings: Settings) -> bool:
        return settings.has_groq_key()

    def is_available(self, settings: Settings) -> bool:
        if not self.is_configured(settings):
            return False
        return time.monotonic() >= self.cooldown_until_monotonic

    def _record_cooldown(self, seconds: float, error_msg: str) -> None:
        self.cooldown_until_monotonic = max(
            self.cooldown_until_monotonic, time.monotonic() + max(5.0, seconds)
        )
        self.last_error = error_msg[:180]

    def get_rate_limit_state(self, settings: Settings) -> ProviderRateLimitState:
        now = time.monotonic()
        rem_cd = max(0, int(round(self.cooldown_until_monotonic - now)))
        return ProviderRateLimitState(
            provider_id="groq_vision",
            configured=self.is_configured(settings),
            available_for_routing=self.is_available(settings),
            cooldown_remaining_s=rem_cd,
            remaining_tokens=shared_groq_limiter.remaining_tokens,
            tpm_limit=shared_groq_limiter.tpm_limit,
            last_latency_ms=self.last_latency_ms,
            last_error=self.last_error,
            total_requests=self.total_requests,
            total_tokens_used=self.total_tokens_used,
        )

    def normalize_bbox(
        self, raw_bbox: object, orig_w: int, orig_h: int
    ) -> Optional[BoundingBox]:
        return unpad_square_bbox_to_original(raw_bbox, orig_w, orig_h)

    async def detect_objects(
        self,
        images: List[dict],
        system_prompt: str,
        user_prompt: str,
        max_tokens: int,
        settings: Settings,
    ) -> VisionCallResult:
        if not self.is_configured(settings):
            raise ProviderUnavailableError(
                "groq_vision", "GROQ_API_KEY non configurée."
            )

        client = AsyncGroq(
            api_key=settings.groq_api_key,
            timeout=settings.request_timeout_seconds,
        )
        content_parts: List[dict] = [{"type": "text", "text": user_prompt}]
        dims: Dict[str, Tuple[int, int]] = {}
        for img in images:
            padded_b64, w, h, _ = prepare_square_padded_for_qwen(
                img["base64_data"], target_max_dim=896
            )
            dims[img["image_id"]] = (w, h)
            content_parts.append(
                {
                    "type": "image_url",
                    "image_url": {"url": f"data:image/jpeg;base64,{padded_b64}"},
                }
            )

        t0 = time.perf_counter()
        try:
            completion = await shared_groq_limiter.execute_with_retry(
                client,
                lambda budget: {
                    "model": settings.groq_vision_model,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": content_parts},
                    ],
                    "response_format": {"type": "json_object"},
                    "temperature": 0.1,
                    "max_completion_tokens": budget,
                },
                desired_max_tokens=max_tokens,
                min_max_tokens=360,
                max_retries=2,
                max_total_wait_seconds=8.0,
            )
        except APIStatusError as exc:
            retry_after = self._extract_retry_after(exc)
            reason = f"Groq HTTP {exc.status_code}"
            if exc.status_code in (413, 429, 500, 502, 503):
                self._record_cooldown(retry_after or 30.0, reason)
                raise ProviderUnavailableError(
                    "groq_vision",
                    reason,
                    retry_after_s=retry_after,
                    status_code=exc.status_code,
                ) from exc
            self.last_error = reason
            raise
        except Exception as exc:
            self._record_cooldown(15.0, f"Groq indisponible: {str(exc)[:100]}")
            raise ProviderUnavailableError(
                "groq_vision", f"Groq indisponible: {str(exc)[:120]}"
            ) from exc

        latency_ms = int((time.perf_counter() - t0) * 1000)
        self.last_latency_ms = latency_ms
        self.last_error = None
        self.total_requests += 1

        usage_obj = getattr(completion, "usage", None)
        usage = TokenUsageSummary(
            prompt_tokens=int(getattr(usage_obj, "prompt_tokens", 0) or 0),
            completion_tokens=int(getattr(usage_obj, "completion_tokens", 0) or 0),
            total_tokens=int(getattr(usage_obj, "total_tokens", 0) or 0),
        )
        self.total_tokens_used += usage.total_tokens

        raw_text = completion.choices[0].message.content or "{}"
        parsed = extract_json_block(raw_text)
        return VisionCallResult(
            raw_json=parsed,
            provider_id="groq_vision",
            model_used=settings.groq_vision_model,
            latency_ms=latency_ms,
            token_usage=usage,
            image_dimensions=dims,
        )

    async def refine_crops(
        self,
        crop_items: List[dict],
        system_prompt: str,
        user_prompt: str,
        max_tokens: int,
        settings: Settings,
    ) -> VisionCallResult:
        if not self.is_configured(settings):
            raise ProviderUnavailableError(
                "groq_vision", "GROQ_API_KEY non configurée."
            )

        client = AsyncGroq(
            api_key=settings.groq_api_key,
            timeout=settings.request_timeout_seconds,
        )
        content_parts: List[dict] = [{"type": "text", "text": user_prompt}]
        for item in crop_items:
            content_parts.append(
                {
                    "type": "image_url",
                    "image_url": {"url": f"data:image/jpeg;base64,{item['crop_b64']}"},
                }
            )

        t0 = time.perf_counter()
        try:
            completion = await shared_groq_limiter.execute_with_retry(
                client,
                lambda budget: {
                    "model": settings.groq_vision_model,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": content_parts},
                    ],
                    "response_format": {"type": "json_object"},
                    "temperature": 0.1,
                    "max_completion_tokens": budget,
                },
                desired_max_tokens=max_tokens,
                min_max_tokens=280,
                max_retries=1,
                max_total_wait_seconds=6.0,
            )
        except APIStatusError as exc:
            retry_after = self._extract_retry_after(exc)
            reason = f"Groq HTTP {exc.status_code}"
            if exc.status_code in (413, 429, 500, 502, 503):
                self._record_cooldown(retry_after or 30.0, reason)
                raise ProviderUnavailableError(
                    "groq_vision",
                    reason,
                    retry_after_s=retry_after,
                    status_code=exc.status_code,
                ) from exc
            self.last_error = reason
            raise
        except Exception as exc:
            self._record_cooldown(15.0, f"Groq indisponible: {str(exc)[:100]}")
            raise ProviderUnavailableError(
                "groq_vision", f"Groq indisponible: {str(exc)[:120]}"
            ) from exc

        latency_ms = int((time.perf_counter() - t0) * 1000)
        self.last_latency_ms = latency_ms
        self.last_error = None
        self.total_requests += 1

        usage_obj = getattr(completion, "usage", None)
        usage = TokenUsageSummary(
            prompt_tokens=int(getattr(usage_obj, "prompt_tokens", 0) or 0),
            completion_tokens=int(getattr(usage_obj, "completion_tokens", 0) or 0),
            total_tokens=int(getattr(usage_obj, "total_tokens", 0) or 0),
        )
        self.total_tokens_used += usage.total_tokens

        raw_text = completion.choices[0].message.content or "{}"
        parsed = extract_json_block(raw_text)
        return VisionCallResult(
            raw_json=parsed,
            provider_id="groq_vision",
            model_used=settings.groq_vision_model,
            latency_ms=latency_ms,
            token_usage=usage,
        )

    @staticmethod
    def _extract_retry_after(exc: APIStatusError) -> float:
        if exc.response is None:
            return 0.0
        ra = exc.response.headers.get("retry-after")
        if not ra:
            return 0.0
        try:
            return float(ra)
        except ValueError:
            return 0.0


GEMINI_DETECT_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "equipment": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "name": {"type": "string"},
                    "name_tn": {"type": "string"},
                    "category": {"type": "string"},
                    "equipment_tier": {
                        "type": "string",
                        "enum": [
                            "industrial_machine",
                            "stationary_machine",
                            "power_tool",
                            "manual_tool",
                            "workbench_fixture",
                            "measuring_tool",
                        ],
                    },
                    "brand": {"type": "string", "nullable": True},
                    "model": {"type": "string", "nullable": True},
                    "quantity": {"type": "integer"},
                    "quantity_uncertain": {"type": "boolean"},
                    "is_grouped_lot": {"type": "boolean"},
                    "alternative_classifications": {
                        "type": "array",
                        "items": {"type": "string"},
                    },
                    "visible_condition": {
                        "type": "string",
                        "enum": ["new", "like_new", "good", "fair", "poor", "unknown"],
                    },
                    "identification_confidence": {
                        "type": "string",
                        "enum": ["high", "medium", "low"],
                    },
                    "requires_closer_photo": {"type": "boolean"},
                    "visible_evidence": {"type": "string"},
                    "box_2d": {
                        "type": "array",
                        "items": {"type": "integer"},
                        "description": "Normalized [y_min, x_min, y_max, x_max] in 0..1000",
                        "nullable": True,
                    },
                    "bbox_confidence": {
                        "type": "string",
                        "enum": ["high", "medium", "low"],
                    },
                },
                "required": [
                    "name",
                    "category",
                    "equipment_tier",
                    "quantity",
                    "visible_condition",
                    "identification_confidence",
                    "visible_evidence",
                ],
            },
        }
    },
    "required": ["equipment"],
}

GEMINI_REFINE_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "refinements": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "asset_id": {"type": "string"},
                    "name": {"type": "string"},
                    "name_tn": {"type": "string"},
                    "category": {"type": "string"},
                    "brand": {"type": "string", "nullable": True},
                    "model": {"type": "string", "nullable": True},
                    "alternative_classifications": {
                        "type": "array",
                        "items": {"type": "string"},
                    },
                    "visible_condition": {
                        "type": "string",
                        "enum": ["new", "like_new", "good", "fair", "poor", "unknown"],
                    },
                    "identification_confidence": {
                        "type": "string",
                        "enum": ["high", "medium", "low"],
                    },
                    "readable_labels": {"type": "array", "items": {"type": "string"}},
                    "distinguishing_evidence": {"type": "string"},
                },
                "required": [
                    "asset_id",
                    "name",
                    "category",
                    "visible_condition",
                    "identification_confidence",
                    "distinguishing_evidence",
                ],
            },
        }
    },
    "required": ["refinements"],
}


class GeminiVisionProvider(VisionProvider):
    provider_id: Literal["groq_vision", "gemini_vision"] = "gemini_vision"

    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self.cooldown_until_monotonic: float = 0.0
        self.last_latency_ms: Optional[int] = None
        self.last_error: Optional[str] = None
        self.total_requests: int = 0
        self.total_tokens_used: int = 0

    def is_configured(self, settings: Settings) -> bool:
        return settings.has_gemini_key()

    def is_available(self, settings: Settings) -> bool:
        if not self.is_configured(settings):
            return False
        return time.monotonic() >= self.cooldown_until_monotonic

    def _record_cooldown(self, seconds: float, error_msg: str) -> None:
        self.cooldown_until_monotonic = max(
            self.cooldown_until_monotonic, time.monotonic() + max(5.0, seconds)
        )
        self.last_error = error_msg[:180]

    def get_rate_limit_state(self, settings: Settings) -> ProviderRateLimitState:
        now = time.monotonic()
        rem_cd = max(0, int(round(self.cooldown_until_monotonic - now)))
        return ProviderRateLimitState(
            provider_id="gemini_vision",
            configured=self.is_configured(settings),
            available_for_routing=self.is_available(settings),
            cooldown_remaining_s=rem_cd,
            remaining_tokens=None,
            tpm_limit=None,
            last_latency_ms=self.last_latency_ms,
            last_error=self.last_error,
            total_requests=self.total_requests,
            total_tokens_used=self.total_tokens_used,
        )

    def normalize_bbox(
        self, raw_bbox: object, orig_w: int, orig_h: int
    ) -> Optional[BoundingBox]:
        return normalize_gemini_bbox(raw_bbox)

    async def _post_generate_content(
        self,
        payload: dict,
        settings: Settings,
    ) -> Tuple[dict, int, TokenUsageSummary]:
        model = settings.gemini_vision_model
        url = f"{GEMINI_API_BASE}/models/{model}:generateContent"
        headers = {
            "Content-Type": "application/json",
            "x-goog-api-key": settings.gemini_api_key,
        }
        t0 = time.perf_counter()
        async with self._lock:
            try:
                async with httpx.AsyncClient(
                    timeout=settings.request_timeout_seconds
                ) as client:
                    resp = await client.post(url, json=payload, headers=headers)
            except Exception as exc:
                self._record_cooldown(15.0, f"Gemini réseau: {str(exc)[:100]}")
                raise ProviderUnavailableError(
                    "gemini_vision", f"Gemini indisponible: {str(exc)[:120]}"
                ) from exc

        latency_ms = int((time.perf_counter() - t0) * 1000)

        if resp.status_code in (429, 500, 502, 503, 504):
            ra = resp.headers.get("retry-after")
            retry_after = 30.0
            if ra:
                try:
                    retry_after = float(ra)
                except ValueError:
                    retry_after = 30.0
            reason = f"Gemini HTTP {resp.status_code}"
            self._record_cooldown(retry_after, reason)
            raise ProviderUnavailableError(
                "gemini_vision",
                reason,
                retry_after_s=retry_after,
                status_code=resp.status_code,
            )

        if resp.status_code >= 400:
            detail = resp.text[:180]
            self.last_error = f"Gemini HTTP {resp.status_code}: {detail}"
            raise RuntimeError(f"Gemini HTTP {resp.status_code}: {detail}")

        data = resp.json()
        self.last_latency_ms = latency_ms
        self.last_error = None
        self.total_requests += 1

        usage_meta = data.get("usageMetadata") or {}
        usage = TokenUsageSummary(
            prompt_tokens=int(usage_meta.get("promptTokenCount", 0) or 0),
            completion_tokens=int(usage_meta.get("candidatesTokenCount", 0) or 0),
            total_tokens=int(usage_meta.get("totalTokenCount", 0) or 0),
        )
        self.total_tokens_used += usage.total_tokens

        candidates = data.get("candidates") or []
        if not candidates:
            raise RuntimeError("Gemini n'a retourné aucun candidat.")
        parts = candidates[0].get("content", {}).get("parts") or []
        text = "".join(p.get("text", "") for p in parts if isinstance(p, dict))
        parsed = extract_json_block(text or "{}")
        return parsed, latency_ms, usage

    async def detect_objects(
        self,
        images: List[dict],
        system_prompt: str,
        user_prompt: str,
        max_tokens: int,
        settings: Settings,
    ) -> VisionCallResult:
        if not self.is_configured(settings):
            raise ProviderUnavailableError(
                "gemini_vision", "GEMINI_API_KEY non configurée."
            )

        gemini_prompt = (
            f"{user_prompt}\n\n"
            "For each detected item, return `box_2d` as `[y_min, x_min, y_max, x_max]` "
            "normalized to integers 0..1000 on the original image."
        )
        parts: List[dict] = [{"text": gemini_prompt}]
        dims: Dict[str, Tuple[int, int]] = {}
        for img in images:
            dims[img["image_id"]] = get_image_dimensions(img["base64_data"])
            parts.append(
                {
                    "inlineData": {
                        "mimeType": img.get("mime_type", "image/jpeg"),
                        "data": img["base64_data"],
                    }
                }
            )

        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": parts}],
            "generationConfig": {
                "temperature": 0.1,
                "maxOutputTokens": max(max_tokens, 8192),
                "responseMimeType": "application/json",
                "responseSchema": GEMINI_DETECT_SCHEMA,
            },
        }
        parsed, latency_ms, usage = await self._post_generate_content(payload, settings)
        # Normalize box_2d -> bbox key compatibility for shared downstream builder
        for item in parsed.get("equipment", []):
            if "bbox" not in item and "box_2d" in item:
                item["bbox"] = item["box_2d"]
        return VisionCallResult(
            raw_json=parsed,
            provider_id="gemini_vision",
            model_used=settings.gemini_vision_model,
            latency_ms=latency_ms,
            token_usage=usage,
            image_dimensions=dims,
        )

    async def refine_crops(
        self,
        crop_items: List[dict],
        system_prompt: str,
        user_prompt: str,
        max_tokens: int,
        settings: Settings,
    ) -> VisionCallResult:
        if not self.is_configured(settings):
            raise ProviderUnavailableError(
                "gemini_vision", "GEMINI_API_KEY non configurée."
            )

        parts: List[dict] = [{"text": user_prompt}]
        for item in crop_items:
            parts.append(
                {
                    "inlineData": {
                        "mimeType": "image/jpeg",
                        "data": item["crop_b64"],
                    }
                }
            )

        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": parts}],
            "generationConfig": {
                "temperature": 0.1,
                "maxOutputTokens": max(max_tokens, 1024),
                "responseMimeType": "application/json",
                "responseSchema": GEMINI_REFINE_SCHEMA,
            },
        }
        parsed, latency_ms, usage = await self._post_generate_content(payload, settings)
        return VisionCallResult(
            raw_json=parsed,
            provider_id="gemini_vision",
            model_used=settings.gemini_vision_model,
            latency_ms=latency_ms,
            token_usage=usage,
        )


async def verify_gemini_model_connectivity(
    settings: Settings,
) -> Tuple[bool, str, str, int]:
    """
    Query Google Gemini Models API to discover available models supporting
    generateContent and verify the configured Gemini Vision model.
    Returns (ok, status_code_label, detail, latency_ms).
    """
    t0 = time.perf_counter()
    if not settings.has_gemini_key():
        return (
            False,
            "missing_key",
            "GEMINI_API_KEY non configurée dans backend/.env.",
            0,
        )
    url = f"{GEMINI_API_BASE}/models"
    headers = {"x-goog-api-key": settings.gemini_api_key}
    try:
        async with httpx.AsyncClient(timeout=settings.request_timeout_seconds) as client:
            resp = await client.get(url, headers=headers)
        latency = int((time.perf_counter() - t0) * 1000)
        if resp.status_code in (401, 403):
            return (
                False,
                "invalid_key",
                "Clé GEMINI_API_KEY invalide ou non autorisée.",
                latency,
            )
        if resp.status_code >= 400:
            return (
                False,
                "error",
                f"Erreur Gemini API ({resp.status_code}).",
                latency,
            )
        models = resp.json().get("models", [])
        gen_models = [
            m.get("name", "").replace("models/", "")
            for m in models
            if "generateContent" in (m.get("supportedGenerationMethods") or [])
        ]
        target = settings.gemini_vision_model
        if target in gen_models:
            return (
                True,
                "connected",
                f"Connecté à Gemini. Modèle vision '{target}' vérifié ({len(gen_models)} modèles disponibles).",
                latency,
            )
        flash_candidates = [m for m in gen_models if "gemini" in m and "flash" in m]
        return (
            False,
            "error",
            f"Clé valide, mais '{target}' absent. Disponibles: {', '.join(flash_candidates[:4])}",
            latency,
        )
    except Exception as exc:
        latency = int((time.perf_counter() - t0) * 1000)
        return (False, "error", f"Erreur connexion Gemini : {str(exc)[:120]}", latency)


class VisionRouter:
    """Multi-provider AI Vision Router (Groq Qwen primary, Google Gemini secondary)."""

    def __init__(self) -> None:
        self.groq = GroqVisionProvider()
        self.gemini = GeminiVisionProvider()

    def get_provider(self, provider_id: str) -> VisionProvider:
        if provider_id == "gemini_vision":
            return self.gemini
        return self.groq

    def resolve_provider_chain(
        self,
        preference: VisionProviderPreference,
        settings: Settings,
    ) -> List[VisionProvider]:
        if preference == "groq_vision":
            return [self.groq]
        if preference == "gemini_vision":
            return [self.gemini]

        # Auto mode: Groq primary, Gemini secondary fallback
        chain: List[VisionProvider] = []
        if self.groq.is_available(settings):
            chain.append(self.groq)
        if self.gemini.is_available(settings):
            chain.append(self.gemini)

        # If both are in cooldown or unconfigured, still try configured ones in order
        if not chain:
            if self.groq.is_configured(settings):
                chain.append(self.groq)
            if self.gemini.is_configured(settings):
                chain.append(self.gemini)
        return chain

    async def detect_objects(
        self,
        images: List[dict],
        system_prompt: str,
        user_prompt: str,
        max_tokens: int,
        preference: VisionProviderPreference,
        settings: Settings,
    ) -> Tuple[VisionCallResult, VisionProvider]:
        chain = self.resolve_provider_chain(preference, settings)
        if not chain:
            raise ProviderUnavailableError(
                "router",
                "Aucun fournisseur Vision IA configuré (GROQ_API_KEY ou GEMINI_API_KEY requis).",
            )

        errors: List[str] = []
        fallback_reason: Optional[str] = None
        if (
            preference == "auto"
            and self.groq.is_configured(settings)
            and not self.groq.is_available(settings)
            and self.gemini.is_available(settings)
        ):
            fallback_reason = "Groq en pause temporaire (quota), bascule automatique vers Gemini."

        for idx, provider in enumerate(chain):
            try:
                res = await provider.detect_objects(
                    images=images,
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    max_tokens=max_tokens,
                    settings=settings,
                )
                if idx > 0 or (fallback_reason and provider.provider_id == "gemini_vision"):
                    res.fallback_used = True
                    res.fallback_reason = fallback_reason or "; ".join(errors)
                return res, provider
            except ProviderUnavailableError as exc:
                errors.append(exc.reason)
                fallback_reason = exc.reason
                continue

        raise ProviderUnavailableError(
            "router",
            " | ".join(errors) if errors else "Fournisseurs Vision IA indisponibles.",
        )

    async def refine_crops(
        self,
        crop_items: List[dict],
        system_prompt: str,
        user_prompt: str,
        max_tokens: int,
        preference: VisionProviderPreference,
        settings: Settings,
    ) -> Tuple[VisionCallResult, VisionProvider]:
        chain = self.resolve_provider_chain(preference, settings)
        if not chain:
            raise ProviderUnavailableError(
                "router",
                "Aucun fournisseur Vision IA configuré.",
            )

        errors: List[str] = []
        fallback_reason: Optional[str] = None
        if (
            preference == "auto"
            and self.groq.is_configured(settings)
            and not self.groq.is_available(settings)
            and self.gemini.is_available(settings)
        ):
            fallback_reason = "Groq en pause temporaire (quota), bascule vers Gemini."

        for idx, provider in enumerate(chain):
            try:
                res = await provider.refine_crops(
                    crop_items=crop_items,
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    max_tokens=max_tokens,
                    settings=settings,
                )
                if idx > 0 or (fallback_reason and provider.provider_id == "gemini_vision"):
                    res.fallback_used = True
                    res.fallback_reason = fallback_reason or "; ".join(errors)
                return res, provider
            except ProviderUnavailableError as exc:
                errors.append(exc.reason)
                fallback_reason = exc.reason
                continue

        raise ProviderUnavailableError(
            "router",
            " | ".join(errors) if errors else "Fournisseurs Vision IA indisponibles.",
        )

    def get_all_telemetry(self, settings: Settings) -> Dict[str, ProviderRateLimitState]:
        return {
            "groq_vision": self.groq.get_rate_limit_state(settings),
            "gemini_vision": self.gemini.get_rate_limit_state(settings),
        }


shared_vision_router = VisionRouter()
