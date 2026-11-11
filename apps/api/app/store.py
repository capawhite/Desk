"""Durable storage for per-browser session cards and decks.

Session-owned rows use user_id = s:{session_id}. Demo cards stay in catalog seed JSON.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import List, Optional

from sqlalchemy import delete, func, select

from app.db import SessionLocal
from app.models import Card, Deck, Job


def user_key(session_id: str) -> str:
    return f"s:{session_id}"


def load_decks(session_id: str) -> List[Deck]:
    uid = user_key(session_id)
    with SessionLocal() as db:
        rows = db.scalars(select(Deck).where(Deck.user_id == uid)).all()
        return [_detach_deck(row) for row in rows]


def load_cards(session_id: str) -> List[Card]:
    uid = user_key(session_id)
    with SessionLocal() as db:
        rows = db.scalars(select(Card).where(Card.user_id == uid)).all()
        return [_detach_card(row) for row in rows]


def personal_card_count(session_id: str) -> int:
    uid = user_key(session_id)
    with SessionLocal() as db:
        return int(db.scalar(select(func.count()).select_from(Card).where(Card.user_id == uid)) or 0)


def upsert_deck(session_id: str, deck: Deck) -> Deck:
    uid = user_key(session_id)
    with SessionLocal() as db:
        existing = db.get(Deck, deck.id)
        if existing is None:
            row = Deck(
                id=deck.id,
                user_id=uid,
                name=deck.name,
                created_at=deck.created_at or datetime.now(timezone.utc),
            )
            db.add(row)
        else:
            existing.user_id = uid
            existing.name = deck.name
            row = existing
        db.commit()
        db.refresh(row)
        return _detach_deck(row)


def upsert_card(session_id: str, card: Card) -> Card:
    uid = user_key(session_id)
    card.user_id = uid
    with SessionLocal() as db:
        existing = db.get(Card, card.id)
        if existing is None:
            db.add(_copy_card(card, uid))
        else:
            _copy_into(existing, card, uid)
        db.commit()
    return card


def delete_personal_card(session_id: str, card_id: str) -> bool:
    uid = user_key(session_id)
    with SessionLocal() as db:
        row = db.get(Card, card_id)
        if row is None or row.user_id != uid:
            return False
        db.delete(row)
        db.commit()
        return True


def imports_today(session_id: str) -> int:
    """Count analyze jobs started today for this session (UTC day)."""
    uid = user_key(session_id)
    start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    with SessionLocal() as db:
        return int(
            db.scalar(
                select(func.count())
                .select_from(Job)
                .where(Job.user_id == uid, Job.created_at >= start)
            )
            or 0
        )


def delete_session_data(session_id: str) -> None:
    """Test helper: wipe durable rows for one session."""
    uid = user_key(session_id)
    with SessionLocal() as db:
        db.execute(delete(Card).where(Card.user_id == uid))
        db.execute(delete(Deck).where(Deck.user_id == uid))
        db.execute(delete(Job).where(Job.user_id == uid))
        db.commit()


def _detach_deck(row: Deck) -> Deck:
    return Deck(
        id=row.id,
        user_id=row.user_id,
        name=row.name,
        created_at=row.created_at,
    )


def _detach_card(row: Card) -> Card:
    data = {col.name: getattr(row, col.name) for col in Card.__table__.columns}
    return Card(**data)


def _copy_card(card: Card, uid: str) -> Card:
    data = {col.name: getattr(card, col.name) for col in Card.__table__.columns}
    data["user_id"] = uid
    return Card(**data)


_NONNULL_INT_DEFAULTS = {
    "successful_reviews": 0,
    "repeated_mistake_count": 0,
    "reps": 0,
    "lapses": 0,
    "fsrs_state": 0,
}


def _copy_into(dest: Card, src: Card, uid: str) -> None:
    for col in Card.__table__.columns:
        if col.name == "id":
            continue
        val = getattr(src, col.name)
        if val is None and col.name in _NONNULL_INT_DEFAULTS:
            existing = getattr(dest, col.name, None)
            val = existing if existing is not None else _NONNULL_INT_DEFAULTS[col.name]
        setattr(dest, col.name, val)
    dest.user_id = uid
