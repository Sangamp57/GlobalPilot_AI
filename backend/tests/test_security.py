"""Unit tests: password hashing, JWT handling and the rate limiter."""

from __future__ import annotations

import time

from app.core.rate_limit import RateLimiter, bucket_for
from app.core.security import create_access_token, decode_access_token, hash_password, verify_password


def test_password_hash_roundtrip():
    h = hash_password("StrongPass123!")
    assert h != "StrongPass123!"
    assert h.startswith("$2")
    assert verify_password("StrongPass123!", h) is True
    assert verify_password("wrong", h) is False
    assert verify_password("StrongPass123!", "not-a-hash") is False


def test_password_hashes_are_salted():
    assert hash_password("same-password") != hash_password("same-password")


def test_jwt_roundtrip():
    token = create_access_token(subject=42, role="admin", expires_minutes=5)
    payload = decode_access_token(token)
    assert payload is not None
    assert payload["sub"] == "42"
    assert payload["role"] == "admin"


def test_jwt_tampered_and_expired():
    token = create_access_token(subject=1, role="user", expires_minutes=5)
    assert decode_access_token(token + "x") is None
    assert decode_access_token("garbage") is None
    expired = create_access_token(subject=1, role="user", expires_minutes=-1)
    assert decode_access_token(expired) is None


def test_rate_limiter_allows_then_blocks():
    limiter = RateLimiter()
    for i in range(5):
        allowed, retry = limiter.allow("ip-a|bucket", limit=5, window_seconds=60)
        assert allowed is True and retry == 0
    allowed, retry = limiter.allow("ip-a|bucket", limit=5, window_seconds=60)
    assert allowed is False and retry >= 1
    # different key unaffected
    allowed, _ = limiter.allow("ip-b|bucket", limit=5, window_seconds=60)
    assert allowed is True


def test_rate_limiter_window_expiry():
    limiter = RateLimiter()
    for _ in range(3):
        assert limiter.allow("k", limit=3, window_seconds=0.05)[0] is True
    assert limiter.allow("k", limit=3, window_seconds=0.05)[0] is False
    time.sleep(0.08)
    assert limiter.allow("k", limit=3, window_seconds=0.05)[0] is True


def test_bucket_assignment():
    assert bucket_for("/api/v1/auth/login") == (30, 60)
    assert bucket_for("/api/v1/assistant/chat") == (40, 60)
    assert bucket_for("/api/v1/marketing/generate") == (40, 60)
    assert bucket_for("/api/v1/agents/report") == (40, 60)
    assert bucket_for("/api/v1/products") == (300, 60)


def test_rate_limit_middleware_returns_429(client, monkeypatch):
    from app.core.config import settings

    # Spoofed X-Forwarded-For is ignored unless TRUST_PROXY_HEADERS is enabled.
    monkeypatch.setattr(settings, "rate_limit_enabled", True)
    statuses = []
    last = None
    for i in range(41):
        last = client.post("/api/v1/assistant/chat", json={"message": "hello"}, headers={"X-Forwarded-For": f"203.0.113.{i}"})
        statuses.append(last.status_code)
    monkeypatch.setattr(settings, "rate_limit_enabled", False)
    assert statuses[-1] == 429
    assert "Retry-After" in last.headers
    assert last.json()["detail"].startswith("Rate limit exceeded")
    assert statuses[:40].count(200) == 40


def test_rate_limit_trusted_proxy_headers(client, monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "rate_limit_enabled", True)
    monkeypatch.setattr(settings, "trust_proxy_headers", True)
    statuses = []
    for i in range(41):
        r = client.post("/api/v1/assistant/chat", json={"message": "hello"}, headers={"X-Forwarded-For": "198.51.100.9"})
        statuses.append(r.status_code)
    monkeypatch.setattr(settings, "rate_limit_enabled", False)
    monkeypatch.setattr(settings, "trust_proxy_headers", False)
    assert statuses[-1] == 429 and statuses[:40].count(200) == 40
