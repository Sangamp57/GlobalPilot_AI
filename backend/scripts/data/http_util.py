"""Small HTTP helper with retries/backoff for data-source downloads (stdlib only)."""

from __future__ import annotations

import json
import time
import urllib.error
import urllib.request
from typing import Any

USER_AGENT = "GlobalPilotAI/1.0 (academic e-commerce competition project; contact: team Newton, Yunnan University)"


class HttpError(RuntimeError):
    def __init__(self, status: int, url: str, body: str = ""):
        super().__init__(f"HTTP {status} for {url}: {body[:200]}")
        self.status = status
        self.url = url
        self.body = body


def fetch_json(
    url: str,
    *,
    timeout: float = 60.0,
    max_retries: int = 6,
    base_delay: float = 6.0,
    retry_statuses: tuple[int, ...] = (429, 500, 502, 503, 504),
) -> Any:
    """GET a JSON document with polite retry/backoff. Raises HttpError on final failure."""
    last_exc: Exception | None = None
    for attempt in range(1, max_retries + 1):
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read().decode("utf-8", errors="replace")
                return json.loads(raw)
        except urllib.error.HTTPError as exc:
            body = ""
            try:
                body = exc.read().decode("utf-8", errors="replace")
            except Exception:  # pragma: no cover - defensive
                pass
            last_exc = HttpError(exc.code, url, body)
            if exc.code not in retry_statuses or attempt == max_retries:
                raise last_exc from None
            delay = base_delay * attempt
            retry_after = exc.headers.get("Retry-After") if exc.headers else None
            if retry_after:
                try:
                    delay = max(delay, float(retry_after))
                except ValueError:
                    pass
            time.sleep(min(delay, 45.0))
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            last_exc = exc
            if attempt == max_retries:
                raise
            time.sleep(min(base_delay * attempt, 30.0))
    if last_exc:
        raise last_exc
    raise RuntimeError("unreachable")
