"""Thin Tagger interface — Lichess tagger plugs in later."""

from __future__ import annotations

from typing import List, Protocol

import chess

from app.pipeline.detect import KeyMoment
from app.tagging.motifs import motif_tags


class Tagger(Protocol):
    def tag(self, fen: str, best_line: List[str], moment: KeyMoment) -> List[str]:
        ...


class StubTagger:
    def tag(self, fen: str, best_line: List[str], moment: KeyMoment) -> List[str]:
        tags = [moment.severity]
        board = chess.Board(fen)
        piece_count = len(board.piece_map())
        if piece_count >= 28:
            tags.append("opening")
        elif piece_count <= 12:
            tags.append("endgame")
        else:
            tags.append("middlegame")

        if moment.winpct_before >= 80 and moment.winpct_after_played < 55:
            tags.append("missed_win")
        if moment.eval_after_best_mate is not None and moment.eval_after_best_mate > 0:
            if moment.eval_after_played_mate is None or moment.eval_after_played_mate <= 0:
                tags.append("missed_mate")

        if best_line:
            try:
                mv = chess.Move.from_uci(best_line[0])
                if board.is_capture(mv):
                    tags.append("capture")
                board.push(mv)
                if board.is_check():
                    tags.append("check")
            except ValueError:
                pass

        if moment.findability >= 0.5:
            tags.append("only_move_ish")

        if getattr(moment, "kind", "own") == "opportunity":
            tags.append("after_opponent_error")
        if getattr(moment, "source", "detect") == "cook":
            tags.append("cook")

        if best_line:
            tags.extend(motif_tags(fen, best_line[0]))

        return list(dict.fromkeys(tags))


def stub_tagger() -> StubTagger:
    return StubTagger()
