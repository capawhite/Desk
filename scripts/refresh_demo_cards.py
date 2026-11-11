#!/usr/bin/env python3
"""Re-analyze baked demo cards with current engine settings.

Updates best_line / findability / win% fields in place so old Morphy cards pick
up deeper PVs and the puzzle export gate. Does not re-walk every game ply.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "apps" / "api"))

import chess  # noqa: E402

from app.db import SessionLocal, init_db  # noqa: E402
from app.engine.stockfish import EngineError, analyze_fen, engine_available  # noqa: E402
from app.pipeline.detect import MAX_BEST_LINE_PLIES, findability_score  # noqa: E402
from app.pipeline.winpct import score_to_winpct  # noqa: E402

OUT = ROOT / "apps" / "api" / "app" / "seed" / "demo_cards.json"


def _trim_line(uci: list[str], score_mate: int | None) -> list[str]:
    line = uci[:MAX_BEST_LINE_PLIES]
    if score_mate is not None and score_mate > 0:
        need = max(2, abs(score_mate) * 2)
        line = uci[: min(MAX_BEST_LINE_PLIES, need)]
    return line


def main() -> None:
    if not engine_available():
        raise SystemExit("Stockfish is not available")
    if not OUT.is_file():
        raise SystemExit(f"Missing {OUT}")

    payload = json.loads(OUT.read_text(encoding="utf-8"))
    cards = payload.get("cards") if isinstance(payload, dict) else payload
    if not isinstance(cards, list):
        raise SystemExit("Unsupported demo_cards.json shape")

    init_db()
    db = SessionLocal()
    updated = 0
    failed = 0
    try:
        for i, card in enumerate(cards):
            if not isinstance(card, dict):
                continue
            fen = card.get("fen")
            if not isinstance(fen, str):
                failed += 1
                continue
            try:
                board = chess.Board(fen)
                before = analyze_fen(fen, db)
            except (ValueError, EngineError):
                failed += 1
                continue
            if not before.lines or not before.lines[0].uci:
                failed += 1
                continue
            best = before.lines[0]
            line = _trim_line(best.uci, best.score_mate)
            find_s, gap = findability_score(board, before, line[0])
            w_before = score_to_winpct(best.score_cp, best.score_mate)

            played = card.get("played_line") or []
            if isinstance(played, str):
                try:
                    played = json.loads(played)
                except Exception:
                    played = []
            played_uci = played[0] if played else None

            w_played = card.get("winpct_after_played")
            w_best = w_before
            loss = card.get("winpct_loss")
            if played_uci:
                try:
                    move = chess.Move.from_uci(played_uci)
                    if move in board.legal_moves:
                        after_board = board.copy(stack=False)
                        after_board.push(move)
                        after = analyze_fen(after_board.fen(), db)
                        ap = after.lines[0] if after.lines else None
                        if ap is not None:
                            if ap.score_mate is not None:
                                w_played = score_to_winpct(None, -ap.score_mate)
                            elif ap.score_cp is not None:
                                w_played = score_to_winpct(-ap.score_cp, None)
                            if played_uci == line[0]:
                                loss = 0.0
                            elif w_played is not None:
                                loss = max(0.0, w_best - float(w_played))
                except (ValueError, EngineError):
                    pass

            card["best_line"] = line
            card["findability_score"] = round(find_s, 4)
            card["winpct_before"] = round(w_before, 2)
            card["winpct_after_best"] = round(w_best, 2)
            if w_played is not None:
                card["winpct_after_played"] = round(float(w_played), 2)
            if loss is not None:
                card["winpct_loss"] = round(float(loss), 2)
            # Keep severity from bake unless missing.
            updated += 1
            if (i + 1) % 25 == 0:
                print(f"… {i + 1}/{len(cards)} cards", flush=True)
    finally:
        db.close()

    if isinstance(payload, dict):
        payload["cards"] = cards
        payload["refreshed_note"] = "best_line/findability refreshed with deeper MultiPV"
        text = json.dumps(payload, indent=2) + "\n"
    else:
        text = json.dumps(cards, indent=2) + "\n"
    OUT.write_text(text, encoding="utf-8")
    print(f"Updated {updated} cards ({failed} failed) → {OUT}")


if __name__ == "__main__":
    main()
