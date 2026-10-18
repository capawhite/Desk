import { NavLink, useLocation } from "react-router-dom";

const LINKS = [
  { to: "/", label: "Home", end: true },
  { to: "/cards/browse", label: "Browse", end: true },
  { to: "/cards/decks", label: "Decks", end: false },
  { to: "/cards/review", label: "Review", end: false },
  { to: "/cards/practice", label: "Practice", end: false },
  { to: "/cards/upload", label: "Add games", end: false },
  { to: "/cards/create", label: "Create card", end: false },
  { to: "/cards/stats", label: "Stats", end: false },
  { to: "/puzzles", label: "Puzzles", end: true },
];

export function SiteNav() {
  const { pathname } = useLocation();
  return (
    <nav className="site-nav">
      <NavLink to="/" className="brand site-brand" end>
        Game Review Cards
      </NavLink>
      <div className="site-nav-links">
        {LINKS.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            end={link.end}
            className={({ isActive }) => {
              const onBrowse =
                link.to === "/cards/browse" &&
                (pathname === "/cards/browse" || pathname === "/cards");
              return `site-link${isActive || onBrowse ? " is-active" : ""}`;
            }}
          >
            {link.label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
