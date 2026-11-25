#!/usr/bin/env python3
"""Deprecated — Morphy seeds now come from vitogit-style tactics_gen.

  TACTICS_DEPTH=8 python scripts/bake_tactics_seeds.py --pack morphy
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    print("bake_morphy_cook.py is deprecated; forwarding to bake_tactics_seeds.py --pack morphy")
    raise SystemExit(
        subprocess.call(
            [sys.executable, str(ROOT / "scripts" / "bake_tactics_seeds.py"), "--pack", "morphy", *sys.argv[1:]],
        )
    )


if __name__ == "__main__":
    main()
