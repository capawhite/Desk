import { NavLink, useLocation } from "react-router-dom";

const LINKS = [
  { to: "/", label: "Browse", end: true },
  { to: "/cards/decks", label: "Decks", end: false },
  { to: "/cards/review", label: "Review", end: false },
  { to: "/cards/practice", label: "Practice", end: false },
  { to: "/cards/upload", label: "Add games", end: false },
  { to: "/cards/create", label: "Create card", end: false },
  { to: "/cards/stats", label: "Stats", end: false },
];

export function SiteNav() {
  const { pathname } = useLocation();
  return (
    <nav className="site-nav">
      <NavLink to="/" className="brand site-brand">
        Game Review Cards
      </NavLink>
      <div className="site-nav-links">
        {LINKS.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            end={link.end}
            className={({ isActive }) => {
              const onBrowse = link.to === "/" && (pathname === "/" || pathname === "/cards/browse");
              return `site-link${isActive || onBrowse ? " is-active" : ""}`;
            }}
          >
            {link.label}
          </NavLink>
        ))}
        <a
          className="site-link"
          href="https://relaxed.onrender.com/"
          target="_blank"
          rel="noreferrer"
        >
          Puzzles
        </a>
      </div>
    </nav>
  );
}
