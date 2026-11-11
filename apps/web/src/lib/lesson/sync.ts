import { Chess } from "chess.js";
import type { AttemptResult, DemoPosition, ExerciseEvent, Lesson, MoveEvent } from "./types";
import { sortedEvents } from "./validate";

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

function castlingRightsFromPlacement(placement: string): string {
  const ranks = placement.split("/");
  if (ranks.length !== 8) return "-";
  const expand = (rank: string) =>
    rank.replace(/\d/g, (d) => " ".repeat(Number(d)));
  const r1 = expand(ranks[7] ?? "");
  const r8 = expand(ranks[0] ?? "");
  let rights = "";
  if (r1[4] === "K") {
    if (r1[7] === "R") rights += "K";
    if (r1[0] === "R") rights += "Q";
  }
  if (r8[4] === "k") {
    if (r8[7] === "r") rights += "k";
    if (r8[0] === "r") rights += "q";
  }
  return rights || "-";
}

function loadFen(game: Chess, fen: string): boolean {
  try {
    const parts = fen.trim().split(/\s+/);
    const full =
      parts.length >= 4
        ? fen
        : `${parts[0]} w ${castlingRightsFromPlacement(parts[0] ?? "")} - 0 1`;
    game.load(full);
    return true;
  } catch {
    return false;
  }
}

/**
 * Demonstration board at video time `timeSec`.
 * If the lesson has any `position` events, sync is snapshot-primary (latest FEN ≤ t).
 * Otherwise fall back to applying `move` events in order (synthetic demos / exercises).
 * `lesson.syncDelaySec` delays board updates relative to video clock (board after video).
 */
export function demoPositionAt(lesson: Lesson, timeSec: number): DemoPosition {
  const t = timeSec - (lesson.syncDelaySec ?? 0);
  const hasPositions = lesson.events.some((e) => e.type === "position");
  if (hasPositions) {
    const game = new Chess(lesson.initialFen);
    let last: string | null = null;
    for (const ev of sortedEvents(lesson.events)) {
      if (ev.time > t) break;
      if (ev.type !== "position") continue;
      if (!loadFen(game, ev.fen)) continue;
      last = ev.lastMove ?? null;
    }
    return { fen: game.fen(), lastMoveUci: last, appliedMoves: [] };
  }

  const game = new Chess(lesson.initialFen);
  const applied: string[] = [];
  let last: string | null = null;
  for (const ev of sortedEvents(lesson.events)) {
    if (ev.time > t) break;
    if (ev.type !== "move") continue;
    if (!applyUci(game, ev.move)) continue;
    applied.push(ev.move);
    last = ev.move;
  }
  return { fen: game.fen(), lastMoveUci: last, appliedMoves: applied };
}

/**
 * Exercises whose timestamps were crossed in (prevTime, timeSec], incomplete.
 * Prefer the latest one if several were jumped over while seeking.
 */
export function crossedIncompleteExercises(
  lesson: Lesson,
  prevTime: number,
  timeSec: number,
  completedIds: ReadonlySet<string>,
): ExerciseEvent[] {
  const lo = Math.min(prevTime, timeSec);
  const hi = Math.max(prevTime, timeSec);
  // Forward play / seek forward: open interval (prev, current]
  // Seek backward: we only care about landing — handled by exerciseAt
  if (timeSec < prevTime) return [];

  return sortedEvents(lesson.events).filter((ev): ev is ExerciseEvent => {
    if (ev.type !== "exercise") return false;
    if (completedIds.has(ev.id)) return false;
    return ev.time > lo && ev.time <= hi;
  }) as ExerciseEvent[];
}

/** Active exercise at (or just before) current time if incomplete. */
export function exerciseAt(
  lesson: Lesson,
  timeSec: number,
  completedIds: ReadonlySet<string>,
): ExerciseEvent | null {
  let found: ExerciseEvent | null = null;
  for (const ev of sortedEvents(lesson.events)) {
    if (ev.type !== "exercise") continue;
    if (ev.time > timeSec) break;
    if (!completedIds.has(ev.id)) found = ev;
  }
  return found;
}

/** FEN for the board when an exercise starts (demo line at exercise.time). */
export function exerciseBoardFen(lesson: Lesson, exercise: ExerciseEvent): string {
  return demoPositionAt(lesson, exercise.time).fen;
}

export function checkAttempt(fen: string, solutionUci: string, attemptUci: string): AttemptResult {
  const game = new Chess(fen);
  if (!applyUci(game, attemptUci)) {
    return { ok: false, uci: attemptUci, fenAfter: null };
  }
  const fenAfter = game.fen();
  const ok = attemptUci === solutionUci;
  return { ok, uci: attemptUci, fenAfter };
}

export function moveEventsUpTo(lesson: Lesson, timeSec: number): MoveEvent[] {
  return sortedEvents(lesson.events).filter(
    (ev): ev is MoveEvent => ev.type === "move" && ev.time <= timeSec,
  );
}

/**
 * After a seek/timeupdate: which exercise (if any) should pause playback.
 * Seeking forward across several → latest incomplete in the range.
 * Landing exactly on / after an incomplete exercise while playing → that exercise.
 */
export function exerciseToActivate(
  lesson: Lesson,
  prevTime: number,
  timeSec: number,
  completedIds: ReadonlySet<string>,
): ExerciseEvent | null {
  if (timeSec >= prevTime) {
    const crossed = crossedIncompleteExercises(lesson, prevTime, timeSec, completedIds);
    if (crossed.length) return crossed[crossed.length - 1]!;
  }
  // Seek backward onto/after an incomplete exercise: activate if current time is at/after it
  // and no later incomplete exists before timeSec that should take precedence.
  const at = exerciseAt(lesson, timeSec, completedIds);
  if (!at) return null;
  // Only re-activate on backward seek when we crossed back onto it (prev was past continue).
  if (timeSec < prevTime && at.time <= timeSec) return at;
  return null;
}
