const RELAXED_BASE =
  (import.meta.env.VITE_RELAXED_URL ?? "https://relaxed.onrender.com").replace(/\/$/, "");

export function PuzzlesPage() {
  const src = `${RELAXED_BASE}/?embed=1`;
  return (
    <div className="puzzles-embed">
      <iframe title="Puzzles" src={src} className="puzzles-iframe" allow="autoplay" />
    </div>
  );
}
