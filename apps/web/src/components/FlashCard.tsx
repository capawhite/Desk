import type { CSSProperties, MouseEvent, ReactNode } from "react";

type Side = "front" | "back";

type Props = {
  side: Side;
  onFlip?: () => void;
  front: ReactNode;
  back: ReactNode;
  className?: string;
  /** Drives card height so front padding matches the board (avoids empty vertical space). */
  boardWidth?: number;
};

/** Physical-feeling two-sided flashcard with CSS 3D flip. Flip control lives in chrome. */
export function FlashCard({ side, onFlip, front, back, className, boardWidth }: Props) {
  const flipped = side === "back";

  function handleClick(e: MouseEvent) {
    if (!onFlip) return;
    const t = e.target as HTMLElement;
    if (t.closest("[data-no-flip]")) return;
    if (t.closest("button, a, input, textarea, select, [role='button']")) return;
    onFlip();
  }

  const style =
    boardWidth != null
      ? ({ ["--board-size" as string]: `${boardWidth}px` } as CSSProperties)
      : undefined;

  return (
    <div className={`flash-scene${className ? ` ${className}` : ""}`} style={style}>
      <div
        className={`flash-card${flipped ? " is-flipped" : ""}`}
        onClick={handleClick}
        aria-hidden={false}
      >
        <div className="flash-face flash-face-front">{front}</div>
        <div className="flash-face flash-face-back">{back}</div>
      </div>
    </div>
  );
}
