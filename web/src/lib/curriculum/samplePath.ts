import type { CurriculumPath } from "./types";
import { SEQ } from "./sequences";

/**
 * Morphy/tactics foundations path — Desk-owned static curriculum.
 * Puzzle drills use fixed sequences where possible; review/practice stay route-based.
 * Early topic ids stay stable so in-progress localStorage resumes cleanly.
 */
export const SAMPLE_PATH: CurriculumPath = {
  pathId: "morphy-tactics-m1",
  title: "Morphy tactics",
  subtitle: "See free stuff, hit double attacks, then hunt the king.",
  topics: [
    {
      id: "review-due",
      chapter: "Habit",
      title: "Warm up with review",
      why: "A short memory pass clears due cards so new patterns stick instead of stacking up.",
      minutes: 8,
      action: { type: "review" },
    },
    {
      id: "hanging-piece",
      chapter: "See free stuff",
      title: "Hanging pieces",
      why: "Before fancy tactics: scan for free material. Morphy punished loose pieces constantly.",
      action: { type: "sequence", ids: [...SEQ.hangingPiece.ids] },
    },
    {
      id: "fork",
      chapter: "Double attacks",
      title: "Forks",
      why: "One move, two targets — the simplest way to win material when pieces are unprotected.",
      action: { type: "sequence", ids: [...SEQ.fork.ids] },
    },
    {
      id: "pin-practice",
      chapter: "Pins & pressure",
      title: "Pins — find the move",
      why: "Pins freeze a piece against something worse. Spot them on your own game cards.",
      minutes: 6,
      action: { type: "practice", tag: "pin" },
    },
    {
      id: "pin-puzzles",
      chapter: "Pins & pressure",
      title: "Pins — more reps",
      why: "Repeat the pin motif until the pattern jumps out without thinking.",
      action: { type: "sequence", ids: [...SEQ.pin.ids] },
    },
    {
      id: "fork-practice",
      chapter: "Double attacks",
      title: "Forks — find the move",
      why: "Transfer the fork habit onto cards from real games — same idea, your positions.",
      minutes: 6,
      action: { type: "practice", tag: "fork" },
    },
    {
      id: "exposed-king",
      chapter: "King hunt",
      title: "Exposed king",
      why: "An open king invites checks that win material or force mate — don’t miss the punch.",
      action: { type: "sequence", ids: [...SEQ.exposedKing.ids] },
    },
    {
      id: "mate-in-1",
      chapter: "King hunt",
      title: "Mate in one",
      why: "Close it cleanly. Leaving mate on the table is the costliest miss in tactics.",
      action: { type: "sequence", ids: [...SEQ.mateIn1.ids] },
    },
    {
      id: "sacrifice",
      chapter: "Breakthrough",
      title: "Sacrifices",
      why: "Give material when the attack is real — Morphy’s games are full of justified gifts.",
      action: { type: "sequence", ids: [...SEQ.sacrifice.ids] },
    },
    {
      id: "deflection",
      chapter: "Breakthrough",
      title: "Deflection",
      why: "Pull a defender off a key square, then take what it was guarding.",
      action: { type: "sequence", ids: [...SEQ.deflection.ids] },
    },
    {
      id: "clearance",
      chapter: "Breakthrough",
      title: "Clearance",
      why: "Vacate a square or open a line so a stronger idea can land.",
      action: { type: "sequence", ids: [...SEQ.clearance.ids] },
    },
    {
      id: "review-close",
      chapter: "Close the loop",
      title: "Review again",
      why: "Lock the session in: clear what’s due so tomorrow’s path starts clean.",
      minutes: 8,
      action: { type: "review" },
    },
  ],
};
