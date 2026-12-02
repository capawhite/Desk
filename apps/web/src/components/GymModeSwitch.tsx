import { Link } from "react-router-dom";
import { useT } from "../i18n";

type Mode = "cards" | "tactics";

type Props = {
  active: Mode;
};

/** Shared Your cards | Tactics control for Gym hub and Tactics trainer. */
export function GymModeSwitch({ active }: Props) {
  const t = useT();
  return (
    <div className="gym-mode-switch" role="navigation" aria-label={t("gym.modesAria")}>
      {active === "cards" ? (
        <span className="gym-mode-seg is-active" aria-current="page">
          {t("gym.modeCards")}
        </span>
      ) : (
        <Link className="gym-mode-seg" to="/gym">
          {t("gym.modeCards")}
        </Link>
      )}
      {active === "tactics" ? (
        <span className="gym-mode-seg is-active" aria-current="page">
          {t("gym.modeTactics")}
        </span>
      ) : (
        <Link className="gym-mode-seg" to="/puzzles">
          {t("gym.modeTactics")}
        </Link>
      )}
    </div>
  );
}
