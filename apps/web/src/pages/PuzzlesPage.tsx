import { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { GymChrome } from "../components/GymChrome";
import {
  advanceProgress,
  readProgress,
  resolveTopic,
  sequenceMatchesTopic,
} from "../lib/curriculum/progress";
import { SAMPLE_PATH } from "../lib/curriculum/samplePath";
import { PUZZLE_HANDOFF_KEY } from "../lib/puzzle/cardToPuzzle";
import { SettingsProvider } from "../tactics/lib/settings/context";
import { SolvePage } from "../tactics/SolvePage";

export function PuzzlesPage() {
  const navigate = useNavigate();
  // Capture once so React StrictMode remounts keep the same card handoff.
  const [handoff] = useState<string | null>(() => {
    const raw = sessionStorage.getItem(PUZZLE_HANDOFF_KEY);
    if (raw) sessionStorage.removeItem(PUZZLE_HANDOFF_KEY);
    return raw;
  });

  const onSequenceComplete = useCallback(
    (seq: string) => {
      const guided = resolveTopic(SAMPLE_PATH, readProgress());
      if (guided.isComplete) {
        navigate("/gym", { replace: true });
        return;
      }
      if (!sequenceMatchesTopic(seq, guided.topic)) {
        navigate("/gym", { replace: true });
        return;
      }
      advanceProgress(SAMPLE_PATH);
      navigate("/gym", { replace: true });
    },
    [navigate],
  );

  const solve = useMemo(
    () => (
      <SettingsProvider>
        <SolvePage handoffPayload={handoff} onSequenceComplete={onSequenceComplete} />
      </SettingsProvider>
    ),
    [handoff, onSequenceComplete],
  );

  return (
    <div className="page dash-page gym-page puzzles-page">
      <GymChrome active="tactics" />
      <div className="tactics-root">{solve}</div>
    </div>
  );
}
