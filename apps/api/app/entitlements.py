"""Access tiers: guest / registered / member."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from app import config
from app.auth_store import get_account, linked_account_id

Tier = Literal["guest", "registered", "member"]


@dataclass(frozen=True)
class TierLimits:
    personal_cards: int
    imports_per_day: int


@dataclass(frozen=True)
class Entitlements:
    member_bonuses: bool


def member_group_ids() -> set[int]:
    raw = config.PRESTASHOP_MEMBER_GROUP_IDS
    out: set[int] = set()
    for part in raw.split(","):
        part = part.strip()
        if not part:
            continue
        try:
            out.add(int(part))
        except ValueError:
            continue
    return out


def tier_from_group_ids(group_ids: set[int] | list[int] | None) -> Tier:
    """Registered customer → member if any configured group matches."""
    if not group_ids:
        return "registered"
    members = member_group_ids()
    if members and members.intersection({int(g) for g in group_ids}):
        return "member"
    return "registered"


def parse_group_ids_csv(raw: str | None) -> set[int]:
    if not raw:
        return set()
    out: set[int] = set()
    for part in str(raw).replace("[", "").replace("]", "").split(","):
        part = part.strip().strip('"').strip("'")
        if not part:
            continue
        try:
            out.add(int(part))
        except ValueError:
            continue
    return out


def limits_for(tier: Tier) -> TierLimits:
    if tier == "guest":
        return TierLimits(
            personal_cards=config.TIER_GUEST_MAX_CARDS,
            imports_per_day=config.TIER_GUEST_IMPORTS_PER_DAY,
        )
    if tier == "member":
        return TierLimits(
            personal_cards=config.TIER_MEMBER_MAX_CARDS,
            imports_per_day=config.TIER_MEMBER_IMPORTS_PER_DAY,
        )
    return TierLimits(
        personal_cards=config.TIER_REGISTERED_MAX_CARDS,
        imports_per_day=config.TIER_REGISTERED_IMPORTS_PER_DAY,
    )


def entitlements_for(tier: Tier) -> Entitlements:
    return Entitlements(member_bonuses=tier == "member")


def tier_for_account(
    *,
    authenticated: bool,
    group_ids: set[int] | None = None,
) -> Tier:
    if not authenticated:
        return "guest"
    return tier_from_group_ids(group_ids)


def tier_for_session(session_id: str) -> Tier:
    account_id = linked_account_id(session_id)
    if not account_id:
        return "guest"
    account = get_account(account_id)
    if account is None:
        return "guest"
    groups = parse_group_ids_csv(getattr(account, "prestashop_group_ids", None))
    return tier_from_group_ids(groups)


def limits_for_session(session_id: str) -> TierLimits:
    return limits_for(tier_for_session(session_id))
