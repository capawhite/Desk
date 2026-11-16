/** Short teaching blurbs for Test Yourself after a miss. */

const MOTIF_WHY: Record<string, string> = {
  fork: "One move, two targets — look for unprotected pieces the same move can hit.",
  pin: "A pin freezes a piece against something more valuable behind it.",
  skewer: "Attack the valuable piece first so the one behind it falls next.",
  hangingPiece: "Loose pieces drop. Scan for unprotected material before anything fancy.",
  hanging_piece: "Loose pieces drop. Scan for unprotected material before anything fancy.",
  sacrifice: "Material given up only works when the attack or mate is real.",
  exposedKing: "An open king invites checks that win material or force mate.",
  mateIn1: "There is a forced mate in one — close it cleanly.",
  mateIn2: "There is a forced mate in two — keep checking with tempo.",
  mateIn3: "There is a forced mate in three — do not let the king escape.",
  discoveredAttack: "Move one piece to uncover an attack from another.",
  backRankMate: "The back rank is weak when the king has no luft.",
  trappedPiece: "The piece has nowhere safe to go — take or tighten the net.",
  advancedPawn: "A far-advanced pawn can promote or distract defenders.",
  attraction: "Force a piece onto a square where a tactic works.",
  deflection: "Pull a defender away from a critical square or piece.",
  interference: "Block a defensive line so the attack lands.",
  xRayAttack: "Pressure through a piece — the one behind it is the real target.",
};

/** First display motif with a known teaching blurb, if any. */
export function motifWhy(tags: readonly string[] | null | undefined): string | null {
  if (!tags?.length) return null;
  for (const tag of tags) {
    const blurb = MOTIF_WHY[tag] ?? MOTIF_WHY[tag.toLowerCase()];
    if (blurb) return blurb;
  }
  return null;
}
