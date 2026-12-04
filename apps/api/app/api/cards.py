from __future__ import annotations

import json
from collections import Counter, defaultdict
from datetime import datetime, timezone
from typing import Annotated, List, Optional
from uuid import uuid4

import chess
from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel, Field

from app import catalog
from app.db import SessionLocal
from app.entitlements import limits_for_session
from app.limits import card_library_full_message
from app import store
from app.models import Card, Job

router = APIRouter(prefix="/v1/cards", tags=["cards"])

# User-settable provenance. `demo` is seed-only. `games` is accepted as an alias for `auto`.
CREATE_SOURCES = frozenset({"manual", "pdf", "video", "play", "analyze", "games", "auto"})
PATCH_SOURCES = frozenset({"manual", "pdf", "video", "play", "analyze", "games", "auto", "imported"})


class CardOut(BaseModel):
    id: str
    source: str
    deck_id: str
    job_id: Optional[str]
    # Username used for the analyze/import job (not the opponent).
    import_username: Optional[str] = None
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


class CardCreateIn(BaseModel):
    fen: str
    played_line: List[str] = Field(default_factory=list)
    best_line: List[str] = Field(default_factory=list)
    tags: List[str] = Field(default_factory=list)
    annotation_text: Optional[str] = None
    severity: Optional[str] = None
    preferred_mode: str = "review"
    deck_name: Optional[str] = None
    white: Optional[str] = None
    black: Optional[str] = None
    event: Optional[str] = None
    move_number: int = 1
    source: Optional[str] = None


class CardPatchIn(BaseModel):
    fen: Optional[str] = None
    played_line: Optional[List[str]] = None
    best_line: Optional[List[str]] = None
    tags: Optional[List[str]] = None
    annotation_text: Optional[str] = None
    severity: Optional[str] = None
    preferred_mode: Optional[str] = None
    deck_id: Optional[str] = None
    white: Optional[str] = None
    black: Optional[str] = None
    event: Optional[str] = None
    source: Optional[str] = None
    move_number: Optional[int] = None


def _job_usernames(job_ids: set[str]) -> dict[str, str]:
    ids = [jid for jid in job_ids if jid]
    if not ids:
        return {}
    with SessionLocal() as db:
        rows = db.query(Job.id, Job.username).filter(Job.id.in_(ids)).all()
    return {str(row.id): str(row.username) for row in rows if row.username}


