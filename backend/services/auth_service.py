from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import time
from dataclasses import dataclass
from typing import Optional

from fastapi import Depends, Header, HTTPException

# Backend-only signing secret (ephemeral fallback for local dev if env unset)
_AUTH_SECRET = (
    os.environ.get("MIZEN_AUTH_SECRET")
    or hashlib.sha256(b"mizen-local-dev-session-secret-v1").hexdigest()
).encode("utf-8")


@dataclass
class AuthenticatedArtisan:
    user_id: str
    account_id: str
    phone: str
    full_name: str
    is_demo: bool = True


def issue_artisan_token(
    phone: str,
    full_name: str = "Artisan Mizen",
    is_demo: bool = True,
) -> tuple[str, AuthenticatedArtisan]:
    clean_phone = "".join(ch for ch in phone if ch.isdigit()) or "demo"
    user_id = "demo_salma_01" if (is_demo and clean_phone == "24819305") else f"usr_{clean_phone}"
    account_id = f"acc_{clean_phone}"
    payload = {
        "uid": user_id,
        "aid": account_id,
        "ph": clean_phone,
        "nm": full_name[:60],
        "demo": bool(is_demo),
        "iat": int(time.time()),
        "exp": int(time.time()) + 86400 * 7,
    }
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(_AUTH_SECRET, b64.encode("ascii"), hashlib.sha256).hexdigest()
    token = f"{b64}.{sig}"
    return token, AuthenticatedArtisan(
        user_id=user_id,
        account_id=account_id,
        phone=clean_phone,
        full_name=full_name,
        is_demo=is_demo,
    )


def verify_artisan_token(token: str) -> AuthenticatedArtisan:
    if not token or "." not in token:
        raise HTTPException(status_code=401, detail="Session authentifiée requise.")
    b64, sig = token.split(".", 1)
    expected = hmac.new(_AUTH_SECRET, b64.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected):
        raise HTTPException(status_code=401, detail="Jeton de session invalide.")
    padded = b64 + "=" * (-len(b64) % 4)
    try:
        payload = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Jeton de session corrompu.") from exc
    if int(payload.get("exp", 0)) < int(time.time()):
        raise HTTPException(status_code=401, detail="Session expirée.")
    return AuthenticatedArtisan(
        user_id=str(payload["uid"]),
        account_id=str(payload["aid"]),
        phone=str(payload.get("ph", "")),
        full_name=str(payload.get("nm", "Artisan")),
        is_demo=bool(payload.get("demo", True)),
    )


async def get_current_artisan(
    authorization: Optional[str] = Header(default=None),
) -> AuthenticatedArtisan:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=401,
            detail="Authentification requise (Bearer token manquant).",
        )
    token = authorization.split(" ", 1)[1].strip()
    return verify_artisan_token(token)
