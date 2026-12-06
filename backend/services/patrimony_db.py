from __future__ import annotations

import json
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

PATRIMONY_DB_PATH = (
    Path(__file__).resolve().parent.parent / "storage" / "mizen_patrimony.db"
)


def _to_dec(val: Any) -> Optional[Decimal]:
    if val is None or val == "" or isinstance(val, bool):
        return None
    try:
        d = Decimal(str(val).replace(",", ".").strip())
        return d.quantize(Decimal("0.001"), rounding=ROUND_HALF_UP) if d > 0 else None
    except (InvalidOperation, ValueError):
        return None


def compute_effective_asset_values(asset: Dict[str, Any]) -> Dict[str, Any]:
    """
    Transparent indicative valuation policy per asset:
    1) Prefer sufficiently supported current market estimate when available (status == 'valued').
    2) Otherwise use user-declared current value (explicitly marked unverified).
    3) Otherwise leave current value unknown (None).
    Documented purchase prices remain strictly separate.
    """
    qty = max(1, int(asset.get("quantity", 1) or 1))
    market_unit = _to_dec(asset.get("market_estimated_unit_tnd"))
    if market_unit is None:
        # Backward compat if only total was stored
        tot_m = _to_dec(asset.get("market_estimated_value_tnd"))
        if tot_m is not None:
            market_unit = (tot_m / Decimal(qty)).quantize(
                Decimal("0.001"), rounding=ROUND_HALF_UP
            )
    declared_unit = _to_dec(asset.get("user_declared_value_tnd"))
    purchase_cost = _to_dec(asset.get("purchase_cost_tnd"))
    book_val = _to_dec(asset.get("accounting_book_value_tnd"))

    val_status = str(asset.get("valuation_status") or "insufficient_data")
    pref = str(asset.get("selected_current_evidence") or "auto")

    eff_unit: Optional[Decimal] = None
    eff_type = "none"
    eff_verified = False

    market_supported = market_unit is not None and val_status in ("valued", "limited_reference")
    new_ref_unit = _to_dec(asset.get("new_reference_price_tnd"))

    if pref == "market" and market_unit is not None:
        eff_unit = market_unit
        eff_type = "market_estimated_value"
        eff_verified = val_status == "valued"
    elif pref == "declared" and declared_unit is not None:
        eff_unit = declared_unit
        eff_type = "user_declared_value"
        eff_verified = False
    elif pref == "auto":
        # A. Supported market estimate (valued)
        if market_unit is not None and val_status == "valued":
            eff_unit = market_unit
            eff_type = "market_estimated_value"
            eff_verified = True
        # B. Low-confidence used-market indicative reference (limited_reference)
        elif market_supported and market_unit is not None:
            eff_unit = market_unit
            eff_type = "indicative_market_reference"
            eff_verified = False
        # C. User-confirmed indicative current value
        elif declared_unit is not None:
            eff_unit = declared_unit
            eff_type = "user_declared_value"
            eff_verified = False
        # Note: New-equipment reference (new_ref_unit) is NEVER mixed into current used patrimony total!

    eff_total = (
        (eff_unit * Decimal(qty)).quantize(Decimal("0.001"), rounding=ROUND_HALF_UP)
        if eff_unit is not None
        else None
    )

    out = dict(asset)
    out["quantity"] = qty
    out["purchase_cost_tnd"] = str(purchase_cost) if purchase_cost is not None else None
    out["accounting_book_value_tnd"] = str(book_val) if book_val is not None else None
    out["market_estimated_unit_tnd"] = str(market_unit) if market_unit is not None else None
    out["market_estimated_value_tnd"] = (
        str((market_unit * Decimal(qty)).quantize(Decimal("0.001"), rounding=ROUND_HALF_UP))
        if market_unit is not None
        else None
    )
    out["user_declared_value_tnd"] = str(declared_unit) if declared_unit is not None else None
    out["effective_unit_value_tnd"] = str(eff_unit) if eff_unit is not None else None
    out["effective_total_value_tnd"] = str(eff_total) if eff_total is not None else None
    out["new_reference_price_tnd"] = str(new_ref_unit) if new_ref_unit is not None else None
    out["effective_evidence_type"] = eff_type
    out["effective_is_verified"] = eff_verified
    out["accounting_transfer_eligible"] = False
    return out


