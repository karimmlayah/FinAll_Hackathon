from __future__ import annotations

from fastapi import APIRouter
from pydantic import BaseModel, Field

from services.auth_service import issue_artisan_token

router = APIRouter(prefix="/auth", tags=["Authentication (Demo/OTP)"])


class AuthSessionRequest(BaseModel):
    phone: str = Field(..., min_length=4, max_length=20)
    full_name: str = "Artisan Mizen"
    is_demo: bool = True


class AuthSessionResponse(BaseModel):
    token: str
    user_id: str
    account_id: str
    phone: str
    full_name: str
    is_demo: bool
    auth_mode: str = "demo_hmac_session"


@router.post("/session", response_model=AuthSessionResponse)
async def create_auth_session(req: AuthSessionRequest):
    token, artisan = issue_artisan_token(
        phone=req.phone, full_name=req.full_name, is_demo=req.is_demo
    )
    return AuthSessionResponse(
        token=token,
        user_id=artisan.user_id,
        account_id=artisan.account_id,
        phone=artisan.phone,
        full_name=artisan.full_name,
        is_demo=artisan.is_demo,
    )
