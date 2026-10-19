/** Curated practice decks: filters over the Demo card tags. */

export type PracticeDeck = {
  id: string;
  title: string;
  tease: string;
  tag: string;
  accent: string;
};

export const PRACTICE_DECKS: PracticeDeck[] = [
  {
    id: "opening",
    title: "Opening",
    tease: "First punches from Morphy’s games.",
    tag: "opening",
    accent: "#6b8f71",
  },
  {
    id: "middlegame",
    title: "Middlegame",
    tease: "Plans, pressure, and piece play.",
    tag: "middlegame",
    accent: "#d4a85c",
  },
  {
    id: "endgame",
    title: "Endgame",
    tease: "Convert when the board is thin.",
    tag: "endgame",
    accent: "#ffe49e",
  },
  {
    id: "exposed-king",
    title: "Exposed King",
    tease: "Hunt the king that stayed too long.",
    tag: "exposedKing",
    accent: "#ff8f7a",
  },
  {
    id: "mate-in-1",
    title: "Mate in 1",
    tease: "One move. Close it.",
    tag: "mateIn1",
    accent: "#f5c542",
  },
  {
    id: "mate-in-2",
    title: "Mate in 2",
    tease: "A short speed run.",
    tag: "mateIn2",
    accent: "#e8a23a",
  },
  {
    id: "fork",
    title: "Fork",
    tease: "One move, two targets.",
    tag: "fork",
    accent: "#7ec8c3",
  },
  {
    id: "pin",
    title: "Pin",
    tease: "Nail a piece to something worse.",
    tag: "pin",
    accent: "#c4b5a0",
  },
  {
    id: "sacrifice",
    title: "Sacrifice",
    tease: "Give material. Take the game.",
    tag: "sacrifice",
    accent: "#d4a5c9",
  },
];

export function practiceDeckTitle(tag: string): string {
  return PRACTICE_DECKS.find((deck) => deck.tag === tag)?.title ?? tag;
}
