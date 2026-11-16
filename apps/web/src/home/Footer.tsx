import { Link } from "react-router-dom";
import { useT } from "../i18n";

export function HomeFooter() {
  const t = useT();
  return (
    <footer className="home-footer">
      <nav className="home-footer-nav" aria-label={t("home.footer")}>
        <Link to="/cards/upload">{t("home.footerImport")}</Link>
        <Link to="/library">{t("home.footerCourses")}</Link>
        <Link to="/gym">{t("home.footerGym")}</Link>
        <Link to="/cards/browse">{t("home.footerCards")}</Link>
      </nav>
    </footer>
  );
}
