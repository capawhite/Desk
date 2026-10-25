/** Short Morphy sets for guided Desk topics (Relaxed seed ids + preview).

Ids must exist in Relaxed `grc_morphy.json` after the Lichess-style cook bake.
Theme names are curriculum labels; packs draw from cooked Morphy tactics.
*/

export type SequencePack = {
  ids: readonly string[];
  /** First position — Desk home board preview. */
  previewFen: string;
  minutes: number;
};

export const SEQ = {
  hangingPiece: {
    ids: ["grc-cook_001", "grc-cook_002", "grc-cook_003", "grc-cook_004"],
    previewFen: "rnbk1bBr/pp6/2p4p/2qp4/5pQP/2N5/PPPP2P1/R1BKR3 w - - 0 14",
    minutes: 5,
  },
  fork: {
    ids: ["grc-cook_002", "grc-cook_003", "grc-cook_004", "grc-cook_005"],
    previewFen: "r1bn1q1r/pp2kp2/1b1N1p1p/1p2p3/1P2P3/2PQ4/P4PPP/RN3RK1 w - - 0 16",
    minutes: 5,
  },
  pin: {
    ids: ["grc-cook_003", "grc-cook_004", "grc-cook_005", "grc-cook_006"],
    previewFen: "rn3rk1/pp3p1p/2pqbB2/3B3Q/1P6/8/P1P2bPP/R3R1K1 w - - 0 17",
    minutes: 5,
  },
  exposedKing: {
    ids: ["grc-cook_004", "grc-cook_005", "grc-cook_006", "grc-cook_007"],
    previewFen: "5rk1/p1r5/1p2p1pp/4Ppq1/3PQ1Pn/3B1P2/PP2NK1P/6R1 w - f6 0 30",
    minutes: 6,
  },
  mateIn1: {
    ids: ["grc-cook_005", "grc-cook_006", "grc-cook_007", "grc-cook_008"],
    previewFen: "r4k2/ppp1bnrp/q7/3B1P1Q/1P2p3/2P1B3/P1P3PP/5RK1 w - - 1 25",
    minutes: 4,
  },
  sacrifice: {
    ids: ["grc-cook_006", "grc-cook_007", "grc-cook_008", "grc-cook_009"],
    previewFen: "3r2k1/ppp1qpp1/8/4b2b/2N1P2P/1BP1Q3/PK6/7R w - - 0 28",
    minutes: 6,
  },
  deflection: {
    ids: ["grc-cook_007", "grc-cook_008", "grc-cook_009", "grc-cook_010"],
    previewFen: "7r/p6r/1pb1k2B/2p1n1p1/4P3/4K3/PPPRB3/3R4 w - - 0 38",
    minutes: 6,
  },
  clearance: {
    ids: ["grc-cook_008", "grc-cook_009", "grc-cook_010", "grc-cook_011"],
    previewFen: "r3r1k1/pp1q1ppp/8/2bpn2b/4nN2/1B1p2NP/PPPQ1PP1/R1B2RK1 w - - 2 17",
    minutes: 6,
  },
} as const satisfies Record<string, SequencePack>;

export function sequencePackForIds(ids: readonly string[]): SequencePack | null {
  for (const pack of Object.values(SEQ)) {
    if (pack.ids.length === ids.length && pack.ids.every((id, i) => id === ids[i])) {
      return pack;
    }
  }
  return null;
}
