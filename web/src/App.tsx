import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { BrowserPage } from "./pages/BrowserPage";
import { CardsHomePage } from "./pages/CardsHomePage";
import { ImproveStudyPage } from "./pages/ImproveStudyPage";
import { MenuPage } from "./pages/MenuPage";
import { ReviewStudyPage } from "./pages/ReviewStudyPage";
import { UploadPage } from "./pages/UploadPage";

export function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<MenuPage />} />
        <Route path="/cards" element={<CardsHomePage />} />
        <Route path="/cards/upload" element={<UploadPage />} />
        <Route path="/cards/browse" element={<BrowserPage />} />
        <Route path="/cards/review" element={<ReviewStudyPage />} />
        <Route path="/cards/improve" element={<ImproveStudyPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