def _card_out(c: Card, *, import_username: Optional[str] = None) -> CardOut:
    return CardOut(
        id=c.id,
        source=c.source,
        deck_id=c.deck_id,
        job_id=c.job_id,
        import_username=import_username,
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


def _validate_fen(fen: str) -> chess.Board:
    try:
        board = chess.Board(fen.strip())
    except ValueError as exc:
        raise HTTPException(400, f"Invalid FEN: {exc}") from exc
    return board


def _normalize_tags(tags: List[str]) -> List[str]:
    out: List[str] = []
    seen = set()
    for t in tags:
        s = str(t).strip().lower()
        if not s or s in seen:
            continue
        seen.add(s)
        out.append(s)
    return out


def _normalize_source_value(raw: str, *, allowed: frozenset[str]) -> str:
    s = str(raw).strip().lower()
    if s not in allowed:
        raise HTTPException(
            400,
            f"source must be one of: {', '.join(sorted(allowed))}",
        )
    if s == "games":
        return "auto"
    return s


def _normalize_create_source(raw: Optional[str]) -> str:
    if raw is None or not str(raw).strip():
        return "manual"
    return _normalize_source_value(str(raw), allowed=CREATE_SOURCES)


def _player_name_on_card(card: Card, want: str) -> bool:
    needle = want.strip().casefold()
    if not needle:
        return False
    for raw in (card.white, card.black):
        if raw and raw.strip().casefold() == needle:
            return True
    return False


def _matches(
    card: Card,
    *,
    severity: Optional[str],
    tag: Optional[str],
    job_id: Optional[str],
    deck_id: Optional[str],
    source: Optional[str],
    phase: Optional[str] = None,
    ownership: Optional[str] = None,
    player: Optional[str] = None,
) -> bool:
    if severity and card.severity != severity:
        return False
    if job_id and card.job_id != job_id:
        return False
    if deck_id and card.deck_id != deck_id:
        return False
    if source:
        want = source.strip().lower()
        if want in ("auto", "games"):
            if card.source not in ("auto", "games"):
                return False
        elif card.source != want:
            return False
    if player and not _player_name_on_card(card, player):
        return False
    tags = json.loads(card.tags_json or "[]")
    if tag and tag not in tags:
        return False
    if phase and phase not in tags:
        return False
    if ownership:
        want_own = ownership.strip().lower()
        curated = card.source == "demo"
        if want_own == "mine" and curated:
            return False
        if want_own == "curated" and not curated:
            return False
    return True


@router.get("")
def list_cards(
    request: Request,
    severity: Optional[str] = None,
    tag: Optional[str] = None,
    job_id: Optional[str] = None,
    deck_id: Optional[str] = None,
    source: Optional[str] = None,
    phase: Optional[str] = None,
    ownership: Optional[str] = None,
    player: Optional[str] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=2000)] = 100,
):
    sid = catalog.session_id_from(request)
    matched = [
        card
        for card in catalog.visible_cards(sid)
        if _matches(
            card,
            severity=severity,
            tag=tag,
            job_id=job_id,
            deck_id=deck_id,
            source=source,
            phase=phase,
            ownership=ownership,
            player=player,
        )
    ]
    total = len(matched)
    rows = matched[offset : offset + limit]
    usernames = _job_usernames({c.job_id for c in rows if c.job_id})
    data = [_card_out(c, import_username=usernames.get(c.job_id or "")) for c in rows]
    return {
        "data": data,
        "count": len(data),
        "total": total,
        "offset": offset,
        "limit": limit,
    }


@router.get("/players")
def list_card_players(
    request: Request,
    min_count: Annotated[int, Query(ge=1)] = 5,
    ownership: Optional[str] = None,
    job_id: Optional[str] = None,
    deck_id: Optional[str] = None,
):
    """Player usernames (white/black) that appear on at least min_count cards."""
    sid = catalog.session_id_from(request)
    counts: Counter[str] = Counter()
    spellings: dict[str, Counter[str]] = defaultdict(Counter)
    for card in catalog.visible_cards(sid):
        if not _matches(
            card,
            severity=None,
            tag=None,
            job_id=job_id,
            deck_id=deck_id,
            source=None,
            ownership=ownership,
        ):
            continue
        seen: set[str] = set()
        for raw in (card.white, card.black):
            name = (raw or "").strip()
            if not name:
                continue
            key = name.casefold()
            if key in seen:
                continue
            seen.add(key)
            counts[key] += 1
            spellings[key][name] += 1
    rows = []
    for key, count in counts.items():
        if count < min_count:
            continue
        display = spellings[key].most_common(1)[0][0]
        rows.append({"name": display, "count": count})
    rows.sort(key=lambda row: (-row["count"], row["name"].casefold()))
    return {"data": rows}


