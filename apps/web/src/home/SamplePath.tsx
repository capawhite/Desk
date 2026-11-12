import { Link } from "react-router-dom";
import { SAMPLE_LESSON_HREF } from "./data";

export function SamplePath() {
  return (
    <section className="home-section home-sample" aria-labelledby="sample-title">
      <p className="home-eyebrow">Sample</p>
      <h2 id="sample-title" className="home-section-title">
        Try a 2-minute sample lesson
      </h2>
      <p className="home-sample-body">
        Open the Illescas video lesson: the board follows the video. Pause, play a move, or create a
        card from the position.
      </p>
      <Link className="home-cta home-cta-primary" to={SAMPLE_LESSON_HREF}>
        Open Illescas masterclass
      </Link>
    </section>
  );
}
