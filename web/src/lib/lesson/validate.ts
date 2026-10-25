import { Chess } from "chess.js";
import type { Lesson, LessonEvent } from "./types";

export type LessonValidation =
  | { ok: true }
  | { ok: false; errors: string[] };

function applyUci(game: Chess, uci: string): boolean {
  if (!uci || uci.length < 4) return false;
  try {
    const move = game.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    });
    return Boolean(move);
  } catch {
    return false;
  }
}

/** Validate FEN and that every demo move / exercise solution is legal on its position. */
export function validateLesson(lesson: Lesson): LessonValidation {
  const errors: string[] = [];

  let root: Chess;
  try {
    root = new Chess(lesson.initialFen);
  } catch {
    return { ok: false, errors: [`Invalid initial FEN: ${lesson.initialFen}`] };
  }

  const events = [...lesson.events].sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
  const seenIds = new Set<string>();
  let prevTime = -Infinity;

  for (const ev of events) {
    if (seenIds.has(ev.id)) errors.push(`Duplicate event id: ${ev.id}`);
    seenIds.add(ev.id);
    if (!(ev.time >= 0) || Number.isNaN(ev.time)) {
      errors.push(`Event ${ev.id}: invalid time ${ev.time}`);
    }
    if (ev.time < prevTime) {
      errors.push(`Event ${ev.id}: times must be non-decreasing`);
    }
    prevTime = ev.time;
  }

  // Walk demo line in time order; exercises are checked on the position *before* later moves.
  const game = new Chess(lesson.initialFen);
  for (const ev of events) {
    if (ev.type === "position") {
      try {
        const parts = ev.fen.trim().split(/\s+/);
        const placement = parts[0] ?? "";
        const expand = (rank: string) => rank.replace(/\d/g, (d) => " ".repeat(Number(d)));
        const ranks = placement.split("/");
        let rights = "-";
        if (ranks.length === 8) {
          const r1 = expand(ranks[7] ?? "");
          const r8 = expand(ranks[0] ?? "");
          let r = "";
          if (r1[4] === "K") {
            if (r1[7] === "R") r += "K";
            if (r1[0] === "R") r += "Q";
          }
          if (r8[4] === "k") {
            if (r8[7] === "r") r += "k";
            if (r8[0] === "r") r += "q";
          }
          rights = r || "-";
        }
        const full = parts.length >= 4 ? ev.fen : `${placement} w ${rights} - 0 1`;
        // Prefer inferred castling rights when snapshot used "-"
        if (parts.length >= 4 && parts[2] === "-" && rights !== "-") {
          game.load(`${parts[0]} ${parts[1] ?? "w"} ${rights} ${parts[3] ?? "-"} 0 1`);
        } else {
          game.load(full);
        }
      } catch {
        errors.push(`Event ${ev.id}: invalid position FEN ${ev.fen}`);
      }
    } else if (ev.type === "move") {
      if (!applyUci(game, ev.move)) {
        // Position snapshots often omit real side-to-move; try flipping turn once.
        const flipped = game.fen().replace(/ (w|b) /, (_, c) => (c === "w" ? " b " : " w "));
        try {
          game.load(flipped);
        } catch {
          /* keep */
        }
        if (!applyUci(game, ev.move)) {
          errors.push(`Event ${ev.id}: illegal move ${ev.move} from ${game.fen()}`);
        }
      }
    } else if (ev.type === "exercise") {
      const probe = new Chess(game.fen());
      if (!applyUci(probe, ev.solution)) {
        errors.push(`Event ${ev.id}: illegal solution ${ev.solution} from ${game.fen()}`);
      }
      if (!ev.prompt.trim()) errors.push(`Event ${ev.id}: empty prompt`);
      if (!ev.explanation.trim()) errors.push(`Event ${ev.id}: empty explanation`);
    }
  }

  void root;
  return errors.length ? { ok: false, errors } : { ok: true };
}

export function isValidFen(fen: string): boolean {
  try {
    // eslint-disable-next-line no-new
    new Chess(fen);
    return true;
  } catch {
    return false;
  }
}

export function sortedEvents(events: LessonEvent[]): LessonEvent[] {
  return [...events].sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
}
