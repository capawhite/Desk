#!/usr/bin/env python3
"""Convert extract_board.py JSON into a Desk Lesson TypeScript module."""

from __future__ import annotations

import argparse
import json
from pathlib import Path


def ts_escape(s: str) -> str:
  return s.replace("\\", "\\\\").replace('"', '\\"')


def event_line(ev: dict) -> str:
  parts = [
    f'id: "{ts_escape(ev["id"])}"',
    f'time: {float(ev["time"])}',
    'type: "position"',
    f'fen: "{ts_escape(ev["fen"])}"',
  ]
  if ev.get("lastMove"):
    parts.append(f'lastMove: "{ts_escape(ev["lastMove"])}"')
  return "    { " + ", ".join(parts) + " },"


def main() -> None:
  ap = argparse.ArgumentParser(description=__doc__)
  ap.add_argument("--json", type=Path, required=True)
  ap.add_argument("--out", type=Path, required=True)
  ap.add_argument("--export-name", required=True)
  ap.add_argument("--id", required=True)
  ap.add_argument("--title", required=True)
  ap.add_argument("--description", required=True)
  ap.add_argument("--video-url", required=True)
  ap.add_argument("--sync-delay", type=float, default=2.0)
  args = ap.parse_args()

  data = json.loads(args.json.read_text())
  events = data.get("events") or []
  duration = int(data.get("durationHintSec") or 0)
  initial = data.get("initialFen") or "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
  if events:
    initial = events[0].get("fen") or initial

  lines = [
    'import type { Lesson } from "./types";',
    "",
    f"/** Timed FEN snapshots from {args.json.name} (OCR draft). */",
    f"export const {args.export_name}: Lesson = {{",
    f'  id: "{ts_escape(args.id)}",',
    f'  title: "{ts_escape(args.title)}",',
    f'  description: "{ts_escape(args.description)}",',
    f'  videoUrl: "{ts_escape(args.video_url)}",',
    f"  durationHintSec: {duration},",
    f"  syncDelaySec: {args.sync_delay:g},",
    f'  initialFen: "{ts_escape(initial)}",',
    '  orientation: "white",',
    "  events: [",
  ]
  for ev in events:
    if ev.get("type") != "position":
      continue
    lines.append(event_line(ev))
  lines.extend(["  ],", "};", ""])

  args.out.parent.mkdir(parents=True, exist_ok=True)
  args.out.write_text("\n".join(lines))
  print(f"Wrote {args.out} with {len(events)} events", flush=True)


if __name__ == "__main__":
  main()
