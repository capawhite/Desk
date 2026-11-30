import { useT } from "../i18n";

type Props = {
  /** Current ply (0 = start position, max = end of line). */
  ply: number;
  /** Last ply index (usually line.length). */
  max: number;
  onChange: (ply: number) => void;
  /** Lowest ply allowed (default 0). */
  min?: number;
  className?: string;
  disabled?: boolean;
};

function IconStart() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M3.5 3.25h1.75v13.5H3.5zm12.78 1.03-1.06 1.06L10.56 10l4.66 4.66 1.06 1.06-1.06 1.06L8.44 10l6.78-6.78z"
      />
    </svg>
  );
}

function IconBack() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="m12.78 3.22-1.06-1.06L4.88 9l6.84 6.84 1.06-1.06L7 9z" />
    </svg>
  );
}

function IconForward() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="m7.22 2.16 1.06 1.06L15.12 9l-6.84 6.84-1.06-1.06L13 9z" />
    </svg>
  );
}

function IconEnd() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M14.75 3.25H16.5v13.5h-1.75zM4.78 4.28l1.06-1.06L12.62 9l-6.78 6.78-1.06-1.06L10.5 9z"
      />
    </svg>
  );
}

export function MoveNav({ ply, max, onChange, min = 0, className, disabled }: Props) {
  const t = useT();
  const atStart = ply <= min;
  const atEnd = ply >= max || max <= min;

  return (
    <div
      className={`move-nav${className ? ` ${className}` : ""}`}
      role="group"
      aria-label={t("common.moveNavAria")}
    >
      <button
        type="button"
        className="move-nav-btn"
        disabled={disabled || atStart}
        aria-label={t("common.moveNavStart")}
        title={t("common.moveNavStart")}
        onClick={() => onChange(min)}
      >
        <IconStart />
      </button>
      <button
        type="button"
        className="move-nav-btn"
        disabled={disabled || atStart}
        aria-label={t("common.moveNavBack")}
        title={t("common.moveNavBack")}
        onClick={() => onChange(Math.max(min, ply - 1))}
      >
        <IconBack />
      </button>
      <button
        type="button"
        className="move-nav-btn"
        disabled={disabled || atEnd}
        aria-label={t("common.moveNavForward")}
        title={t("common.moveNavForward")}
        onClick={() => onChange(Math.min(max, ply + 1))}
      >
        <IconForward />
      </button>
      <button
        type="button"
        className="move-nav-btn"
        disabled={disabled || atEnd}
        aria-label={t("common.moveNavEnd")}
        title={t("common.moveNavEnd")}
        onClick={() => onChange(max)}
      >
        <IconEnd />
      </button>
    </div>
  );
}
