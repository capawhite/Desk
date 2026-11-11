import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { createPlayGame, whatsappShareHref } from "../lib/playApi";

type ColorChoice = "white" | "black" | "random";

export function PlayCreatePage() {
  const navigate = useNavigate();
  const [color, setColor] = useState<ColorChoice>("random");
  const [myName, setMyName] = useState("");
  const [opponentName, setOpponentName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invite, setInvite] = useState<{
    gameId: string;
    inviteUrl: string;
    seat: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await createPlayGame({
        color,
        myName: myName.trim() || undefined,
        opponentName: opponentName.trim() || undefined,
      });
      setInvite({
        gameId: res.game.id,
        inviteUrl: res.inviteUrl,
        seat: res.seat,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function copyInvite() {
    if (!invite) return;
    try {
      await navigator.clipboard.writeText(invite.inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy link");
    }
  }

  if (invite) {
    const message = `♟️ I've challenged you to a chess game! Play whenever you have time.\n${invite.inviteUrl}`;
    return (
      <div className="page play-page">
        <header className="play-header">
          <p className="play-kicker">Correspondence</p>
          <h1>Challenge Friend on WhatsApp</h1>
          <p className="play-lead">
            You’re playing as {invite.seat === "w" ? "White" : "Black"}. Send the invite, then open
            the board when you’re ready.
          </p>
        </header>
        <div className="play-actions">
          <a
            className="home-cta home-cta-primary play-share-btn"
            href={whatsappShareHref(message)}
            target="_blank"
            rel="noreferrer"
          >
            Challenge Friend on WhatsApp
          </a>
          <button type="button" className="home-cta" onClick={() => void copyInvite()}>
            {copied ? "Link copied" : "Copy invite link"}
          </button>
          <button
            type="button"
            className="home-cta"
            onClick={() => navigate(`/play/${invite.gameId}`)}
          >
            Open board
          </button>
        </div>
        <p className="play-hint">
          <Link to="/">Back home</Link>
        </p>
      </div>
    );
  }

  return (
    <div className="page play-page">
      <header className="play-header">
        <p className="play-kicker">Correspondence</p>
        <h1>Play with a Friend</h1>
        <p className="play-lead">
          No accounts. You play on this board; WhatsApp delivers each move.
        </p>
      </header>

      <form className="play-form" onSubmit={(e) => void onCreate(e)}>
        <fieldset className="play-fieldset">
          <legend>Your color</legend>
          {(
            [
              ["white", "White"],
              ["black", "Black"],
              ["random", "Random"],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="play-radio">
              <input
                type="radio"
                name="color"
                value={value}
                checked={color === value}
                onChange={() => setColor(value)}
              />
              {label}
            </label>
          ))}
        </fieldset>

        <label className="play-field">
          Your name <span className="play-optional">(optional)</span>
          <input
            value={myName}
            onChange={(e) => setMyName(e.target.value)}
            maxLength={64}
            placeholder="You"
            autoComplete="nickname"
          />
        </label>

        <label className="play-field">
          Friend’s name <span className="play-optional">(optional)</span>
          <input
            value={opponentName}
            onChange={(e) => setOpponentName(e.target.value)}
            maxLength={64}
            placeholder="Friend"
            autoComplete="off"
          />
        </label>

        {error && <p className="play-error">{error}</p>}

        <button type="submit" className="home-cta home-cta-primary" disabled={busy}>
          {busy ? "Creating…" : "Start game"}
        </button>
      </form>
    </div>
  );
}
