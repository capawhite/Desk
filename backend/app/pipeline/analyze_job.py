"""Background job: parse PGN and analyze each player-to-move position."""

from __future__ import annotations

import json
import traceback
from datetime import datetime, timezone

from app.db import SessionLocal
from app.engine.stockfish import EngineError, analyze_fen, engine_available
from app.models import Job
from app.pipeline.ingest import parse_pgn_for_player, player_positions


def run_analyze_job(job_id: str) -> None:
    db = SessionLocal()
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
            job.result_json = json.dumps({"skipped": ingest.skipped})
            db.commit()
            return

        work: list[tuple[int, int, str]] = []  # game_index, ply, fen
        for g in ingest.games:
            for ply, fen in player_positions(g):
                work.append((g.index, ply, fen))

        job.positions_total = len(work)
        job.message = f"Analyzing {len(work)} positions across {len(ingest.games)} game(s)…"
        job.progress = 0.05
        db.commit()

        if not work:
            job.status = "completed"
            job.message = "No player moves to analyze."
            job.progress = 1.0
            job.finished_at = datetime.now(timezone.utc)
            job.result_json = json.dumps({"skipped": ingest.skipped, "analyses": []})
            db.commit()
            return

        use_engine = engine_available()
        analyses: list[dict] = []
        cache_hits = 0

        for i, (gidx, ply, fen) in enumerate(work):
            job = db.get(Job, job_id)
            if not job:
                return
            if use_engine:
                try:
                    result = analyze_fen(fen, db)
                    if result.from_cache:
                        cache_hits += 1
                    top = result.lines[0] if result.lines else None
                    analyses.append(
                        {
                            "game_index": gidx,
                            "ply": ply,
                            "fen": fen,
                            "best_uci": top.uci[0] if top and top.uci else None,
                            "score_cp": top.score_cp if top else None,
                            "score_mate": top.score_mate if top else None,
                            "from_cache": result.from_cache,
                        }
                    )
                except EngineError as exc:
                    job.status = "failed"
                    job.error = str(exc)
                    job.message = str(exc)
                    job.finished_at = datetime.now(timezone.utc)
                    db.commit()
                    return
            else:
                analyses.append(
                    {
                        "game_index": gidx,
                        "ply": ply,
                        "fen": fen,
                        "best_uci": None,
                        "score_cp": None,
                        "score_mate": None,
                        "from_cache": False,
                        "stub": True,
                    }
                )

            job.positions_done = i + 1
            job.progress = 0.05 + 0.95 * ((i + 1) / len(work))
            job.message = (
                f"Analyzed {i + 1}/{len(work)} positions"
                + (" (Stockfish)" if use_engine else " (engine unavailable — stub progress)")
            )
            db.commit()

        job = db.get(Job, job_id)
        if not job:
            return
        job.status = "completed"
        job.progress = 1.0
        job.message = (
            f"Done — {len(analyses)} positions"
            + (f", {cache_hits} cache hits" if cache_hits else "")
            + ("" if use_engine else " (no Stockfish; install for real evals)")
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
                "analyses_count": len(analyses),
                "cache_hits": cache_hits,
                "engine": use_engine,
            }
        )
        db.commit()
    except Exception:
        job = db.get(Job, job_id)
        if job:
            job.status = "failed"
            job.error = traceback.format_exc(limit=4)
            job.message = "Job failed"
            job.finished_at = datetime.now(timezone.utc)
            db.commit()
    finally:
        db.close()
