import { Link } from "react-router-dom";

export function HomePage() {
  return (
    <div className="page home-page">
      <p className="brand">Game Review Cards</p>
      <h1>Train from your games and puzzles</h1>
      <p className="home-lead">
        Study key moments from your own games, or solve puzzles — same place, one session.
      </p>
      <div className="home-actions">
        <Link className="home-cta home-cta-primary" to="/cards/browse">
          Study my games
        </Link>
        <Link className="home-cta" to="/puzzles">
          Solve puzzles
        </Link>
      </div>
    </div>
  );
}
