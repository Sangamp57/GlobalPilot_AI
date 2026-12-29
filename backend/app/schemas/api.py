"""Pydantic request schemas for the GlobalPilot AI API (mirrors API_CONTRACT.md)."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

Locale = Literal["en", "zh"]
Language = Literal["en", "zh", "es", "fr", "de", "ar"]
AuthMode = Literal["auto", True, False]


def _upper(v: str) -> str:
    return v.strip().upper()


# ---------------------------------------------------------------------------
# Auth / users / projects
# ---------------------------------------------------------------------------
class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=1, max_length=120)
    company: str | None = Field(default=None, max_length=160)
    locale: Locale = "en"


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UpdateMeRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=120)
    company: str | None = Field(default=None, max_length=160)
    locale: Locale | None = None
    current_password: str | None = Field(default=None, max_length=128)
    new_password: str | None = Field(default=None, min_length=8, max_length=128)


class ProjectCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=2000)
    product_id: int | None = None
    market_code: str | None = Field(default=None, max_length=3)

    @field_validator("market_code")
    @classmethod
    def _mc(cls, v: str | None) -> str | None:
        return _upper(v) if v else v


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=2000)
    product_id: int | None = None
    market_code: str | None = Field(default=None, max_length=3)

    @field_validator("market_code")
    @classmethod
    def _mc(cls, v: str | None) -> str | None:
        return _upper(v) if v else v


# ---------------------------------------------------------------------------
# Market intelligence
# ---------------------------------------------------------------------------
class MarketScoreRequest(BaseModel):
    product_id: int | None = None
    hs_code: str | None = None
    country_codes: list[str] | None = Field(default=None, max_length=60)
    weights: dict[str, float] | None = None
    window_years: int = Field(default=5, ge=3, le=10)


# ---------------------------------------------------------------------------
# Forecast
# ---------------------------------------------------------------------------
ModelName = Literal["best", "naive", "seasonal_naive", "moving_average", "linear_trend", "xgboost"]


class ForecastRequest(BaseModel):
    product_id: int
    country_code: str = Field(min_length=3, max_length=3)
    model: ModelName = "best"
    horizon: int = Field(default=3, ge=1, le=5)

    @field_validator("country_code")
    @classmethod
    def _cc(cls, v: str) -> str:
        return _upper(v)


# ---------------------------------------------------------------------------
# Competitors
# ---------------------------------------------------------------------------
class CompetitorCreate(BaseModel):
    product_id: int
    name: str = Field(min_length=1, max_length=160)
    marketplace: str = Field(min_length=1, max_length=80)
    price: float = Field(ge=0, le=1e9)
    currency: str = Field(min_length=3, max_length=3, default="USD")
    rating: float | None = Field(default=None, ge=0, le=5)
    reviews_count: int | None = Field(default=None, ge=0, le=10**9)
    monthly_sales: int | None = Field(default=None, ge=0, le=10**9)
    revenue_estimate: float | None = Field(default=None, ge=0, le=1e12)
    url: str | None = Field(default=None, max_length=512)
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("currency")
    @classmethod
    def _cur(cls, v: str) -> str:
        return _upper(v)


class CompetitorUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    marketplace: str | None = Field(default=None, min_length=1, max_length=80)
    price: float | None = Field(default=None, ge=0, le=1e9)
    currency: str | None = Field(default=None, min_length=3, max_length=3)
    rating: float | None = Field(default=None, ge=0, le=5)
    reviews_count: int | None = Field(default=None, ge=0, le=10**9)
    monthly_sales: int | None = Field(default=None, ge=0, le=10**9)
    revenue_estimate: float | None = Field(default=None, ge=0, le=1e12)
    url: str | None = Field(default=None, max_length=512)
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("currency")
    @classmethod
    def _cur(cls, v: str | None) -> str | None:
        return _upper(v) if v else v


class CompetitorAnalyzeRequest(BaseModel):
    product_id: int
    target_price: float | None = Field(default=None, gt=0, le=1e9)
    include_demo: bool = True
    currency: str = Field(default="USD", min_length=3, max_length=3)

    @field_validator("currency")
    @classmethod
    def _cur(cls, v: str) -> str:
        return _upper(v)


# ---------------------------------------------------------------------------
# Suppliers
# ---------------------------------------------------------------------------
class SupplierCreate(BaseModel):
    product_id: int
    name: str = Field(min_length=1, max_length=160)
    country_code: str | None = Field(default=None, max_length=3)
    contact: str | None = Field(default=None, max_length=200)
    price_per_unit: float = Field(gt=0, le=1e9)
    currency: str = Field(default="CNY", min_length=3, max_length=3)
    moq: int | None = Field(default=None, ge=0, le=10**9)
    lead_time_days: int = Field(ge=0, le=3650)
    on_time_rate_pct: float | None = Field(default=None, ge=0, le=100)
    defect_rate_pct: float | None = Field(default=None, ge=0, le=100)
    certifications: str | None = Field(default=None, max_length=500)
    verification_status: Literal["user_provided", "document_verified"] = "user_provided"
    verified_source: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("currency")
    @classmethod
    def _cur(cls, v: str) -> str:
        return _upper(v)

    @field_validator("country_code")
    @classmethod
    def _cc(cls, v: str | None) -> str | None:
        return _upper(v) if v else v


class SupplierUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    country_code: str | None = Field(default=None, max_length=3)
    contact: str | None = Field(default=None, max_length=200)
    price_per_unit: float | None = Field(default=None, gt=0, le=1e9)
    currency: str | None = Field(default=None, min_length=3, max_length=3)
    moq: int | None = Field(default=None, ge=0, le=10**9)
    lead_time_days: int | None = Field(default=None, ge=0, le=3650)
    on_time_rate_pct: float | None = Field(default=None, ge=0, le=100)
    defect_rate_pct: float | None = Field(default=None, ge=0, le=100)
    certifications: str | None = Field(default=None, max_length=500)
    verification_status: Literal["user_provided", "document_verified"] | None = None
    verified_source: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("currency")
    @classmethod
    def _cur(cls, v: str | None) -> str | None:
        return _upper(v) if v else v

    @field_validator("country_code")
    @classmethod
    def _cc(cls, v: str | None) -> str | None:
        return _upper(v) if v else v


class SupplierEvaluateRequest(BaseModel):
    product_id: int
    weights: dict[str, float] | None = None
    include_demo: bool = True
    supplier_ids: list[int] | None = None


# ---------------------------------------------------------------------------
# Profitability
# ---------------------------------------------------------------------------
class ProfitabilityInput(BaseModel):
    model_config = ConfigDict(extra="ignore")

    product_id: int | None = None
    scenario_name: str | None = Field(default=None, max_length=120)
    unit_cost: float = Field(gt=0, le=1e9)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    exchange_rate: float | None = Field(default=None, gt=0, le=1e6)
    selling_price: float = Field(gt=0, le=1e9)
    freight_per_unit: float = Field(default=0, ge=0, le=1e9)
    duty_rate_pct: float = Field(default=0, ge=0, le=100)
    platform_fee_pct: float = Field(default=8, ge=0, le=100)
    payment_fee_pct: float = Field(default=2.5, ge=0, le=100)
    marketing_per_unit: float = Field(default=0, ge=0, le=1e9)
    other_per_unit: float = Field(default=0, ge=0, le=1e9)
    units_per_month: int = Field(default=100, ge=1, le=10**7)
    quantity: int | None = Field(default=None, ge=1, le=10**7)
    save: bool = False
    project_id: int | None = None

    @field_validator("currency")
    @classmethod
    def _cur(cls, v: str) -> str:
        return _upper(v)


class ScenarioInput(ProfitabilityInput):
    name: str = Field(min_length=1, max_length=120)


class CompareRequest(BaseModel):
    scenarios: list[ScenarioInput] = Field(min_length=2, max_length=6)


class SaveScenarioRequest(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    product_id: int | None = None
    project_id: int | None = None
    inputs: ProfitabilityInput


# ---------------------------------------------------------------------------
# Marketing / assistant
# ---------------------------------------------------------------------------
class MarketingRequest(BaseModel):
    product_id: int
    market_country_code: str = Field(min_length=3, max_length=3)
    language: Language = "en"
    channel: Literal["marketplace", "social", "search", "email"] = "marketplace"
    tone: Literal["professional", "friendly", "premium"] = "professional"
    features: list[str] = Field(default_factory=list, max_length=8)
    use_llm: AuthMode = "auto"

    @field_validator("market_country_code")
    @classmethod
    def _mc(cls, v: str) -> str:
        return _upper(v)


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=4000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    project_id: int | None = None
    product_id: int | None = None
    market_code: str | None = Field(default=None, max_length=3)
    history: list[ChatTurn] = Field(default_factory=list, max_length=10)
    use_llm: AuthMode = "auto"

    @field_validator("market_code")
    @classmethod
    def _mc(cls, v: str | None) -> str | None:
        return _upper(v) if v else v


# ---------------------------------------------------------------------------
# Reports / agents / admin
# ---------------------------------------------------------------------------
class ReportPricing(BaseModel):
    unit_cost: float = Field(gt=0, le=1e9)
    selling_price: float = Field(gt=0, le=1e9)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    exchange_rate: float | None = Field(default=None, gt=0, le=1e6)
    freight_per_unit: float = Field(default=0, ge=0, le=1e9)
    duty_rate_pct: float = Field(default=0, ge=0, le=100)
    platform_fee_pct: float = Field(default=8, ge=0, le=100)
    payment_fee_pct: float = Field(default=2.5, ge=0, le=100)
    marketing_per_unit: float = Field(default=0, ge=0, le=1e9)
    other_per_unit: float = Field(default=0, ge=0, le=1e9)
    units_per_month: int = Field(default=100, ge=1, le=10**7)

    @field_validator("currency")
    @classmethod
    def _cur(cls, v: str) -> str:
        return _upper(v)


class ReportMarketingOptions(BaseModel):
    language: Language = "en"
    channel: Literal["marketplace", "social", "search", "email"] = "marketplace"
    tone: Literal["professional", "friendly", "premium"] = "professional"
    features: list[str] = Field(default_factory=list, max_length=8)


class ReportRequest(BaseModel):
    project_id: int | None = None
    product_id: int
    country_codes: list[str] | None = Field(default=None, max_length=40)
    target_market: str | None = Field(default=None, max_length=3)
    market_weights: dict[str, float] | None = None
    supplier_weights: dict[str, float] | None = None
    pricing: ReportPricing | None = None
    marketing: ReportMarketingOptions | None = None
    research_question: str | None = Field(default=None, max_length=1000)
    include_demo_data: bool = True
    use_llm: AuthMode = "auto"
    forecast_model: ModelName = "best"
    forecast_horizon: int = Field(default=3, ge=1, le=5)

    @field_validator("country_codes")
    @classmethod
    def _codes(cls, v: list[str] | None) -> list[str] | None:
        return [_upper(c) for c in v] if v else v

    @field_validator("target_market")
    @classmethod
    def _tm(cls, v: str | None) -> str | None:
        return _upper(v) if v else v


class AgentRunRequest(BaseModel):
    agent_key: str
    input: dict[str, Any] = Field(default_factory=dict)


class UserPatch(BaseModel):
    is_active: bool | None = None
    role: Literal["user", "admin"] | None = None


class SettingsPatch(BaseModel):
    llm_enabled: bool | None = None
    llm_temperature: float | None = Field(default=None, ge=0, le=1.5)
    llm_model: str | None = Field(default=None, max_length=80)


class MarketScoreWeights(BaseModel):
    market_size: float = 0.25
    growth: float = 0.25
    momentum: float = 0.15
    economic_strength: float = 0.15
    openness: float = 0.10
    stability: float = 0.10


class ProductOpportunityWeights(BaseModel):
    size: float = 0.30
    growth: float = 0.30
    momentum: float = 0.20
    market: float = 0.20


class SupplierWeights(BaseModel):
    price: float = 0.30
    delivery: float = 0.20
    reliability: float = 0.30
    quality: float = 0.20


def ensure_any(value: Any) -> Any:  # pragma: no cover - tiny helper
    return value
