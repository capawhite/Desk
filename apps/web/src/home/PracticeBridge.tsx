import { Link } from "react-router-dom";

export function PracticeBridge() {
  return (
    <section className="home-section home-practice-bridge" aria-labelledby="practice-bridge-title">
      <h2 id="practice-bridge-title" className="home-section-title">
        Then Review in the Gym
      </h2>
      <p className="home-section-lead">
        Review due flashcards first. Test yourself on the board when you want to check what stuck.
        Decks group cards so you can study one pile at a time.
      </p>
      <Link className="home-cta home-cta-primary" to="/gym">
        Open the Gym
      </Link>
    </section>
  );
}