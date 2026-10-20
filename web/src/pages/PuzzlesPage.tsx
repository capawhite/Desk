import { useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { PUZZLE_HANDOFF_KEY } from "../lib/puzzle/cardToPuzzle";

const RELAXED_BASE =
  (import.meta.env.VITE_RELAXED_URL ?? "https://relaxed.onrender.com").replace(/\/$/, "");

function buildSrc(theme: string | null, handoff: string | null): string {
  const params = new URLSearchParams({ embed: "1", ui: "ink" });
  // Always send theme so Solve can clear a sticky localStorage filter when absent.
  params.set("theme", theme ?? "");
  const query = `${RELAXED_BASE}/?${params.toString()}`;
  if (handoff) return `${query}#p=${handoff}`;
  return query;
}

export function PuzzlesPage() {
  const [search] = useSearchParams();
  const theme = search.get("theme");
  const src = useMemo(() => {
    const handoff = sessionStorage.getItem(PUZZLE_HANDOFF_KEY);
    return buildSrc(theme, handoff);
  }, [theme]);

  useEffect(() => {
    sessionStorage.removeItem(PUZZLE_HANDOFF_KEY);
  }, [src]);

  return (
    <div className="puzzles-embed">
      <iframe key={src} title="Puzzles" src={src} className="puzzles-iframe" allow="autoplay" />
    </div>
  );
}
