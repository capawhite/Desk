from __future__ import annotations

import json
from collections import Counter, defaultdict
from datetime import datetime, timezone
from typing import Dict, List, Optional

from fastapi import APIRouter, Request
from pydantic import BaseModel

from app import catalog

router = APIRouter(prefix="/v1/stats", tags=["stats"])


class TagStat(BaseModel):
    tag: str
    cards: int
    repeated_mistakes: int
    lapses: int
    reps: int
    avg_winpct_loss: float = 0.0
    max_winpct_loss: float = 0.0
    due_review: int = 0


class RepeatedCard(BaseModel):
    id: str
    fen: str
    side_to_move: str
    move_number: int
    played_line: List[str]
    best_line: List[str]
    severity: Optional[str]
    tags: List[str]
    repeated_mistake_count: int
    preferred_mode: str


class StatsOut(BaseModel):
    total_cards: int
    due_review: int
    due_improve: int
    by_severity: Dict[str, int]
    by_mode: Dict[str, int]
    by_tag: List[TagStat]
    weak_tags: List[TagStat]
    repeated_mistakes: List[RepeatedCard]
    total_repeated_mistake_events: int


def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


@router.get("", response_model=StatsOut)
def get_stats(request: Request):
    now = datetime.now(timezone.utc)
    rows = catalog.visible_cards(catalog.session_id_from(request))
    total = len(rows)
    due_review = 0
    due_improve = 0
    by_severity: Counter = Counter()
    by_mode: Counter = Counter()
    tag_cards: Dict[str, int] = defaultdict(int)
    tag_repeated: Dict[str, int] = defaultdict(int)
    tag_lapses: Dict[str, int] = defaultdict(int)
    tag_reps: Dict[str, int] = defaultdict(int)
    tag_loss_sum: Dict[str, float] = defaultdict(float)
    tag_loss_n: Dict[str, int] = defaultdict(int)
    tag_loss_max: Dict[str, float] = defaultdict(float)
    tag_due_review: Dict[str, int] = defaultdict(int)
    repeated_list: List[RepeatedCard] = []
    total_rep_events = 0

    for c in rows:
        sev = c.severity or "unknown"
        by_severity[sev] += 1
        by_mode[c.preferred_mode or "review"] += 1
        due_at = _as_utc(c.due_at)
        due = due_at is None or due_at <= now
        preferred = c.preferred_mode or "review"
        if due:
            if preferred == "review":
                due_review += 1
            elif preferred == "improve":
                due_improve += 1
        tags = json.loads(c.tags_json or "[]")
        rep = c.repeated_mistake_count or 0
        total_rep_events += rep
        loss = float(c.winpct_loss) if c.winpct_loss is not None else None
        for t in tags:
            tag_cards[t] += 1
            tag_repeated[t] += rep
            tag_lapses[t] += c.lapses or 0
            tag_reps[t] += c.reps or 0
            if loss is not None:
                tag_loss_sum[t] += loss
                tag_loss_n[t] += 1
                if loss > tag_loss_max[t]:
                    tag_loss_max[t] = loss
            if due and preferred == "review":
                tag_due_review[t] += 1
        if rep > 0:
            repeated_list.append(
                RepeatedCard(
                    id=c.id,
                    fen=c.fen,
                    side_to_move=c.side_to_move,
                    move_number=c.move_number,
                    played_line=json.loads(c.played_line_json or "[]"),
                    best_line=json.loads(c.best_line_json or "[]"),
                    severity=c.severity,
                    tags=tags,
                    repeated_mistake_count=rep,
                    preferred_mode=c.preferred_mode,
                )
            )

    by_tag = [
        TagStat(
            tag=t,
            cards=tag_cards[t],
            repeated_mistakes=tag_repeated[t],
            lapses=tag_lapses[t],
            reps=tag_reps[t],
            avg_winpct_loss=round(tag_loss_sum[t] / tag_loss_n[t], 2) if tag_loss_n[t] else 0.0,
            max_winpct_loss=round(tag_loss_max[t], 2) if tag_loss_n[t] else 0.0,
            due_review=tag_due_review[t],
        )
        for t in sorted(tag_cards.keys())
    ]
    weak_tags = sorted(
        by_tag,
        key=lambda x: (x.avg_winpct_loss, x.repeated_mistakes + x.lapses, x.cards),
        reverse=True,
    )[:8]
    repeated_list.sort(key=lambda x: x.repeated_mistake_count, reverse=True)

    return StatsOut(
        total_cards=total,
        due_review=due_review,
        due_improve=due_improve,
        by_severity=dict(by_severity),
        by_mode=dict(by_mode),
        by_tag=by_tag,
        weak_tags=weak_tags,
        repeated_mistakes=repeated_list[:20],
        total_repeated_mistake_events=total_rep_events,
    )
