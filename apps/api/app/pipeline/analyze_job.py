"""Background job: parse PGN, analyze player moves, detect key moments → cards."""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple
from uuid import uuid4

logger = logging.getLogger(__name__)

import chess

from app import catalog
from app.config import (
    CARDS_PER_GAME,
    MAX_PERSONAL_CARDS,
    MAX_WINPCT_AFTER_PLAYED,
    MIN_CARD_SEVERITY,
    MIN_FINDABILITY,
    MIN_WINPCT_BEFORE,
)
from app.db import SessionLocal
from app.engine.stockfish import EngineError, analyze_fen, engine_available
from app.models import Card, Deck, Job
from app.pipeline.detect import KeyMoment, build_moment, pick_top_moments
from app.pipeline.ingest import PlayerGame, parse_pgn_for_player
from app import store
from app.tagging import get_tagger


def _ensure_inbox(db, user_id: str = "local") -> Deck:
    deck = db.query(Deck).filter_by(user_id=user_id, name="Inbox").first()
    if deck:
        return deck
    deck = Deck(id=f"deck_{uuid4().hex[:12]}", user_id=user_id, name="Inbox")
    db.add(deck)
    db.commit()
    db.refresh(deck)
    return deck


def _persist_card(
    db,
    *,
    user_id: str,
    deck_id: str,
    job_id: str,
    game: PlayerGame,
    moment: KeyMoment,
    tags: List[str],
    save: bool = True,
) -> Card:
    card = Card(
        id=f"card_{uuid4().hex[:14]}",
        user_id=user_id,
        deck_id=deck_id,
        source="auto",
        job_id=job_id,
        game_id=game.headers.get("GameId") or game.headers.get("Site") or f"g{game.index}",
        white=game.headers.get("White"),
        black=game.headers.get("Black"),
        result=game.headers.get("Result"),
        date=game.headers.get("Date") or game.headers.get("UTCDate"),
        event=game.headers.get("Event"),
        move_number=moment.move_number,
        ply=moment.ply,
        fen=moment.fen,
        side_to_move=moment.side_to_move,
        played_line_json=json.dumps(moment.played_line),
        best_line_json=json.dumps(moment.best_line),
        eval_before_cp=moment.eval_before_cp,
        eval_before_mate=moment.eval_before_mate,
        eval_after_played_cp=moment.eval_after_played_cp,
        eval_after_played_mate=moment.eval_after_played_mate,
        eval_after_best_cp=moment.eval_after_best_cp,
        eval_after_best_mate=moment.eval_after_best_mate,
        winpct_before=moment.winpct_before,
        winpct_after_played=moment.winpct_after_played,
        winpct_after_best=moment.winpct_after_best,
        winpct_loss=moment.winpct_loss,
        tags_json=json.dumps(tags),
        findability_score=moment.findability,
        severity=moment.severity,
        due_at=datetime.now(timezone.utc),
        preferred_mode="review",
        created_at=datetime.now(timezone.utc),
    )
    if save:
        db.add(card)
    return card


