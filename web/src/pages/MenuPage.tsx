import { Link } from "react-router-dom";
import { pgaReviewUrl } from "../lib/api";

export function MenuPage() {
  const pga = pgaReviewUrl();

  return (
    <div className="page menu-page">
      <header className="menu-hero">
        <p className="brand">ICC study tools</p>
        <h1>Choose a workspace</h1>
        <p className="lede">
          Prototype menu — Game Review Cards lives here; Post-Game Analysis opens in its own app.
        </p>
      </header>

      <div className="menu-choices">
        <Link to="/cards" className="menu-choice primary">
          <span className="menu-choice-kicker">New</span>
          <strong>Game Review Cards</strong>
          <span>Turn your mistakes into flashcards. Review and Improve modes.</span>
        </Link>

        <a href={pga} className="menu-choice" target="_blank" rel="noreferrer">
          <span className="menu-choice-kicker">Existing</span>
          <strong>Post-Game Analysis</strong>
          <span>Full-game Stockfish review with move-by-move insights.</span>
          <span className="menu-choice-url">{pga}</span>
        </a>
      </div>
    </div>
  );
}
