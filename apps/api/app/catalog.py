"""Shared demo deck plus per-browser personal cards.

Demo cards load from seed JSON and are the same for every visitor.
Personal cards (imports, creates, edits) are keyed by the session cookie and
persisted in the database under user_id = s:{session_id}.
"""

from __future__ import annotations

import json
import re
import threading
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional
from uuid import uuid4

from fastapi import Request
from sqlalchemy import DateTime

from app import store
from app.models import Card, Deck

COOKIE = "grc_session"
DEMO_DECK_ID = "deck_demo"
_SID_RE = re.compile(r"^[a-f0-9]{32}$")
_SEED = Path(__file__).resolve().parent / "seed" / "demo_cards.json"
_EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)

_lock = threading.RLock()
_demos: List[Card] = []
_demo_ids: set[str] = set()
_demo_deck: Optional[Deck] = None
_loaded = False


@dataclass
class _Bucket:
    cards: Dict[str, Card] = field(default_factory=dict)
    hidden: set[str] = field(default_factory=set)
    decks: Dict[str, Deck] = field(default_factory=dict)
    hydrated: bool = False


_sessions: Dict[str, _Bucket] = {}


def _load() -> None:
    global _loaded, _demo_deck
    with _lock:
        if _loaded:
            return
        with _SEED.open(encoding="utf-8") as handle:
            payload = json.load(handle)
        deck = payload["deck"]
        created = datetime.fromisoformat(deck["created_at"])
        _demo_deck = Deck(
            id=deck["id"],
            user_id="local",
            name=deck["name"],
            created_at=created,
        )
        for raw in payload["cards"]:
            card = _card_from_payload(raw)
            _demos.append(card)
            _demo_ids.add(card.id)
        _loaded = True


def _when(value: Optional[datetime]) -> datetime:
    if value is None:
        return _EPOCH
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _card_from_payload(data: dict) -> Card:
    kwargs = {}
    for col in Card.__table__.columns:
        if col.name not in data:
            continue
        val = data[col.name]
        if val is not None and isinstance(col.type, DateTime):
            val = datetime.fromisoformat(val)
        kwargs[col.name] = val
    return Card(**kwargs)


def clone_card(card: Card) -> Card:
    data = {col.name: getattr(card, col.name) for col in Card.__table__.columns}
    return Card(**data)


def session_id_from(request: Request) -> str:
    sid = getattr(request.state, "session_id", None)
    if isinstance(sid, str) and _SID_RE.fullmatch(sid):
        return sid
    sid = uuid4().hex
    request.state.session_id = sid
    return sid


def resolve_cookie(raw: Optional[str]) -> tuple[str, bool]:
    """Return (session id, should set cookie)."""
    if isinstance(raw, str) and _SID_RE.fullmatch(raw):
        return raw, False
    return uuid4().hex, True


def clear_sessions() -> None:
    with _lock:
        _sessions.clear()


def _hydrate(bucket: _Bucket, session_id: str) -> None:
    if bucket.hydrated:
        return
    for deck in store.load_decks(session_id):
        bucket.decks[deck.id] = deck
    for card in store.load_cards(session_id):
        bucket.cards[card.id] = card
    bucket.hydrated = True


def _bucket(session_id: str) -> _Bucket:
    _load()
    bucket = _sessions.get(session_id)
    if bucket is None:
        bucket = _Bucket()
        _sessions[session_id] = bucket
    _hydrate(bucket, session_id)
    return bucket


def demo_count() -> int:
    _load()
    return len(_demos)


def personal_count(session_id: str) -> int:
    with _lock:
        bucket = _bucket(session_id)
        return sum(1 for card_id in bucket.cards if card_id not in _demo_ids)


def visible_cards(session_id: str) -> List[Card]:
    with _lock:
        bucket = _bucket(session_id)
        out: List[Card] = []
        for demo in _demos:
            if demo.id in bucket.hidden:
                continue
            out.append(bucket.cards.get(demo.id, demo))
        extras = [card for card in bucket.cards.values() if card.id not in _demo_ids]
        extras.sort(key=lambda card: _when(card.created_at), reverse=True)
        return extras + out


def get_card(session_id: str, card_id: str) -> Optional[Card]:
    with _lock:
        bucket = _bucket(session_id)
        if card_id in bucket.hidden:
            return None
        if card_id in bucket.cards:
            return bucket.cards[card_id]
        for demo in _demos:
            if demo.id == card_id:
                return demo
        return None


def mutable_card(session_id: str, card_id: str) -> Optional[Card]:
    """Return a card this session may change. Demo cards are copied first."""
    with _lock:
        bucket = _bucket(session_id)
        if card_id in bucket.hidden:
            return None
        found = bucket.cards.get(card_id)
        if found is not None:
            return found
        for demo in _demos:
            if demo.id == card_id:
                clone = clone_card(demo)
                bucket.cards[card_id] = clone
                return clone
        return None


def remember(session_id: str, card: Card) -> Card:
    with _lock:
        bucket = _bucket(session_id)
        bucket.cards[card.id] = card
        bucket.hidden.discard(card.id)
    if card.id not in _demo_ids:
        store.upsert_card(session_id, card)
    return card


def persist(session_id: str, card: Card) -> Card:
    """Write a personal card to durable storage. Demo clones stay memory-only."""
    with _lock:
        bucket = _bucket(session_id)
        bucket.cards[card.id] = card
    if card.id not in _demo_ids:
        store.upsert_card(session_id, card)
    return card


def delete_card(session_id: str, card_id: str) -> bool:
    """Hide a demo card for this session, or drop a session card."""
    with _lock:
        bucket = _bucket(session_id)
        if card_id in _demo_ids:
            if card_id in bucket.hidden:
                return False
            bucket.hidden.add(card_id)
            bucket.cards.pop(card_id, None)
            return True
        removed = bucket.cards.pop(card_id, None) is not None
    if removed:
        store.delete_personal_card(session_id, card_id)
    return removed


def inbox_deck(session_id: str) -> Deck:
    with _lock:
        bucket = _bucket(session_id)
        for deck in bucket.decks.values():
            if deck.name == "Inbox":
                return deck
        deck = Deck(
            id=f"deck_{uuid4().hex[:12]}",
            user_id=store.user_key(session_id),
            name="Inbox",
            created_at=datetime.now(timezone.utc),
        )
        bucket.decks[deck.id] = deck
    store.upsert_deck(session_id, deck)
    return deck


def deck_named(session_id: str, name: str) -> Deck:
    cleaned = name.strip() or "Inbox"
    with _lock:
        bucket = _bucket(session_id)
        for deck in bucket.decks.values():
            if deck.name == cleaned:
                return deck
        deck = Deck(
            id=f"deck_{uuid4().hex[:12]}",
            user_id=store.user_key(session_id),
            name=cleaned,
            created_at=datetime.now(timezone.utc),
        )
        bucket.decks[deck.id] = deck
    store.upsert_deck(session_id, deck)
    return deck


def list_decks(session_id: str) -> List[Deck]:
    with _lock:
        _load()
        bucket = _bucket(session_id)
        decks = [_demo_deck] if _demo_deck is not None else []
        decks.extend(bucket.decks.values())
        return decks


def deck_card_count(session_id: str, deck_id: str) -> int:
    return sum(1 for card in visible_cards(session_id) if card.deck_id == deck_id)


def get_deck(session_id: str, deck_id: str) -> Optional[Deck]:
    with _lock:
        _load()
        if _demo_deck is not None and deck_id == _demo_deck.id:
            return _demo_deck
        return _bucket(session_id).decks.get(deck_id)
