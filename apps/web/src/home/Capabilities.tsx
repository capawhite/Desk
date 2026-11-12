const CAPS = [
  { title: "Save as flashcard", line: "Keep any board for spaced review." },
  { title: "Play vs computer", line: "Try ideas against the engine on that position." },
  { title: "Analyze", line: "Explore lines with Stockfish when you need depth." },
  { title: "Spaced repetition", line: "Due cards come back on a schedule that sticks." },
];

export function Capabilities() {
  return (
    <section className="home-section" aria-labelledby="caps-title">
      <h2 id="caps-title" className="home-section-title">
        What you can do with any position
      </h2>
      <ul className="home-caps-row">
        {CAPS.map((cap) => (
          <li key={cap.title} className="home-cap">
            <span className="home-cap-icon" aria-hidden="true" />
            <strong>{cap.title}</strong>
            <span className="home-cap-line">{cap.line}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
