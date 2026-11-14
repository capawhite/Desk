import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AnalyzeBoard } from "../components/AnalyzeBoard";
import {
  clearAnalyzeHandoff,
  readAnalyzeHandoff,
  type AnalyzeHandoff,
} from "../lib/analyzeHandoff";

function parseQueryHandoff(params: URLSearchParams): AnalyzeHandoff | null {
  const fen = params.get("fen")?.trim();
  if (!fen) return null;
  const color = params.get("color")?.trim().toLowerCase();
  const orientation = color === "b" || color === "black" ? "black" : "white";
  return {
    fen,
    orientation,
    suggestedBestUci: params.get("best")?.trim() || null,
    title: params.get("title")?.trim() || null,
    returnTo: params.get("return")?.trim() || null,
  };
}

export function AnalyzePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Read once; keep handoff until Back so StrictMode remounts still see it.
  const [payload] = useState<AnalyzeHandoff | null>(() => {
    return readAnalyzeHandoff() ?? parseQueryHandoff(searchParams);
  });
  const [boardWidth, setBoardWidth] = useState(400);
  const missing = !payload;

  useEffect(() => {
    const update = () => setBoardWidth(Math.min(480, Math.max(280, window.innerWidth - 48)));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const backTo = useMemo(() => payload?.returnTo || null, [payload]);

  function onBack() {
    clearAnalyzeHandoff();
    if (backTo) {
      navigate(backTo);
      return;
    }
    if (window.history.length > 1) {
      navigate(-1);
      return;
    }
    navigate("/cards/browse");
  }

  if (missing || !payload) {
    return (
      <div className="page">
        <header className="topbar">
          <div>
            <p className="eyebrow">Analyze</p>
            <h1>No position</h1>
          </div>
          <Link className="ghost" to="/cards/browse">
            Library
          </Link>
        </header>
        <p className="hint">Open a card and choose Analyze position to explore a FEN here.</p>
      </div>
    );
  }

  return (
    <div className="page study-page analyze-page">
      <header className="topbar">
        <div>
          <p className="eyebrow">Analyze</p>
          <h1>{payload.title?.trim() || "Position"}</h1>
        </div>
        <button type="button" className="ghost" onClick={onBack}>
          Back
        </button>
      </header>
      <AnalyzeBoard
        fen={payload.fen}
        orientation={payload.orientation ?? "white"}
        boardWidth={boardWidth}
        suggestedBestUci={payload.suggestedBestUci}
      />
    </div>
  );
}