def run_analyze_job(job_id: str, session_id: Optional[str] = None) -> None:
    db = SessionLocal()
    tagger = get_tagger()
    try:
        job = db.get(Job, job_id)
        if not job:
            return
        job.status = "running"
        job.message = "Parsing PGN…"
        job.progress = 0.02
        db.commit()

        ingest = parse_pgn_for_player(job.pgn_text, job.username)
        job.games_total = len(ingest.games) + len(ingest.skipped)
        job.games_matched = len(ingest.games)
        job.games_skipped = len(ingest.skipped)

        if not ingest.games:
            job.status = "failed"
            job.error = "No games matched that username (check White/Black tags)."
            job.message = job.error
            job.progress = 1.0
            job.finished_at = datetime.now(timezone.utc)
            job.result_json = json.dumps({"skipped": ingest.skipped, "cards_created": 0})
            db.commit()
            return

        games_by_index: Dict[int, PlayerGame] = {g.index: g for g in ingest.games}
        # (game_index, ply, fen, played_move)
        work: List[Tuple[int, int, str, chess.Move]] = []
        for g in ingest.games:
            board = g.board_root.copy(stack=False)
            for ply, move in enumerate(g.moves):
                if board.turn == g.player_color:
                    work.append((g.index, ply, board.fen(), move))
                board.push(move)

        job.positions_total = len(work)
        job.message = f"Analyzing {len(work)} positions across {len(ingest.games)} game(s)…"
        job.progress = 0.05
        db.commit()

        if not work:
            job.status = "completed"
            job.message = "No player moves to analyze."
            job.progress = 1.0
            job.finished_at = datetime.now(timezone.utc)
            job.result_json = json.dumps({"skipped": ingest.skipped, "cards_created": 0})
            db.commit()
            return

        if not engine_available():
            job.status = "failed"
            job.error = "Stockfish not available — required for card generation."
            job.message = job.error
            job.progress = 1.0
            job.finished_at = datetime.now(timezone.utc)
            db.commit()
            return

        cache_hits = 0
        moments_by_game: Dict[int, List[KeyMoment]] = {g.index: [] for g in ingest.games}

        for i, (gidx, ply, fen, played) in enumerate(work):
            job = db.get(Job, job_id)
            if not job:
                return
            try:
                before = analyze_fen(fen, db)
                if before.from_cache:
                    cache_hits += 1
                board = chess.Board(fen)
                board.push(played)
                after_played = analyze_fen(board.fen(), db)
                if after_played.from_cache:
                    cache_hits += 1

                moment = build_moment(
                    chess.Board(fen),
                    before,
                    after_played,
                    played,
                    ply,
                    min_severity=MIN_CARD_SEVERITY,
                    min_before=MIN_WINPCT_BEFORE,
                    max_after_played=MAX_WINPCT_AFTER_PLAYED,
                    min_findability=MIN_FINDABILITY,
                )
                if moment:
                    moments_by_game[gidx].append(moment)
            except EngineError as exc:
                job.status = "failed"
                job.error = str(exc)
                job.message = str(exc)
                job.finished_at = datetime.now(timezone.utc)
                db.commit()
                return

            job.positions_done = i + 1
            # Reserve last 15% for card write
            job.progress = 0.05 + 0.80 * ((i + 1) / len(work))
            job.message = f"Analyzed {i + 1}/{len(work)} positions (Stockfish)"
            db.commit()

        job = db.get(Job, job_id)
        if not job:
            return
        job.message = "Building cards…"
        job.progress = 0.9
        db.commit()

        if session_id:
            owner = store.user_key(session_id)
            deck_id = catalog.inbox_deck(session_id).id
            already = store.personal_card_count(session_id)
        else:
            owner = "local"
            deck_id = _ensure_inbox(db, owner).id
            already = 0
        room = max(0, MAX_PERSONAL_CARDS - already)
        cards_created = 0
        card_summaries = []
        capped = False
        for gidx, moments in moments_by_game.items():
            if cards_created >= room:
                capped = True
                break
            game = games_by_index[gidx]
            for moment in pick_top_moments(moments, CARDS_PER_GAME):
                if cards_created >= room:
                    capped = True
                    break
                tags = tagger.tag(moment.fen, moment.best_line, moment)
                card = _persist_card(
                    db,
                    user_id=owner,
                    deck_id=deck_id,
                    job_id=job_id,
                    game=game,
                    moment=moment,
                    tags=tags,
                    # Session path persists via catalog.remember (own DB session).
                    save=session_id is None,
                )
                if session_id:
                    catalog.remember(session_id, card)
                cards_created += 1
                card_summaries.append(
                    {
                        "id": card.id,
                        "severity": moment.severity,
                        "winpct_loss": round(moment.winpct_loss, 1),
                        "move_number": moment.move_number,
                        "played": moment.played_uci,
                        "best": moment.best_line[0] if moment.best_line else None,
                        "tags": tags,
                    }
                )
        db.commit()

        job = db.get(Job, job_id)
        if not job:
            return
        job.status = "completed"
        job.progress = 1.0
        job.message = (
            f"Done — {cards_created} card(s) from {len(work)} positions"
            + (f", {cache_hits} cache hits" if cache_hits else "")
            + (" (card limit reached)" if capped else "")
        )
        job.finished_at = datetime.now(timezone.utc)
        job.result_json = json.dumps(
            {
                "skipped": ingest.skipped,
                "games": [
                    {
                        "index": g.index,
                        "white": g.headers.get("White"),
                        "black": g.headers.get("Black"),
                        "result": g.headers.get("Result"),
                        "player_color": "white" if g.player_color else "black",
                        "plies": len(g.moves),
                    }
                    for g in ingest.games
                ],
                "analyses_count": len(work),
                "cache_hits": cache_hits,
                "engine": True,
                "cards_created": cards_created,
                "card_limit_reached": capped,
                "cards": card_summaries,
            }
        )
        db.commit()
    except Exception:
        logger.exception("Analyze job %s failed", job_id)
        job = db.get(Job, job_id)
        if job:
            job.status = "failed"
            job.error = "Analysis failed. Try again or use a smaller PGN."
            job.message = "Job failed"
            job.finished_at = datetime.now(timezone.utc)
            db.commit()
    finally:
        db.close()
