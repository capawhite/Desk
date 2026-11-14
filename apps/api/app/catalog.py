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
from app.config import MAX_PERSONAL_CARDS
from app.models import Card, Deck


class CatalogFullError(RuntimeError):
    """Raised when a session would exceed the personal card cap."""

COOKIE = "grc_session"
DEMO_DECK_ID = "deck_demo"
PACK_MORPHY = store.PACK_MORPHY
_SID_RE = re.compile(r"^[a-f0-9]{32}$")
_SEED = Path(__file__).resolve().parent / "seed" / "demo_cards.json"
_EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)

# Curated pack registry. Add entries here as new system packs ship.
# `uses_demo_seed`: current Morphy cards from demo_cards.json (all `_demo_ids`).
_PACK_REGISTRY: Dict[str, dict] = {
    PACK_MORPHY: {
        "name": "Morphy tactics",
        "description": (
            "Curated system pack from Morphy games — not part of your personal collection. "
            "Enable to review; disable to hide from Cards and Review."
        ),
        "default_enabled": True,
        "uses_demo_seed": True,
    },
}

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


def is_demo_id(card_id: str) -> bool:
    _load()
    return card_id in _demo_ids


def personal_count(session_id: str) -> int:
    with _lock:
        bucket = _bucket(session_id)
        return sum(1 for card_id in bucket.cards if card_id not in _demo_ids)


def known_pack_ids() -> List[str]:
    return list(_PACK_REGISTRY.keys())


def get_pack_def(pack_id: str) -> Optional[dict]:
    return _PACK_REGISTRY.get(pack_id)


def pack_enabled(session_id: str, pack_id: str) -> bool:
    meta = _PACK_REGISTRY.get(pack_id)
    if meta is None:
        return False
    # Missing pref row → default_enabled from registry
    uid_has = store.pack_pref_exists(session_id, pack_id)
    if not uid_has:
        return bool(meta.get("default_enabled", True))
    return store.pack_enabled(session_id, pack_id)


def set_pack(session_id: str, pack_id: str, enabled: bool) -> bool:
    if pack_id not in _PACK_REGISTRY:
        raise KeyError(pack_id)
    return store.set_pack_enabled(session_id, pack_id, enabled)


def morph_pack_enabled(session_id: str) -> bool:
    """Backward-compatible alias."""
    return pack_enabled(session_id, PACK_MORPHY)


def set_morphy_pack(session_id: str, enabled: bool) -> bool:
    """Backward-compatible alias."""
    return set_pack(session_id, PACK_MORPHY, enabled)


def _demo_seed_visible(session_id: str) -> bool:
    """True if any enabled pack uses the shared demo seed."""
    for pack_id, meta in _PACK_REGISTRY.items():
        if meta.get("uses_demo_seed") and pack_enabled(session_id, pack_id):
            return True
    return False


def pack_card_count(pack_id: str) -> int:
    meta = _PACK_REGISTRY.get(pack_id)
    if not meta:
        return 0
    if meta.get("uses_demo_seed"):
        return demo_count()
    return int(meta.get("card_count") or 0)


def list_packs_for_session(session_id: str) -> List[dict]:
    _load()
    out: List[dict] = []
    for pack_id, meta in _PACK_REGISTRY.items():
        out.append(
            {
                "id": pack_id,
                "name": meta["name"],
                "description": meta["description"],
                "enabled": pack_enabled(session_id, pack_id),
                "card_count": pack_card_count(pack_id),
            }
        )
    out.sort(key=lambda row: row["name"].lower())
    return out


def visible_cards(session_id: str) -> List[Card]:
    show_demos = _demo_seed_visible(session_id)
    with _lock:
        bucket = _bucket(session_id)
        out: List[Card] = []
        if show_demos:
            for demo in _demos:
                if demo.id in bucket.hidden:
                    continue
                out.append(bucket.cards.get(demo.id, demo))
        extras = [card for card in bucket.cards.values() if card.id not in _demo_ids]
        extras.sort(key=lambda card: _when(card.created_at), reverse=True)
        return extras + out


def get_card(session_id: str, card_id: str) -> Optional[Card]:
    if card_id in _demo_ids and not _demo_seed_visible(session_id):
        return None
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
    if card_id in _demo_ids and not _demo_seed_visible(session_id):
        return None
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
        is_new = card.id not in bucket.cards and card.id not in _demo_ids
        if is_new and store.personal_card_count(session_id) >= MAX_PERSONAL_CARDS:
            raise CatalogFullError(
                f"Card library is full ({MAX_PERSONAL_CARDS} personal cards). Delete some first."
            )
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
    """Drop a personal card. Curated demo cards are pack-gated — use set_morphy_pack."""
    if card_id in _demo_ids:
        return False
    with _lock:
        bucket = _bucket(session_id)
        removed = bucket.cards.pop(card_id, None) is not None
    if removed:
        store.delete_personal_card(session_id, card_id)
    return removed


def clear_personal_cards(session_id: str) -> int:
    """Remove all personal cards for this session (curated pack unchanged)."""
    with _lock:
        bucket = _bucket(session_id)
        personal_ids = [cid for cid in list(bucket.cards) if cid not in _demo_ids]
        for cid in personal_ids:
            bucket.cards.pop(cid, None)
    return store.clear_personal_cards(session_id)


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
    show_demos = _demo_seed_visible(session_id)
    with _lock:
        _load()
        bucket = _bucket(session_id)
        decks: List[Deck] = []
        if show_demos and _demo_deck is not None:
            decks.append(_demo_deck)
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
