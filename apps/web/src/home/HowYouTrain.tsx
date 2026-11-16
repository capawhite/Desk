import { Link } from "react-router-dom";
import { useT, type MessageKey } from "../i18n";
import { SAMPLE_LESSON_HREF } from "./data";

const STEPS: {
  n: number;
  titleKey: MessageKey;
  bodyKey: MessageKey;
  to: string;
  linkKey: MessageKey;
}[] = [
  {
    n: 1,
    titleKey: "home.trainLearnTitle",
    bodyKey: "home.trainLearnBody",
    to: "/library",
    linkKey: "home.trainLearnLink",
  },
  {
    n: 2,
    titleKey: "home.trainExploreTitle",
    bodyKey: "home.trainExploreBody",
    to: SAMPLE_LESSON_HREF,
    linkKey: "home.trainExploreLink",
  },
  {
    n: 3,
    titleKey: "home.trainReviewTitle",
    bodyKey: "home.trainReviewBody",
    to: "/gym",
    linkKey: "home.trainReviewLink",
  },
  {
    n: 4,
    titleKey: "home.trainApplyTitle",
    bodyKey: "home.trainApplyBody",
    to: "/puzzles",
    linkKey: "home.trainApplyLink",
  },
];

export function HowYouTrain() {
  const t = useT();
  return (
    <section className="home-section home-how-train" aria-labelledby="how-train-title">
      <h2 id="how-train-title" className="home-section-title">
        {t("home.trainTitle")}
      </h2>
      <p className="home-section-lead">{t("home.trainLead")}</p>
      <ol className="home-train-steps">
        {STEPS.map((step) => (
          <li key={step.n} className="home-train-step">
            <span className="home-train-num" aria-hidden="true">
              {step.n}
            </span>
            <div className="home-train-copy">
              <h3 className="home-train-step-title">{t(step.titleKey)}</h3>
              <p className="home-train-step-body">{t(step.bodyKey)}</p>
              <Link className="home-text-link" to={step.to}>
                {t(step.linkKey)}
              </Link>
            </div>
          </li>
        ))}
      </ol>
      <p className="home-train-note">{t("home.trainNote")}</p>
    </section>
  );
}
