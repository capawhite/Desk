import { NavLink, useLocation } from "react-router-dom";

const GAMES_TOOLS = [
  { to: "/cards/review", label: "Review", end: false },
  { to: "/cards/practice", label: "Find move", end: false },
  { to: "/cards/browse", label: "Library", end: true },
  { to: "/cards/upload", label: "Add", end: false },
  { to: "/lessons/lesson-illescas-001", label: "Lessons", end: false },
];

export function SiteNav() {
  const { pathname } = useLocation();
  const inGames = pathname.startsWith("/cards") || pathname.startsWith("/lessons");
  const inPuzzles = pathname === "/puzzles" || pathname.startsWith("/puzzles/");

  return (
    <nav className="site-nav">
      <div className="site-nav-main">
        <NavLink to="/" className="brand site-brand" end aria-label="Desk home">
          Desk
        </NavLink>
        <div className="site-mode-links" role="navigation" aria-label="Modes">
          <NavLink
            to="/cards/browse"
            className={() => `site-mode${inGames ? " is-active" : ""}`}
          >
            Games
          </NavLink>
          <NavLink
            to="/puzzles"
            end
            className={() => `site-mode${inPuzzles ? " is-active" : ""}`}
          >
            Puzzles
          </NavLink>
        </div>
      </div>
      {inGames && (
        <div className="site-tool-links" role="navigation" aria-label="Games tools">
          {GAMES_TOOLS.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) => {
                const onLibrary =
                  link.to === "/cards/browse" &&
                  (pathname === "/cards/browse" ||
                    pathname === "/cards" ||
                    pathname.startsWith("/cards/view/") ||
                    pathname.startsWith("/cards/edit/"));
                return `site-tool${isActive || onLibrary ? " is-active" : ""}`;
              }}
            >
              {link.label}
            </NavLink>
          ))}
        </div>
      )}
    </nav>
  );
}
