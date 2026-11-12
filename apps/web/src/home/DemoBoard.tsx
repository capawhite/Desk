import { lazy, Suspense, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { tryDropUci } from "../lib/lesson/tryDrop";
import { lastMoveSquares, uciToSan } from "../lib/uci";
import type { CustomSquareStyles } from "../components/ChessBoard";
import { DEMO_FEN, DEMO_HINT_UCI, SAMPLE_LESSON_HREF } from "./data";

const ChessBoard = lazy(() =>
  import("../components/ChessBoard").then((m) => ({ default: m.ChessBoard })),
);

type Props = {
  boardWidth?: number;
};

export function DemoBoard({ boardWidth = 300 }: Props) {
  const [fen, setFen] = useState<string>(DEMO_FEN);
  const [lastUci, setLastUci] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);

  const orientation = DEMO_FEN.includes(" b ") ? "black" : "white";
  const highlight = lastMoveSquares(lastUci ?? undefined);

  const squareStyles: CustomSquareStyles | undefined = useMemo(() => {
    if (!highlight) return undefined;
    return {
      [highlight.from]: { background: "rgba(212, 168, 92, 0.45)" },
      [highlight.to]: { background: "rgba(212, 168, 92, 0.65)" },
    };
  }, [highlight]);

  function applyMove(from: string, to: string, piece: string): boolean {
    if (moved) return false;
    const dropped = tryDropUci(fen, from, to, piece);
    if (!dropped) return false;
    setFen(dropped.fenAfter);
    setLastUci(dropped.uci);
    setMoved(true);
    return true;
  }

  function onPieceDrop(source: string, target: string, piece: string): boolean {
    return applyMove(source, target, piece);
  }

  function onSaveDemo() {
    setToast("Saved locally — open a lesson to keep flashcards for real.");
    window.setTimeout(() => setToast(null), 2800);
  }

  const san = lastUci ? uciToSan(DEMO_FEN, lastUci) : null;
  const hintSan = uciToSan(DEMO_FEN, DEMO_HINT_UCI);

  return (
    <div className="home-demo">
      <p className="home-demo-kicker">Try a move</p>
      <Suspense
        fallback={
          <div
            className="home-demo-skeleton"
            style={{ width: boardWidth, height: boardWidth }}
            aria-hidden="true"
          />
        }
      >
        <ChessBoard
          fen={fen}
          boardOrientation={orientation}
          boardWidth={boardWidth}
          arePiecesDraggable={!moved}
          onPieceDrop={onPieceDrop}
          customSquareStyles={squareStyles}
        />
      </Suspense>
      {!moved && (
        <div className="home-demo-click">
          <button
            type="button"
            className="ghost"
            onClick={() => {
              const from = DEMO_HINT_UCI.slice(0, 2);
              const to = DEMO_HINT_UCI.slice(2, 4);
              applyMove(from, to, "wQ");
            }}
          >
            Play suggested move ({hintSan})
          </button>
        </div>
      )}
      {san && <p className="home-demo-san">You played {san}</p>}
      {toast && (
        <p className="home-demo-toast" role="status">
          {toast}
        </p>
      )}
      <div className="home-demo-actions">
        <button type="button" className="home-cta" onClick={onSaveDemo}>
          Save as flashcard
        </button>
        <Link className="home-cta" to={SAMPLE_LESSON_HREF}>
          Play vs computer
        </Link>
        <Link className="home-cta" to={SAMPLE_LESSON_HREF}>
          Analyze
        </Link>
      </div>
    </div>
  );
}
