from __future__ import annotations

from typing import Annotated, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.cards import CardOut, _card_out
from app.db import get_db
from app.models import Card
from app.pipeline.evaluate import Classification, classify_move
from app.scheduler import Grade, apply_grade

router = APIRouter(prefix="/v1", tags=["evaluate"])


class EvaluateIn(BaseModel):
    card_id: str
    uci: str = Field(..., min_length=4, max_length=5)
    annotation_text: Optional[str] = None
    apply_schedule: bool = True


class EvaluateOut(BaseModel):
    classification: Classification
    grade: Grade
    uci: str
    best_uci: Optional[str]
    played_uci: Optional[str]
    winpct_after_attempt: Optional[float]
    winpct_after_best: Optional[float]
    from_cache: bool
    engine: bool
    card: CardOut
    due_at: Optional[str]
    preferred_mode: str
    repeated_mistake_count: int


@router.post("/evaluate", response_model=EvaluateOut)
def evaluate_move(body: EvaluateIn, db: Annotated[Session, Depends(get_db)]):
    c = db.get(Card, body.card_id)
    if not c:
        raise HTTPException(404, "Card not found")
    try:
        result = classify_move(c, body.uci, db)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc

    if result.classification == Classification.REPEATED_MISTAKE:
        c.repeated_mistake_count = (c.repeated_mistake_count or 0) + 1

    if body.annotation_text is not None:
        text = body.annotation_text.strip()
        c.annotation_text = text or None

    if body.apply_schedule:
        apply_grade(c, result.grade)

    db.add(c)
    db.commit()
    db.refresh(c)

    return EvaluateOut(
        classification=result.classification,
        grade=result.grade,
        uci=result.uci,
        best_uci=result.best_uci,
        played_uci=result.played_uci,
        winpct_after_attempt=result.winpct_after_attempt,
        winpct_after_best=result.winpct_after_best,
        from_cache=result.from_cache,
        engine=result.engine,
        card=_card_out(c),
        due_at=c.due_at.isoformat() if c.due_at else None,
        preferred_mode=c.preferred_mode,
        repeated_mistake_count=c.repeated_mistake_count or 0,
    )
