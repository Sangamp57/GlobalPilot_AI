"""Pytest configuration and fixtures.

Uses a dedicated SQLite database under backend/data/tmp, created by running the real Alembic
migration (`alembic upgrade head`) and then seeded with the real seed script so integration
tests exercise the same code paths as production.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

TEST_DB = BACKEND_DIR / "data" / "tmp" / "pytest_globalpilot.db"
TEST_DB.parent.mkdir(parents=True, exist_ok=True)
if TEST_DB.exists():
    TEST_DB.unlink()

# Environment must be configured BEFORE importing the application.
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB.as_posix()}"
os.environ["RATE_LIMIT_ENABLED"] = "false"
os.environ["SECRET_KEY"] = "pytest-secret-key-0123456789abcdef0123456789abcdef"
os.environ["DEEPSEEK_API_KEY"] = ""
os.environ["LLM_ENABLED"] = "false"


@pytest.fixture(scope="session", autouse=True)
def _prepare_database():
    from alembic import command
    from alembic.config import Config

    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    command.upgrade(cfg, "head")

    from scripts import seed

    seed.main()
    yield
    try:
        TEST_DB.unlink(missing_ok=True)
    except Exception:
        pass


@pytest.fixture(scope="session")
def client(_prepare_database):
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="session")
def db(_prepare_database):
    from app.db.session import SessionLocal

    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


def _login(client, email: str, password: str) -> dict:
    r = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture(scope="session")
def demo_headers(client) -> dict:
    return _login(client, "demo@globalpilot.ai", "Demo1234!")


@pytest.fixture(scope="session")
def admin_headers(client) -> dict:
    return _login(client, "admin@globalpilot.ai", "Admin1234!")


@pytest.fixture(scope="session")
def product_ids(client) -> dict[str, int]:
    r = client.get("/api/v1/products")
    assert r.status_code == 200
    return {p["hs_code"]: p["id"] for p in r.json()["items"]}


@pytest.fixture(scope="session")
def phone_id(product_ids) -> int:
    return product_ids["8517"]


@pytest.fixture(scope="session")
def fresh_user(client) -> dict:
    """A newly registered user (isolated from the demo account's records)."""
    r = client.post(
        "/api/v1/auth/register",
        json={"email": "fresh.tester@example.com", "password": "FreshPass123!", "full_name": "Fresh Tester", "company": "Fresh Co"},
    )
    assert r.status_code in (201, 409), r.text
    return _login(client, "fresh.tester@example.com", "FreshPass123!")
