import { useCallback, useEffect, useState } from "react";
import { useT } from "../i18n";
import { SFX_PREFS_KEY } from "../lib/sfx/prefs";
import { getSfxPrefs, setSfxEnabled, unlockAudio } from "../lib/sfx/soundBus";
import { GymModeSwitch } from "./GymModeSwitch";

type Mode = "cards" | "tactics";

type Props = {
  active: Mode;
};

/** Shared Gym header + mode switch — same layout on cards hub and tactics. */
export function GymChrome({ active }: Props) {
  const t = useT();
  const lead = active === "cards" ? t("gym.cardsLead") : t("gym.tacticsLead");
  const [soundsOn, setSoundsOn] = useState(() => getSfxPrefs().enabled);

  useEffect(() => {
    function sync() {
      setSoundsOn(getSfxPrefs().enabled);
    }
    function onStorage(event: StorageEvent) {
      if (event.key === SFX_PREFS_KEY) sync();
    }
    window.addEventListener("storage", onStorage);
    window.addEventListener("desk-sfx-prefs", sync);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("desk-sfx-prefs", sync);
    };
  }, []);

  const toggleMute = useCallback(() => {
    unlockAudio();
    const next = setSfxEnabled(!getSfxPrefs().enabled);
    setSoundsOn(next.enabled);
  }, []);

  return (
    <header className="gym-chrome">
      <div className="gym-chrome-row">
        <h1 className="gym-chrome-title">{t("gym.title")}</h1>
        <button
          type="button"
          className={`gym-sfx-toggle${soundsOn ? "" : " is-muted"}`}
          aria-pressed={!soundsOn}
          aria-label={soundsOn ? t("gym.muteSounds") : t("gym.unmuteSounds")}
          title={soundsOn ? t("gym.muteSounds") : t("gym.unmuteSounds")}
          onClick={toggleMute}
        >
          {soundsOn ? t("gym.soundOn") : t("gym.soundOff")}
        </button>
      </div>
      <GymModeSwitch active={active} />
      <p className="gym-mode-lead">{lead}</p>
    </header>
  );
}
