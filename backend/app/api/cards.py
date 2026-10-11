from __future__ import annotations

import json
from typing import Annotated, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Card

router = APIRouter(prefix="/v1/cards", tags=["cards"])


class CardOut(BaseModel):
    id: str
    source: str
    deck_id: str
    job_id: Optional[str]
    white: Optional[str]
    black: Optional[str]
    result: Optional[str]
    event: Optional[str]
    date: Optional[str]
    move_number: int
    ply: int
    fen: str
    side_to_move: str
    played_line: List[str]
    best_line: List[str]
    severity: Optional[str]
    tags: List[str]
    winpct_before: Optional[float]
    winpct_after_played: Optional[float]
    winpct_after_best: Optional[float]
    winpct_loss: Optional[float]
    findability_score: Optional[float]
    annotation_text: Optional[str]
    preferred_mode: str
    due_at: Optional[str]
    successful_reviews: int
    reps: int
    lapses: int
    interval_days: float
    repeated_mistake_count: int
    created_at: Optional[str]


def _card_out(c: Card) -> CardOut:
    return CardOut(
        id=c.id,
        source=c.source,
        deck_id=c.deck_id,
        job_id=c.job_id,
        white=c.white,
        black=c.black,
        result=c.result,
        event=c.event,
        date=c.date,
        move_number=c.move_number,
        ply=c.ply,
        fen=c.fen,
        side_to_move=c.side_to_move,
        played_line=json.loads(c.played_line_json or "[]"),
        best_line=json.loads(c.best_line_json or "[]"),
        severity=c.severity,
        tags=json.loads(c.tags_json or "[]"),
        winpct_before=c.winpct_before,
        winpct_after_played=c.winpct_after_played,
        winpct_after_best=c.winpct_after_best,
        winpct_loss=c.winpct_loss,
        findability_score=c.findability_score,
        annotation_text=c.annotation_text,
        preferred_mode=c.preferred_mode,
        due_at=c.due_at.isoformat() if c.due_at else None,
        successful_reviews=c.successful_reviews or 0,
        reps=c.reps or 0,
        lapses=c.lapses or 0,
        interval_days=float(c.interval_days or 0),
        repeated_mistake_count=c.repeated_mistake_count or 0,
        created_at=c.created_at.isoformat() if c.created_at else None,
    )


@router.get("")
def list_cards(
    db: Annotated[Session, Depends(get_db)],
    severity: Optional[str] = None,
    tag: Optional[str] = None,
    job_id: Optional[str] = None,
    limit: int = Query(100, ge=1, le=500),
):
    q = db.query(Card).order_by(Card.created_at.desc())
    if severity:
        q = q.filter(Card.severity == severity)
    if job_id:
        q = q.filter(Card.job_id == job_id)
    rows = q.limit(limit).all()
    data = [_card_out(c) for c in rows]
    if tag:
        data = [c for c in data if tag in c.tags]
    return {"data": data, "count": len(data)}


@router.get("/{card_id}", response_model=CardOut)
def get_card(card_id: str, db: Annotated[Session, Depends(get_db)]):
    c = db.get(Card, card_id)
    if not c:
        raise HTTPException(404, "Card not found")
    return _card_out(c)


@router.delete("/{card_id}")
def delete_card(card_id: str, db: Annotated[Session, Depends(get_db)]):
    c = db.get(Card, card_id)
    if not c:
        raise HTTPException(404, "Card not found")
    db.delete(c)
    db.commit()
    return {"deleted": card_id}
