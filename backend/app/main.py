"""GlobalPilot AI — FastAPI application entry point."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.api.v1 import api_router
from app.core.config import DATA_DIR, settings
from app.core.rate_limit import RateLimitMiddleware
from app.db.session import engine

logger = logging.getLogger("globalpilot")

DESCRIPTION = (
    "GlobalPilot AI (智航跨境) — intelligent cross-border e-commerce decision-support API. "
    "Eight specialized agents coordinated by a LangGraph orchestrator, genuine UN Comtrade / World Bank data, "
    "trained ML demand forecasting, deterministic profitability and transparent scoring. "
    "Works fully offline (offline demo mode) and can optionally use a DeepSeek-compatible LLM."
)

@asynccontextmanager
async def lifespan(_app: FastAPI):
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    logger.info("GlobalPilot AI API v%s starting (env=%s, demo_mode=%s)", settings.app_version, settings.app_env, not settings.llm_configured)
    yield


app = FastAPI(
    title="GlobalPilot AI API",
    description=DESCRIPTION,
    version=settings.app_version,
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition", "Retry-After"],
)
app.add_middleware(RateLimitMiddleware)
app.include_router(api_router, prefix="/api/v1")


@app.get("/", tags=["meta"])
def root():
    return {
        "app": settings.app_name,
        "tagline": "Discover Products. Analyze Markets. Trade Smarter.",
        "version": settings.app_version,
        "docs": "/docs",
        "health": "/health",
        "api_base": "/api/v1",
    }


@app.get("/health", tags=["meta"])
def health():
    db_status = "ok"
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception:
        db_status = "error"
    return {
        "status": "ok" if db_status == "ok" else "degraded",
        "app": settings.app_name,
        "version": settings.app_version,
        "database": db_status,
        "demo_mode": not settings.llm_configured,
        "llm_configured": settings.llm_configured,
        "timestamp": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
    }
