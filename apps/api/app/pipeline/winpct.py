"""Lichess-style win% conversion (PLAN.md)."""

from __future__ import annotations

import math
from typing import Optional, Tuple


LICHESS_K = 0.00368208


def cp_to_winpct(cp: float) -> float:
    """Centipawns from the player's POV → win% in [0, 100]."""
    return 50.0 + 50.0 * (2.0 / (1.0 + math.exp(-LICHESS_K * cp)) - 1.0)


def score_to_winpct(score_cp: Optional[int], score_mate: Optional[int]) -> float:
    if score_mate is not None:
        if score_mate > 0:
            return 99.5
        if score_mate < 0:
            return 0.5
        return 50.0
    if score_cp is None:
        return 50.0
    return max(0.0, min(100.0, cp_to_winpct(float(score_cp))))


def severity_from_loss(loss: float) -> Optional[str]:
    """Band a win% loss.

    Exact best is passed in as 0 and lands on excellent. A loss above 5 and
    below the inaccuracy line is not a card. Brilliant is decided separately,
    from the move itself.
    """
    if loss < 0:
        return None
    if loss <= 2:
        return "excellent"
    if loss <= 5:
        return "good"
    if loss >= 30:
        return "blunder"
    if loss >= 20:
        return "mistake"
    if loss >= 10:
        return "inaccuracy"
    return None


def normalize_score_tuple(
    score_cp: Optional[int], score_mate: Optional[int]
) -> Tuple[Optional[int], Optional[int]]:
    return score_cp, score_mate
