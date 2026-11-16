import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useT } from "../i18n";
import {
  advanceProgress,
  readProgress,
  resolveTopic,
  sequenceMatchesTopic,
} from "../lib/curriculum/progress";
import { SAMPLE_PATH } from "../lib/curriculum/samplePath";
import { PUZZLE_HANDOFF_KEY } from "../lib/puzzle/cardToPuzzle";

/** Same-origin puzzles SPA (apps/puzzles). Optional absolute URL override for legacy. */
const RELAXED_BASE = (import.meta.env.VITE_RELAXED_URL ?? "/puzzles").replace(/\/$/, "");

function relaxedOrigin(): string {
  try {
    return new URL(RELAXED_BASE, window.location.origin).origin;
  } catch {
    return window.location.origin;
  }
}

function isSequenceCompleteMessage(data: unknown): data is { source: string; type: string; seq: string } {
  if (!data || typeof data !== "object") return false;
  const row = data as Record<string, unknown>;
  return row.source === "relaxed" && row.type === "sequenceComplete" && typeof row.seq === "string";
}

function buildSrc(opts: {
  theme: string | null;
  seq: string | null;
  puzzle: string | null;
  handoff: string | null;
}): string {
  const params = new URLSearchParams({ embed: "1", ui: "ink" });
  const seq = opts.seq?.trim() || "";
  const puzzle = opts.puzzle?.trim() || "";
  if (seq) {
    params.set("seq", seq);
    params.set("mode", "strict");
  } else if (puzzle) {
    params.set("puzzle", puzzle);
    params.set("mode", "strict");
  } else {
    // Always send theme so Solve can clear a sticky localStorage filter when absent.
    params.set("theme", opts.theme ?? "");
  }
  const url = new URL(`${RELAXED_BASE}/`, window.location.origin);
  url.search = params.toString();
  if (opts.handoff) url.hash = `p=${opts.handoff}`;
  // Prefer path+search+hash so same-origin iframe stays relative when possible.
  if (url.origin === window.location.origin) {
    return `${url.pathname}${url.search}${url.hash}`;
  }
  return url.toString();
}

export function PuzzlesPage() {
  const t = useT();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const theme = search.get("theme");
  const seq = search.get("seq");
  const puzzle = search.get("puzzle");
  // Capture once so React StrictMode remounts keep the same iframe #p= handoff.
  const [handoff] = useState<string | null>(() => {
    const raw = sessionStorage.getItem(PUZZLE_HANDOFF_KEY);
    if (raw) sessionStorage.removeItem(PUZZLE_HANDOFF_KEY);
    return raw;
  });
  const src = useMemo(
    () => buildSrc({ theme, seq, puzzle, handoff }),
    [theme, seq, puzzle, handoff],
  );

  useEffect(() => {
    const expectedOrigin = relaxedOrigin();
    function onMessage(event: MessageEvent) {
      if (expectedOrigin && event.origin !== expectedOrigin) return;
      if (!isSequenceCompleteMessage(event.data)) return;
      const guided = resolveTopic(SAMPLE_PATH, readProgress());
      if (guided.isComplete) {
        navigate("/gym", { replace: true });
        return;
      }
      if (!sequenceMatchesTopic(event.data.seq, guided.topic)) {
        navigate("/gym", { replace: true });
        return;
      }
      advanceProgress(SAMPLE_PATH);
      navigate("/gym", { replace: true });
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [navigate]);

  return (
    <div className="puzzles-shell">
      <header className="puzzles-chrome">
        <Link className="back" to="/gym">
          {t("puzzles.backGym")}
        </Link>
        <p className="brand">{t("puzzles.brand")}</p>
        <p className="hint puzzles-chrome-hint">{t("puzzles.hint")}</p>
      </header>
      <div className="puzzles-embed">
        <iframe
          key={src}
          title={t("puzzles.iframeTitle")}
          src={src}
          className="puzzles-iframe"
          allow="autoplay"
        />
      </div>
    </div>
  );
}
