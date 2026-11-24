"""Background job: parse PGN, analyze player moves, detect key moments → cards."""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from typing import Dict, List, Optional, Set, Tuple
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
from app.pipeline.detect import (
    KeyMoment,
    build_moment,
    build_opportunity_moment,
    cooked_puzzle_to_moment,
    pick_top_moments,
)
from app.game_identity import game_id_from_headers
from app.pipeline.ingest import PlayerGame, parse_pgn_for_player
from app.pipeline.puzzle_cook import find_puzzles_in_game
from app import store
from app.tagging import get_tagger


def game_id_for(game: PlayerGame) -> str:
    """Stable id for import dedup: GameId → Link → unique Site URL → composite → index."""
    return game_id_from_headers(
        game.headers or {},
        move_count=len(game.moves),
        index=game.index,
    )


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
        game_id=game_id_for(game),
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
        preferred_mode=moment.preferred_mode or "review",
        interval_days=0.0,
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

        known_ids: Set[str] = set()
        known_keys: Set[Tuple[str, str, int]] = set()
        known_positions: Set[Tuple[str, int]] = set()
        if session_id:
            known_ids = store.known_game_ids(session_id)
            known_keys = store.known_card_keys(session_id)
            known_positions = store.known_moment_positions(session_id)

        already_skipped: List[dict] = []
        new_games: List[PlayerGame] = []
        for g in ingest.games:
            gid = game_id_for(g)
            if gid in known_ids:
                already_skipped.append(
                    {
                        "index": g.index,
                        "reason": "already_imported",
                        "game_id": gid,
                        "white": g.headers.get("White"),
                        "black": g.headers.get("Black"),
                    }
                )
            else:
                new_games.append(g)

        skipped_all = list(ingest.skipped) + already_skipped
        job.games_matched = len(new_games)
        job.games_skipped = len(skipped_all)

        if not ingest.games and not already_skipped:
            job.status = "failed"
            job.error = "No games matched that username (check White/Black tags)."
            job.message = job.error
            job.progress = 1.0
            job.finished_at = datetime.now(timezone.utc)
            job.result_json = json.dumps({"skipped": skipped_all, "cards_created": 0})
            db.commit()
            return

        if not new_games:
            job.status = "completed"
            job.progress = 1.0
            n = len(already_skipped)
            job.message = (
                f"Done — skipped {n} game(s) already in your library (no new cards)."
            )
            job.finished_at = datetime.now(timezone.utc)
            job.result_json = json.dumps(
                {
                    "skipped": skipped_all,
                    "games_already_imported": n,
                    "games": [],
                    "analyses_count": 0,
                    "cards_created": 0,
                    "cards": [],
                }
            )
            db.commit()
            return

        games_by_index: Dict[int, PlayerGame] = {g.index: g for g in new_games}
        # Analyze every ply (player + opponent) so we can detect opportunity swings.
        # (game_index, list of before-move FENs, final FEN after last move, moves)
        game_fens: List[Tuple[int, List[str], str, List[chess.Move]]] = []
        positions_total = 0
        for g in new_games:
            board = g.board_root.copy(stack=False)
            befores: List[str] = []
            for move in g.moves:
                befores.append(board.fen())
                board.push(move)
            final_fen = board.fen()
            game_fens.append((g.index, befores, final_fen, list(g.moves)))
            # Unique analyses: each before-move FEN + terminal position
            positions_total += len(befores) + (1 if g.moves else 0)

        job.positions_total = positions_total
        already_n = len(already_skipped)
        job.message = (
            f"Analyzing {positions_total} positions across {len(new_games)} game(s)…"
            + (f" (skipped {already_n} already imported)" if already_n else "")
        )
        job.progress = 0.05
        db.commit()

        if not positions_total:
            job.status = "completed"
            job.message = "No moves to analyze."
            job.progress = 1.0
            job.finished_at = datetime.now(timezone.utc)
            job.result_json = json.dumps({"skipped": skipped_all, "cards_created": 0})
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
        positions_done = 0
        moments_by_game: Dict[int, List[KeyMoment]] = {g.index: [] for g in new_games}

        for gidx, befores, final_fen, moves in game_fens:
            job = db.get(Job, job_id)
            if not job:
                return
            game = games_by_index[gidx]
            try:
                analyses = []
                for fen in befores:
                    a = analyze_fen(fen, db)
                    if a.from_cache:
                        cache_hits += 1
                    analyses.append(a)
                    positions_done += 1
                    job.positions_done = positions_done
                    job.progress = 0.05 + 0.80 * (positions_done / max(1, positions_total))
                    job.message = (
                        f"Analyzed {positions_done}/{positions_total} positions (Stockfish)"
                    )
                    if positions_done % 10 == 0 or positions_done == positions_total:
                        db.commit()

                final_analysis = None
                if moves:
                    final_analysis = analyze_fen(final_fen, db)
                    if final_analysis.from_cache:
                        cache_hits += 1
                    positions_done += 1
                    job.positions_done = positions_done
                    job.progress = 0.05 + 0.80 * (positions_done / max(1, positions_total))
                    job.message = (
                        f"Analyzed {positions_done}/{positions_total} positions (Stockfish)"
                    )
                    if positions_done % 10 == 0 or positions_done == positions_total:
                        db.commit()

                def _after(ply: int):
                    if ply + 1 < len(analyses):
                        return analyses[ply + 1]
                    return final_analysis

                for ply, played in enumerate(moves):
                    before = analyses[ply]
                    after_played = _after(ply)
                    if after_played is None:
                        continue
                    board_before = chess.Board(befores[ply])
                    if board_before.turn != game.player_color:
                        continue
                    moment = build_moment(
                        board_before,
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
                    # Missed punishment after opponent's swing (≥ mistake-band).
                    if ply > 0:
                        opportunity = build_opportunity_moment(
                            board_before,
                            before,
                            analyses[ply - 1],
                            opp_ply=ply - 1,
                            our_played=played,
                            after_our_played=after_played,
                            min_before=MIN_WINPCT_BEFORE,
                        )
                        if opportunity:
                            moments_by_game[gidx].append(opportunity)

                # Cook-vetted positives only (Lichess-style unique tactics).
                def _analyze(fen: str):
                    nonlocal cache_hits
                    result = analyze_fen(fen, db)
                    if result.from_cache:
                        cache_hits += 1
                    return result

                cooked = find_puzzles_in_game(
                    game.board_root.fen(),
                    moves,
                    _analyze,
                    max_puzzles=CARDS_PER_GAME,
                    allow_mate_in_one=True,
                    min_player_plies=2,
                )
                for puzzle in cooked:
                    cook_moment = cooked_puzzle_to_moment(
                        puzzle, player_color=game.player_color
                    )
                    if cook_moment:
                        moments_by_game[gidx].append(cook_moment)
            except EngineError as exc:
                job.status = "failed"
                job.error = str(exc)
                job.message = str(exc)
                job.finished_at = datetime.now(timezone.utc)
                db.commit()
                return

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
            gid = game_id_for(game)
            for moment in pick_top_moments(moments, CARDS_PER_GAME):
                if cards_created >= room:
                    capped = True
                    break
                ply = int(moment.ply or 0)
                key = (gid, moment.fen, ply)
                pos = (moment.fen, ply)
                if key in known_keys or pos in known_positions:
                    continue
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
                    try:
                        catalog.remember(session_id, card)
                    except catalog.CatalogFullError:
                        capped = True
                        break
                known_keys.add(key)
                known_positions.add(pos)
                known_ids.add(gid)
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
            if capped:
                break
        db.commit()

        job = db.get(Job, job_id)
        if not job:
            return
        job.status = "completed"
        job.progress = 1.0
        already_n = len(already_skipped)
        job.message = (
            f"Done — {cards_created} card(s) from {positions_total} positions"
            + (f", {cache_hits} cache hits" if cache_hits else "")
            + (f", skipped {already_n} already imported" if already_n else "")
            + (" (card limit reached)" if capped else "")
        )
        job.finished_at = datetime.now(timezone.utc)
        job.result_json = json.dumps(
            {
                "skipped": skipped_all,
                "games_already_imported": already_n,
                "games": [
                    {
                        "index": g.index,
                        "white": g.headers.get("White"),
                        "black": g.headers.get("Black"),
                        "result": g.headers.get("Result"),
                        "player_color": "white" if g.player_color else "black",
                        "plies": len(g.moves),
                    }
                    for g in new_games
                ],
                "analyses_count": positions_total,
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
