"""Server-side board PNG for WhatsApp Open Graph previews."""

from __future__ import annotations

import io
import math
from typing import Optional

import chess
from PIL import Image, ImageDraw, ImageFont

LIGHT = (232, 220, 200)  # #e8dcc8
DARK = (107, 143, 113)  # #6b8f71
HIGHLIGHT_FROM = (246, 224, 140, 160)
HIGHLIGHT_TO = (246, 200, 90, 180)
ARROW = (212, 168, 92, 220)
CAPTION_BG = (28, 32, 28)
CAPTION_FG = (245, 240, 230)
BOARD_PX = 1000
CAPTION_H = 120
MARGIN = 40

# Unicode chess figures (work with most system fonts).
_PIECE_CHAR = {
    "K": "♔",
    "Q": "♕",
    "R": "♖",
    "B": "♗",
    "N": "♘",
    "P": "♙",
    "k": "♚",
    "q": "♛",
    "r": "♜",
    "b": "♝",
    "n": "♞",
    "p": "♟",
}


def _font(size: int) -> ImageFont.ImageFont:
    for path in (
        "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
        "/System/Library/Fonts/Apple Symbols.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/freefont/FreeSerif.ttf",
        "/usr/share/fonts/truetype/noto/NotoSansSymbols2-Regular.ttf",
    ):
        try:
            return ImageFont.truetype(path, size=size)
        except OSError:
            continue
    return ImageFont.load_default()


def _caption_font(size: int) -> ImageFont.ImageFont:
    for path in (
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ):
        try:
            return ImageFont.truetype(path, size=size)
        except OSError:
            continue
    return ImageFont.load_default()


def _sq_to_xy(square: str, orientation: str, sq: int) -> tuple[float, float]:
    file_i = ord(square[0]) - ord("a")
    rank_i = int(square[1]) - 1
    if orientation == "white":
        col, row = file_i, 7 - rank_i
    else:
        col, row = 7 - file_i, rank_i
    return (MARGIN + col * sq + sq / 2, MARGIN + row * sq + sq / 2)


def _draw_arrow(
    draw: ImageDraw.ImageDraw,
    x0: float,
    y0: float,
    x1: float,
    y1: float,
    width: float = 18,
) -> None:
    angle = math.atan2(y1 - y0, x1 - x0)
    # Shorten so arrow tip sits inside destination square.
    shorten = 28
    x1s = x1 - shorten * math.cos(angle)
    y1s = y1 - shorten * math.sin(angle)
    draw.line([(x0, y0), (x1s, y1s)], fill=ARROW, width=int(width))
    head = 36
    left = (
        x1s - head * math.cos(angle - 0.45),
        y1s - head * math.sin(angle - 0.45),
    )
    right = (
        x1s - head * math.cos(angle + 0.45),
        y1s - head * math.sin(angle + 0.45),
    )
    draw.polygon([(x1s, y1s), left, right], fill=ARROW)


def render_move_png(
    *,
    fen: str,
    from_sq: Optional[str],
    to_sq: Optional[str],
    white_name: str,
    black_name: str,
    caption: str,
    orientation: str = "white",
) -> bytes:
    width = BOARD_PX + MARGIN * 2
    height = BOARD_PX + MARGIN * 2 + CAPTION_H
    img = Image.new("RGBA", (width, height), (*CAPTION_BG, 255))
    draw = ImageDraw.Draw(img, "RGBA")

    sq = BOARD_PX // 8
    piece_font = _font(int(sq * 0.72))

    board = chess.Board(fen)
    for row in range(8):
        for col in range(8):
            if orientation == "white":
                file_i, rank_i = col, 7 - row
            else:
                file_i, rank_i = 7 - col, row
            sq_name = chess.square_name(chess.square(file_i, rank_i))

            x0 = MARGIN + col * sq
            y0 = MARGIN + row * sq
            # a1 is dark when viewed from white; (file+rank) even => dark.
            is_dark = (file_i + rank_i) % 2 == 0
            color = DARK if is_dark else LIGHT
            draw.rectangle([x0, y0, x0 + sq, y0 + sq], fill=color)

            if from_sq and sq_name == from_sq:
                draw.rectangle([x0, y0, x0 + sq, y0 + sq], fill=HIGHLIGHT_FROM)
            if to_sq and sq_name == to_sq:
                draw.rectangle([x0, y0, x0 + sq, y0 + sq], fill=HIGHLIGHT_TO)

            piece = board.piece_at(chess.parse_square(sq_name))
            if piece:
                ch = _PIECE_CHAR[piece.symbol()]
                fill = (20, 20, 20) if piece.color == chess.BLACK else (250, 250, 250)
                outline = (250, 250, 250) if piece.color == chess.BLACK else (30, 30, 30)
                bbox = draw.textbbox((0, 0), ch, font=piece_font)
                tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
                tx = x0 + (sq - tw) / 2 - bbox[0]
                ty = y0 + (sq - th) / 2 - bbox[1] - sq * 0.04
                for dx, dy in ((-2, 0), (2, 0), (0, -2), (0, 2)):
                    draw.text((tx + dx, ty + dy), ch, font=piece_font, fill=outline)
                draw.text((tx, ty), ch, font=piece_font, fill=fill)

    if from_sq and to_sq:
        ax0, ay0 = _sq_to_xy(from_sq, orientation, sq)
        ax1, ay1 = _sq_to_xy(to_sq, orientation, sq)
        _draw_arrow(draw, ax0, ay0, ax1, ay1)

    bar_y = MARGIN * 2 + BOARD_PX
    draw.rectangle([0, bar_y, width, height], fill=(*CAPTION_BG, 255))
    title_font = _caption_font(42)
    sub_font = _caption_font(34)
    title = f"{white_name} vs {black_name}"
    draw.text((MARGIN, bar_y + 18), title, font=title_font, fill=CAPTION_FG)
    draw.text((MARGIN, bar_y + 68), caption, font=sub_font, fill=(212, 168, 92))

    buf = io.BytesIO()
    img.convert("RGB").save(buf, format="PNG", optimize=True)
    return buf.getvalue()
