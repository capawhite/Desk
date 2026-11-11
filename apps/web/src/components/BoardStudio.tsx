import { useEffect, useRef, useState } from "react";
import {
  boardReady,
  completeBoardThumb,
  findBoardSurface,
  snapshotBoard,
  subscribeBoardStudio,
  type BoardShot,
} from "../lib/boardThumb";
import { ChessBoard } from "./ChessBoard";

/** Renders one live board offscreen and captures it for the browse tiles. */
export function BoardStudio() {
  const [shot, setShot] = useState<BoardShot | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);

  useEffect(() => subscribeBoardStudio(setShot), []);

  useEffect(() => {
    if (!shot) return;
    const shotId = shot.id;
    let cancelled = false;
    let frames = 0;
    let timer = 0;

    const tick = () => {
      if (cancelled) return;
      const surface = frameRef.current ? findBoardSurface(frameRef.current) : null;
      frames += 1;
      if ((!surface || !boardReady(surface, shot.fen, shot.arrows)) && frames < 60) {
        timer = requestAnimationFrame(tick);
        return;
      }
      if (!surface) {
        completeBoardThumb(shotId, "");
        return;
      }
      snapshotBoard(surface)
        .then((url) => {
          if (!cancelled) completeBoardThumb(shotId, url);
        })
        .catch(() => {
          if (!cancelled) completeBoardThumb(shotId, "");
        });
    };

    timer = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(timer);
    };
  }, [shot]);

  return (
    <div className="board-studio" aria-hidden="true">
      <div ref={frameRef}>
        {shot ? (
          <ChessBoard
            key={shot.id}
            fen={shot.fen}
            boardOrientation={shot.orientation}
            boardWidth={shot.size}
            customArrows={shot.arrows}
            animationDuration={0}
          />
        ) : null}
      </div>
    </div>
  );
}
