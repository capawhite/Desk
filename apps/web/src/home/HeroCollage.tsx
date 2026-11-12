import { Link } from "react-router-dom";
import { BoardThumb } from "../components/BoardThumb";
import { SEQ } from "../lib/curriculum/sequences";
import { SAMPLE_LESSON_HREF } from "./data";

const TILES = [
  {
    id: "mate",
    fen: SEQ.mateIn1.previewFen,
    label: "Video lesson",
    to: SAMPLE_LESSON_HREF,
    className: "home-collage-tile tile-a",
  },
  {
    id: "fork",
    fen: SEQ.fork.previewFen,
    label: "Practice card",
    to: "/gym",
    className: "home-collage-tile tile-b",
  },
  {
    id: "pin",
    fen: SEQ.pin.previewFen,
    label: "PDF lesson",
    to: "/lessons/lesson-caro-avance",
    className: "home-collage-tile tile-c",
  },
  {
    id: "sac",
    fen: SEQ.sacrifice.previewFen,
    label: "Video lesson",
    to: SAMPLE_LESSON_HREF,
    className: "home-collage-tile tile-d",
  },
] as const;

export function HeroCollage() {
  return (
    <div className="home-collage">
      <div className="home-collage-stack" aria-label="Sample positions">
        {TILES.map((tile) => (
          <Link
            key={tile.id}
            to={tile.to}
            className={tile.className}
            aria-label={`${tile.label} — open`}
          >
            <span className="home-collage-face">
              <BoardThumb fen={tile.fen} orientation="white" size={132} />
            </span>
            <span className="home-collage-label">{tile.label}</span>
          </Link>
        ))}
      </div>
      <p className="home-collage-caption">
        Positions from games and lessons become practice cards.
      </p>
    </div>
  );
}
