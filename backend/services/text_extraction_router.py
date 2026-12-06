from __future__ import annotations

import asyncio
import json
import time
from typing import Any, Dict, List, Optional, Tuple

import httpx
from groq import APIStatusError, AsyncGroq

from config import Settings

GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta"

GEMINI_OFFER_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "offers": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "brand": {"type": "string", "nullable": True},
                    "model": {"type": "string", "nullable": True},
                    "price_tnd": {"type": "number", "nullable": True},
                    "currency": {"type": "string"},
                    "original_price": {"type": "number", "nullable": True},
                    "original_currency": {"type": "string", "nullable": True},
                    "condition": {
                        "type": "string",
                        "enum": ["new", "used", "refurbished", "unknown"],
                    },
                    "url": {"type": "string"},
                    "location": {"type": "string", "nullable": True},
                    "price_evidence": {"type": "string"},
                },
                "required": [
                    "title",
                    "currency",
                    "condition",
                    "url",
                    "price_evidence",
                ],
            },
        }
    },
    "required": ["offers"],
}


class TextExtractionRouter:
    """
    Multi-provider text extraction router (Gemini Flash Lite <-> Groq GPT-OSS 120B).
    Maintains independent availability/cooldown tracking and separate semaphores.
    Never rotates keys to bypass quotas.
    """

    def __init__(self) -> None:
        self.gemini_cooldown_until: float = 0.0
        self.groq_cooldown_until: float = 0.0
        self._gemini_sem: Optional[asyncio.Semaphore] = None
        self._groq_sem: Optional[asyncio.Semaphore] = None
        self.total_gemini_calls: int = 0
        self.total_groq_calls: int = 0

    def _get_gemini_sem(self, settings: Settings) -> asyncio.Semaphore:
        if self._gemini_sem is None:
            self._gemini_sem = asyncio.Semaphore(max(1, settings.gemini_text_concurrency))
        return self._gemini_sem

    def _get_groq_sem(self, settings: Settings) -> asyncio.Semaphore:
        if self._groq_sem is None:
            self._groq_sem = asyncio.Semaphore(max(1, settings.groq_text_concurrency))
        return self._groq_sem

    def _gemini_available(self, settings: Settings) -> bool:
        return settings.has_gemini_key() and time.monotonic() >= self.gemini_cooldown_until

    def _groq_available(self, settings: Settings) -> bool:
        return settings.has_groq_key() and time.monotonic() >= self.groq_cooldown_until

    async def extract_structured_offers(
        self,
        system_prompt: str,
        user_payload: str,
        json_schema: dict,
        settings: Settings,
    ) -> Tuple[List[dict], str]:
        """
        Try available text extraction providers in order of speed/availability:
        1) Gemini Flash Lite (low latency, separate quota from Groq)
        2) Groq GPT-OSS 120B (strict json_schema)
        """
        order: List[str] = []
        if self._gemini_available(settings):
            order.append("gemini")
        if self._groq_available(settings):
            order.append("groq")
        if not order:
            raise RuntimeError("text_provider_cooldown")

        last_exc: Optional[Exception] = None
        for prov in order:
            if prov == "gemini":
                try:
                    offers = await self._call_gemini(system_prompt, user_payload, settings)
                    return offers, f"gemini:{settings.gemini_vision_model}"
                except Exception as exc:
                    last_exc = exc
                    continue
            else:
                try:
                    offers = await self._call_groq(
                        system_prompt, user_payload, json_schema, settings
                    )
                    return offers, f"groq:{settings.groq_text_model}"
                except Exception as exc:
                    last_exc = exc
                    continue

        if last_exc is not None:
            raise last_exc
        raise RuntimeError("Aucun fournisseur d'extraction texte configuré.")

    async def _call_gemini(
        self, system_prompt: str, user_payload: str, settings: Settings
    ) -> List[dict]:
        model = settings.gemini_vision_model
        url = f"{GEMINI_API_BASE}/models/{model}:generateContent"
        headers = {
            "Content-Type": "application/json",
            "x-goog-api-key": settings.gemini_api_key,
        }
        body = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_payload}]}],
            "generationConfig": {
                "temperature": 0.0,
                "maxOutputTokens": 2048,
                "responseMimeType": "application/json",
                "responseSchema": GEMINI_OFFER_SCHEMA,
            },
        }
        async with self._get_gemini_sem(settings):
            async with httpx.AsyncClient(
                timeout=min(12.0, settings.request_timeout_seconds)
            ) as client:
                resp = await client.post(url, json=body, headers=headers)

        if resp.status_code in (429, 500, 502, 503, 504):
            self.gemini_cooldown_until = time.monotonic() + 20.0
            raise RuntimeError(f"Gemini text HTTP {resp.status_code}")
        if resp.status_code >= 400:
            raise RuntimeError(f"Gemini text HTTP {resp.status_code}: {resp.text[:140]}")

        self.total_gemini_calls += 1
        data = resp.json()
        cands = data.get("candidates") or []
        if not cands:
            return []
        parts = cands[0].get("content", {}).get("parts") or []
        txt = "".join(p.get("text", "") for p in parts if isinstance(p, dict))
        parsed = json.loads(txt or "{}")
        return list(parsed.get("offers") or [])

    async def _call_groq(
        self,
        system_prompt: str,
        user_payload: str,
        json_schema: dict,
        settings: Settings,
    ) -> List[dict]:
        client = AsyncGroq(
            api_key=settings.groq_api_key,
            timeout=min(12.0, settings.request_timeout_seconds),
        )
        kwargs: dict = {
            "model": settings.groq_text_model,
            "temperature": 0.0,
            "max_tokens": 1600,
            "extra_body": {"reasoning_effort": "low"},
            "response_format": {
                "type": "json_schema",
                "json_schema": json_schema,
            },
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_payload},
            ],
        }
        async with self._get_groq_sem(settings):
            try:
                completion = await client.chat.completions.create(**kwargs)
            except APIStatusError as exc:
                if exc.status_code == 429:
                    self.groq_cooldown_until = time.monotonic() + 25.0
                    raise
                msg = str(exc).lower()
                if exc.status_code == 400 and (
                    "reasoning_effort" in msg or "json_schema" in msg
                ):
                    kwargs.pop("extra_body", None)
                    kwargs["response_format"] = {"type": "json_object"}
                    completion = await client.chat.completions.create(**kwargs)
                else:
                    raise

        self.total_groq_calls += 1
        content = completion.choices[0].message.content or "{}"
        parsed = json.loads(content)
        return list(parsed.get("offers") or [])


shared_text_extraction_router = TextExtractionRouter()
