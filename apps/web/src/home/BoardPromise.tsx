import { useState } from "react";
import { Link } from "react-router-dom";
import { BoardThumb } from "../components/BoardThumb";
import { useT, type MessageKey } from "../i18n";
import { SEQ } from "../lib/curriculum/sequences";
import { SAMPLE_LESSON_HREF } from "./data";

type ContextId = "video" | "pdf" | "tactics" | "review";

const CONTEXTS: {
  id: ContextId;
  labelKey: MessageKey;
  bodyKey: MessageKey;
  linkKey: MessageKey;
  to: string;
  fen: string;
}[] = [
  {
    id: "video",
    labelKey: "home.boardTabVideo",
    bodyKey: "home.boardBodyVideo",
    linkKey: "home.boardLinkVideo",
    to: SAMPLE_LESSON_HREF,
    fen: SEQ.mateIn1.previewFen,
  },
  {
    id: "pdf",
    labelKey: "home.boardTabPdf",
    bodyKey: "home.boardBodyPdf",
    linkKey: "home.boardLinkPdf",
    to: "/lessons/lesson-ataque-indio-de-rey",
    fen: SEQ.pin.previewFen,
  },
  {
    id: "tactics",
    labelKey: "home.boardTabTactics",
    bodyKey: "home.boardBodyTactics",
    linkKey: "home.boardLinkTactics",
    to: "/puzzles",
    fen: SEQ.fork.previewFen,
  },
  {
    id: "review",
    labelKey: "home.boardTabReview",
    bodyKey: "home.boardBodyReview",
    linkKey: "home.boardLinkReview",
    to: "/gym",
    fen: SEQ.sacrifice.previewFen,
  },
];

export function BoardPromise() {
  const t = useT();
  const [active, setActive] = useState<ContextId>("video");
  const current = CONTEXTS.find((c) => c.id === active) ?? CONTEXTS[0]!;

  return (
    <section className="home-section home-board-promise" aria-labelledby="board-promise-title">
      <h2 id="board-promise-title" className="home-section-title">
        {t("home.boardTitle")}
      </h2>
      <p className="home-section-lead">{t("home.boardLead")}</p>

      <div className="home-board-demo">
        <div className="home-board-tabs" role="tablist" aria-label={t("home.boardTabsAria")}>
          {CONTEXTS.map((ctx) => (
            <button
              key={ctx.id}
              type="button"
              role="tab"
              aria-selected={active === ctx.id}
              className={`home-board-tab${active === ctx.id ? " is-active" : ""}`}
              onClick={() => setActive(ctx.id)}
            >
              {t(ctx.labelKey)}
            </button>
          ))}
        </div>

        <div className="home-board-panel" role="tabpanel">
          <div className="home-board-panel-board" aria-hidden="true">
            <BoardThumb fen={current.fen} orientation="white" size={220} />
          </div>
          <div className="home-board-panel-copy">
            <p className="home-board-panel-body">{t(current.bodyKey)}</p>
            <Link className="home-text-link" to={current.to}>
              {t(current.linkKey)}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
