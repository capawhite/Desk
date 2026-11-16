import { Link } from "react-router-dom";
import { BoardThumb } from "../components/BoardThumb";
import { useT } from "../i18n";
import { SEQ } from "../lib/curriculum/sequences";

export function PracticeBridge() {
  const t = useT();
  return (
    <section className="home-section home-practice-bridge" aria-labelledby="practice-bridge-title">
      <h2 id="practice-bridge-title" className="home-section-title">
        {t("home.practiceTitle")}
      </h2>
      <p className="home-section-lead">{t("home.practiceLead")}</p>

      <div className="home-review-explain">
        <div className="home-review-visual" aria-hidden="true">
          <BoardThumb fen={SEQ.fork.previewFen} orientation="white" size={160} />
          <div className="home-review-grades">
            <span className="home-review-grade grade-missed">{t("flash.missed")}</span>
            <span className="home-review-grade grade-partly">{t("flash.partly")}</span>
            <span className="home-review-grade grade-got">{t("flash.gotIt")}</span>
          </div>
        </div>
        <ol className="home-review-steps">
          <li>{t("home.practiceStep1")}</li>
          <li>{t("home.practiceStep2")}</li>
          <li>{t("home.practiceStep3")}</li>
        </ol>
      </div>

      <p className="home-section-lead home-practice-aside">{t("home.practiceAside")}</p>
      <Link className="home-cta home-cta-primary" to="/gym">
        {t("home.openGym")}
      </Link>
    </section>
  );
}
