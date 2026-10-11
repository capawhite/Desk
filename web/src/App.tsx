import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { CardsHomePage } from "./pages/CardsHomePage";
import { MenuPage } from "./pages/MenuPage";

export function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<MenuPage />} />
        <Route path="/cards" element={<CardsHomePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
