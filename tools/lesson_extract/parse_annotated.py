"""Turn EDAMI annotated Spanish games into a clickable move tree with FEN per ply."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Optional

import chess

from spanish_san import RESULT_RE, SAN_RE, spanish_to_english

START_FEN = chess.STARTING_FEN
HEADER_LINE = re.compile(r"^EDAMI - Pack de Aperturas:.*$", re.M)
PAGE_ONLY = re.compile(r"^\s*\d+\s*$", re.M)
CLASE_RE = re.compile(r"Clase\s*#\s*(\d+)\s*[:.]?\s*(.*)")
# Player names in this pack look like "Almasi, Z" — not "Suisse - Polonia".
_PLAYER = r"[A-ZÁÉÍÓÚÑ][^,\n]{0,45},\s*[A-ZÁÉÍÓÚÑ][A-Za-zÁÉÍÓÚÑáéíóúñ.\s]{0,24}"
GAME_HEAD_RE = re.compile(
    rf"^(?:\(\d+\)\s*)?({_PLAYER})\s+-\s+({_PLAYER})\s*\.?$",
    re.M,
)
COMPLEMENTARY_RE = re.compile(r"Partidas\s+Complementarias\s*:", re.I)
OPENING_RE = re.compile(r"\b1\s*\.\s*[a-hO0CADTR]")


@dataclass
class Node:
    id: str
    san: str
    uci: str
    fen_after: str
    parent_id: Optional[str]
    children: list[str] = field(default_factory=list)
    comment: str = ""
    ply: int = 0

    def as_dict(self) -> dict[str, Any]:
        d: dict[str, Any] = {
            "id": self.id,
            "san": self.san,
            "uci": self.uci,
            "fenAfter": self.fen_after,
            "parentId": self.parent_id,
            "children": self.children,
            "ply": self.ply,
        }
        if self.comment:
            d["comment"] = self.comment
        return d


@dataclass
class Inline:
    type: str
    text: str = ""
    node_id: str = ""

    def as_dict(self) -> dict[str, Any]:
        if self.type == "move":
            return {"type": "move", "nodeId": self.node_id}
        return {"type": self.type, "text": self.text}


def strip_running_heads(text: str) -> str:
    text = text.replace("…", "...")
    text = re.sub(r"\n===== PAGE \d+ =====\n+", "\n", text)
    text = HEADER_LINE.sub("", text)
    lines = []
    for line in text.splitlines():
        if PAGE_ONLY.match(line):
            continue
        lines.append(line)
    return "\n".join(lines)


def normalize_game_text(text: str) -> str:
    text = text.replace("…", "...")
    # "Calvia (ol), 20041.e4" → year then move 1
    text = re.sub(r"([12]\d{3})(1\.)", r"\1 \2", text)
    return text


def split_clases(full_text: str) -> list[tuple[int, str, str]]:
    """Return (number, title, body) for each Clase. Drops the TOC preamble."""
    text = strip_running_heads(full_text)
    matches = list(CLASE_RE.finditer(text))
    last: dict[int, re.Match[str]] = {}
    for m in matches:
        last[int(m.group(1))] = m
    ordered = sorted(last.values(), key=lambda m: m.start())
    out: list[tuple[int, str, str]] = []
    for i, m in enumerate(ordered):
        num = int(m.group(1))
        title = (m.group(2) or "").strip().split("\n")[0].strip(" .")
        title = re.split(r"\s{2,}|\.\s+[A-Z]", title)[0].strip(" .")
        if title.lower().endswith((" con", " de", " la", " en")):
            nxt = text[m.end() : m.end() + 80].split("\n")[0].strip(" .")
            if nxt and not nxt.startswith("Clase") and len(nxt) < 60:
                title = f"{title} {nxt}".strip(" .")
        if len(title) > 80:
            title = title[:80].rsplit(" ", 1)[0]
        end = ordered[i + 1].start() if i + 1 < len(ordered) else len(text)
        body = text[m.end() : end].strip()
        if len(body) < 80 and i < len(ordered) - 1:
            continue
        out.append((num, title or f"Clase {num}", body))
    return out


def _try_move(board: chess.Board, spanish_san: str) -> Optional[chess.Move]:
    eng = spanish_to_english(spanish_san)
    try:
        return board.parse_san(eng)
    except ValueError:
        try:
            return board.parse_san(eng.replace("?", "").replace("!", ""))
        except ValueError:
            return None


def _matching_pair(text: str, start: int, open_ch: str, close_ch: str) -> int:
    depth = 0
    for j in range(start, len(text)):
        if text[j] == open_ch:
            depth += 1
        elif text[j] == close_ch:
            depth -= 1
            if depth == 0:
                return j
    return len(text)


class TreeBuilder:
    """Number-addressed PGN-like tree. `N.` is White's Nth, `N...` is Black's Nth."""

    def __init__(self, start_fen: str = START_FEN) -> None:
        self.start_fen = start_fen
        self.nodes: dict[str, Node] = {}
        self.mainline: list[str] = []
        self.stack: list[list[str]] = [[]]
        self.n = 0
        self.needs_review = False
        self.failures: list[str] = []

    def _new_id(self) -> str:
        self.n += 1
        return f"n{self.n}"

    @property
    def path(self) -> list[str]:
        return self.stack[-1]

    @property
    def cursor(self) -> Optional[str]:
        return self.path[-1] if self.path else None

    def _board_at(self, node_id: Optional[str]) -> chess.Board:
        if not node_id:
            return chess.Board(self.start_fen)
        return chess.Board(self.nodes[node_id].fen_after)

    def _path_to(self, node_id: Optional[str]) -> list[str]:
        if not node_id:
            return []
        chain: list[str] = []
        cur: Optional[str] = node_id
        while cur:
            chain.append(cur)
            cur = self.nodes[cur].parent_id
        chain.reverse()
        return chain

    def _parent_for(self, move_number: int, black: bool) -> Optional[str]:
        """Node after which this numbered ply is played, searching current then ancestor paths."""
        parent_ply = move_number * 2 - 1 if black else move_number * 2 - 2
        if parent_ply <= 0:
            return None
        for path in reversed(self.stack):
            if parent_ply <= len(path):
                return path[parent_ply - 1]
        # Last resort: any node on the tree at that ply that is an ancestor of cursor.
        cursor_path = self._path_to(self.cursor)
        if parent_ply <= len(cursor_path):
            return cursor_path[parent_ply - 1]
        return None

    def _reuse_child(self, parent_id: Optional[str], san: str) -> Optional[Node]:
        if parent_id:
            for cid in self.nodes[parent_id].children:
                if self.nodes[cid].san == san:
                    return self.nodes[cid]
            return None
        for node in self.nodes.values():
            if node.parent_id is None and node.san == san:
                return node
        return None

    def _install(self, parent_id: Optional[str], node: Node, on_main: bool) -> None:
        if parent_id:
            if node.id not in self.nodes[parent_id].children:
                self.nodes[parent_id].children.append(node.id)
        new_path = self._path_to(parent_id) + [node.id]
        self.stack[-1] = new_path
        if on_main and len(self.stack) == 1:
            ply = node.ply
            if ply <= len(self.mainline):
                self.mainline = self.mainline[: ply - 1] + [node.id]
            elif (not self.mainline and parent_id is None) or (
                self.mainline and self.mainline[-1] == parent_id
            ):
                self.mainline.append(node.id)

    def apply_numbered(self, san: str, move_number: int, black: bool) -> Optional[Node]:
        parent_ply = move_number * 2 - 1 if black else move_number * 2 - 2
        parent = self._parent_for(move_number, black)
        if parent_ply > 0 and parent is None:
            self.needs_review = True
            self.failures.append(f"{move_number}{'...' if black else '.'}{san}")
            return None
        board = self._board_at(parent)
        want_white = not black
        if (board.turn == chess.WHITE) != want_white:
            self.needs_review = True
            self.failures.append(f"{move_number}{ '...' if black else '.' }{san}")
            return None
        existing = self._reuse_child(parent, san)
        if existing:
            # Jump the cursor only. Restating 1.e4 or 1...c6 later in a theory
            # chapter must not slice the already-recorded main line.
            self.stack[-1] = self._path_to(existing.id)
            return existing
        move = _try_move(board, san)
        if move is None:
            self.needs_review = True
            self.failures.append(san)
            return None
        board.push(move)
        node = Node(
            id=self._new_id(),
            san=san,
            uci=move.uci(),
            fen_after=board.fen(),
            parent_id=parent,
            ply=move_number * 2 if black else move_number * 2 - 1,
        )
        self.nodes[node.id] = node
        self._install(parent, node, on_main=True)
        return node

    def apply_unnumbered(self, san: str) -> Optional[Node]:
        parent = self.cursor
        board = self._board_at(parent)
        existing = self._reuse_child(parent, san)
        if existing:
            self.stack[-1] = self._path_to(existing.id)
            return existing
        move = _try_move(board, san)
        if move is None:
            return None
        board.push(move)
        ply = (self.nodes[parent].ply + 1) if parent else 1
        node = Node(
            id=self._new_id(),
            san=san,
            uci=move.uci(),
            fen_after=board.fen(),
            parent_id=parent,
            ply=ply,
        )
        self.nodes[node.id] = node
        self._install(parent, node, on_main=True)
        return node

    def push_line(self) -> None:
        self.stack.append(list(self.path))

    def pop_line(self) -> None:
        if len(self.stack) <= 1:
            return
        inner = self.stack.pop()
        outer = self.stack[-1]
        if len(inner) > len(outer) and inner[: len(outer)] == outer:
            self.stack[-1] = inner
            if len(self.stack) == 1:
                self.mainline = list(inner)

    def add_comment(self, text: str) -> None:
        if not text.strip() or not self.cursor:
            return
        node = self.nodes[self.cursor]
        extra = text.strip()
        node.comment = (node.comment + " " + extra).strip() if node.comment else extra


def _plausible_move(san: str) -> bool:
    return san not in {"a", "b", "c", "d", "e", "f", "g", "h"}


def _has_san_token(text: str) -> bool:
    for m in SAN_RE.finditer(text):
        if m.group("num") and _plausible_move(m.group("san")):
            return True
    return False


def _parse_stream(text: str, tree: TreeBuilder, inlines: list[Inline]) -> None:
    i = 0
    expect_reply = False
    buf: list[str] = []

    def flush() -> None:
        if buf:
            inlines.append(Inline("text", text="".join(buf)))
            buf.clear()

    def emit(chunk: str) -> None:
        if chunk:
            buf.append(chunk)

    while i < len(text):
        ch = text[i]
        if ch == "[":
            end = _matching_pair(text, i, "[", "]")
            inner = text[i + 1 : end]
            flush()
            emit("[")
            flush()
            if _has_san_token(inner):
                tree.push_line()
                _parse_stream(inner, tree, inlines)
                tree.pop_line()
            else:
                tree.add_comment(inner)
                inlines.append(Inline("text", text=inner))
            emit("]")
            i = end + 1 if end < len(text) else len(text)
            continue
        if ch == "(":
            end = _matching_pair(text, i, "(", ")")
            inner = text[i + 1 : end]
            flush()
            emit("(")
            flush()
            if _has_san_token(inner):
                tree.push_line()
                _parse_stream(inner, tree, inlines)
                tree.pop_line()
            else:
                inlines.append(Inline("text", text=inner))
            emit(")")
            i = end + 1 if end < len(text) else len(text)
            continue

        m_res = RESULT_RE.match(text, i)
        if m_res and (i == 0 or not text[i - 1].isalnum()):
            flush()
            inlines.append(Inline("result", text=m_res.group(1).replace("–", "-")))
            i = m_res.end()
            continue

        m = SAN_RE.match(text, i)
        if m and _plausible_move(m.group("san")):
            numbered = bool(m.group("num"))
            dots = m.group("dots") or ""
            san = m.group("san")
            if numbered or expect_reply:
                prefix = text[i : m.start("san")]
                if prefix:
                    emit(prefix)
                flush()
                if numbered:
                    node = tree.apply_numbered(san, int(m.group("num")), black=dots == "...")
                else:
                    node = tree.apply_unnumbered(san)
                if node:
                    inlines.append(Inline("move", node_id=node.id))
                    expect_reply = (numbered and dots == ".") or (
                        not numbered and node.ply % 2 == 1
                    )
                else:
                    emit(san)
                    expect_reply = False
                i = m.end()
                continue
        emit(text[i])
        i += 1
    flush()


def parse_game_body(body: str, start_fen: str = START_FEN) -> tuple[TreeBuilder, list[Inline], Optional[str]]:
    text = normalize_game_text(body)
    tree = TreeBuilder(start_fen)
    inlines: list[Inline] = []
    _parse_stream(text, tree, inlines)
    inlines = _coalesce(inlines)
    result: Optional[str] = None
    for part in inlines:
        if part.type == "result":
            result = part.text
            break
    return tree, inlines, result


def _coalesce(inlines: list[Inline]) -> list[Inline]:
    out: list[Inline] = []
    for part in inlines:
        if part.type == "text" and out and out[-1].type == "text":
            out[-1].text += part.text
        else:
            out.append(part)
    return [p for p in out if not (p.type == "text" and p.text == "")]


def detect_games(chapter_body: str) -> list[tuple[str, str, str, str]]:
    """Return list of (white, black, event, game_body)."""
    text = chapter_body
    heads = list(GAME_HEAD_RE.finditer(text))
    games: list[tuple[str, str, str, str]] = []
    for i, m in enumerate(heads):
        white, black = m.group(1).strip().rstrip("."), m.group(2).strip().rstrip(".")
        after = text[m.end() :].lstrip("\n")
        event_line, _, rest = after.partition("\n")
        event = event_line.strip()
        if event.startswith("Clase #") or GAME_HEAD_RE.match(event):
            event = ""
            rest = after
        end = heads[i + 1].start() if i + 1 < len(heads) else len(text)
        body = text[m.end() : end]
        lines = body.splitlines()
        if event and lines and lines[0].strip() == event:
            body = "\n".join(lines[1:])
        if not OPENING_RE.search(body):
            continue
        games.append((white, black, event, body.strip()))
    return games


def _split_complementary(body: str) -> tuple[Optional[str], str]:
    m = COMPLEMENTARY_RE.search(body)
    if not m:
        return None, body
    return body[: m.start()].strip(), body[m.end() :].strip()


def _as_game_block(
    block_id: str,
    white: str,
    black: str,
    gbody: str,
    event: str = "",
) -> dict[str, Any]:
    tree, inlines, result = parse_game_body(gbody)
    block: dict[str, Any] = {
        "type": "game",
        "id": block_id,
        "white": white,
        "black": black,
        "startFen": tree.start_fen,
        "nodes": {k: v.as_dict() for k, v in tree.nodes.items()},
        "mainline": tree.mainline,
        "body": [p.as_dict() for p in inlines],
    }
    if event:
        block["event"] = event
    if result:
        block["result"] = result
    if tree.needs_review:
        block["needsReview"] = True
    return block


def _as_prose_block(block_id: str, text: str) -> dict[str, Any]:
    return {
        "type": "prose",
        "id": block_id,
        "inlines": [{"type": "text", "text": text.strip()}],
    }


def chapter_to_blocks(number: int, title: str, body: str, draft: bool) -> dict[str, Any]:
    blocks: list[dict[str, Any]] = []
    theory_src, games_src = _split_complementary(body)

    if theory_src is not None:
        if OPENING_RE.search(theory_src):
            blocks.append(
                _as_game_block(f"c{number}-theory", "Teoría", title, theory_src)
            )
        elif theory_src:
            blocks.append(_as_prose_block(f"c{number}-pre", theory_src))
        games = detect_games(games_src)
    else:
        games = detect_games(body)
        first = GAME_HEAD_RE.search(body)
        if not games:
            if OPENING_RE.search(body):
                blocks.append(_as_game_block(f"c{number}-theory", "Teoría", title, body))
            else:
                blocks.append(_as_prose_block(f"c{number}-p1", body))
            return {
                "id": f"clase-{number}",
                "number": number,
                "title": title,
                "draft": draft,
                "blocks": blocks,
            }
        if first and first.start() > 40:
            preamble = body[: first.start()].strip()
            if preamble and OPENING_RE.search(preamble):
                blocks.append(
                    _as_game_block(f"c{number}-theory", "Teoría", title, preamble)
                )
            elif preamble:
                blocks.append(_as_prose_block(f"c{number}-pre", preamble))

    for gi, (white, black, event, gbody) in enumerate(games, start=1):
        blocks.append(_as_game_block(f"c{number}-g{gi}", white, black, gbody, event))
    if not blocks:
        blocks.append(_as_prose_block(f"c{number}-p1", body))
    return {
        "id": f"clase-{number}",
        "number": number,
        "title": title,
        "draft": draft,
        "blocks": blocks,
    }
