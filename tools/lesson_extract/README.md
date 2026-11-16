# Lesson extractors (offline)

## PDF / article lessons

Turn an EDAMI-style annotated PDF into an `ArticleLesson` JSON (chapters, clickable Spanish SAN, FEN per ply).

```bash
source .venv/bin/activate
python tools/lesson_extract/extract_pdf.py \
  --pdf /path/to/CaroKannAvance.pdf \
  --out apps/web/src/lib/lesson/caroAvanceLesson.json
```

macOS PDFKit dumps text (works on copy-restricted files). Diagram OCR is optional; legal SAN is the source of truth for FEN. Clases 1–3 are treated as polished; later clases are flagged `draft`.

Parser tests:

```bash
cd tools/lesson_extract && python -m pytest test_parse_annotated.py -q
```

Keep source PDFs out of git (same as lesson videos).

## Video board extractor

Samples a lesson MP4, OCRs the on-screen digital board with [2d-chess-ocr](https://github.com/AndrewSpano/2d-chess-ocr) YOLO weights, and writes a draft `Lesson` JSON of **timed FEN snapshots** for the Desk Interactive Lesson Player.

This is **not** a single game / PGN. Masterclass videos rewind and show variations; the player loads the latest `position` at video time `t`.

## Setup

```bash
cd /Users/macmini/Documents/ICC-DEV/Desk
source .venv/bin/activate
pip install ultralytics opencv-python-headless python-chess huggingface_hub
```

Download the model once:

```bash
python - <<'PY'
from huggingface_hub import hf_hub_download
from pathlib import Path
dest = Path("tools/lesson_extract/models")
dest.mkdir(parents=True, exist_ok=True)
path = hf_hub_download(
    repo_id="AndrewSpano/2d-chess-ocr",
    filename="yolo26m-finetuned.pt",
    local_dir=dest,
)
print(path)
PY
```

`vendor/chess_ocr_detection.py` is vendored from that project (FEN assembly).

## Run

```bash
python tools/lesson_extract/extract_board.py \
  --video web/public/videos/demo-lesson.mp4 \
  --out tools/lesson_extract/out/lesson-illescas-001.json \
  --start 750 --end 2400 --interval 1.0 \
  --stable 2
```

Output events are `type: "position"` with `fen` and optional `lastMove` (UCI) when two consecutive snapshots differ by exactly one legal ply (arrow highlight only).

## Wire into Desk

Convert JSON → TypeScript Lesson module:

```bash
python tools/lesson_extract/json_to_lesson_ts.py \
  --json tools/lesson_extract/out/ataque_indio_de_rey_ep01.json \
  --out apps/web/src/lib/lesson/ataqueIndioEp01Lesson.ts \
  --export-name ATAQUE_INDIO_EP01_LESSON \
  --id series-ataque-indio-de-rey-ep01 \
  --title "Ataque Indio de Rey — Episode 1" \
  --description "Board follows timed FEN snapshots…" \
  --video-url /videos/ataque_indio_de_rey_ep01.mp4
```

Register the export in `getLesson()` (and series catalog when part of a multi-episode course).

## Manual check

- Illescas: `#/lessons/lesson-illescas-001`
- Ataque Indio ep01: `#/series/series-ataque-indio-de-rey` → Episode 1

Scrub and confirm the interactive board tracks the on-screen position through takebacks/variations (modulo OCR errors).