@router.post("", response_model=CardOut)
def create_card(body: CardCreateIn, request: Request):
    board = _validate_fen(body.fen)
    if body.preferred_mode not in ("review", "improve"):
        raise HTTPException(400, "preferred_mode must be review|improve")
    source = _normalize_create_source(body.source)
    sid = catalog.session_id_from(request)
    lim = limits_for_session(sid)
    if store.personal_card_count(sid) >= lim.personal_cards:
        raise HTTPException(429, card_library_full_message(sid))
    if body.deck_name:
        deck = catalog.deck_named(sid, body.deck_name)
    else:
        deck = catalog.inbox_deck(sid)
    event = (body.event or "").strip() or None
    card = Card(
        id=f"card_{uuid4().hex[:14]}",
        user_id=store.user_key(sid),
        deck_id=deck.id,
        source=source,
        fen=board.fen(),
        side_to_move="w" if board.turn == chess.WHITE else "b",
        played_line_json=json.dumps(body.played_line),
        best_line_json=json.dumps(body.best_line),
        tags_json=json.dumps(_normalize_tags(body.tags)),
        annotation_text=(body.annotation_text or "").strip() or None,
        severity=body.severity,
        preferred_mode=body.preferred_mode,
        successful_reviews=0,
        repeated_mistake_count=0,
        reps=0,
        lapses=0,
        interval_days=0.0,
        white=body.white,
        black=body.black,
        event=event,
        move_number=body.move_number,
        ply=max(0, (body.move_number - 1) * 2 + (0 if board.turn == chess.WHITE else 1)),
        due_at=datetime.now(timezone.utc),
        created_at=datetime.now(timezone.utc),
    )
    try:
        catalog.remember(sid, card)
    except catalog.CatalogFullError as exc:
        raise HTTPException(429, str(exc)) from exc
    return _card_out(card, import_username=None)


@router.post("/clear")
def clear_personal_cards(request: Request):
    """Delete all personal cards for this session. Curated packs are unchanged."""
    sid = catalog.session_id_from(request)
    deleted = catalog.clear_personal_cards(sid)
    return {"deleted": deleted, "personal_remaining": store.personal_card_count(sid)}


@router.get("/{card_id}", response_model=CardOut)
def get_card(card_id: str, request: Request):
    c = catalog.get_card(catalog.session_id_from(request), card_id)
    if not c:
        raise HTTPException(404, "Card not found")
    uname = None
    if c.job_id:
        uname = _job_usernames({c.job_id}).get(c.job_id)
    return _card_out(c, import_username=uname)


@router.patch("/{card_id}", response_model=CardOut)
def patch_card(card_id: str, body: CardPatchIn, request: Request):
    c = catalog.mutable_card(catalog.session_id_from(request), card_id)
    if not c:
        raise HTTPException(404, "Card not found")
    if body.fen is not None:
        board = _validate_fen(body.fen)
        c.fen = board.fen()
        c.side_to_move = "w" if board.turn == chess.WHITE else "b"
    if body.played_line is not None:
        c.played_line_json = json.dumps(body.played_line)
    if body.best_line is not None:
        c.best_line_json = json.dumps(body.best_line)
    if body.tags is not None:
        c.tags_json = json.dumps(_normalize_tags(body.tags))
    if body.annotation_text is not None:
        c.annotation_text = body.annotation_text.strip() or None
    if body.severity is not None:
        c.severity = body.severity or None
    if body.preferred_mode is not None:
        if body.preferred_mode not in ("review", "improve"):
            raise HTTPException(400, "preferred_mode must be review|improve")
        c.preferred_mode = body.preferred_mode
    if body.deck_id is not None:
        c.deck_id = body.deck_id
    if body.white is not None:
        c.white = body.white or None
    if body.black is not None:
        c.black = body.black or None
    if body.event is not None:
        c.event = body.event.strip() or None
    if body.source is not None:
        if c.source == "demo" and body.source.strip().lower() == "demo":
            pass
        else:
            c.source = _normalize_source_value(body.source, allowed=PATCH_SOURCES)
    if body.move_number is not None:
        c.move_number = body.move_number
    catalog.persist(catalog.session_id_from(request), c)
    uname = None
    if c.job_id:
        uname = _job_usernames({c.job_id}).get(c.job_id)
    return _card_out(c, import_username=uname)


@router.delete("/{card_id}")
def delete_card(card_id: str, request: Request):
    sid = catalog.session_id_from(request)
    if catalog.is_demo_id(card_id):
        raise HTTPException(
            400,
            "Curated cards belong to a system pack. Manage packs under Cards → Packs instead of deleting one card.",
        )
    if not catalog.delete_card(sid, card_id):
        raise HTTPException(404, "Card not found")
    return {"deleted": card_id}
