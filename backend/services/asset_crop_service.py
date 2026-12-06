from __future__ import annotations

import base64
import hmac
import io
import re
import secrets
from pathlib import Path
from typing import Dict, Tuple
from PIL import Image, ImageOps

from models.schemas import BoundingBox, ImagePayload, StoredImageMeta

STORAGE_ROOT = Path(__file__).resolve().parents[1] / "storage" / "sessions"
_SESSION_TOKENS: Dict[str, str] = {}

SAFE_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{1,64}$")
SAFE_FILE_RE = re.compile(r"^[a-zA-Z0-9_.-]{1,120}$")


def create_or_get_session(session_id: str | None = None) -> Tuple[str, str]:
    """Create a session ID and unguessable access token to isolate user media."""
    if session_id and SAFE_ID_RE.match(session_id) and session_id in _SESSION_TOKENS:
        return session_id, _SESSION_TOKENS[session_id]
    sid = (
        session_id
        if (session_id and SAFE_ID_RE.match(session_id))
        else f"sess_{secrets.token_hex(8)}"
    )
    token = secrets.token_urlsafe(24)
    _SESSION_TOKENS[sid] = token
    (STORAGE_ROOT / sid).mkdir(parents=True, exist_ok=True)
    return sid, token


def verify_session_media_access(
    session_id: str, filename: str, token: str | None
) -> Path:
    """Strictly verify session token and prevent directory traversal / cross-user access."""
    if not SAFE_ID_RE.match(session_id) or not SAFE_FILE_RE.match(filename):
        raise PermissionError("Identifiant de média invalide.")
    if ".." in filename or "/" in filename or "\\" in filename:
        raise PermissionError("Accès chemin non autorisé.")

    expected_token = _SESSION_TOKENS.get(session_id)
    if not expected_token or not token or not hmac.compare_digest(expected_token, token):
        raise PermissionError("Accès refusé à cette ressource média.")

    target = (STORAGE_ROOT / session_id / filename).resolve()
    session_dir = (STORAGE_ROOT / session_id).resolve()
    if not str(target).startswith(str(session_dir)):
        raise PermissionError("Chemin hors périmètre session.")
    if not target.exists():
        raise FileNotFoundError("Fichier média introuvable.")
    return target


def validate_bbox(bbox: BoundingBox) -> bool:
    """Ensure normalized [0..1000] bounding box has positive non-trivial area."""
    if bbox.x_min < 0 or bbox.y_min < 0 or bbox.x_max > 1000 or bbox.y_max > 1000:
        return False
    if bbox.x_min >= bbox.x_max or bbox.y_min >= bbox.y_max:
        return False
    if (bbox.x_max - bbox.x_min) < 15 or (bbox.y_max - bbox.y_min) < 15:
        return False
    return True


def normalized_to_pixel_coords(
    bbox: BoundingBox,
    width: int,
    height: int,
    padding_ratio: float = 0.06,
) -> Tuple[int, int, int, int]:
    """Convert normalized [0..1000] coordinates to clamped pixel coordinates with ~8% padding."""
    if width <= 0 or height <= 0:
        raise ValueError("Dimensions d'image invalides.")
    if not validate_bbox(bbox):
        raise ValueError("Bounding box invalide (coordonnées ou surface insuffisante).")

    x1 = (bbox.x_min / 1000.0) * width
    y1 = (bbox.y_min / 1000.0) * height
    x2 = (bbox.x_max / 1000.0) * width
    y2 = (bbox.y_max / 1000.0) * height

    pad_x = (x2 - x1) * padding_ratio
    pad_y = (y2 - y1) * padding_ratio

    px1 = max(0, int(round(x1 - pad_x)))
    py1 = max(0, int(round(y1 - pad_y)))
    px2 = min(width, int(round(x2 + pad_x)))
    py2 = min(height, int(round(y2 + pad_y)))

    if px1 >= px2 or py1 >= py2:
        raise ValueError("Coordonnées de recadrage invalides après bornage.")
    return px1, py1, px2, py2


