import { HashRouter, Navigate, Route, Routes, useSearchParams } from "react-router-dom";
import { BoardStudio } from "./components/BoardStudio";
import { SiteNav } from "./components/SiteNav";
import { BrowserPage } from "./pages/BrowserPage";
import { CreateCardPage } from "./pages/CreateCardPage";
import { DecksPage } from "./pages/DecksPage";
import { EditCardPage } from "./pages/EditCardPage";
import { HomePage } from "./pages/HomePage";
import { ImproveStudyPage } from "./pages/ImproveStudyPage";
import { ArticleLessonPage } from "./pages/ArticleLessonPage";
import { LessonPlayerPage } from "./pages/LessonPlayerPage";
import { LessonsIndexPage } from "./pages/LessonsIndexPage";
import { PlayCreatePage } from "./pages/PlayCreatePage";
import { PlayGamePage } from "./pages/PlayGamePage";
import { PuzzlesPage } from "./pages/PuzzlesPage";
import { ReviewStudyPage } from "./pages/ReviewStudyPage";
import { StatsPage } from "./pages/StatsPage";
import { UploadPage } from "./pages/UploadPage";

function PracticeRedirect() {
  const [params] = useSearchParams();
  const q = params.toString();
  return <Navigate to={q ? `/cards/practice?${q}` : "/cards/practice"} replace />;
}

export function App() {
  return (
    <HashRouter>
      <SiteNav />
      <BoardStudio />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/play/new" element={<PlayCreatePage />} />
        <Route path="/play/:gameId" element={<PlayGamePage />} />
        <Route path="/puzzles" element={<PuzzlesPage />} />
        <Route path="/lessons" element={<LessonsIndexPage />} />
        <Route path="/lessons/lesson-caro-avance" element={<ArticleLessonPage />} />
        <Route path="/lessons/:lessonId" element={<LessonPlayerPage />} />
        <Route path="/cards" element={<Navigate to="/cards/browse" replace />} />
        <Route path="/cards/upload" element={<UploadPage />} />
        <Route path="/cards/browse" element={<BrowserPage />} />
        <Route path="/cards/create" element={<CreateCardPage />} />
        <Route path="/cards/edit/:cardId" element={<EditCardPage />} />
        <Route path="/cards/decks" element={<DecksPage />} />
        <Route path="/cards/stats" element={<StatsPage />} />
        <Route path="/cards/review" element={<ReviewStudyPage />} />
        <Route path="/cards/view/:cardId" element={<ReviewStudyPage />} />
        <Route path="/cards/practice" element={<ImproveStudyPage />} />
        <Route path="/cards/improve" element={<PracticeRedirect />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
