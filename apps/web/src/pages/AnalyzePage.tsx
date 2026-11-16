import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AnalyzeBoard } from "../components/AnalyzeBoard";
import { useT } from "../i18n";
import {
  clearAnalyzeHandoff,
  readAnalyzeHandoff,
  type AnalyzeHandoff,
} from "../lib/analyzeHandoff";
import { watchBoardWidth } from "../lib/fitBoardWidth";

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
  const t = useT();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Read once; keep handoff until Back so StrictMode remounts still see it.
  const [payload] = useState<AnalyzeHandoff | null>(() => {
    return readAnalyzeHandoff() ?? parseQueryHandoff(searchParams);
  });
  const [boardWidth, setBoardWidth] = useState(400);
  const missing = !payload;

  useEffect(
    () =>
      watchBoardWidth(setBoardWidth, {
        max: 480,
        min: 260,
        widthPad: 48,
        heightChrome: 280,
      }),
    [],
  );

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
            <p className="eyebrow">{t("analyze.title")}</p>
            <h1>{t("analyze.noPosition")}</h1>
          </div>
          <Link className="ghost" to="/cards/browse">
            {t("nav.yourCards")}
          </Link>
        </header>
        <p className="hint">{t("analyze.emptyHint")}</p>
      </div>
    );
  }

  return (
    <div className="page study-page analyze-page">
      <header className="topbar">
        <div>
          <p className="eyebrow">{t("analyze.title")}</p>
          <h1>{payload.title?.trim() || t("analyze.title")}</h1>
        </div>
        <button type="button" className="ghost" onClick={onBack}>
          {t("analyze.back")}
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