def compute_patrimony_summary(assets: List[Dict[str, Any]]) -> Dict[str, Any]:
    total_items = len(assets)
    valued_count = 0
    awaiting_count = 0

    tot_purchase = Decimal("0")
    has_purchase = False
    tot_market = Decimal("0")
    has_market = False
    tot_declared = Decimal("0")
    has_declared = False
    tot_book = Decimal("0")
    has_book = False
    tot_indicative = Decimal("0")
    has_indicative = False
    market_count = 0
    replacement = []
    international = []
    latest_at: Optional[str] = None

    for a in assets:
        eff_tot = _to_dec(a.get("effective_total_value_tnd"))
        if eff_tot is not None:
            valued_count += 1
            tot_indicative += eff_tot
            has_indicative = True
        else:
            awaiting_count += 1

        pc = _to_dec(a.get("purchase_cost_tnd"))
        if pc is not None and a.get("documented_purchase_invoice_ref"):
            tot_purchase += pc * Decimal(max(1, int(a.get("quantity", 1) or 1)))
            has_purchase = True

        mk = _to_dec(a.get("market_estimated_value_tnd"))
        qty = Decimal(max(1, int(a.get("quantity") or 1)))
        for field, bucket in (("new_reference_price_tnd", replacement), ("international_reference_tnd", international)):
            value = _to_dec(a.get(field))
            if value is not None:
                bucket.append(value * qty)
        if mk is not None:
            market_count += 1
            tot_market += mk
            has_market = True

        dc = _to_dec(a.get("user_declared_value_tnd"))
        if dc is not None:
            tot_declared += dc * Decimal(max(1, int(a.get("quantity", 1) or 1)))
            has_declared = True

        bk = _to_dec(a.get("accounting_book_value_tnd"))
        if bk is not None and a.get("accounting_validation_status") == "validated":
            tot_book += bk * Decimal(max(1, int(a.get("quantity", 1) or 1)))
            has_book = True

        ts = a.get("valued_at") or a.get("updated_at")
        if ts and (latest_at is None or str(ts) > latest_at):
            latest_at = str(ts)

    coverage_pct = (
        round((valued_count / total_items) * 100.0, 1) if total_items > 0 else 0.0
    )

    return {
        "total_items": total_items,
        "market_valued_count": market_count,
        "total_replacement_reference_tnd": str(sum(replacement)) if replacement else None,
        "total_international_reference_tnd": str(sum(international)) if international else None,
        "valued_items_count": valued_count,
        "awaiting_valuation_count": awaiting_count,
        "valuation_coverage_pct": coverage_pct,
        "total_documented_purchase_tnd": str(tot_purchase.quantize(Decimal("0.001"))) if has_purchase else None,
        "total_market_estimates_tnd": str(tot_market.quantize(Decimal("0.001"))) if has_market else None,
        "total_user_declared_tnd": str(tot_declared.quantize(Decimal("0.001"))) if has_declared else None,
        "total_accounting_book_tnd": str(tot_book.quantize(Decimal("0.001"))) if has_book else None,
        "indicative_total_value_tnd": str(tot_indicative.quantize(Decimal("0.001"))) if has_indicative else None,
        "latest_valuation_at": latest_at,
    }


