"""In-memory sliding-window rate limiter (pure ASGI middleware, no external dependencies)."""

from __future__ import annotations

import time
from collections import defaultdict, deque
from threading import Lock

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.config import settings


class RateLimiter:
    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def allow(self, key: str, limit: int, window_seconds: float) -> tuple[bool, int]:
        """Return (allowed, retry_after_seconds)."""
        now = time.monotonic()
        with self._lock:
            q = self._hits[key]
            cutoff = now - window_seconds
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= limit:
                retry = max(1, int(window_seconds - (now - q[0])) + 1)
                return False, retry
            q.append(now)
            # Opportunistic cleanup of stale keys to keep memory bounded.
            if len(self._hits) > 5000:
                for k in list(self._hits.keys()):
                    dq = self._hits[k]
                    if not dq or dq[-1] <= cutoff:
                        self._hits.pop(k, None)
            return True, 0

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


def bucket_for(path: str) -> tuple[int, int]:
    """Return (limit, window_seconds) for a request path."""
    if path.startswith("/api/v1/auth/"):
        return 30, 60
    if path.startswith(("/api/v1/assistant", "/api/v1/marketing", "/api/v1/agents/report")):
        return 40, 60
    return 300, 60


def _client_ip(scope: Scope) -> str:
    if settings.trust_proxy_headers:
        headers = scope.get("headers") or []
        for name, value in headers:
            if name.lower() == b"x-forwarded-for":
                first = value.decode("latin-1").split(",")[0].strip()
                if first:
                    return first
    client = scope.get("client")
    return client[0] if client else "unknown"


class RateLimitMiddleware:
    """ASGI middleware enforcing per-IP limits on /api paths."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.limiter = RateLimiter()

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not settings.rate_limit_enabled:
            await self.app(scope, receive, send)
            return
        path: str = scope.get("path", "")
        if not path.startswith("/api/") or path.startswith("/api/v1/admin/health"):
            await self.app(scope, receive, send)
            return
        ip = _client_ip(scope)
        limit, window = bucket_for(path)
        allowed, retry_after = self.limiter.allow(f"{ip}|{limit}|{window}", limit, window)
        if not allowed:
            response = JSONResponse(
                status_code=429,
                content={"detail": "Rate limit exceeded. Try again shortly."},
                headers={"Retry-After": str(retry_after)},
            )
            await response(scope, receive, send)
            return
        await self.app(scope, receive, send)
