from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.api.cards import CardOut, _card_out
from app.db import get_db
from app.models import Card
from app.scheduler import Grade, apply_grade

router = APIRouter(prefix="/v1/study", tags=["study"])


class GradeIn(BaseModel):
    grade: Grade
    annotation_text: Optional[str] = None


class AnnotationIn(BaseModel):
    annotation_text: Optional[str] = None


class GradeOut(BaseModel):
    card: CardOut
    grade: Grade
    due_at: Optional[str]
    preferred_mode: str
    successful_reviews: int
    reps: int
    interval_days: float


class DueOut(BaseModel):
    data: List[CardOut]
    count: int
    mode: str


@router.get("/due", response_model=DueOut)
def list_due(
    db: Annotated[Session, Depends(get_db)],
    mode: str = Query("review"),
    tag: Optional[str] = None,
    deck_id: Optional[str] = None,
    limit: int = Query(40, ge=1, le=200),
):
    if mode not in ("review", "improve", "all"):
        raise HTTPException(400, "mode must be review|improve|all")
    now = datetime.now(timezone.utc)
    q = db.query(Card).filter(or_(Card.due_at.is_(None), Card.due_at <= now))
    if mode != "all":
        q = q.filter(Card.preferred_mode == mode)
    if deck_id:
        q = q.filter(Card.deck_id == deck_id)
    rows = q.order_by(Card.due_at.asc(), Card.created_at.asc()).limit(limit).all()
    data = [_card_out(c) for c in rows]
    if tag:
        data = [c for c in data if tag in c.tags]
    return DueOut(data=data, count=len(data), mode=mode)


@router.post("/{card_id}/grade", response_model=GradeOut)
def grade_card(
    card_id: str,
    body: GradeIn,
    db: Annotated[Session, Depends(get_db)],
):
    c = db.get(Card, card_id)
    if not c:
        raise HTTPException(404, "Card not found")
    if body.annotation_text is not None:
        text = body.annotation_text.strip()
        c.annotation_text = text or None
    apply_grade(c, body.grade)
    db.add(c)
    db.commit()
    db.refresh(c)
    return GradeOut(
        card=_card_out(c),
        grade=body.grade,
        due_at=c.due_at.isoformat() if c.due_at else None,
        preferred_mode=c.preferred_mode,
        successful_reviews=c.successful_reviews,
        reps=c.reps,
        interval_days=c.interval_days,
    )


@router.patch("/{card_id}/annotation", response_model=CardOut)
def patch_annotation(
    card_id: str,
    body: AnnotationIn,
    db: Annotated[Session, Depends(get_db)],
):
    c = db.get(Card, card_id)
    if not c:
        raise HTTPException(404, "Card not found")
    text = (body.annotation_text or "").strip()
    c.annotation_text = text or None
    db.add(c)
    db.commit()
    db.refresh(c)
    return _card_out(c)
