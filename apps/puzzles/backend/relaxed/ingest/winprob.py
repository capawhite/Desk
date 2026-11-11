"""winprob-v1 — must stay in lockstep with web/src/lib/chess/winprob.ts."""

from __future__ import annotations

import math
from typing import Optional, Tuple

MULTIPLIER = -0.00368208
CP_CEILING = 1000
FINE = 0.05
INACCURACY = 0.15
WINPROB_MODEL = "winprob-v1"


def effective_cp(cp: Optional[int], mate: Optional[int]) -> int:
    if mate is not None:
        return CP_CEILING if mate > 0 else -CP_CEILING
    value = 0 if cp is None else cp
    return max(-CP_CEILING, min(CP_CEILING, value))


def winning_chances(cp: Optional[int] = None, mate: Optional[int] = None) -> float:
    cp_eff = effective_cp(cp, mate)
    wc = 2 / (1 + math.exp(MULTIPLIER * cp_eff)) - 1
    return max(-1.0, min(1.0, wc))


def win_probability_white(cp: Optional[int] = None, mate: Optional[int] = None) -> float:
    return 0.5 + 0.5 * winning_chances(cp, mate)


def classify_win_drop(
    before: Tuple[Optional[int], Optional[int]],
    after: Tuple[Optional[int], Optional[int]],
    fine: float = FINE,
    inaccuracy: float = INACCURACY,
) -> Tuple[float, str]:
    drop = max(0.0, win_probability_white(*before) - win_probability_white(*after))
    if drop > inaccuracy:
        band = "mistake"
    elif drop > fine:
        band = "inaccuracy"
    else:
        band = "fine"
    return drop, band
