from __future__ import annotations

import hashlib
import json
import sqlite3
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional, Tuple

from models.schemas import AssetSearchResponse, ConfirmedEquipmentInput

CACHE_DB_PATH = (
    Path(__file__).resolve().parent.parent / "storage" / "market_cache.db"
)
QUERY_VERSION = "v9_workshop_scale"
MARKET_REGION = "TN"


def canonical_market_signature(
    eq: ConfirmedEquipmentInput,
    search_mode: str = "fast",
    include_fb: bool = False,
) -> str:
    """Normalized market identity key independent of session or uploaded photos."""
    parts = [
        " ".join(eq.name.strip().lower().split()),
        " ".join((eq.brand or "").strip().lower().split()),
        " ".join((eq.model or "").strip().lower().split()),
        " ".join(eq.category.strip().lower().split()),
        eq.visible_condition.strip().lower(),
        eq.equipment_tier,
        eq.name_tn or '',
        (eq.cropped_thumbnail_url or "").partition("?")[0] if not eq.model else "",
        json.dumps(eq.specifications or {}, sort_keys=True, ensure_ascii=False),
        MARKET_REGION,
        search_mode.strip().lower(),
        str(bool(include_fb)).lower(),
        QUERY_VERSION,
    ]
    raw = "|".join(parts)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:32]


class PersistentMarketCache:
    """SQLite-backed local cache for public Tunisian market evidence."""

    def __init__(self, db_path: Path = CACHE_DB_PATH) -> None:
        self.db_path = db_path
        self._lock = threading.Lock()
        self._init_db()

    def _init_db(self) -> None:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        with self._lock:
            conn = sqlite3.connect(str(self.db_path), timeout=5.0)
            try:
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS market_cache (
                        cache_key TEXT PRIMARY KEY,
                        signature_desc TEXT NOT NULL,
                        created_at TEXT NOT NULL,
                        expires_at REAL NOT NULL,
                        payload_json TEXT NOT NULL
                    )
                    """
                )
                conn.execute(
                    "CREATE INDEX IF NOT EXISTS idx_market_cache_exp ON market_cache(expires_at)"
                )
                conn.commit()
            finally:
                conn.close()

    def get(
        self, cache_key: str
    ) -> Optional[Tuple[AssetSearchResponse, str]]:
        now = time.time()
        with self._lock:
            conn = sqlite3.connect(str(self.db_path), timeout=5.0)
            try:
                row = conn.execute(
                    "SELECT created_at, expires_at, payload_json FROM market_cache WHERE cache_key = ?",
                    (cache_key,),
                ).fetchone()
                if not row:
                    return None
                created_at, expires_at, payload_json = row
                if float(expires_at) <= now:
                    conn.execute(
                        "DELETE FROM market_cache WHERE cache_key = ?", (cache_key,)
                    )
                    conn.commit()
                    return None
            finally:
                conn.close()

        try:
            resp = AssetSearchResponse.model_validate_json(payload_json)
            return resp, created_at
        except Exception:
            return None

    def set(
        self,
        cache_key: str,
        signature_desc: str,
        response: AssetSearchResponse,
        ttl_seconds: int,
    ) -> str:
        now = time.time()
        created_at = datetime.now(timezone.utc).isoformat()
        expires_at = now + max(30, int(ttl_seconds))
        payload_json = response.model_dump_json()

        with self._lock:
            conn = sqlite3.connect(str(self.db_path), timeout=5.0)
            try:
                conn.execute(
                    """
                    INSERT INTO market_cache (cache_key, signature_desc, created_at, expires_at, payload_json)
                    VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT(cache_key) DO UPDATE SET
                        signature_desc = excluded.signature_desc,
                        created_at = excluded.created_at,
                        expires_at = excluded.expires_at,
                        payload_json = excluded.payload_json
                    """,
                    (cache_key, signature_desc, created_at, expires_at, payload_json),
                )
                conn.commit()
            finally:
                conn.close()
        return created_at

    def purge_expired(self) -> int:
        now = time.time()
        with self._lock:
            conn = sqlite3.connect(str(self.db_path), timeout=5.0)
            try:
                cur = conn.execute(
                    "DELETE FROM market_cache WHERE expires_at <= ?", (now,)
                )
                conn.commit()
                return cur.rowcount or 0
            finally:
                conn.close()


shared_market_cache = PersistentMarketCache()
