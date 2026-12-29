"""API v1 router aggregation."""

from fastapi import APIRouter

from app.api.v1 import (
    admin,
    agents,
    assistant,
    auth,
    competitors,
    countries,
    dashboard,
    forecast,
    fx,
    marketing,
    markets,
    products,
    profitability,
    projects,
    reports,
    suppliers,
    trade,
)

api_router = APIRouter()
for _router in (
    auth.router,
    projects.router,
    products.router,
    countries.router,
    fx.router,
    dashboard.router,
    markets.router,
    trade.router,
    forecast.router,
    competitors.router,
    suppliers.router,
    profitability.router,
    marketing.router,
    assistant.router,
    agents.router,
    reports.router,
    admin.router,
):
    api_router.include_router(_router)

__all__ = ["api_router"]
