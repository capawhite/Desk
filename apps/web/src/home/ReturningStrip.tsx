import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getStats } from "../lib/api";

export function ReturningStrip() {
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

  return (
    <aside className="home-returning" aria-label="Welcome back">
      <p className="home-returning-copy">
        Welcome back
        {due > 0 ? ` · ${due} card${due === 1 ? "" : "s"} due` : total > 0 ? ` · ${total} cards saved` : ""}
      </p>
      <Link className="home-cta home-cta-primary" to="/gym">
        Continue in Gym
      </Link>
    </aside>
  );
}
