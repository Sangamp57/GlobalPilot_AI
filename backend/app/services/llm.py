"""Optional OpenAI-compatible LLM client (DeepSeek) with DB caching and safe offline fallback."""

from __future__ import annotations

import hashlib
import json
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import AiCache, AppSetting
from app.services.serializers import now_iso

LLM_SETTING_KEYS = {"llm_enabled": True, "llm_temperature": 0.3, "llm_model": ""}


def get_setting(db: Session, key: str, default: Any = None) -> Any:
    row = db.get(AppSetting, key)
    if row is None:
        return default
    value = row.value
    if isinstance(value, dict) and "value" in value:
        return value["value"]
    return value


def set_setting(db: Session, key: str, value: Any) -> None:
    row = db.get(AppSetting, key)
    if row is None:
        row = AppSetting(key=key, value={"value": value})
        db.add(row)
    else:
        row.value = {"value": value}
    db.commit()


def runtime_llm_config(db: Session) -> dict[str, Any]:
    configured = settings.llm_configured
    enabled_setting = bool(get_setting(db, "llm_enabled", True))
    model = str(get_setting(db, "llm_model", "") or settings.deepseek_model)
    temperature = float(get_setting(db, "llm_temperature", 0.3))
    temperature = min(max(temperature, 0.0), 1.5)
    return {
        "configured": configured,
        "enabled": enabled_setting,
        "available": configured and enabled_setting,
        "provider": "deepseek",
        "model": model,
        "base_url": settings.deepseek_base_url.rstrip("/"),
        "base_url_masked": _mask_url(settings.deepseek_base_url),
        "temperature": round(temperature, 2),
        "timeout_seconds": settings.llm_timeout_seconds,
        "max_tokens": settings.llm_max_tokens,
    }


def _mask_url(url: str) -> str:
    try:
        from urllib.parse import urlparse

        parsed = urlparse(url)
        return f"{parsed.scheme}://{parsed.netloc}{parsed.path}".rstrip("/")
    except Exception:
        return "configured"


def llm_available(db: Session, use_llm: Any = "auto") -> bool:
    if use_llm is False:
        return False
    cfg = runtime_llm_config(db)
    return bool(cfg["available"])


def _cache_key(kind: str, model: str, temperature: float, system_prompt: str, user_prompt: str) -> str:
    raw = json.dumps({"kind": kind, "model": model, "t": temperature, "s": system_prompt, "u": user_prompt}, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def chat_json(db: Session, *, kind: str, system_prompt: str, user_prompt: str, use_llm: Any = "auto") -> dict[str, Any] | None:
    """Call the configured chat-completions endpoint and parse a JSON object response.

    Returns {"data": dict, "model": str, "cached": bool} or None when unavailable/failed.
    Never raises for network or parsing problems so callers can fall back to deterministic offline output.
    """
    if not llm_available(db, use_llm):
        return None
    cfg = runtime_llm_config(db)
    key = _cache_key(kind, cfg["model"], cfg["temperature"], system_prompt, user_prompt)
    row = db.scalar(select(AiCache).where(AiCache.cache_key == key))
    if row is not None and isinstance(row.response_json, dict) and row.response_json.get("data"):
        return {"data": row.response_json["data"], "model": row.model or cfg["model"], "cached": True}

    url = f"{cfg['base_url']}/chat/completions"
    headers = {"Authorization": f"Bearer {settings.deepseek_api_key.strip()}", "Content-Type": "application/json"}
    payload = {
        "model": cfg["model"],
        "messages": [{"role": "system", "content": system_prompt}, {"role": "user", "content": user_prompt}],
        "temperature": cfg["temperature"],
        "max_tokens": cfg["max_tokens"],
        "response_format": {"type": "json_object"},
        "stream": False,
    }
    try:
        with httpx.Client(timeout=cfg["timeout_seconds"]) as client:
            resp = client.post(url, headers=headers, json=payload)
            resp.raise_for_status()
            body = resp.json()
        content = body["choices"][0]["message"]["content"]
        data = _extract_json(content)
        if data is None:
            return None
        model_used = body.get("model") or cfg["model"]
        try:
            db.add(AiCache(cache_key=key, kind=kind, model=model_used, response_json={"data": data}))
            db.commit()
        except Exception:
            db.rollback()
        return {"data": data, "model": model_used, "cached": False}
    except Exception:
        return None


def _extract_json(text: str) -> dict[str, Any] | None:
    if not text:
        return None
    text = text.strip()
    try:
        obj = json.loads(text)
        return obj if isinstance(obj, dict) else None
    except Exception:
        pass
    start = text.find("{")
    end = text.rfind("}")
    if start >= 0 and end > start:
        try:
            obj = json.loads(text[start : end + 1])
            return obj if isinstance(obj, dict) else None
        except Exception:
            return None
    return None
