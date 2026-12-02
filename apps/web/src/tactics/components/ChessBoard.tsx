import { useEffect, useMemo, useState } from "react";
import { Chessboard as ReactChessboard } from "react-chessboard";
import type { Arrow } from "react-chessboard/dist/chessboard/types";
import {
  DESK_BOARD_DARK,
  DESK_BOARD_LIGHT,
  DESK_BOARD_RADIUS,
} from "../lib/deskBoardChrome";
import { checkedKingSquare } from "../lib/chess/fen";
import { boardColors } from "../lib/settings/themes";
import type { BoardThemeId, PieceThemeId } from "../lib/settings/types";

export type CustomSquareStyles = Partial<Record<string, Record<string, string | number>>>;

type BoardOrientation = "white" | "black";

type Props = {
  fen: string;
  boardWidth?: number;
  interactive?: boolean;
  selectedSquare?: string | null;
  destSquares?: string[];
  lastMove?: { from: string; to: string } | null;
  hintSquare?: string | null;
  arrows?: [string, string, string?][];
  boardTheme?: BoardThemeId;
  pieceTheme?: PieceThemeId;
  autoQueen?: boolean;
  /** Desk Gym embed: lock Desk hexes/radius, ignore board themes. */
  gymChrome?: boolean;
  /** Tint the last-move squares for outcome feedback. */
  lastMoveTone?: "good" | "bad" | "warn" | null;
  /** Solver perspective — bottom side of the board. */
  boardOrientation?: BoardOrientation;
  onSquareClick?: (square: string) => void;
  onPieceDrop?: (sourceSquare: string, targetSquare: string, piece: string) => boolean;
  shake?: boolean;
};

const SELECT = "rgba(214, 176, 74, 0.72)";
const DEST = "rgba(61, 107, 90, 0.38)";
const LAST = "rgba(214, 176, 74, 0.38)";
const LAST_GOOD = "rgba(76, 158, 110, 0.55)";
const LAST_BAD = "rgba(196, 84, 72, 0.55)";
const LAST_WARN = "rgba(212, 168, 92, 0.55)";
const CHECK = "rgba(196, 84, 72, 0.72)";
const HINT_FILL = "rgba(214, 176, 74, 0.35)";
const HINT_RING = "inset 0 0 0 3px rgba(214, 176, 74, 0.95)";

function lastMoveColor(tone: Props["lastMoveTone"]): string {
  if (tone === "good") return LAST_GOOD;
  if (tone === "bad") return LAST_BAD;
  if (tone === "warn") return LAST_WARN;
  return LAST;
}

function useCoarsePointer() {
  const [coarse, setCoarse] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(pointer: coarse)");
    const sync = () => setCoarse(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  return coarse;
}

export function ChessBoard({
  fen,
  boardWidth = 440,
  interactive = false,
  selectedSquare,
  destSquares = [],
  lastMove,
  hintSquare,
  arrows,
  boardTheme = "forest",
  pieceTheme = "classic",
  autoQueen = true,
  gymChrome = false,
  lastMoveTone = null,
  boardOrientation = "white",
  onSquareClick,
  onPieceDrop,
  shake = false,
}: Props) {
  const themeColors = boardColors(boardTheme);
  const colors = gymChrome
    ? { light: DESK_BOARD_LIGHT, dark: DESK_BOARD_DARK }
    : themeColors;
  const radius = gymChrome ? DESK_BOARD_RADIUS : "6px";
  const coarsePointer = useCoarsePointer();
  const customArrows = useMemo(() => (arrows ?? []) as Arrow[], [arrows]);
  const lastTint = lastMoveColor(lastMoveTone);
  const checkSquare = useMemo(() => checkedKingSquare(fen), [fen]);

  const customSquareStyles = useMemo(() => {
    const styles: CustomSquareStyles = {};
    if (lastMove) {
      styles[lastMove.from] = { backgroundColor: lastTint };
      styles[lastMove.to] = { backgroundColor: lastTint };
    }
    // After last-move so the king stays red even if it was part of the last ply.
    if (checkSquare) {
      styles[checkSquare] = { backgroundColor: CHECK };
    }
    if (hintSquare) {
      styles[hintSquare] = {
        backgroundColor: HINT_FILL,
        boxShadow: HINT_RING,
      };
    }
    if (selectedSquare) {
      styles[selectedSquare] = { backgroundColor: SELECT };
    }
    for (const square of destSquares) {
      styles[square] = {
        background: `radial-gradient(circle at center, ${DEST} 19%, transparent 20%)`,
      };
    }
    return styles;
  }, [checkSquare, destSquares, hintSquare, lastMove, lastTint, selectedSquare]);

  return (
    <div
      className={`board-frame pieces-${pieceTheme}${shake ? " shake" : ""}${gymChrome ? " board-frame-gym" : ""}`}
      style={{ width: boardWidth }}
    >
      <ReactChessboard
        position={fen}
        arePiecesDraggable={interactive && !coarsePointer}
        onPieceDrop={(from, to, piece) => onPieceDrop?.(from, to, piece) ?? false}
        onPieceClick={(_piece, square) => onSquareClick?.(square)}
        onSquareClick={(square) => onSquareClick?.(square)}
        autoPromoteToQueen={autoQueen}
        boardWidth={boardWidth}
        boardOrientation={boardOrientation}
        animationDuration={220}
        customArrows={customArrows}
        customSquareStyles={customSquareStyles}
        customBoardStyle={{ borderRadius: radius }}
        customLightSquareStyle={{ backgroundColor: colors.light }}
        customDarkSquareStyle={{ backgroundColor: colors.dark }}
      />
    </div>
  );
}
