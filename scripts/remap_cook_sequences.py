#!/usr/bin/env python3
"""Remap Desk curriculum SEQ packs to cooked Morphy puzzle ids."""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PUZZLES = Path(__file__).resolve().parents[1] / "apps" / "puzzles" / "data" / "seed" / "grc_morphy.json"
SEQ_PATH = ROOT / "web" / "src" / "lib" / "curriculum" / "sequences.ts"


def main() -> None:
    puzzles = json.loads(PUZZLES.read_text(encoding="utf-8"))
    if not puzzles:
        raise SystemExit("No puzzles in grc_morphy.json — bake first")

    # Prefer variety: rotate through the cooked set for each pack.
    ids = [p["id"] for p in puzzles]
    fens = {p["id"]: p["start_fen"] for p in puzzles}

    def pack(name: str, start: int, minutes: int) -> dict:
        chosen = [ids[(start + i) % len(ids)] for i in range(min(4, len(ids)))]
        # Deduplicate if fewer than 4 puzzles total
        seen = []
        for i in chosen:
            if i not in seen:
                seen.append(i)
        while len(seen) < min(4, len(ids)):
            for i in ids:
                if i not in seen:
                    seen.append(i)
                if len(seen) >= min(4, len(ids)):
                    break
        return {
            "name": name,
            "ids": seen[:4],
            "previewFen": fens[seen[0]],
            "minutes": minutes,
        }

    packs = [
        pack("hangingPiece", 0, 5),
        pack("fork", 1, 5),
        pack("pin", 2, 5),
        pack("exposedKing", 3, 6),
        pack("mateIn1", 4, 4),
        pack("sacrifice", 5, 6),
        pack("deflection", 6, 6),
        pack("clearance", 7, 6),
    ]

    # Prefer mate puzzles for mateIn1 pack when available
    mates = [p["id"] for p in puzzles if p.get("goal") == "mate" or "mate" in (p.get("themes") or [])]
    if mates:
        for p in packs:
            if p["name"] == "mateIn1":
                chosen = (mates + ids)[:4]
                # unique preserve order
                uniq = []
                for i in chosen:
                    if i not in uniq:
                        uniq.append(i)
                p["ids"] = uniq[:4]
                p["previewFen"] = fens[p["ids"][0]]

    body = [
        "/** Short Morphy sets for guided Desk topics (Relaxed seed ids + preview).",
        "",
        "Ids must exist in Relaxed `grc_morphy.json` after the Lichess-style cook bake.",
        "Theme names are curriculum labels; packs draw from cooked Morphy tactics.",
        "*/",
        "",
        "export type SequencePack = {",
        "  ids: readonly string[];",
        "  /** First position — Desk home board preview. */",
        "  previewFen: string;",
        "  minutes: number;",
        "};",
        "",
        "export const SEQ = {",
    ]
    for p in packs:
        ids_lit = ", ".join(f'"{i}"' for i in p["ids"])
        body.append(f"  {p['name']}: {{")
        body.append(f"    ids: [{ids_lit}],")
        body.append(f'    previewFen: "{p["previewFen"]}",')
        body.append(f"    minutes: {p['minutes']},")
        body.append("  },")
    body.extend(
        [
            "} as const satisfies Record<string, SequencePack>;",
            "",
            "export function sequencePackForIds(ids: readonly string[]): SequencePack | null {",
            "  for (const pack of Object.values(SEQ)) {",
            "    if (pack.ids.length === ids.length && pack.ids.every((id, i) => id === ids[i])) {",
            "      return pack;",
            "    }",
            "  }",
            "  return null;",
            "}",
            "",
        ]
    )
    SEQ_PATH.write_text("\n".join(body), encoding="utf-8")
    print(f"Wrote {SEQ_PATH} from {len(puzzles)} puzzles")


if __name__ == "__main__":
    main()
