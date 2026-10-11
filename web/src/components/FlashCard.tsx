import type { KeyboardEvent, MouseEvent, ReactNode } from "react";

type Side = "front" | "back";

type Props = {
  side: Side;
  onFlip?: () => void;
  front: ReactNode;
  back: ReactNode;
  className?: string;
};

/** Physical-feeling two-sided flashcard with CSS 3D flip. */
export function FlashCard({ side, onFlip, front, back, className }: Props) {
  const flipped = side === "back";

  function handleClick(e: MouseEvent) {
    if (!onFlip) return;
    const t = e.target as HTMLElement;
    if (t.closest("[data-no-flip]")) return;
    onFlip();
  }

  function handleKey(e: KeyboardEvent) {
    if (!onFlip) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onFlip();
    }
  }

  return (
    <div className={`flash-scene${className ? ` ${className}` : ""}`}>
      <div
        className={`flash-card${flipped ? " is-flipped" : ""}`}
        onClick={handleClick}
        onKeyDown={handleKey}
        role="button"
        tabIndex={0}
        aria-label={flipped ? "Flip card to front" : "Flip card to back"}
      >
        <div className="flash-face flash-face-front">{front}</div>
        <div className="flash-face flash-face-back">{back}</div>
      </div>
    </div>
  );
}
