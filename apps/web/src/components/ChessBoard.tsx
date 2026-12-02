import { useMemo } from "react";
import { Chessboard as ReactChessboard } from "react-chessboard";
import type { Arrow } from "react-chessboard/dist/chessboard/types";

type BoardOrientation = "white" | "black";

export type CustomSquareStyles = Partial<Record<string, Record<string, string | number>>>;

type Props = {
  fen: string;
  boardOrientation?: BoardOrientation;
  boardWidth?: number;
  customSquareStyles?: CustomSquareStyles;
  customArrows?: [string, string, string?][];
  animationDuration?: number;
  arePiecesDraggable?: boolean;
  isDraggablePiece?: (args: { piece: string; sourceSquare: string }) => boolean;
  onPieceDrop?: (sourceSquare: string, targetSquare: string, piece: string) => boolean;
};

/**
 * Desk Gym board chrome (hexes + 4px radius, no rim shadow).
 */
export function ChessBoard({
  fen,
  boardOrientation = "white",
  boardWidth = 420,
  customSquareStyles,
  customArrows,
  animationDuration = 200,
  arePiecesDraggable = false,
  isDraggablePiece,
  onPieceDrop,
}: Props) {
  const arrows = useMemo(() => (customArrows ?? []) as Arrow[], [customArrows]);

  return (
    <div className="board-frame" style={{ width: boardWidth }}>
      <ReactChessboard
        position={fen}
        arePiecesDraggable={arePiecesDraggable}
        {...(isDraggablePiece ? { isDraggablePiece } : {})}
        onPieceDrop={onPieceDrop}
        boardWidth={boardWidth}
        boardOrientation={boardOrientation}
        animationDuration={animationDuration}
        customArrows={arrows}
        customSquareStyles={customSquareStyles}
        customBoardStyle={{ borderRadius: "4px" }}
        customLightSquareStyle={{ backgroundColor: "#e8dcc8" }}
        customDarkSquareStyle={{ backgroundColor: "#6b8f71" }}
      />
    </div>
  );
}
