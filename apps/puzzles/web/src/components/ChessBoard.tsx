import { useEffect, useMemo, useState } from "react";
import { Chessboard as ReactChessboard } from "react-chessboard";
import type { Arrow } from "react-chessboard/dist/chessboard/types";
import { boardColors } from "../lib/settings/themes";
import type { BoardThemeId, PieceThemeId } from "../lib/settings/types";

export type CustomSquareStyles = Partial<Record<string, Record<string, string | number>>>;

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
  onSquareClick?: (square: string) => void;
  onPieceDrop?: (sourceSquare: string, targetSquare: string, piece: string) => boolean;
  shake?: boolean;
};

const SELECT = "rgba(214, 176, 74, 0.72)";
const DEST = "rgba(61, 107, 90, 0.38)";
const LAST = "rgba(214, 176, 74, 0.38)";
const HINT = "rgba(61, 107, 90, 0.5)";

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
  onSquareClick,
  onPieceDrop,
  shake = false,
}: Props) {
  const colors = boardColors(boardTheme);
  const coarsePointer = useCoarsePointer();
  const customArrows = useMemo(() => (arrows ?? []) as Arrow[], [arrows]);

  const customSquareStyles = useMemo(() => {
    const styles: CustomSquareStyles = {};
    if (lastMove) {
      styles[lastMove.from] = { backgroundColor: LAST };
      styles[lastMove.to] = { backgroundColor: LAST };
    }
    if (hintSquare) {
      styles[hintSquare] = { backgroundColor: HINT };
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
  }, [destSquares, hintSquare, lastMove, selectedSquare]);

  return (
    <div className={`board-frame pieces-${pieceTheme}${shake ? " shake" : ""}`} style={{ width: boardWidth }}>
      <ReactChessboard
        position={fen}
        arePiecesDraggable={interactive && !coarsePointer}
        onPieceDrop={(from, to, piece) => onPieceDrop?.(from, to, piece) ?? false}
        onPieceClick={(_piece, square) => onSquareClick?.(square)}
        onSquareClick={(square) => onSquareClick?.(square)}
        autoPromoteToQueen={autoQueen}
        boardWidth={boardWidth}
        boardOrientation="white"
        animationDuration={220}
        customArrows={customArrows}
        customSquareStyles={customSquareStyles}
        customBoardStyle={{ borderRadius: "6px" }}
        customLightSquareStyle={{ backgroundColor: colors.light }}
        customDarkSquareStyle={{ backgroundColor: colors.dark }}
      />
    </div>
  );
}
