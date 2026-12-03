"""Shared curated packs plus per-browser personal cards.

Curated cards load from seed JSON (one file per pack) and are the same for every
visitor. Personal cards (imports, creates, edits) are keyed by the session cookie
and persisted in the database under user_id = s:{session_id}.
"""

from __future__ import annotations

import json
import re
import threading
import time
from collections import OrderedDict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional
from uuid import uuid4

from fastapi import Request
from sqlalchemy import DateTime

from app import store
from app.config import SESSION_CACHE_MAX, SESSION_CACHE_TTL_S
from app.entitlements import limits_for_session
from app.limits import card_library_full_message
from app.models import Card, Deck


class CatalogFullError(RuntimeError):
    """Raised when a session would exceed the personal card cap."""


COOKIE = "grc_session"
DEMO_DECK_ID = "deck_demo"
PACK_MORPHY = store.PACK_MORPHY
PACK_WC1921 = store.PACK_WC1921
_SID_RE = re.compile(r"^[a-f0-9]{32}$")
_SEED_DIR = Path(__file__).resolve().parent / "seed"
_EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)

# Curated pack registry. Add entries here as new system packs ship.
# `seed`: JSON under app/seed/ with { deck, cards } (optional until baked).
_PACK_REGISTRY: Dict[str, dict] = {
    PACK_MORPHY: {
        "name": "Morphy tactics",
        "description": (
            "Vitogit-style tactics from Morphy games — not part of your personal collection. "
            "Enable to review; disable to hide from Cards and Review."
        ),
        "default_enabled": True,
        "seed": "demo_cards.json",
    },
    PACK_WC1921: {
        "name": "World Championship 1921",
        "description": (
            "Capablanca vs Lasker, Havana 1921 — vitogit-style tactics from the match "
            "(quiet positional games, so the pack stays small). "
            "Not part of your personal collection."
        ),
        "default_enabled": True,
        "seed": "wc1921_cards.json",
    },
}

_lock = threading.RLock()
_curated_by_pack: Dict[str, List[Card]] = {}
_curated_decks: Dict[str, Deck] = {}
_card_to_pack: Dict[str, str] = {}
_all_curated_ids: set[str] = set()
# Backward-compatible aliases used across the codebase / tests.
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
    last_used: float = field(default_factory=time.monotonic)


_sessions: OrderedDict[str, _Bucket] = OrderedDict()


def _load() -> None:
    global _loaded, _demo_deck, _demos, _demo_ids
    with _lock:
        if _loaded:
            return
        _curated_by_pack.clear()
        _curated_decks.clear()
        _card_to_pack.clear()
        _all_curated_ids.clear()
        all_cards: List[Card] = []
        for pack_id, meta in _PACK_REGISTRY.items():
            seed_name = meta.get("seed")
            cards: List[Card] = []
            deck: Optional[Deck] = None
            if seed_name:
                path = _SEED_DIR / str(seed_name)
                if path.is_file():
                    with path.open(encoding="utf-8") as handle:
                        payload = json.load(handle)
                    deck_raw = payload.get("deck") or {}
                    created_raw = deck_raw.get("created_at")
                    created = (
                        datetime.fromisoformat(created_raw)
                        if isinstance(created_raw, str)
                        else datetime.now(timezone.utc)
                    )
                    deck = Deck(
                        id=str(deck_raw.get("id") or f"deck_{pack_id}"),
                        user_id="local",
                        name=str(deck_raw.get("name") or meta["name"]),
                        created_at=created,
                    )
                    for raw in payload.get("cards") or []:
                        card = _card_from_payload(raw)
                        cards.append(card)
                        _card_to_pack[card.id] = pack_id
                        _all_curated_ids.add(card.id)
            _curated_by_pack[pack_id] = cards
            if deck is not None:
                _curated_decks[pack_id] = deck
            all_cards.extend(cards)

        _demos = list(all_cards)
        _demo_ids = set(_all_curated_ids)
        _demo_deck = _curated_decks.get(PACK_MORPHY)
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


def drop_session(session_id: str) -> None:
    """Drop one in-memory session bucket (e.g. after guest→account claim)."""
    with _lock:
        _sessions.pop(session_id, None)


def session_cache_size() -> int:
    """Test helper — in-memory session bucket count."""
    with _lock:
        return len(_sessions)


