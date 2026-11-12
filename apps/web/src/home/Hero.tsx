import { lazy, Suspense } from "react";
import { Link } from "react-router-dom";
import { SAMPLE_LESSON_HREF } from "./data";

const DemoBoard = lazy(() => import("./DemoBoard").then((m) => ({ default: m.DemoBoard })));

export function Hero() {
  return (
    <header className="home-hero">
      <div className="home-hero-copy">
        <p className="home-eyebrow">Desk</p>
        <h1 className="home-hero-title">Turn the positions you study into positions you remember.</h1>
        <p className="home-hero-lead">
          Import your games, open PDF lessons, or watch a GM video — every position sits on a live
          board you can save as a flashcard.
        </p>
        <div className="home-hero-actions">
          <Link className="home-cta home-cta-primary" to={SAMPLE_LESSON_HREF}>
            Try it now
          </Link>
          <Link className="home-cta" to="/cards/upload">
            Import your games
          </Link>
        </div>
      </div>
      <div className="home-hero-demo">
        <Suspense fallback={<div className="home-demo-skeleton" aria-hidden="true" />}>
          <DemoBoard boardWidth={300} />
        </Suspense>
      </div>
    </header>
  );
}
