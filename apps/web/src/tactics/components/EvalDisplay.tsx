import { evalBarRatio, formatEval, formatWinPercent } from "../lib/settings/evalFormat";
import type { EvalScore } from "../lib/puzzle/types";

type Props = {
  score?: EvalScore;
};

export function EvalDisplay({ score }: Props) {
  if (!score) {
    return (
      <div className="eval-display" aria-live="polite">
        <div className="eval-bar" />
        <span className="eval-label">…</span>
      </div>
    );
  }
  const ratio = evalBarRatio(score);
  return (
    <div className="eval-display" aria-live="polite">
      <div className="eval-bar" title={`${formatWinPercent(score)} for White`}>
        <span className="eval-fill" style={{ width: `${Math.round(ratio * 100)}%` }} />
      </div>
      <span className="eval-label">
        {formatEval(score)}
        <span className="eval-pct"> · {formatWinPercent(score)}</span>
      </span>
    </div>
  );
}
