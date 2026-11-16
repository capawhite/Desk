import { Link } from "react-router-dom";
import { useT } from "../i18n";
import { SAMPLE_LESSON_HREF } from "./data";

export function FinalInvite() {
  const t = useT();
  return (
    <section className="home-section home-final-invite" aria-labelledby="final-invite-title">
      <h2 id="final-invite-title" className="home-section-title">
        {t("home.inviteTitle")}
      </h2>
      <p className="home-section-lead">{t("home.inviteLead")}</p>
      <div className="home-hero-actions">
        <Link className="home-cta home-cta-primary" to="/library">
          {t("home.exploreCourses")}
        </Link>
        <Link className="home-cta" to={SAMPLE_LESSON_HREF}>
          {t("home.trySample")}
        </Link>
      </div>
    </section>
  );
}
