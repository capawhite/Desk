#!/usr/bin/env python3
"""Extract an EDAMI-style chess PDF into an ArticleLesson JSON.

Example:
  python tools/lesson_extract/extract_pdf.py \\
      --pdf /path/to/CaroKannAvance.pdf \\
      --out web/src/lib/lesson/caroAvanceLesson.json
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from parse_annotated import chapter_to_blocks, split_clases  # noqa: E402

SWIFT = r"""
import Foundation
import PDFKit
let path = CommandLine.arguments[1]
guard let doc = PDFDocument(url: URL(fileURLWithPath: path)) else {
    fputs("failed to open\n", stderr)
    exit(1)
}
if doc.isLocked { _ = doc.unlock(withPassword: "") }
var parts: [String] = []
for i in 0..<doc.pageCount {
    let t = doc.page(at: i)?.string ?? ""
    parts.append("\n===== PAGE \(i+1) =====\n\n" + t)
}
print(parts.joined(separator: "\n"))
"""


def pdf_text(pdf: Path) -> str:
    with tempfile.NamedTemporaryFile("w", suffix=".swift", delete=False) as fh:
        fh.write(SWIFT)
        swift_path = fh.name
    try:
        proc = subprocess.run(
            ["xcrun", "swift", swift_path, str(pdf)],
            check=True,
            capture_output=True,
            text=True,
        )
        return proc.stdout
    finally:
        Path(swift_path).unlink(missing_ok=True)


def try_ocr_fen(_image_path: Path) -> str | None:
    """Optional diagram OCR — skipped unless 2d-chess-ocr extras are installed."""
    return None


# Default tabia for Caro-Kann Advance pack (page-1 diagram): 1.e4 c6 2.d4 d5 3.e5.
CARO_INITIAL_FEN = "rnbqkbnr/pp2pppp/2p5/3pP3/3P4/8/PPP2PPP/RNBQKBNR b KQkq - 0 3"
# KIA presentation line: 1.e4 c5 2.Cf3 e6 3.d3
KIA_INITIAL_FEN = "rnbqkbnr/pp1p1ppp/4p3/2p5/4P3/3P1N2/PPP2PPP/RNBQKB1R b KQkq - 0 3"


def build_lesson(
    text: str,
    lesson_id: str,
    title: str,
    description: str,
    initial_fen: str,
) -> dict:
    clases = split_clases(text)
    chapters = []
    for num, ctitle, body in clases:
        draft = num > 3
        chapters.append(chapter_to_blocks(num, ctitle, body, draft=draft))
    return {
        "id": lesson_id,
        "title": title,
        "description": description,
        "orientation": "white",
        "initialFen": initial_fen,
        "chapters": chapters,
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pdf", type=Path)
    ap.add_argument("--text", type=Path, help="Reuse dumped PDF text (skip Swift)")
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--id", default="lesson-caro-avance")
    ap.add_argument("--title", default="La Defensa Caro-Kann 3.e5")
    ap.add_argument(
        "--description",
        default="EDAMI opening pack. Click a move to put it on the board. Play or analyze any position.",
    )
    ap.add_argument(
        "--initial-fen",
        default=None,
        help="Starting FEN for the lesson board (defaults by lesson id)",
    )
    args = ap.parse_args()
    if args.text and args.text.is_file():
        text = args.text.read_text(encoding="utf-8")
    elif args.pdf and args.pdf.is_file():
        print(f"Extracting text from {args.pdf} …", file=sys.stderr)
        text = pdf_text(args.pdf)
        dump = HERE / "out" / (args.pdf.stem + ".txt")
        dump.parent.mkdir(parents=True, exist_ok=True)
        dump.write_text(text, encoding="utf-8")
        print(f"Cached text at {dump}", file=sys.stderr)
    else:
        sys.exit("Provide --pdf or --text")
    initial_fen = args.initial_fen
    if not initial_fen:
        if "indio" in args.id or "kia" in args.id.lower():
            initial_fen = KIA_INITIAL_FEN
        else:
            initial_fen = CARO_INITIAL_FEN
    lesson = build_lesson(text, args.id, args.title, args.description, initial_fen)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(lesson, ensure_ascii=False, indent=2), encoding="utf-8")
    n_ch = len(lesson["chapters"])
    n_games = sum(
        1 for ch in lesson["chapters"] for b in ch["blocks"] if b["type"] == "game"
    )
    n_review = sum(
        1
        for ch in lesson["chapters"]
        for b in ch["blocks"]
        if b.get("needsReview")
    )
    print(f"Wrote {args.out} ({n_ch} chapters, {n_games} games, {n_review} need review)", file=sys.stderr)


if __name__ == "__main__":
    main()
