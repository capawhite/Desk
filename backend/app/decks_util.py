"""Shared deck helpers."""

from __future__ import annotations

from uuid import uuid4

from sqlalchemy.orm import Session

from app.models import Deck


def ensure_inbox(db: Session, user_id: str = "local") -> Deck:
    deck = db.query(Deck).filter_by(user_id=user_id, name="Inbox").first()
    if deck:
        return deck
    deck = Deck(id=f"deck_{uuid4().hex[:12]}", user_id=user_id, name="Inbox")
    db.add(deck)
    db.commit()
    db.refresh(deck)
    return deck


def get_or_create_deck(db: Session, name: str, user_id: str = "local") -> Deck:
    name = (name or "Inbox").strip() or "Inbox"
    deck = db.query(Deck).filter_by(user_id=user_id, name=name).first()
    if deck:
        return deck
    deck = Deck(id=f"deck_{uuid4().hex[:12]}", user_id=user_id, name=name)
    db.add(deck)
    db.commit()
    db.refresh(deck)
    return deck
