from __future__ import annotations

import asyncio
import random
import re
import time
from typing import Any, Callable, Coroutine, Optional
from groq import APIStatusError, AsyncGroq


def _parse_reset_seconds(header_val: str | None) -> float:
    """Parse Groq x-ratelimit-reset-tokens like '224ms', '1.5s', '1m2s'."""
    if not header_val:
        return 0.0
    s = header_val.strip().lower()
    total = 0.0
    m_min = re.search(r"(\d+(?:\.\d+)?)m(?!s)", s)
    if m_min:
        total += float(m_min.group(1)) * 60.0
    m_ms = re.search(r"(\d+(?:\.\d+)?)ms", s)
    if m_ms:
        total += float(m_ms.group(1)) / 1000.0
    else:
        m_sec = re.search(r"(\d+(?:\.\d+)?)s", s)
        if m_sec:
            total += float(m_sec.group(1))
    return total


def is_oversized_request_error(exc: APIStatusError) -> bool:
    """Distinguish a request whose token budget exceeds the limit from temporary exhaustion."""
    msg = str(exc).lower()
    return exc.status_code == 413 or (
        exc.status_code == 429
        and ("request too large" in msg or "requested" in msg and "limit" in msg)
    )


class GroqRateLimitManager:
    """Centralized rate-limit and token-budget manager shared across Groq calls."""

    def __init__(self, default_tpm_limit: int = 8000) -> None:
        self._lock = asyncio.Lock()
        self.tpm_limit: int = default_tpm_limit
        self.remaining_tokens: int = default_tpm_limit
        self.reset_at_monotonic: float = 0.0

    def update_from_headers(self, headers: Any) -> None:
        if not headers:
            return
        try:
            lim = headers.get("x-ratelimit-limit-tokens")
            rem = headers.get("x-ratelimit-remaining-tokens")
            rst = headers.get("x-ratelimit-reset-tokens")
            if lim and str(lim).isdigit():
                self.tpm_limit = int(lim)
            if rem and str(rem).isdigit():
                self.remaining_tokens = int(rem)
            reset_s = _parse_reset_seconds(rst)
            if reset_s > 0:
                self.reset_at_monotonic = time.monotonic() + reset_s
        except Exception:
            return

    def recommended_max_tokens(self, desired: int, floor: int = 320) -> int:
        """Dynamically cap output tokens based on remaining TPM quota."""
        now = time.monotonic()
        if now >= self.reset_at_monotonic:
            available = self.tpm_limit
        else:
            available = max(floor, self.remaining_tokens)
        # Keep headroom for image/prompt input tokens
        capped = min(desired, max(floor, int(available * 0.45)))
        return max(floor, capped)

    async def execute_with_retry(
        self,
        client: AsyncGroq,
        create_kwargs_fn: Callable[[int], dict],
        *,
        desired_max_tokens: int,
        min_max_tokens: int = 280,
        max_retries: int = 2,
        max_total_wait_seconds: float = 8.0,
    ) -> Any:
        """Execute a Groq chat completion with bounded wait, backoff, and token-budget reduction."""
        current_budget = self.recommended_max_tokens(
            desired_max_tokens, floor=min_max_tokens
        )
        total_waited = 0.0

        async with self._lock:
            for attempt in range(max_retries + 1):
                now = time.monotonic()
                if (
                    self.remaining_tokens < current_budget + 700
                    and self.reset_at_monotonic > now
                ):
                    wait_s = min(4.0, self.reset_at_monotonic - now + 0.1)
                    if total_waited + wait_s > max_total_wait_seconds:
                        wait_s = max(0.0, max_total_wait_seconds - total_waited)
                    if wait_s > 0:
                        await asyncio.sleep(wait_s)
                        total_waited += wait_s

                kwargs = create_kwargs_fn(current_budget)
                try:
                    raw_resp = await client.chat.completions.with_raw_response.create(
                        **kwargs
                    )
                    self.update_from_headers(raw_resp.headers)
                    parsed = raw_resp.parse()
                    if asyncio.iscoroutine(parsed):
                        parsed = await parsed
                    return parsed

                except APIStatusError as exc:
                    if exc.response is not None:
                        self.update_from_headers(exc.response.headers)

                    if exc.status_code in (413, 429):
                        if attempt >= max_retries or total_waited >= max_total_wait_seconds:
                            raise

                        if is_oversized_request_error(exc):
                            current_budget = max(
                                min_max_tokens, int(current_budget * 0.6)
                            )

                        retry_after = 0.0
                        if exc.response is not None:
                            ra = exc.response.headers.get("retry-after")
                            if ra:
                                try:
                                    retry_after = float(ra)
                                except ValueError:
                                    retry_after = _parse_reset_seconds(ra)

                        if retry_after > max_total_wait_seconds:
                            raise

                        backoff = (0.7 * (2**attempt)) + random.uniform(0.05, 0.3)
                        wait_time = min(
                            4.0,
                            max(retry_after, backoff),
                            max(0.0, max_total_wait_seconds - total_waited),
                        )
                        if wait_time <= 0:
                            raise
                        await asyncio.sleep(wait_time)
                        total_waited += wait_time
                        continue
                    raise


shared_groq_limiter = GroqRateLimitManager()
