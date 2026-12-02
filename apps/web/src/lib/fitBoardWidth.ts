/** Size a chessboard so width and viewport height both fit without scrolling. */

export type FitBoardOpts = {
  max?: number;
  min?: number;
  /** Horizontal padding subtracted from viewport width. */
  widthPad?: number;
  /** Vertical chrome above+below the board (nav, titles, controls, padding). */
  heightChrome?: number;
};

export function fitBoardWidth(opts: FitBoardOpts = {}): number {
  const max = opts.max ?? 420;
  const min = opts.min ?? 240;
  const widthPad = opts.widthPad ?? 48;
  const heightChrome = opts.heightChrome ?? 340;
  if (typeof window === "undefined") return Math.min(max, Math.max(min, 360));
  const byWidth = window.innerWidth - widthPad;
  const vh = window.visualViewport?.height ?? window.innerHeight;
  const byHeight = vh - heightChrome;
  // Both axes must fit: take the tighter constraint, then clamp to [min, max].
  return Math.round(Math.max(min, Math.min(max, byWidth, byHeight)));
}

/** Subscribe to resize / visualViewport changes; returns cleanup. */
export function watchBoardWidth(onChange: (width: number) => void, opts?: FitBoardOpts): () => void {
  const update = () => onChange(fitBoardWidth(opts));
  update();
  window.addEventListener("resize", update);
  window.visualViewport?.addEventListener("resize", update);
  return () => {
    window.removeEventListener("resize", update);
    window.visualViewport?.removeEventListener("resize", update);
  };
}
