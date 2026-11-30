import { useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { BoardThumb } from "./BoardThumb";
import { displayTags, formatTagLabel } from "../lib/cardTags";
import { answerArrows, uciLineToNumberedSan } from "../lib/uci";

export type TileCard = {
  id: string;
  fen: string;
  side_to_move: string;
  move_number: number;
  severity?: string | null;
  tags: string[];
  played_line: string[];
  best_line: string[];
  winpct_loss?: number | null;
};

type Props = {
  card: TileCard;
  meta?: ReactNode;
  actions?: ReactNode;
  selected?: boolean;
};

export function CardTile({ card, meta, actions, selected }: Props) {
  const [flipped, setFlipped] = useState(false);
  const answerTags = displayTags(card.tags, 3);
  const orientation = card.side_to_move === "b" ? "black" : "white";
  const sideCue = card.side_to_move === "b" ? "Black to move" : "White to move";
  const backArrows = useMemo(
    () => answerArrows(card.played_line[0], card.best_line[0]),
    [card.played_line, card.best_line],
  );
  const playedNumbered = useMemo(
    () => (card.played_line.length ? uciLineToNumberedSan(card.fen, card.played_line) : ""),
    [card.fen, card.played_line],
  );
  const bestNumbered = useMemo(
    () => (card.best_line.length ? uciLineToNumberedSan(card.fen, card.best_line) : ""),
    [card.fen, card.best_line],
  );

  function toggle() {
    setFlipped((current) => !current);
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggle();
    }
  }

  return (
    <li className={`card-tile${flipped ? " is-flipped" : ""}${selected ? " is-selected" : ""}`}>
      <div
        className="card-tile-flip"
        role="button"
        tabIndex={0}
        aria-label={flipped ? "Flip card to the prompt" : "Flip card to the answer"}
        onClick={toggle}
        onKeyDown={onKey}
      >
        <div className="card-tile-inner">
          <div className="card-tile-face">
            <BoardThumb fen={card.fen} orientation={orientation} arrows={[]} size={240} />
            <div className="card-tile-caption">
              <div className="card-tile-head">
                <span className={`sev sev-${card.severity ?? "unknown"}`}>{card.severity ?? "—"}</span>
                <span>
                  {card.move_number}
                  {card.side_to_move === "b" ? "…" : "."}
                </span>
              </div>
              {meta ? <div className="card-tile-meta">{meta}</div> : null}
              <p className="card-tile-prompt">{sideCue}</p>
            </div>
          </div>
          <div className="card-tile-face card-tile-backface">
            <BoardThumb fen={card.fen} orientation={orientation} arrows={backArrows} size={240} />
            <div className="card-tile-caption">
              {(card.severity || playedNumbered) && (
                <div className="card-tile-head card-tile-played-row">
                  {card.severity ? (
                    <span className={`sev sev-${card.severity}`}>{card.severity}</span>
                  ) : null}
                  {playedNumbered ? (
                    <p className="card-tile-played-inline">
                      <span className="card-tile-answer-label">You played</span>{" "}
                      <code className="played-move">{playedNumbered}</code>
                    </p>
                  ) : null}
                </div>
              )}
              <p className="card-tile-answer-label">Best line</p>
              <p className="card-tile-answer">
                <code className="best-move">{bestNumbered || "—"}</code>
              </p>
              {card.winpct_loss != null && card.winpct_loss > 0.5 && (
                <p className="card-tile-tags">{card.winpct_loss.toFixed(0)}% worse</p>
              )}
              {answerTags.length > 0 && (
                <p className="card-tile-tags">{answerTags.map(formatTagLabel).join(" · ")}</p>
              )}
            </div>
          </div>
        </div>
      </div>
      <div className="card-tile-actions" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="ghost" onClick={toggle}>
          {flipped ? "Show board" : "Show answer"}
        </button>
        {!flipped ? actions : null}
      </div>
    </li>
  );
}
