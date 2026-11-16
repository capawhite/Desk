import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { LessonBoard } from "../components/LessonBoard";
import { useT } from "../i18n";
import { watchBoardWidth } from "../lib/fitBoardWidth";
import { clearPlayHandoff, readPlayHandoff, type PlayHandoff } from "../lib/playHandoff";

function parseQueryHandoff(params: URLSearchParams): PlayHandoff | null {
  const fen = params.get("fen")?.trim();
  if (!fen) return null;
  const color = params.get("color")?.trim().toLowerCase();
  const orientation = color === "b" || color === "black" ? "black" : "white";
  return {
    fen,
    orientation,
    title: params.get("title")?.trim() || null,
    returnTo: params.get("return")?.trim() || null,
  };
}

export function PlayPage() {
  const t = useT();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Read once; keep handoff until Back so StrictMode remounts still see it.
  const [payload] = useState<PlayHandoff | null>(() => {
    return readPlayHandoff() ?? parseQueryHandoff(searchParams);
  });
  const [boardWidth, setBoardWidth] = useState(400);
  const missing = !payload;

  useEffect(
    () =>
      watchBoardWidth(setBoardWidth, {
        max: 480,
        min: 260,
        widthPad: 48,
        heightChrome: 300,
      }),
    [],
  );

  const backTo = useMemo(() => payload?.returnTo || null, [payload]);

  function onBack() {
    clearPlayHandoff();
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
            <p className="eyebrow">{t("play.title")}</p>
            <h1>{t("play.noPosition")}</h1>
          </div>
          <Link className="ghost" to="/cards/browse">
            {t("nav.yourCards")}
          </Link>
        </header>
        <p className="hint">{t("play.emptyHint")}</p>
      </div>
    );
  }

  return (
    <div className="page study-page play-page">
      <header className="topbar">
        <div>
          <p className="eyebrow">{t("play.title")}</p>
          <h1>{payload.title?.trim() || t("play.title")}</h1>
        </div>
        <button type="button" className="ghost" onClick={onBack}>
          {t("play.back")}
        </button>
      </header>
      <LessonBoard
        fen={payload.fen}
        lastMoveUci={null}
        orientation={payload.orientation ?? "white"}
        boardWidth={boardWidth}
        showPlayAnalyze={false}
        initialMode="colorPick"
        onResume={onBack}
      />
    </div>
  );
}
