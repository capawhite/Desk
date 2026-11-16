import { useT } from "../i18n";
import { LibraryPreview } from "../home/LibraryPreview";

export function LibraryPage() {
  const t = useT();
  return (
    <div className="page home-landing">
      <header className="dash-hero">
        <p className="home-eyebrow">{t("learn.eyebrow")}</p>
        <h1>{t("learn.coursesTitle")}</h1>
        <p className="home-lead">{t("learn.coursesLead")}</p>
      </header>
      <LibraryPreview limit={24} showBrowseLink={false} />
    </div>
  );
}
