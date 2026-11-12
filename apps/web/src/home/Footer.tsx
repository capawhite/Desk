import { Link } from "react-router-dom";

export function HomeFooter() {
  return (
    <footer className="home-footer">
      <nav className="home-footer-nav" aria-label="Footer">
        <Link to="/cards/upload">Import games</Link>
        <Link to="/library">Library</Link>
        <Link to="/gym">Gym</Link>
        <Link to="/puzzles">Puzzles</Link>
        <Link to="/cards/browse">Your cards</Link>
      </nav>
    </footer>
  );
}
