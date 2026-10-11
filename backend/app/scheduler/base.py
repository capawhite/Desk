"""Scheduler interface — FSRS backend (fsrs package)."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from enum import Enum
from typing import Optional, Protocol

from fsrs import Card as FSRSCard
from fsrs import FSRS, Rating

from app.config import GRADUATE_AFTER_REVIEWS
from app.models import Card


class Grade(str, Enum):
    missed = "missed"  # Again
    partly = "partly"  # Hard
    got_it = "got_it"  # Good


_GRADE_TO_RATING = {
    Grade.missed: Rating.Again,
    Grade.partly: Rating.Hard,
    Grade.got_it: Rating.Good,
}


class Scheduler(Protocol):
    def grade(self, card: Card, grade: Grade, now: Optional[datetime] = None) -> Card:
        ...


class FSRSScheduler:
    def __init__(self) -> None:
        self._fsrs = FSRS()

    def grade(self, card: Card, grade: Grade, now: Optional[datetime] = None) -> Card:
        now = now or datetime.now(timezone.utc)
        fc = _to_fsrs(card)
        rating = _GRADE_TO_RATING[grade]
        scheduling = self._fsrs.repeat(fc, now)
        updated = scheduling[rating].card
        _from_fsrs(card, updated)

        if grade == Grade.got_it:
            card.successful_reviews = (card.successful_reviews or 0) + 1
            if (
                card.preferred_mode == "review"
                and card.successful_reviews >= GRADUATE_AFTER_REVIEWS
            ):
                card.preferred_mode = "improve"
        return card


def _to_fsrs(card: Card) -> FSRSCard:
    if card.fsrs_card_json:
        try:
            return FSRSCard.from_dict(json.loads(card.fsrs_card_json))
        except Exception:
            pass
    fc = FSRSCard()
    if card.due_at is not None:
        fc.due = card.due_at
    if card.stability is not None:
        fc.stability = float(card.stability)
    if card.difficulty is not None:
        fc.difficulty = float(card.difficulty)
    fc.reps = int(card.reps or 0)
    fc.lapses = int(card.lapses or 0)
    fc.scheduled_days = int(card.interval_days or 0)
    return fc


def _from_fsrs(card: Card, fc: FSRSCard) -> None:
    data = fc.to_dict()
    card.fsrs_card_json = json.dumps(data)
    card.due_at = fc.due
    card.stability = fc.stability
    card.difficulty = fc.difficulty
    card.reps = fc.reps
    card.lapses = fc.lapses
    card.interval_days = float(fc.scheduled_days or 0)
    card.fsrs_state = int(data.get("state", 0))
    last = data.get("last_review")
    if last:
        try:
            card.last_review_at = datetime.fromisoformat(last.replace("Z", "+00:00"))
        except ValueError:
            card.last_review_at = datetime.now(timezone.utc)
    else:
        card.last_review_at = datetime.now(timezone.utc)


_scheduler: Optional[FSRSScheduler] = None


def get_scheduler() -> FSRSScheduler:
    global _scheduler
    if _scheduler is None:
        _scheduler = FSRSScheduler()
    return _scheduler


def apply_grade(card: Card, grade: Grade, now: Optional[datetime] = None) -> Card:
    return get_scheduler().grade(card, grade, now)
