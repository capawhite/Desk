"""Refresh tactic tags on stored cards using the Lichess puzzle tagger."""

from __future__ import annotations

import json

from app.db import SessionLocal
from app.models import Card
from app.tagging.lichess_adapt import _HOMEMADE_MOTIFS, lichess_themes, reference_available
from app.tagging.motifs import motif_tags


def backfill_motif_tags() -> int:
    db = SessionLocal()
    changed = 0
    use_lichess = reference_available()
    try:
        for card in db.query(Card).all():
            try:
                best = json.loads(card.best_line_json or "[]")
                tags = json.loads(card.tags_json or "[]")
            except json.JSONDecodeError:
                continue
            if not best:
                continue
            if use_lichess:
                cp = card.eval_before_cp
                if card.eval_before_mate:
                    cp = 100000 if card.eval_before_mate > 0 else -100000
                extra = lichess_themes(card.fen, best, cp)
                kept = [tag for tag in tags if tag not in _HOMEMADE_MOTIFS and tag != "lichess_ref"]
            else:
                extra = motif_tags(card.fen, best[0])
                kept = tags
            merged = list(dict.fromkeys([*kept, *extra]))
            if merged != tags:
                card.tags_json = json.dumps(merged)
                changed += 1
        if changed:
            db.commit()
        return changed
    finally:
        db.close()
