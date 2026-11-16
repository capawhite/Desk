import { Link } from "react-router-dom";
import { BoardThumb } from "../components/BoardThumb";
import { useT } from "../i18n";
import { SEQ } from "../lib/curriculum/sequences";
import { SAMPLE_LESSON_HREF } from "./data";

export function HeroCollage() {
  const t = useT();
  const tiles = [
    {
      id: "mate",
      fen: SEQ.mateIn1.previewFen,
      label: t("home.collageVideo"),
      to: SAMPLE_LESSON_HREF,
      className: "home-collage-tile tile-a",
    },
    {
      id: "fork",
      fen: SEQ.fork.previewFen,
      label: t("home.collageReview"),
      to: "/gym",
      className: "home-collage-tile tile-b",
    },
    {
      id: "pin",
      fen: SEQ.pin.previewFen,
      label: t("home.collagePdf"),
      to: "/lessons/lesson-ataque-indio-de-rey",
      className: "home-collage-tile tile-c",
    },
    {
      id: "sac",
      fen: SEQ.sacrifice.previewFen,
      label: t("home.collageTactics"),
      to: "/puzzles",
      className: "home-collage-tile tile-d",
    },
  ] as const;

  return (
    <div className="home-collage">
      <div className="home-collage-stack" aria-label={t("home.collageAria")}>
        {tiles.map((tile) => (
          <Link
            key={tile.id}
            to={tile.to}
            className={tile.className}
            aria-label={`${tile.label} — ${t("home.wayOpen")}`}
          >
            <span className="home-collage-face">
              <BoardThumb fen={tile.fen} orientation="white" size={132} />
            </span>
            <span className="home-collage-label">{tile.label}</span>
          </Link>
        ))}
      </div>
      <p className="home-collage-caption">{t("home.collageCaption")}</p>
    </div>
  );
}
