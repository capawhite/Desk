from __future__ import annotations

from datetime import datetime, timezone
import json
from typing import Annotated, List, Optional

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel

from app import catalog
from app.api.cards import CardOut, _card_out
from app.scheduler import Grade, apply_grade

router = APIRouter(prefix="/v1/study", tags=["study"])

# Consecutive Got it grades in Review before the card prefers Improve (PLAN default).
REVIEW_GRADUATE_AFTER = 2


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


def _due_at(card) -> datetime:
    due = card.due_at
    if due is None:
        return datetime.min.replace(tzinfo=timezone.utc)
    if due.tzinfo is None:
        return due.replace(tzinfo=timezone.utc)
    return due


@router.get("/due", response_model=DueOut)
def list_due(
    request: Request,
    mode: Annotated[str, Query()] = "review",
    tag: Optional[str] = None,
    deck_id: Optional[str] = None,
    limit: Annotated[int, Query(ge=1, le=2000)] = 40,
    include_not_due: Annotated[bool, Query()] = False,
):
    if mode not in ("review", "improve", "all"):
        raise HTTPException(400, "mode must be review|improve|all")
    now = datetime.now(timezone.utc)
    rows = []
    for card in catalog.visible_cards(catalog.session_id_from(request)):
        if not include_not_due:
            due = card.due_at
            if due is not None:
                if due.tzinfo is None:
                    due = due.replace(tzinfo=timezone.utc)
                if due > now:
                    continue
        if deck_id and card.deck_id != deck_id:
            continue
        if tag and tag not in json.loads(card.tags_json or "[]"):
            continue
        preferred = card.preferred_mode or "review"
        if mode == "review" and preferred != "review":
            continue
        if mode == "improve" and preferred != "improve":
            continue
        rows.append(card)
    rows.sort(key=lambda card: (_due_at(card), card.created_at or _due_at(card)))
    data = [_card_out(c) for c in rows[:limit]]
    return DueOut(data=data, count=len(data), mode=mode)


@router.post("/{card_id}/grade", response_model=GradeOut)
def grade_card(card_id: str, body: GradeIn, request: Request):
    sid = catalog.session_id_from(request)
    c = catalog.mutable_card(sid, card_id)
    if not c:
        raise HTTPException(404, "Card not found")
    if body.annotation_text is not None:
        text = body.annotation_text.strip()
        c.annotation_text = text or None
    apply_grade(c, body.grade)
    preferred = c.preferred_mode or "review"
    if body.grade == Grade.got_it:
        c.successful_reviews = int(c.successful_reviews or 0) + 1
        if preferred == "review" and c.successful_reviews >= REVIEW_GRADUATE_AFTER:
            c.preferred_mode = "improve"
    else:
        c.successful_reviews = 0
    # Older in-memory cards may lack NOT NULL int defaults; coerce before upsert.
    c.successful_reviews = int(c.successful_reviews or 0)
    c.repeated_mistake_count = int(c.repeated_mistake_count or 0)
    c.reps = int(c.reps or 0)
    c.lapses = int(c.lapses or 0)
    catalog.persist(sid, c)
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
def patch_annotation(card_id: str, body: AnnotationIn, request: Request):
    sid = catalog.session_id_from(request)
    c = catalog.mutable_card(sid, card_id)
    if not c:
        raise HTTPException(404, "Card not found")
    text = (body.annotation_text or "").strip()
    c.annotation_text = text or None
    catalog.persist(sid, c)
    return _card_out(c)