def _evict_sessions(now: float) -> None:
    """Drop expired and LRU-overflow buckets. Caller must hold `_lock`."""
    expired = [
        sid
        for sid, bucket in _sessions.items()
        if now - bucket.last_used >= SESSION_CACHE_TTL_S
    ]
    for sid in expired:
        _sessions.pop(sid, None)
    while len(_sessions) > SESSION_CACHE_MAX:
        _sessions.popitem(last=False)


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
    now = time.monotonic()
    _evict_sessions(now)
    bucket = _sessions.get(session_id)
    if bucket is None:
        bucket = _Bucket(last_used=now)
        _sessions[session_id] = bucket
    else:
        bucket.last_used = now
        _sessions.move_to_end(session_id)
    _hydrate(bucket, session_id)
    _evict_sessions(now)
    return bucket


def demo_count() -> int:
    """Total curated cards across all packs (legacy name)."""
    _load()
    return len(_all_curated_ids)


def is_demo_id(card_id: str) -> bool:
    """True if card_id belongs to any curated seed pack."""
    _load()
    return card_id in _all_curated_ids


def personal_count(session_id: str) -> int:
    with _lock:
        bucket = _bucket(session_id)
        return sum(1 for card_id in bucket.cards if card_id not in _all_curated_ids)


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


def _pack_for_card(card_id: str) -> Optional[str]:
    _load()
    return _card_to_pack.get(card_id)


def _card_pack_visible(session_id: str, card_id: str) -> bool:
    pack_id = _pack_for_card(card_id)
    if pack_id is None:
        return False
    return pack_enabled(session_id, pack_id)


def pack_card_count(pack_id: str) -> int:
    _load()
    if pack_id not in _PACK_REGISTRY:
        return 0
    return len(_curated_by_pack.get(pack_id) or [])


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


def _iter_visible_curated(session_id: str):
    _load()
    for pack_id, cards in _curated_by_pack.items():
        if not pack_enabled(session_id, pack_id):
            continue
        for card in cards:
            yield card


def visible_cards(session_id: str) -> List[Card]:
    with _lock:
        bucket = _bucket(session_id)
        out: List[Card] = []
        for demo in _iter_visible_curated(session_id):
            if demo.id in bucket.hidden:
                continue
            out.append(bucket.cards.get(demo.id, demo))
        extras = [card for card in bucket.cards.values() if card.id not in _all_curated_ids]
        extras.sort(key=lambda card: _when(card.created_at), reverse=True)
        return extras + out


def get_card(session_id: str, card_id: str) -> Optional[Card]:
    if card_id in _all_curated_ids and not _card_pack_visible(session_id, card_id):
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
    if card_id in _all_curated_ids and not _card_pack_visible(session_id, card_id):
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
        is_new = card.id not in bucket.cards and card.id not in _all_curated_ids
        lim = limits_for_session(session_id)
        if is_new and store.personal_card_count(session_id) >= lim.personal_cards:
            raise CatalogFullError(card_library_full_message(session_id))
        bucket.cards[card.id] = card
        bucket.hidden.discard(card.id)
    if card.id not in _all_curated_ids:
        store.upsert_card(session_id, card)
    return card


def persist(session_id: str, card: Card) -> Card:
    """Write a personal card to durable storage. Demo clones stay memory-only."""
    with _lock:
        bucket = _bucket(session_id)
        bucket.cards[card.id] = card
    if card.id not in _all_curated_ids:
        store.upsert_card(session_id, card)
    return card


def delete_card(session_id: str, card_id: str) -> bool:
    """Drop a personal card. Curated cards are pack-gated — use set_pack."""
    if card_id in _all_curated_ids:
        return False
    with _lock:
        bucket = _bucket(session_id)
        removed = bucket.cards.pop(card_id, None) is not None
    if removed:
        store.delete_personal_card(session_id, card_id)
    return removed


def clear_personal_cards(session_id: str) -> int:
    """Remove all personal cards for this session (curated packs unchanged)."""
    with _lock:
        bucket = _bucket(session_id)
        personal_ids = [cid for cid in list(bucket.cards) if cid not in _all_curated_ids]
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
    with _lock:
        _load()
        bucket = _bucket(session_id)
        decks: List[Deck] = []
        for pack_id, deck in _curated_decks.items():
            if pack_enabled(session_id, pack_id):
                decks.append(deck)
        decks.extend(bucket.decks.values())
        return decks


def deck_card_count(session_id: str, deck_id: str) -> int:
    return sum(1 for card in visible_cards(session_id) if card.deck_id == deck_id)


def get_deck(session_id: str, deck_id: str) -> Optional[Deck]:
    with _lock:
        _load()
        for deck in _curated_decks.values():
            if deck.id == deck_id:
                return deck
        return _bucket(session_id).decks.get(deck_id)
