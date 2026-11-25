"""Durable storage for per-browser session cards and decks.

Guest rows use user_id = s:{session_id}. Linked accounts use u:{account_id}.
Demo cards stay in catalog seed JSON.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import List, Optional

from sqlalchemy import delete, func, select

from app.auth_store import account_key, guest_key, linked_account_id
from app.db import SessionLocal
from app.models import Card, Deck, Job, PackPref

PACK_MORPHY = "morphy"
PACK_WC1921 = "wc1921"


def user_key(session_id: str) -> str:
    account_id = linked_account_id(session_id)
    if account_id:
        return account_key(account_id)
    return guest_key(session_id)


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


def known_game_ids(session_id: str) -> set[str]:
    """Game ids already represented by personal cards (for import dedup).

    Ignores non-unique legacy values like bare \"Chess.com\" Site tags.
    """
    from app.game_identity import is_usable_game_id

    return {
        c.game_id
        for c in load_cards(session_id)
        if c.game_id and is_usable_game_id(c.game_id)
    }


def known_card_keys(session_id: str) -> set[tuple[str, str, int]]:
    """(game_id, fen, ply) for personal cards — skip duplicate moments on re-import."""
    out: set[tuple[str, str, int]] = set()
    for c in load_cards(session_id):
        if not c.game_id:
            continue
        out.add((c.game_id, c.fen, int(c.ply or 0)))
    return out


def known_moment_positions(session_id: str) -> set[tuple[str, int]]:
    """Legacy (fen, ply) pairs — prefer known_board_keys for dedupe."""
    out: set[tuple[str, int]] = set()
    for c in load_cards(session_id):
        if not c.fen:
            continue
        out.add((c.fen, int(c.ply or 0)))
    return out


def known_board_keys(session_id: str) -> set[str]:
    """Placement+STM keys for personal cards — one tactic card per board."""
    from app.pipeline.tactics_gen import board_key

    return {board_key(c.fen) for c in load_cards(session_id) if c.fen}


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


def clear_personal_cards(session_id: str) -> int:
    """Delete all personal cards for this session. Returns how many were removed."""
    uid = user_key(session_id)
    with SessionLocal() as db:
        result = db.execute(delete(Card).where(Card.user_id == uid))
        db.commit()
        return int(result.rowcount or 0)


def pack_pref_exists(session_id: str, pack_id: str) -> bool:
    uid = user_key(session_id)
    with SessionLocal() as db:
        return db.get(PackPref, (uid, pack_id)) is not None


def pack_enabled(session_id: str, pack_id: str = PACK_MORPHY) -> bool:
    """Raw DB preference. Missing row → True (callers may override with registry default)."""
    uid = user_key(session_id)
    with SessionLocal() as db:
        row = db.get(PackPref, (uid, pack_id))
        if row is None:
            return True
        return bool(row.enabled)


def set_pack_enabled(session_id: str, pack_id: str, enabled: bool) -> bool:
    uid = user_key(session_id)
    with SessionLocal() as db:
        row = db.get(PackPref, (uid, pack_id))
        if row is None:
            row = PackPref(
                user_id=uid,
                pack_id=pack_id,
                enabled=1 if enabled else 0,
                updated_at=datetime.now(timezone.utc),
            )
            db.add(row)
        else:
            row.enabled = 1 if enabled else 0
            row.updated_at = datetime.now(timezone.utc)
        db.commit()
        return bool(enabled)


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
    """Test helper: wipe durable rows for one session (guest + linked account keys)."""
    from app.auth_store import unlink_session

    uids = {guest_key(session_id), user_key(session_id)}
    with SessionLocal() as db:
        for uid in uids:
            db.execute(delete(Card).where(Card.user_id == uid))
            db.execute(delete(Deck).where(Deck.user_id == uid))
            db.execute(delete(Job).where(Job.user_id == uid))
            db.execute(delete(PackPref).where(PackPref.user_id == uid))
        db.commit()
    unlink_session(session_id)


def _detach_deck(row: Deck) -> Deck:
    return Deck(
        id=row.id,
        user_id=row.user_id,
        name=row.name,
        created_at=row.created_at,
    )


_NONNULL_INT_DEFAULTS = {
    "successful_reviews": 0,
    "repeated_mistake_count": 0,
    "reps": 0,
    "lapses": 0,
    "fsrs_state": 0,
}

_NONNULL_FLOAT_DEFAULTS = {
    "interval_days": 0.0,
}


def _coerce_card_defaults(data: dict) -> dict:
    for key, default in _NONNULL_INT_DEFAULTS.items():
        if data.get(key) is None:
            data[key] = default
    for key, default in _NONNULL_FLOAT_DEFAULTS.items():
        if data.get(key) is None:
            data[key] = default
    return data


def _detach_card(row: Card) -> Card:
    data = {col.name: getattr(row, col.name) for col in Card.__table__.columns}
    return Card(**_coerce_card_defaults(data))


def _copy_card(card: Card, uid: str) -> Card:
    data = {col.name: getattr(card, col.name) for col in Card.__table__.columns}
    data["user_id"] = uid
    return Card(**_coerce_card_defaults(data))


def _copy_into(dest: Card, src: Card, uid: str) -> None:
    for col in Card.__table__.columns:
        if col.name == "id":
            continue
        val = getattr(src, col.name)
        if val is None and col.name in _NONNULL_INT_DEFAULTS:
            existing = getattr(dest, col.name, None)
            val = existing if existing is not None else _NONNULL_INT_DEFAULTS[col.name]
        if val is None and col.name in _NONNULL_FLOAT_DEFAULTS:
            existing = getattr(dest, col.name, None)
            val = existing if existing is not None else _NONNULL_FLOAT_DEFAULTS[col.name]
        setattr(dest, col.name, val)
    dest.user_id = uid
