"""AI research assistant endpoint (public; optional auth for project context)."""

from __future__ import annotations

from fastapi import APIRouter

from app.core.deps import DbSession, OptionalUser
from app.schemas.api import ChatRequest
from app.services import assistant

router = APIRouter(prefix="/assistant", tags=["assistant"])


@router.post("/chat")
def chat(payload: ChatRequest, db: DbSession, user: OptionalUser = None):
    return assistant.research_chat(
        db, payload.message, project_id=payload.project_id, product_id=payload.product_id,
        market_code=payload.market_code, history=[h.model_dump() for h in payload.history],
        use_llm=payload.use_llm, user=user,
    )