def _build_media_url(session_id: str, filename: str, token: str) -> str:
    return f"/assets/media/{session_id}/{filename}?token={token}"


def save_original_image(
    session_id: str, token: str, payload: ImagePayload
) -> StoredImageMeta:
    """Save original uploaded image with EXIF orientation applied, preserving quality."""
    raw_b64 = payload.base64_data
    if "," in raw_b64 and raw_b64.startswith("data:"):
        raw_b64 = raw_b64.split(",", 1)[1]
    raw_bytes = base64.b64decode(raw_b64)

    session_dir = STORAGE_ROOT / session_id
    session_dir.mkdir(parents=True, exist_ok=True)

    with Image.open(io.BytesIO(raw_bytes)) as img:
        oriented = ImageOps.exif_transpose(img)
        if oriented.mode not in ("RGB", "L"):
            oriented = oriented.convert("RGB")
        elif oriented.mode == "L":
            oriented = oriented.convert("RGB")

        width, height = oriented.size
        safe_img_id = re.sub(r"[^a-zA-Z0-9_-]", "_", payload.image_id)
        out_name = f"orig_{safe_img_id}.jpg"
        oriented.save(session_dir / out_name, format="JPEG", quality=95, optimize=True)

    return StoredImageMeta(
        image_id=payload.image_id,
        filename=payload.filename,
        width=width,
        height=height,
        image_url=_build_media_url(session_id, out_name, token),
    )


def crop_equipment_from_original(
    session_id: str,
    token: str,
    image_id: str,
    asset_id: str,
    bbox: BoundingBox,
    padding_ratio: float = 0.06,
    reject_full_frame_when_multi: bool = False,
) -> Tuple[str, str, str]:
    """Crop equipment pixels from saved original image, returning (crop_url, thumb_url, crop_b64)."""
    safe_img_id = re.sub(r"[^a-zA-Z0-9_-]", "_", image_id)
    safe_asset_id = re.sub(r"[^a-zA-Z0-9_-]", "_", asset_id)
    session_dir = STORAGE_ROOT / session_id
    orig_path = session_dir / f"orig_{safe_img_id}.jpg"
    if not orig_path.exists():
        raise FileNotFoundError(f"Image originale introuvable pour {image_id}.")

    with Image.open(orig_path) as orig:
        width, height = orig.size
        px1, py1, px2, py2 = normalized_to_pixel_coords(
            bbox, width, height, padding_ratio=padding_ratio
        )
        crop_w, crop_h = px2 - px1, py2 - py1
        if crop_w < 24 or crop_h < 24:
            raise ValueError("Recadrage trop petit pour contenir un équipement lisible.")
        if reject_full_frame_when_multi and crop_w >= width * 0.94 and crop_h >= height * 0.94:
            raise ValueError("Recadrage excessivement large — recadrage manuel nécessaire.")

        cropped = orig.crop((px1, py1, px2, py2))

        crop_name = f"{safe_asset_id}_crop.jpg"
        crop_buf = io.BytesIO()
        cropped.save(crop_buf, format="JPEG", quality=92, optimize=True)
        crop_bytes = crop_buf.getvalue()
        (session_dir / crop_name).write_bytes(crop_bytes)

        # Optimized thumbnail preserving aspect ratio
        thumb = cropped.copy()
        thumb.thumbnail((360, 360), Image.Resampling.LANCZOS)
        thumb_name = f"{safe_asset_id}_thumb.jpg"
        thumb.save(session_dir / thumb_name, format="JPEG", quality=84, optimize=True)

        crop_b64 = base64.b64encode(crop_bytes).decode("ascii")

    return (
        _build_media_url(session_id, crop_name, token),
        _build_media_url(session_id, thumb_name, token),
        crop_b64,
    )
