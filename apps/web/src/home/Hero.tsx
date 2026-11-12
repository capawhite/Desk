import { Link } from "react-router-dom";
import { SAMPLE_LESSON_HREF } from "./data";
import { HeroCollage } from "./HeroCollage";

export function Hero() {
  return (
    <header className="home-hero">
      <div className="home-hero-copy">
        <p className="home-eyebrow">Desk</p>
        <h1 className="home-hero-title">Anything you study becomes a position.</h1>
        <p className="home-hero-lead">
          Videos, PDFs, and your own games — open them on a live board, then save what matters as a
          flashcard.
        </p>
        <div className="home-hero-actions">
          <Link className="home-cta home-cta-primary" to={SAMPLE_LESSON_HREF}>
            Try a 2-minute sample
          </Link>
          <Link className="home-cta" to="/cards/upload">
            Import your games
          </Link>
        </div>
      </div>
      <div className="home-hero-demo">
        <HeroCollage />
      </div>
    </header>
  );
}
