"""Thread-safe in-memory TTL cache used for expensive deterministic aggregations."""

from __future__ import annotations

import hashlib
import json
import threading
import time
from typing import Any, Callable


class TTLCache:
    def __init__(self, max_items: int = 512) -> None:
        self._store: dict[str, tuple[float, Any]] = {}
        self._lock = threading.Lock()
        self._max_items = max_items

    def get(self, key: str) -> Any | None:
        with self._lock:
            item = self._store.get(key)
            if not item:
                return None
            expires, value = item
            if expires < time.monotonic():
                self._store.pop(key, None)
                return None
            return value

    def set(self, key: str, value: Any, ttl_seconds: float = 300.0) -> None:
        with self._lock:
            if len(self._store) >= self._max_items:
                now = time.monotonic()
                for k in [k for k, (exp, _) in self._store.items() if exp < now]:
                    self._store.pop(k, None)
                if len(self._store) >= self._max_items:
                    self._store.pop(next(iter(self._store)), None)
            self._store[key] = (time.monotonic() + ttl_seconds, value)

    def get_or_set(self, key: str, factory: Callable[[], Any], ttl_seconds: float = 300.0) -> Any:
        cached = self.get(key)
        if cached is not None:
            return cached
        value = factory()
        self.set(key, value, ttl_seconds)
        return value

    def clear(self) -> None:
        with self._lock:
            self._store.clear()


cache = TTLCache()


def hash_key(*parts: Any) -> str:
    raw = json.dumps(parts, sort_keys=True, default=str, ensure_ascii=False)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()
