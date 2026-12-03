from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from uuid import uuid4

import chess
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from app import catalog, store
from app.api.cards import CardOut, _card_out
from app.db import SessionLocal
from app.entitlements import limits_for_session
from app.limits import assert_can_import, client_ip_from
from app.models import Card, Job

router = APIRouter(prefix="/v1/decks", tags=["decks"])

DECK_FORMAT = "grc-deck-v1"


class DeckOut(BaseModel):
    id: str
    name: str
    card_count: int
    created_at: Optional[str]


class DeckExport(BaseModel):
    format: str = DECK_FORMAT
    exported_at: str
    deck: Dict[str, Any]
    cards: List[Dict[str, Any]]


class DeckImportIn(BaseModel):
    format: Optional[str] = None
    deck: Optional[Dict[str, Any]] = None
    cards: List[Dict[str, Any]] = Field(default_factory=list)
    deck_name: Optional[str] = None


class DeckImportOut(BaseModel):
    deck_id: str
    deck_name: str
    imported: int
    skipped: int
    cards: List[CardOut]


@router.get("")
def list_decks(request: Request):
    sid = catalog.session_id_from(request)
    decks = catalog.list_decks(sid)
    out: List[DeckOut] = []
    for d in decks:
        out.append(
            DeckOut(
                id=d.id,
                name=d.name,
                card_count=catalog.deck_card_count(sid, d.id),
                created_at=d.created_at.isoformat() if d.created_at else None,
            )
        )
    return {"data": out, "count": len(out)}


@router.get("/{deck_id}/export", response_model=DeckExport)
def export_deck(deck_id: str, request: Request):
    sid = catalog.session_id_from(request)
    deck = catalog.get_deck(sid, deck_id)
    if not deck:
        raise HTTPException(404, "Deck not found")
    rows = [card for card in catalog.visible_cards(sid) if card.deck_id == deck_id]
    rows.sort(key=lambda card: card.created_at or datetime.min.replace(tzinfo=timezone.utc))
    cards = []
    for c in rows:
        cards.append(
            {
                "fen": c.fen,
                "side_to_move": c.side_to_move,
                "played_line": json.loads(c.played_line_json or "[]"),
                "best_line": json.loads(c.best_line_json or "[]"),
                "tags": json.loads(c.tags_json or "[]"),
                "annotation_text": c.annotation_text,
                "severity": c.severity,
                "preferred_mode": c.preferred_mode,
                "white": c.white,
                "black": c.black,
                "result": c.result,
                "event": c.event,
                "date": c.date,
                "move_number": c.move_number,
                "winpct_before": c.winpct_before,
                "winpct_after_played": c.winpct_after_played,
                "winpct_after_best": c.winpct_after_best,
                "winpct_loss": c.winpct_loss,
            }
        )
    return DeckExport(
        format=DECK_FORMAT,
        exported_at=datetime.now(timezone.utc).isoformat(),
        deck={"id": deck.id, "name": deck.name},
        cards=cards,
    )


def _record_deck_import(session_id: str, deck_name: str, imported: int) -> None:
    """Count toward daily import quota (same Job table as analyze imports)."""
    now = datetime.now(timezone.utc)
    with SessionLocal() as db:
        db.add(
            Job(
                id=f"job_{uuid4().hex[:16]}",
                user_id=store.user_key(session_id),
                username="deck-import",
                status="done",
                progress=1.0,
                message=f"Imported {imported} cards into {deck_name}",
                pgn_text="",
                created_at=now,
                finished_at=now,
            )
        )
        db.commit()


@router.post("/import", response_model=DeckImportOut)
def import_deck(body: DeckImportIn, request: Request):
    if body.format and body.format != DECK_FORMAT:
        raise HTTPException(400, f"Unsupported format {body.format!r}; expected {DECK_FORMAT}")
    name = body.deck_name
    if not name and body.deck:
        name = body.deck.get("name")
    name = name or "Imported"
    sid = catalog.session_id_from(request)
    assert_can_import(sid, client_ip_from(request))
    room = max(0, limits_for_session(sid).personal_cards - store.personal_card_count(sid))
    deck = catalog.deck_named(sid, name)
    imported = 0
    skipped = 0
    created: List[Card] = []
    for raw in body.cards:
        if imported >= room:
            skipped += 1
            continue
        fen = (raw.get("fen") or "").strip()
        if not fen:
            skipped += 1
            continue
        try:
            board = chess.Board(fen)
        except ValueError:
            skipped += 1
            continue
        card = Card(
            id=f"card_{uuid4().hex[:14]}",
            user_id="local",
            deck_id=deck.id,
            source="imported",
            fen=board.fen(),
            side_to_move=raw.get("side_to_move")
            or ("w" if board.turn == chess.WHITE else "b"),
            played_line_json=json.dumps(raw.get("played_line") or []),
            best_line_json=json.dumps(raw.get("best_line") or []),
            tags_json=json.dumps(raw.get("tags") or []),
            annotation_text=raw.get("annotation_text"),
            severity=raw.get("severity"),
            preferred_mode=raw.get("preferred_mode") or "review",
            white=raw.get("white"),
            black=raw.get("black"),
            result=raw.get("result"),
            event=raw.get("event"),
            date=raw.get("date"),
            move_number=int(raw.get("move_number") or 1),
            winpct_before=raw.get("winpct_before"),
            winpct_after_played=raw.get("winpct_after_played"),
            winpct_after_best=raw.get("winpct_after_best"),
            winpct_loss=raw.get("winpct_loss"),
            due_at=datetime.now(timezone.utc),
            interval_days=0.0,
            created_at=datetime.now(timezone.utc),
        )
        catalog.remember(sid, card)
        created.append(card)
        imported += 1
    if imported > 0 or skipped > 0 or body.cards:
        # Always consume one daily import slot when the gate passed (even empty import).
        _record_deck_import(sid, deck.name, imported)
    return DeckImportOut(
        deck_id=deck.id,
        deck_name=deck.name,
        imported=imported,
        skipped=skipped,
        cards=[_card_out(c) for c in created],
    )
