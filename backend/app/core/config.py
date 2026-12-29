"""Application settings loaded from environment variables / .env files."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
ROOT_DIR = BACKEND_DIR.parent
DATA_DIR = BACKEND_DIR / "data"
PROCESSED_DIR = DATA_DIR / "processed"
ML_ARTIFACTS_DIR = BACKEND_DIR / "ml" / "artifacts"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(ROOT_DIR / ".env"), str(BACKEND_DIR / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # Application
    app_name: str = "GlobalPilot AI"
    app_env: str = "development"
    app_version: str = "1.0.0"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Security
    secret_key: str = "globalpilot-dev-secret-change-me-in-production-0123456789abcdef"
    access_token_expire_minutes: int = 720
    rate_limit_enabled: bool = True
    # Only trust X-Forwarded-For when the API runs behind a reverse proxy you control.
    # Leaving this false prevents clients from bypassing per-IP rate limits with a spoofed header.
    trust_proxy_headers: bool = False

    # Bootstrap accounts
    admin_email: str = "admin@globalpilot.ai"
    admin_password: str = "Admin1234!"
    demo_email: str = "demo@globalpilot.ai"
    demo_password: str = "Demo1234!"

    # Database
    database_url: str = ""

    # LLM (optional)
    deepseek_api_key: str = ""
    deepseek_base_url: str = "https://api.deepseek.com"
    deepseek_model: str = "deepseek-chat"
    llm_enabled: bool = False
    llm_timeout_seconds: float = 45.0
    llm_max_tokens: int = 1200

    # Data sources
    comtrade_base_url: str = "https://comtradeapi.un.org/public/v1/preview"
    worldbank_base_url: str = "https://api.worldbank.org/v2"
    fx_base_url: str = "https://api.frankfurter.app"

    @property
    def resolved_database_url(self) -> str:
        if self.database_url:
            url = self.database_url
            # Make relative SQLite paths absolute relative to the backend directory.
            if url.startswith("sqlite:///./"):
                rel = url.replace("sqlite:///./", "", 1)
                return f"sqlite:///{(BACKEND_DIR / rel).as_posix()}"
            return url
        return f"sqlite:///{(DATA_DIR / 'globalpilot.db').as_posix()}"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def is_sqlite(self) -> bool:
        return self.resolved_database_url.startswith("sqlite")

    @property
    def llm_configured(self) -> bool:
        return bool(self.deepseek_api_key.strip())


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
