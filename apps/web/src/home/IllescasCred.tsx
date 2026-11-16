import { useT } from "../i18n";

export function IllescasCred() {
  const t = useT();
  return (
    <section className="home-section home-illescas-cred" aria-labelledby="illescas-cred-title">
      <div className="home-illescas-layout">
        <figure className="home-illescas-photo">
          <img
            src="/images/miguel-illescas.jpg"
            alt={t("home.illescasPhotoAlt")}
            width={1200}
            height={800}
            loading="lazy"
            decoding="async"
          />
          <figcaption className="home-illescas-caption">{t("home.illescasPhotoCaption")}</figcaption>
        </figure>
        <div className="home-illescas-copy">
          <h2 id="illescas-cred-title" className="home-section-title">
            {t("home.illescasTitle")}
          </h2>
          <p className="home-section-lead">{t("home.illescasLead")}</p>
          <p className="home-illescas-body">{t("home.illescasBody")}</p>
        </div>
      </div>
    </section>
  );
}
