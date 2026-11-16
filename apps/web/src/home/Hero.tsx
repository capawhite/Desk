import { Link } from "react-router-dom";
import { useT } from "../i18n";
import { SAMPLE_LESSON_HREF } from "./data";
import { HeroCollage } from "./HeroCollage";

export function Hero() {
  const t = useT();
  return (
    <header className="home-hero">
      <div className="home-hero-copy">
        <p className="home-eyebrow">{t("home.eyebrow")}</p>
        <h1 className="home-hero-title">{t("home.heroTitle")}</h1>
        <p className="home-hero-lead">{t("home.heroLead")}</p>
        <div className="home-hero-actions">
          <Link className="home-cta home-cta-primary" to="/library">
            {t("home.exploreCourses")}
          </Link>
          <Link className="home-cta" to={SAMPLE_LESSON_HREF}>
            {t("home.trySample")}
          </Link>
        </div>
      </div>
      <div className="home-hero-demo">
        <HeroCollage />
      </div>
    </header>
  );
}
