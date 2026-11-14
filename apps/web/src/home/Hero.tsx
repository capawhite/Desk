import { Link } from "react-router-dom";
import { SAMPLE_LESSON_HREF } from "./data";
import { HeroCollage } from "./HeroCollage";

export function Hero() {
  return (
    <header className="home-hero">
      <div className="home-hero-copy">
        <p className="home-eyebrow">Miguel Illescas Chess Academy (EDAMI)</p>
        <h1 className="home-hero-title">Chess is immense. Make it manageable.</h1>
        <p className="home-hero-lead">
          We turn key moments from our video and PDF courses — or your own games — into
          flashcards. Or make your own anytime: while you watch, play, or study.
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
