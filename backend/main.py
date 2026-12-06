from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import get_settings
from routes.auth import router as auth_router
from routes.health import router as health_router
from routes.patrimony import router as patrimony_router
from routes.vision import router as vision_router
from routes.valuation import router as valuation_router

settings = get_settings()

app = FastAPI(
    title="Mizen Asset Vision Lab API",
    description=(
        "Standalone AI equipment identification and Tunisian market valuation API "
        "(Groq Vision + Tavily + SerpAPI + Deterministic Valuation Engine)."
    ),
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(health_router)
app.include_router(patrimony_router)
app.include_router(vision_router)
app.include_router(valuation_router)
