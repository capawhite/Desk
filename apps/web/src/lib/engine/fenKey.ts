/** Cache key: piece placement, side, castling, en passant. Clocks ignored. */
export function fenKey(fen: string): string {
  return fen.split(" ").slice(0, 4).join(" ");
}

export function sideToMove(fen: string): "w" | "b" {
  return fen.split(" ")[1] === "b" ? "b" : "w";
}
