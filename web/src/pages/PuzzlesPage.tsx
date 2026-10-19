import { useEffect, useState } from "react";
import { PUZZLE_HANDOFF_KEY } from "../lib/puzzle/cardToPuzzle";

const RELAXED_BASE =
  (import.meta.env.VITE_RELAXED_URL ?? "https://relaxed.onrender.com").replace(/\/$/, "");

function peekHandoffSrc(): string {
  // ui=ink busts stale index.html caches that predate the embed ink theme.
  const handoff = sessionStorage.getItem(PUZZLE_HANDOFF_KEY);
  if (handoff) {
    return `${RELAXED_BASE}/?embed=1&ui=ink#p=${handoff}`;
  }
  return `${RELAXED_BASE}/?embed=1&ui=ink`;
}

export function PuzzlesPage() {
  const [src] = useState(peekHandoffSrc);

  useEffect(() => {
    sessionStorage.removeItem(PUZZLE_HANDOFF_KEY);
  }, []);

  return (
    <div className="puzzles-embed">
      <iframe key={src} title="Puzzles" src={src} className="puzzles-iframe" allow="autoplay" />
    </div>
  );
}
