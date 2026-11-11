import { useEffect } from "react";
import { NavLink, Route, Routes, useSearchParams } from "react-router-dom";
import { SettingsPage } from "./pages/SettingsPage";
import { SolvePage } from "./pages/SolvePage";

export function App() {
  const [params] = useSearchParams();
  const embed = params.get("embed") === "1";

  useEffect(() => {
    document.documentElement.classList.toggle("ink-embed", embed);
    return () => document.documentElement.classList.remove("ink-embed");
  }, [embed]);

  return (
    <div className={`app${embed ? " app-embed app-ink" : ""}`}>
      {!embed && (
        <nav className="top-nav">
          <NavLink to="/" className="brand" end>
            Relaxed
          </NavLink>
          <div className="top-nav-links">
            <NavLink to="/" end>
              Puzzles
            </NavLink>
            <NavLink to="/settings">Settings</NavLink>
          </div>
        </nav>
      )}
      <main>
        <Routes>
          <Route path="/" element={<SolvePage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </main>
    </div>
  );
}
