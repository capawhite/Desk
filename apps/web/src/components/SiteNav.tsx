import { NavLink, useLocation } from "react-router-dom";

const PRIMARY = [
  { to: "/library", label: "Learn", end: false, match: "learn" as const },
  { to: "/gym", label: "Gym", end: false, match: "gym" as const },
  { to: "/cards/browse", label: "Cards", end: false, match: "library" as const },
];

const GYM_TOOLS = [
  { to: "/cards/review", label: "Review", end: false },
  { to: "/cards/test", label: "Test Yourself", end: false },
  { to: "/cards/decks", label: "Decks", end: false },
  { to: "/puzzles", label: "Tactics trainer", end: true },
];

const LIBRARY_TOOLS = [
  { to: "/cards/upload", label: "Import games", end: false },
];

function inLearn(pathname: string) {
  return pathname === "/library" || pathname.startsWith("/library/") || pathname.startsWith("/lessons");
}

function inGym(pathname: string) {
  return (
    pathname === "/gym" ||
    pathname.startsWith("/gym/") ||
    pathname.startsWith("/cards/review") ||
    pathname.startsWith("/cards/test") ||
    pathname.startsWith("/cards/practice") ||
    pathname.startsWith("/cards/improve") ||
    pathname.startsWith("/cards/decks") ||
    pathname === "/puzzles" ||
    pathname.startsWith("/puzzles/")
  );
}

function inLibrary(pathname: string) {
  if (inGym(pathname) || inLearn(pathname)) return false;
  return (
    pathname === "/cards" ||
    pathname.startsWith("/cards/browse") ||
    pathname.startsWith("/cards/upload") ||
    pathname.startsWith("/cards/packs") ||
    pathname.startsWith("/cards/stats") ||
    pathname.startsWith("/cards/create") ||
    pathname.startsWith("/cards/edit/") ||
    pathname.startsWith("/cards/view/")
  );
}

function primaryActive(
  match: (typeof PRIMARY)[number]["match"],
  pathname: string,
): boolean {
  if (match === "learn") return inLearn(pathname);
  if (match === "gym") return inGym(pathname);
  if (match === "library") return inLibrary(pathname);
  return false;
}

export function SiteNav() {
  const { pathname } = useLocation();
  const showGymTools = inGym(pathname);
  const showLibraryTools = inLibrary(pathname);

  return (
    <nav className="site-nav">
      <div className="site-nav-main">
        <NavLink
          to="/"
          className="brand site-brand"
          end
          aria-label="Miguel Illescas Chess Academy (EDAMI) home"
          title="Miguel Illescas Chess Academy (EDAMI)"
        >
          EDAMI
        </NavLink>
        <div className="site-mode-links" role="navigation" aria-label="Main">
          {PRIMARY.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={() => `site-mode${primaryActive(link.match, pathname) ? " is-active" : ""}`}
            >
              {link.label}
            </NavLink>
          ))}
        </div>
      </div>

      {showGymTools && (
        <div className="site-tool-links" role="navigation" aria-label="Gym">
          {GYM_TOOLS.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) => {
                const onPuzzles =
                  link.to === "/puzzles" &&
                  (pathname === "/puzzles" || pathname.startsWith("/puzzles/"));
                return `site-tool${isActive || onPuzzles ? " is-active" : ""}`;
              }}
            >
              {link.label}
            </NavLink>
          ))}
        </div>
      )}

      {showLibraryTools && (
        <div className="site-tool-links" role="navigation" aria-label="Your cards">
          {LIBRARY_TOOLS.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) => `site-tool${isActive ? " is-active" : ""}`}
            >
              {link.label}
            </NavLink>
          ))}
        </div>
      )}
    </nav>
  );
}
