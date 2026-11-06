"""Spanish chess notation (EDAMI / Informator style) → English SAN."""

from __future__ import annotations

import re

PIECE = {"C": "N", "A": "B", "D": "Q", "T": "R", "R": "K"}
PROMO = {"C": "N", "A": "B", "D": "Q", "T": "R", "R": "K", "N": "N", "B": "B", "Q": "Q"}

SAN_RE = re.compile(
    r"""
    (?:(?P<num>\d{1,3})(?P<dots>\.{1,3})\s*)?
    (?P<san>
        [O0]-[O0](?:-[O0])?[+#]?
        | [CADTR][a-h1-8]?x?[a-h][1-8](?:=[CADTRQBNR])?[+#]?
        | [a-h]x[a-h][1-8](?:=[CADTRQBNR])?[+#]?
        | [a-h][1-8](?:=[CADTRQBNR])?[+#]?
    )
    """,
    re.VERBOSE,
)

RESULT_RE = re.compile(r"(1-0|0-1|1/2-1/2|1–0|0–1)")


def spanish_to_english(san: str) -> str:
    s = san.strip().replace("0-0-0", "O-O-O").replace("0-0", "O-O")
    s = s.replace("–", "-")
    if s.startswith(("O-O", "o-o")):
        return s.replace("o", "O")
    if s and s[0] in PIECE:
        s = PIECE[s[0]] + s[1:]
    if "=" in s:
        head, eq, rest = s.partition("=")
        if rest and rest[0] in PROMO:
            s = head + eq + PROMO[rest[0]] + rest[1:]
    return s


def looks_like_san(token: str) -> bool:
    return bool(SAN_RE.fullmatch(token.strip()) or SAN_RE.match(token.strip()))
