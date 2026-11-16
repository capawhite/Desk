import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useT } from "../i18n";
import { getStats } from "../lib/api";

export function ReturningStrip() {
  const t = useT();
  const [due, setDue] = useState<number | null>(null);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    let live = true;
    getStats()
      .then((s) => {
        if (!live) return;
        setDue(s.due_review ?? 0);
        setTotal(s.total_cards ?? 0);
      })
      .catch(() => {
        if (live) {
          setDue(null);
          setTotal(0);
        }
      });
    return () => {
      live = false;
    };
  }, []);

  if (due == null) return null;
  if (total <= 0 && due <= 0) return null;

  const detail =
    due > 0
      ? t("home.cardsDue", { count: due })
      : total > 0
        ? t("home.cardsSaved", { count: total })
        : "";

  return (
    <aside className="home-returning" aria-label={t("home.welcomeBack")}>
      <p className="home-returning-copy">
        {t("home.welcomeBack")}
        {detail ? ` · ${detail}` : ""}
      </p>
      <Link className="home-cta home-cta-primary" to="/gym">
        {t("home.continueGym")}
      </Link>
    </aside>
  );
}
