/** Vertical mirror + color swap so the solver is always White (python-chess Board.mirror). */

const CASTLE_ORDER = ["K", "Q", "k", "q"] as const;

export function flipSquare(square: string): string {
  if (square.length < 2) return square;
  const file = square[0];
  const rank = Number(square[1]);
  if (!file || Number.isNaN(rank)) return square;
  return `${file}${9 - rank}`;
}

export function flipUci(uci: string): string {
  if (!uci || uci.length < 4) return uci;
  const from = flipSquare(uci.slice(0, 2));
  const to = flipSquare(uci.slice(2, 4));
  const promo = uci.length > 4 ? uci.slice(4) : "";
  return `${from}${to}${promo}`;
}

export function flipFen(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 4) return fen;

  const placement = parts[0]
    .split("/")
    .reverse()
    .map((rank) =>
      rank
        .split("")
        .map((ch) => {
          if (ch >= "a" && ch <= "z") return ch.toUpperCase();
          if (ch >= "A" && ch <= "Z") return ch.toLowerCase();
          return ch;
        })
        .join(""),
    )
    .join("/");

  const turn = parts[1] === "w" ? "b" : "w";

  let castling = "-";
  if (parts[2] && parts[2] !== "-") {
    const swapped = parts[2]
      .split("")
      .map((ch) => {
        if (ch === "K") return "k";
        if (ch === "Q") return "q";
        if (ch === "k") return "K";
        if (ch === "q") return "Q";
        return ch;
      })
      .join("");
    castling = CASTLE_ORDER.filter((ch) => swapped.includes(ch)).join("") || "-";
  }

  const ep = parts[3] && parts[3] !== "-" ? flipSquare(parts[3]) : "-";
  const half = parts[4] ?? "0";
  const full = parts[5] ?? "1";
  return [placement, turn, castling, ep, half, full].join(" ");
}
