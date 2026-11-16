import { HashRouter, Navigate, Route, Routes, useParams, useSearchParams } from "react-router-dom";
import { BoardStudio } from "./components/BoardStudio";
import { SiteNav } from "./components/SiteNav";
import { isArticleLessonId } from "./lib/lesson/articleCatalog";
import { BrowserPage } from "./pages/BrowserPage";
import { CreateCardPage } from "./pages/CreateCardPage";
import { DecksPage } from "./pages/DecksPage";
import { EditCardPage } from "./pages/EditCardPage";
import { GymPage } from "./pages/GymPage";
import { HomePage } from "./pages/HomePage";
import { ImproveStudyPage } from "./pages/ImproveStudyPage";
import { AccountPage } from "./pages/AccountPage";
import { AnalyzePage } from "./pages/AnalyzePage";
import { ArticleLessonPage } from "./pages/ArticleLessonPage";
import { LessonPlayerPage } from "./pages/LessonPlayerPage";
import { LibraryPage } from "./pages/LibraryPage";
import { SeriesPage } from "./pages/SeriesPage";
import { PacksPage } from "./pages/PacksPage";
import { PlayPage } from "./pages/PlayPage";
import { PuzzlesPage } from "./pages/PuzzlesPage";
import { ReviewStudyPage } from "./pages/ReviewStudyPage";
import { StatsPage } from "./pages/StatsPage";
import { UploadPage } from "./pages/UploadPage";

function TestRedirect() {
  const [params] = useSearchParams();
  const q = params.toString();
  return <Navigate to={q ? `/cards/test?${q}` : "/cards/test"} replace />;
}

function LessonRoute() {
  const { lessonId = "" } = useParams();
  if (isArticleLessonId(lessonId)) return <ArticleLessonPage />;
  return <LessonPlayerPage />;
}

export function App() {
  return (
    <HashRouter>
      <SiteNav />
      <BoardStudio />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/gym" element={<GymPage />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/series/:seriesId" element={<SeriesPage />} />
        <Route path="/puzzles" element={<PuzzlesPage />} />
        <Route path="/analyze" element={<AnalyzePage />} />
        <Route path="/play" element={<PlayPage />} />
        <Route path="/lessons" element={<Navigate to="/library" replace />} />
        <Route path="/lessons/:lessonId" element={<LessonRoute />} />
        <Route path="/cards" element={<Navigate to="/cards/browse" replace />} />
        <Route path="/cards/upload" element={<UploadPage />} />
        <Route path="/cards/browse" element={<BrowserPage />} />
        <Route path="/cards/packs" element={<PacksPage />} />
        <Route path="/cards/create" element={<CreateCardPage />} />
        <Route path="/cards/edit/:cardId" element={<EditCardPage />} />
        <Route path="/cards/decks" element={<DecksPage />} />
        <Route path="/cards/stats" element={<StatsPage />} />
        <Route path="/cards/review" element={<ReviewStudyPage />} />
        <Route path="/cards/view/:cardId" element={<ReviewStudyPage />} />
        <Route path="/cards/test" element={<ImproveStudyPage />} />
        <Route path="/cards/practice" element={<TestRedirect />} />
        <Route path="/cards/improve" element={<TestRedirect />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
