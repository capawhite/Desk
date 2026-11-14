import { Link } from "react-router-dom";
import { SAMPLE_LESSON_HREF } from "./data";

const WAYS = [
  {
    title: "Your games",
    body: "Import from Lichess, Chess.com, or a PGN. Tough spots become flashcards automatically.",
    to: "/cards/upload",
    visual: "games" as const,
  },
  {
    title: "PDF lessons",
    body: "Read annotated text with a live board beside every diagram.",
    to: "/lessons/lesson-caro-avance",
    visual: "pdf" as const,
  },
  {
    title: "Video lessons",
    body: "Watch a GM explain while the board follows the on-screen position.",
    to: SAMPLE_LESSON_HREF,
    visual: "video" as const,
  },
];

function WayVisual({ kind }: { kind: "games" | "pdf" | "video" }) {
  if (kind === "games") {
    return (
      <div className="home-way-visual home-way-games" aria-hidden="true">
        <span className="home-way-board" />
        <span className="home-way-arrow" />
      </div>
    );
  }
  if (kind === "pdf") {
    return (
      <div className="home-way-visual home-way-pdf" aria-hidden="true">
        <span className="home-way-page" />
        <span className="home-way-board home-way-board-sm" />
      </div>
    );
  }
  return (
    <div className="home-way-visual home-way-video" aria-hidden="true">
      <span className="home-way-screen" />
      <span className="home-way-board home-way-board-overlay" />
    </div>
  );
}

export function ThreeWaysIn() {
  return (
    <section className="home-section" aria-labelledby="three-ways-title">
      <h2 id="three-ways-title" className="home-section-title">
        How material gets in
      </h2>
      <p className="home-section-lead">
        Courses and your own games feed the same flashcard library. Pick a path.
      </p>
      <div className="home-ways-grid">
        {WAYS.map((way) => (
          <Link key={way.title} className="home-way-card" to={way.to}>
            <WayVisual kind={way.visual} />
            <h3 className="home-way-title">{way.title}</h3>
            <p className="home-way-body">{way.body}</p>
            <span className="home-way-link">Open →</span>
          </Link>
        ))}
      </div>
      <p className="home-ways-tie">
        From any of them, save positions as cards — then Review and Test them in the Gym.
      </p>
    </section>
  );
}
