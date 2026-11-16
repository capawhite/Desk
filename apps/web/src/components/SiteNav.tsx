import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { LOCALES, useI18n, type Locale } from "../i18n";
import { getAuthMe, type AuthMe } from "../lib/api";

const PRIMARY = [
  { to: "/library", labelKey: "nav.learn" as const, end: false, match: "learn" as const },
  { to: "/gym", labelKey: "nav.gym" as const, end: false, match: "gym" as const },
  { to: "/cards/browse", labelKey: "nav.cards" as const, end: false, match: "library" as const },
];

const GYM_TOOLS = [
  { to: "/cards/review", labelKey: "nav.review" as const, end: false },
  { to: "/cards/test", labelKey: "nav.testYourself" as const, end: false },
  { to: "/cards/decks", labelKey: "nav.decks" as const, end: false },
  { to: "/puzzles", labelKey: "nav.tacticsTrainer" as const, end: true },
];

const LIBRARY_TOOLS = [
  { to: "/cards/upload", labelKey: "nav.importGames" as const, end: false },
];

function inLearn(pathname: string) {
  return (
    pathname === "/library" ||
    pathname.startsWith("/library/") ||
    pathname.startsWith("/lessons") ||
    pathname.startsWith("/series")
  );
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
  const { t, locale, setLocale } = useI18n();
  const showGymTools = inGym(pathname);
  const showLibraryTools = inLibrary(pathname);
  const [me, setMe] = useState<AuthMe | null>(null);

  useEffect(() => {
    let live = true;
    getAuthMe()
      .then((row) => {
        if (live) setMe(row);
      })
      .catch(() => {
        if (live) setMe(null);
      });
    return () => {
      live = false;
    };
  }, [pathname]);

  const accountLabel = me?.authenticated
    ? (me.email?.split("@")[0] ?? t("nav.account"))
    : t("nav.guest");

  return (
    <nav className="site-nav">
      <div className="site-nav-main">
        <NavLink
          to="/"
          className="brand site-brand"
          end
          aria-label={t("nav.brandHome")}
          title={t("nav.brandTitle")}
        >
          EDAMI
        </NavLink>
        <div className="site-mode-links" role="navigation" aria-label={t("nav.main")}>
          {PRIMARY.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={() => `site-mode${primaryActive(link.match, pathname) ? " is-active" : ""}`}
            >
              {t(link.labelKey)}
            </NavLink>
          ))}
        </div>
        <NavLink
          to="/account"
          className={({ isActive }) => `site-account${isActive ? " is-active" : ""}`}
          title={me?.authenticated ? (me.email ?? t("nav.account")) : t("nav.signIn")}
        >
          {accountLabel}
        </NavLink>
        <div className="site-locale" role="group" aria-label={t("nav.language")}>
          {LOCALES.map((code) => (
            <button
              key={code}
              type="button"
              className={`site-locale-btn${locale === code ? " is-active" : ""}`}
              aria-pressed={locale === code}
              onClick={() => setLocale(code as Locale)}
            >
              {code.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {showGymTools && (
        <div className="site-tool-links" role="navigation" aria-label={t("nav.gymTools")}>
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
              {t(link.labelKey)}
            </NavLink>
          ))}
        </div>
      )}

      {showLibraryTools && (
        <div className="site-tool-links" role="navigation" aria-label={t("nav.yourCards")}>
          {LIBRARY_TOOLS.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) => `site-tool${isActive ? " is-active" : ""}`}
            >
              {t(link.labelKey)}
            </NavLink>
          ))}
        </div>
      )}
    </nav>
  );
}
