import { useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { BoardThumb } from "./BoardThumb";
import { displayTags, formatTagLabel } from "../lib/cardTags";
import { uciLineToSan, uciToArrow, uciToSan } from "../lib/uci";

const PLAYED_ARROW = "rgba(255, 143, 122, 0.95)";
const BEST_ARROW = "rgba(212, 168, 92, 0.95)";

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

function arrowsFor(card: TileCard) {
  const played = card.played_line[0] ? uciToArrow(card.played_line[0], PLAYED_ARROW) : null;
  const best = card.best_line[0] ? uciToArrow(card.best_line[0], BEST_ARROW) : null;
  const same = played && best && played[0] === best[0] && played[1] === best[1];
  const arrows = same ? [best] : [played, best].filter((arrow) => arrow != null);
  return arrows.length > 0 ? arrows : undefined;
}

export function CardTile({ card, meta, actions, selected }: Props) {
  const [flipped, setFlipped] = useState(false);
  const extraTags = displayTags(card.tags, 2);
  const played = useMemo(() => uciLineToSan(card.fen, card.played_line), [card.fen, card.played_line]);
  const best = useMemo(() => uciLineToSan(card.fen, card.best_line), [card.fen, card.best_line]);
  const playedUci = card.played_line[0];
  const bestUci = card.best_line[0];
  const sameMove = Boolean(playedUci && bestUci && playedUci === bestUci);
  const arrows = useMemo(() => arrowsFor(card) ?? [], [card]);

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
        aria-label={flipped ? "Flip card to the board" : "Flip card to the answer"}
        onClick={toggle}
        onKeyDown={onKey}
      >
        <div className="card-tile-inner">
          <div className="card-tile-face">
            <BoardThumb
              fen={card.fen}
              orientation={card.side_to_move === "b" ? "black" : "white"}
              arrows={arrows}
              size={240}
            />
            <div className="card-tile-caption">
              <div className="card-tile-head">
                <span className={`sev sev-${card.severity ?? "unknown"}`}>{card.severity ?? "—"}</span>
                {meta}
                <span>
                  {card.move_number}
                  {card.side_to_move === "b" ? "…" : "."}
                </span>
              </div>
              <p className="card-tile-moves">
                {sameMove ? (
                  <code className="best-move">{uciToSan(card.fen, playedUci)}</code>
                ) : (
                  <>
                    <code className="played-move">{uciToSan(card.fen, playedUci)}</code>
                    <span aria-hidden="true">→</span>
                    <code className="best-move">{uciToSan(card.fen, bestUci)}</code>
                  </>
                )}
              </p>
              {extraTags.length > 0 && (
                <p className="card-tile-tags">{extraTags.map(formatTagLabel).join(" · ")}</p>
              )}
            </div>
          </div>
          <div className="card-tile-face card-tile-backface">
            <p className="card-tile-answer-label">{played ? "You played" : "Position"}</p>
            <p className="card-tile-answer">{played || "Saved from study"}</p>
            <p className="card-tile-answer-label">Best line</p>
            <p className="card-tile-answer">{best || "—"}</p>
            {card.winpct_loss != null && card.winpct_loss > 0.5 && (
              <p className="card-tile-tags">{card.winpct_loss.toFixed(0)}% worse</p>
            )}
          </div>
        </div>
      </div>
      <div className="card-tile-actions" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="ghost" onClick={toggle}>
          {flipped ? "Show board" : "Show answer"}
        </button>
        {actions}
      </div>
    </li>
  );
}
