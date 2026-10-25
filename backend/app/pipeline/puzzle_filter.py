"""Which study cards are hard enough to export as Relaxed puzzles.

GRC cards include excellents and hanging-piece freebies for Review. Those are
fine as flashcards but make trivial puzzle sets. This gate mirrors the spirit of
Lichess puzzler uniqueness: prefer forced tactics (mistakes/blunders/brilliants)
with a clear best move and a multi-ply solution when possible.
"""

from __future__ import annotations

from typing import Any, Mapping, Optional, Sequence

# Study severities that can become puzzles (not excellent/good "I found it" cards).
PUZZLE_SEVERITIES = frozenset({"mistake", "blunder", "brilliant"})

# findability already folds MultiPV gap + checks/captures (see detect.findability_score).
MIN_PUZZLE_FINDABILITY = 0.35
# Require a real swing for error cards (win% points).
MIN_PUZZLE_WINPCT_LOSS = 15.0
# Prefer multi-move tactics; mates may be shorter.
MIN_PUZZLE_LINE_PLIES = 3
# Already crushing positions make "find the only move" too easy.
MAX_PUZZLE_WINPCT_BEFORE = 85.0

_TRIVIAL_TAGS = frozenset(
    {
        "hangingpiece",
        "hanging_piece",
        "capture",
        "quietmove",
        "quiet_move",
        "opening",
        "excellent",
        "good",
    }
)


def _tags(raw: Any) -> list[str]:
    if raw is None:
        return []
    if isinstance(raw, str):
        try:
            import json

            parsed = json.loads(raw)
            raw = parsed if isinstance(parsed, list) else []
        except Exception:
            return []
    if not isinstance(raw, (list, tuple)):
        return []
    return [str(t) for t in raw]


def _best_line(raw: Any) -> list[str]:
    if raw is None:
        return []
    if isinstance(raw, str):
        try:
            import json

            parsed = json.loads(raw)
            raw = parsed if isinstance(parsed, list) else []
        except Exception:
            return []
    if not isinstance(raw, (list, tuple)):
        return []
    return [u for u in raw if isinstance(u, str) and len(u) >= 4]


def _f(value: Any) -> Optional[float]:
    if value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def is_mate_theme(tags: Sequence[str]) -> bool:
    lowered = {t.lower() for t in tags}
    if any("mate" in t for t in lowered):
        return True
    return False


def is_puzzle_worthy(
    *,
    severity: Optional[str],
    best_line: Sequence[str],
    tags: Sequence[str] | None = None,
    findability: Optional[float] = None,
    winpct_loss: Optional[float] = None,
    winpct_before: Optional[float] = None,
) -> bool:
    """Return True when this card should become a solve puzzle."""
    sev = (severity or "").lower().strip()
    if sev not in PUZZLE_SEVERITIES:
        return False

    line = [u for u in best_line if u]
    if not line:
        return False

    tag_list = list(tags or [])
    mate = is_mate_theme(tag_list)
    find = _f(findability)
    # Prefer multi-ply tactics; allow 2-ply for sharp blunders/brilliants with a clear only-move.
    if len(line) < MIN_PUZZLE_LINE_PLIES and not mate:
        if not (len(line) >= 2 and sev in ("blunder", "brilliant") and (find is None or find >= 0.5)):
            return False

    if find is not None and find < MIN_PUZZLE_FINDABILITY:
        return False

    if sev in ("mistake", "blunder"):
        loss = _f(winpct_loss)
        if loss is not None and loss < MIN_PUZZLE_WINPCT_LOSS:
            return False
        before = _f(winpct_before)
        if before is not None and before > MAX_PUZZLE_WINPCT_BEFORE:
            # Already winning — Lichess skips these; hanging queens while +5 are trivial.
            if not mate:
                return False

    lowered = {t.lower() for t in tag_list}
    if lowered & _TRIVIAL_TAGS and len(line) <= 2 and not mate:
        # One-move hanging-piece takes without mate theme.
        if find is None or find < 0.55:
            return False

    return True


def card_mapping_is_puzzle_worthy(card: Mapping[str, Any]) -> bool:
    """Accept ORM-ish / JSON card dicts from demo seed, API, or deck export."""
    severity = card.get("severity")
    best = card.get("best_line")
    if best is None:
        best = card.get("best_line_json")
    tags = card.get("tags")
    if tags is None:
        tags = card.get("tags_json")
    return is_puzzle_worthy(
        severity=str(severity) if severity is not None else None,
        best_line=_best_line(best),
        tags=_tags(tags),
        findability=_f(card.get("findability_score") if "findability_score" in card else card.get("findability")),
        winpct_loss=_f(card.get("winpct_loss")),
        winpct_before=_f(card.get("winpct_before")),
    )
