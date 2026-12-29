"""Saved business-intelligence reports and PDF export (authenticated, owner or admin)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Response, status
from sqlalchemy import select

from app.core.deps import CurrentUser, DbSession
from app.models import AiReport
from app.services.pdf import build_report_pdf
from app.services.serializers import utc_iso

router = APIRouter(prefix="/reports", tags=["reports"])


def _get_report(db, report_id: int, user) -> AiReport:
    row = db.get(AiReport, report_id)
    if row is None or (row.user_id != user.id and user.role != "admin"):
        raise HTTPException(status_code=404, detail="Report not found.")
    return row


@router.get("")
def list_reports(db: DbSession, user: CurrentUser):
    stmt = select(AiReport).order_by(AiReport.created_at.desc(), AiReport.id.desc())
    if user.role != "admin":
        stmt = stmt.where(AiReport.user_id == user.id)
    rows = db.scalars(stmt).all()
    out = []
    for r in rows:
        data = r.report_json or {}
        product = data.get("product") or {}
        target = data.get("target_market") or {}
        out.append(
            {
                "id": r.id, "title": r.title, "product_id": r.product_id,
                "product_name": product.get("name_en") or "",
                "market_code": r.country_code, "market_name": target.get("name_en") or "",
                "status": r.status, "created_at": utc_iso(r.created_at),
            }
        )
    return out


@router.get("/{report_id}")
def get_report(report_id: int, db: DbSession, user: CurrentUser):
    row = _get_report(db, report_id, user)
    data = dict(row.report_json or {})
    data["id"] = row.id
    return data


@router.get("/{report_id}/pdf")
def get_report_pdf(report_id: int, db: DbSession, user: CurrentUser):
    row = _get_report(db, report_id, user)
    data = dict(row.report_json or {})
    data["id"] = row.id
    try:
        pdf_bytes = build_report_pdf(data)
    except Exception as exc:  # pragma: no cover - defensive
        raise HTTPException(status_code=500, detail="PDF generation failed for this report.") from exc
    filename = f"GlobalPilot_Report_{row.id}.pdf"
    return Response(
        content=pdf_bytes, media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"', "Content-Length": str(len(pdf_bytes))},
    )


@router.delete("/{report_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_report(report_id: int, db: DbSession, user: CurrentUser):
    row = _get_report(db, report_id, user)
    if row.user_id != user.id and user.role != "admin":
        raise HTTPException(status_code=403, detail="Only the owner or an administrator can delete this report.")
    db.delete(row)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
