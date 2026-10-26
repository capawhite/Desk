#!/usr/bin/env python3
"""
Offline authoring tool: sample a lesson MP4, OCR the on-screen board to FEN
snapshots (not a single game line), and emit timed `position` events.

Masterclass videos rewind / wipe / show variations — so we never force a PGN.
Optional `lastMove` is set only when two consecutive snapshots differ by exactly
one legal UCI (for board arrows).

Requires (GameReviewCards .venv):
  pip install ultralytics opencv-python-headless python-chess

Model (once):
  Place yolo26m-finetuned.pt under tools/lesson_extract/models/
  (from https://huggingface.co/AndrewSpano/2d-chess-ocr)

Usage:

  python tools/lesson_extract/extract_board.py \\
    --video web/public/videos/demo-lesson.mp4 \\
    --out tools/lesson_extract/out/lesson-illescas-001.json \\
    --start 750 --end 2400 --interval 1.0
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import chess
import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "vendor"))

from chess_ocr_detection import process_results  # noqa: E402
from ultralytics import YOLO  # noqa: E402

START_FEN = chess.STARTING_FEN
DEFAULT_MODEL = ROOT / "models" / "yolo26m-finetuned.pt"


def fen_from_placement(placement: str, turn: str = "w") -> str:
  b = chess.Board(None)
  b.set_board_fen(placement)
  rights = ""
  if b.piece_at(chess.E1) == chess.Piece.from_symbol("K"):
    if b.piece_at(chess.H1) == chess.Piece.from_symbol("R"):
      rights += "K"
    if b.piece_at(chess.A1) == chess.Piece.from_symbol("R"):
      rights += "Q"
  if b.piece_at(chess.E8) == chess.Piece.from_symbol("k"):
    if b.piece_at(chess.H8) == chess.Piece.from_symbol("r"):
      rights += "k"
    if b.piece_at(chess.A8) == chess.Piece.from_symbol("r"):
      rights += "q"
  if not rights:
    rights = "-"
  return f"{placement} {turn} {rights} - 0 1"


def single_legal_uci(prev_placement: str, next_placement: str) -> str | None:
  """If next is reachable from prev by exactly one legal move (either side to move), return UCI."""
  for turn in ("w", "b"):
    try:
      board = chess.Board(fen_from_placement(prev_placement, turn))
    except ValueError:
      continue
    hits: list[str] = []
    for move in board.legal_moves:
      b2 = board.copy(stack=False)
      b2.push(move)
      if b2.board_fen() == next_placement:
        hits.append(move.uci())
    if len(hits) == 1:
      return hits[0]
  return None


def read_placement(model: YOLO, frame: np.ndarray, conf: float) -> tuple[str, float] | None:
  results = model.predict(frame, conf=conf, imgsz=640, verbose=False, device="cpu")[0]
  dets, _ = process_results(results)
  if not dets:
    return None
  det = max(dets, key=lambda d: d.board_conf)
  placement = det.fen.split(" ")[0]
  return placement, float(det.board_conf)


def sample_times(start: float, end: float, interval: float) -> list[float]:
  t = start
  out: list[float] = []
  while t <= end + 1e-6:
    out.append(round(t, 3))
    t += interval
  return out


def grab_frame(cap: cv2.VideoCapture, sec: float) -> np.ndarray | None:
  cap.set(cv2.CAP_PROP_POS_MSEC, sec * 1000.0)
  ok, frame = cap.read()
  if not ok or frame is None:
    return None
  return frame


def extract(
  video: Path,
  model_path: Path,
  start: float,
  end: float,
  interval: float,
  conf: float,
  stable_needed: int,
) -> dict:
  if not model_path.is_file():
    raise SystemExit(
      f"Missing model: {model_path}\n"
      "Download from https://huggingface.co/AndrewSpano/2d-chess-ocr "
      "(yolo26m-finetuned.pt) into tools/lesson_extract/models/"
    )

  cap = cv2.VideoCapture(str(video))
  if not cap.isOpened():
    raise SystemExit(f"Cannot open video: {video}")

  fps = float(cap.get(cv2.CAP_PROP_FPS) or 30) or 30.0
  nframes = float(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
  duration = nframes / fps
  end = min(end, duration)

  print(f"Loading YOLO {model_path.name}…", flush=True)
  model = YOLO(str(model_path))

  events: list[dict] = []
  last_committed: str | None = None  # placement
  pending_key: str | None = None
  pending_hits = 0
  pending_first_t: float | None = None  # first sample time of current pending streak
  last_fen_seen: str | None = None
  event_n = 0

  def next_id() -> str:
    nonlocal event_n
    event_n += 1
    return f"p{event_n}"

  def commit(sec: float, placement: str, board_conf: float) -> None:
    nonlocal last_committed
    fen = fen_from_placement(placement)
    last_move: str | None = None
    if last_committed is not None:
      last_move = single_legal_uci(last_committed, placement)
    ev: dict = {
      "id": next_id(),
      "time": round(float(sec), 2),
      "type": "position",
      "fen": fen,
    }
    if last_move:
      ev["lastMove"] = last_move
    events.append(ev)
    tag = f" lastMove={last_move}" if last_move else ""
    print(f"  [{sec:8.1f}s] FEN {placement}{tag}  (conf={board_conf:.2f})", flush=True)
    last_committed = placement

  times = sample_times(start, end, interval)
  print(
    f"Sampling {len(times)} frames {start}s–{end:.0f}s @ {interval}s "
    f"(FEN snapshots, stable={stable_needed})",
    flush=True,
  )

  for i, t in enumerate(times):
    frame = grab_frame(cap, t)
    if frame is None:
      continue
    read = read_placement(model, frame, conf)
    if read is None:
      pending_key = None
      pending_hits = 0
      pending_first_t = None
      if i % 30 == 0:
        print(f"  … t={t:.0f}s no board", flush=True)
      continue

    placement, board_conf = read
    last_fen_seen = placement

    if last_committed is not None and placement == last_committed:
      pending_key = None
      pending_hits = 0
      pending_first_t = None
      continue

    if pending_key == placement:
      pending_hits += 1
    else:
      pending_key = placement
      pending_hits = 1
      pending_first_t = t

    if pending_hits < stable_needed:
      continue

    # Stamp first detection of this streak (when on-screen board changed), not the
    # confirming sample — runtime syncDelaySec can then add a small board lag.
    stamp_t = pending_first_t if pending_first_t is not None else t
    commit(stamp_t, placement, board_conf)
    pending_key = None
    pending_hits = 0
    pending_first_t = None

  cap.release()

  return {
    "id": "lesson-illescas-001",
    "title": "Illescas masterclass (FEN snapshots)",
    "description": (
      "Board follows timed FEN snapshots from the on-screen digital board (variations OK). "
      "Not a single game line. Offline OCR draft — review recommended."
    ),
    "videoUrl": "/videos/demo-lesson.mp4",
    "durationHintSec": int(duration),
    "initialFen": START_FEN,
    "orientation": "white",
    "events": [
      (
        {
          "id": e["id"],
          "time": e["time"],
          "type": "position",
          "fen": e["fen"],
          **({"lastMove": e["lastMove"]} if e.get("lastMove") else {}),
        }
      )
      for e in events
    ],
    "_meta": {
      "extractor": "tools/lesson_extract/extract_board.py",
      "mode": "fen-snapshots",
      "model": str(model_path.name),
      "start": start,
      "end": end,
      "interval": interval,
      "stable": stable_needed,
      "snapshots": len(events),
      "with_last_move": sum(1 for e in events if e.get("lastMove")),
      "last_ocr_placement": last_fen_seen,
      "note": "Authoritative sync = latest position at video time; lastMove is highlight-only.",
    },
  }


def main() -> None:
  ap = argparse.ArgumentParser(description=__doc__)
  ap.add_argument("--video", type=Path, required=True)
  ap.add_argument("--out", type=Path, required=True)
  ap.add_argument("--model", type=Path, default=DEFAULT_MODEL)
  ap.add_argument("--start", type=float, default=750.0)
  ap.add_argument("--end", type=float, default=2400.0)
  ap.add_argument("--interval", type=float, default=1.0)
  ap.add_argument("--conf", type=float, default=0.2)
  ap.add_argument(
    "--stable",
    type=int,
    default=2,
    help="Consecutive agreeing frames before committing a new FEN snapshot",
  )
  args = ap.parse_args()

  lesson = extract(
    video=args.video,
    model_path=args.model,
    start=args.start,
    end=args.end,
    interval=args.interval,
    conf=args.conf,
    stable_needed=args.stable,
  )
  args.out.parent.mkdir(parents=True, exist_ok=True)
  args.out.write_text(json.dumps(lesson, indent=2) + "\n")
  print(f"Wrote {args.out} with {len(lesson['events'])} position snapshots", flush=True)


if __name__ == "__main__":
  main()