class PatrimonyDatabase:
    """Account-scoped SQLite persistence for confirmed artisan equipment & valuation history."""

    def __init__(self, db_path: Path = PATRIMONY_DB_PATH) -> None:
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
                    CREATE TABLE IF NOT EXISTS professional_assets_v2 (
                        account_id TEXT NOT NULL,
                        asset_id TEXT NOT NULL,
                        user_id TEXT NOT NULL,
                        payload_json TEXT NOT NULL,
                        updated_at TEXT NOT NULL,
                        PRIMARY KEY (account_id, asset_id)
                    )
                    """
                )
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS valuation_history (
                        history_id TEXT PRIMARY KEY,
                        account_id TEXT NOT NULL,
                        asset_id TEXT NOT NULL,
                        event_type TEXT NOT NULL,
                        evidence_level TEXT NOT NULL,
                        unit_value_tnd TEXT,
                        note TEXT,
                        created_at TEXT NOT NULL
                    )
                    """
                )
                conn.commit()
            finally:
                conn.close()

    def _record_history(
        self,
        conn: sqlite3.Connection,
        account_id: str,
        asset_id: str,
        event_type: str,
        evidence_level: str,
        unit_value_tnd: Optional[str],
        note: str,
        now_iso: str,
    ) -> None:
        conn.execute(
            """
            INSERT INTO valuation_history (
                history_id, account_id, asset_id, event_type,
                evidence_level, unit_value_tnd, note, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                f"vh_{uuid.uuid4().hex[:10]}",
                account_id,
                asset_id,
                event_type,
                evidence_level,
                unit_value_tnd,
                note,
                now_iso,
            ),
        )

    def upsert_assets(
        self,
        user_id: str,
        account_id: str,
        items: List[Dict[str, Any]],
    ) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
        now_iso = datetime.now(timezone.utc).isoformat()
        with self._lock:
            conn = sqlite3.connect(str(self.db_path), timeout=5.0)
            try:
                for raw in items:
                    aid = str(raw["asset_id"])
                    enriched = compute_effective_asset_values(
                        {
                            **raw,
                            "user_id": user_id,
                            "account_id": account_id,
                            "updated_at": now_iso,
                            "valued_at": raw.get("valued_at") or now_iso,
                        }
                    )
                    conn.execute(
                        """
                        INSERT INTO professional_assets_v2 (
                            account_id, asset_id, user_id, payload_json, updated_at
                        ) VALUES (?, ?, ?, ?, ?)
                        ON CONFLICT(account_id, asset_id) DO UPDATE SET
                            user_id = excluded.user_id,
                            payload_json = excluded.payload_json,
                            updated_at = excluded.updated_at
                        """,
                        (
                            account_id,
                            aid,
                            user_id,
                            json.dumps(enriched, ensure_ascii=False, default=str),
                            now_iso,
                        ),
                    )
                    self._record_history(
                        conn,
                        account_id,
                        aid,
                        "upsert",
                        str(enriched.get("effective_evidence_type", "none")),
                        enriched.get("effective_unit_value_tnd"),
                        "Enregistrement équipement",
                        now_iso,
                    )
                conn.commit()
            finally:
                conn.close()
        return self.list_assets_with_summary(account_id)

    def patch_asset(
        self,
        user_id: str,
        account_id: str,
        asset_id: str,
        patch: Dict[str, Any],
    ) -> Optional[Dict[str, Any]]:
        now_iso = datetime.now(timezone.utc).isoformat()
        with self._lock:
            conn = sqlite3.connect(str(self.db_path), timeout=5.0)
            try:
                row = conn.execute(
                    "SELECT payload_json FROM professional_assets_v2 WHERE account_id = ? AND asset_id = ?",
                    (account_id, asset_id),
                ).fetchone()
                if not row:
                    return None
                cur = json.loads(row[0])
                for k, v in patch.items():
                    if v is not None or k in (
                        "purchase_cost_tnd",
                        "user_declared_value_tnd",
                        "market_estimated_unit_tnd",
                        "market_estimated_value_tnd",
                        "accounting_book_value_tnd",
                        "brand",
                        "model",
                        "purchase_date",
                        "documented_purchase_invoice_ref",
                    ):
                        cur[k] = v
                cur["user_id"] = user_id
                cur["account_id"] = account_id
                cur["updated_at"] = now_iso
                if any(
                    k in patch
                    for k in (
                        "user_declared_value_tnd",
                        "market_estimated_unit_tnd",
                        "purchase_cost_tnd",
                        "selected_current_evidence",
                    )
                ):
                    cur["valued_at"] = now_iso
                enriched = compute_effective_asset_values(cur)
                conn.execute(
                    "UPDATE professional_assets_v2 SET payload_json = ?, updated_at = ? WHERE account_id = ? AND asset_id = ?",
                    (
                        json.dumps(enriched, ensure_ascii=False, default=str),
                        now_iso,
                        account_id,
                        asset_id,
                    ),
                )
                self._record_history(
                    conn,
                    account_id,
                    asset_id,
                    "update",
                    str(enriched.get("effective_evidence_type", "none")),
                    enriched.get("effective_unit_value_tnd"),
                    "Mise à jour fiche / valorisation",
                    now_iso,
                )
                conn.commit()
                return enriched
            finally:
                conn.close()

    def list_assets_with_summary(
        self, account_id: str
    ) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
        with self._lock:
            conn = sqlite3.connect(str(self.db_path), timeout=5.0)
            try:
                rows = conn.execute(
                    "SELECT payload_json, updated_at FROM professional_assets_v2 WHERE account_id = ? ORDER BY updated_at DESC",
                    (account_id,),
                ).fetchall()
            finally:
                conn.close()
        out: List[Dict[str, Any]] = []
        for payload_json, updated_at in rows:
            try:
                obj = json.loads(payload_json)
                obj["updated_at"] = updated_at
                out.append(compute_effective_asset_values(obj))
            except Exception:
                continue
        return out, compute_patrimony_summary(out)

    def delete_asset(self, account_id: str, asset_id: str) -> bool:
        with self._lock:
            conn = sqlite3.connect(str(self.db_path), timeout=5.0)
            try:
                cur = conn.execute(
                    "DELETE FROM professional_assets_v2 WHERE account_id = ? AND asset_id = ?",
                    (account_id, asset_id),
                )
                conn.commit()
                return (cur.rowcount or 0) > 0
            finally:
                conn.close()

    def get_history(self, account_id: str, asset_id: str) -> List[Dict[str, Any]]:
        with self._lock:
            conn = sqlite3.connect(str(self.db_path), timeout=5.0)
            try:
                rows = conn.execute(
                    "SELECT history_id, event_type, evidence_level, unit_value_tnd, note, created_at FROM valuation_history WHERE account_id = ? AND asset_id = ? ORDER BY created_at DESC LIMIT 20",
                    (account_id, asset_id),
                ).fetchall()
            finally:
                conn.close()
        return [
            {
                "history_id": r[0],
                "event_type": r[1],
                "evidence_level": r[2],
                "unit_value_tnd": r[3],
                "note": r[4],
                "created_at": r[5],
            }
            for r in rows
        ]


shared_patrimony_db = PatrimonyDatabase()
