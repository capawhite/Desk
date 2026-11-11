import { Chess } from "chess.js";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ChessBoard } from "../components/ChessBoard";
import {
  claimPlayGame,
  getPlayGame,
  inviteUrlFor,
  postPlayMove,
  rematchPlayGame,
  whatsappShareHref,
  type PlayGame,
  type PlayLastMove,
} from "../lib/playApi";
import { lastMoveSquares, uciToArrow } from "../lib/uci";

type Phase = "play" | "share" | "waiting" | "finished";

function statusLabel(game: PlayGame): string {
  if (game.waitingOpponent) return "Waiting for opponent to accept";
  if (game.status === "checkmate") return `Checkmate · ${game.result ?? ""}`;
  if (game.status === "stalemate") return "Stalemate";
  if (game.status === "draw") return `Draw · ${game.result ?? ""}`;
  if (game.canMove) return "Your turn";
  if (game.yourSeat) return "Waiting for opponent";
  return game.sideToMove === "w" ? "White to move" : "Black to move";
}

export function PlayGamePage() {
  const { gameId = "" } = useParams();
  const [params] = useSearchParams();
  const inviteToken = params.get("invite");
  const navigate = useNavigate();

  const [game, setGame] = useState<PlayGame | null>(null);
  const [phase, setPhase] = useState<Phase>("play");
  const [shareMove, setShareMove] = useState<PlayLastMove | null>(null);
  const [acceptName, setAcceptName] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [boardWidth, setBoardWidth] = useState(360);
  const [copied, setCopied] = useState(false);
  const [needsAccept, setNeedsAccept] = useState(false);
  const [inviteBanner, setInviteBanner] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!gameId) return;
    const g = await getPlayGame(gameId);
    setGame(g);
    if (g.status !== "active" && g.status !== "waiting_opponent") {
      setPhase("finished");
      setShareMove(null);
    } else if (g.waitingOpponent) {
      setPhase("waiting");
    } else if (g.canMove) {
      setPhase((p) => (p === "share" ? "share" : "play"));
    } else if (g.yourSeat) {
      setPhase((p) => (p === "share" ? "share" : "waiting"));
    } else {
      setPhase("waiting");
    }
    return g;
  }, [gameId]);

  useEffect(() => {
    const update = () => setBoardWidth(Math.min(440, Math.max(280, window.innerWidth - 32)));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  useEffect(() => {
    let live = true;
    (async () => {
      if (!gameId) return;
      setLoading(true);
      setError(null);
      try {
        if (inviteToken) {
          const peek = await getPlayGame(gameId);
          if (!live) return;
          if (peek.waitingOpponent && !peek.yourSeat) {
            setNeedsAccept(true);
            setGame(peek);
            setLoading(false);
            return;
          }
        }
        await refresh();
      } catch (err) {
        if (live) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [gameId, inviteToken, refresh]);

  // Light polling while waiting for opponent move
  useEffect(() => {
    if (!game || phase === "share" || (phase === "play" && game.canMove)) return;
    if (game.status !== "active" && game.status !== "waiting_opponent") return;
    const id = window.setInterval(() => {
      void refresh().catch(() => undefined);
    }, 8000);
    return () => window.clearInterval(id);
  }, [game, phase, refresh]);

  async function onAccept(e: React.FormEvent) {
    e.preventDefault();
    if (!gameId || !inviteToken) return;
    setBusy(true);
    setError(null);
    try {
      const res = await claimPlayGame(gameId, inviteToken, acceptName.trim() || undefined);
      setNeedsAccept(false);
      setGame(res.game);
      setPhase(res.game.canMove ? "play" : "waiting");
      navigate(`/play/${gameId}`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const orientation = game?.yourSeat === "b" ? "black" : "white";

  const squareStyles = useMemo(() => {
    const mv = shareMove ?? game?.lastMove;
    if (!mv) return undefined;
    const { from, to } = lastMoveSquares(mv.uci) ?? { from: mv.from, to: mv.to };
    return {
      [from]: { backgroundColor: "rgba(246, 224, 140, 0.55)" },
      [to]: { backgroundColor: "rgba(246, 200, 90, 0.55)" },
    };
  }, [game?.lastMove, shareMove]);

  const arrows = useMemo(() => {
    const mv = shareMove ?? game?.lastMove;
    if (!mv) return undefined;
    const a = uciToArrow(mv.uci, "rgba(212, 168, 92, 0.9)");
    return a ? [a] : undefined;
  }, [game?.lastMove, shareMove]);

  const onPieceDrop = useCallback(
    (source: string, target: string, _piece: string) => {
      if (!game || !game.canMove || busy || phase === "share") return false;
      const chess = new Chess(game.fen);
      const attempt = chess.move({ from: source, to: target, promotion: "q" });
      if (!attempt) return false;
      const uci =
        source + target + (attempt.promotion ? attempt.promotion : "");
      setBusy(true);
      setError(null);
      void postPlayMove(game.id, uci, game.version)
        .then((res) => {
          setGame(res.game);
          setShareMove(res.move);
          // Always offer WhatsApp share after a saved move, including terminal positions.
          setPhase("share");
        })
        .catch((err) => {
          setError(err instanceof Error ? err.message : String(err));
          void refresh();
        })
        .finally(() => setBusy(false));
      return true;
    },
    [game, busy, phase, refresh],
  );

  async function copyShare() {
    const url = shareMove?.shareUrl ?? game?.lastMove?.shareUrl;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy link");
    }
  }

  async function onRematch() {
    if (!game) return;
    setBusy(true);
    setError(null);
    try {
      const res = await rematchPlayGame(game.id);
      navigate(`/play/${res.game.id}`, { replace: true });
      setInviteBanner(res.inviteUrl);
      setGame(res.game);
      setPhase("waiting");
      setShareMove(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="page play-page">
        <p className="play-lead">Loading game…</p>
      </div>
    );
  }

  if (error && !game) {
    return (
      <div className="page play-page">
        <p className="play-error">{error}</p>
        <Link to="/play/new">Start a new game</Link>
      </div>
    );
  }

  if (needsAccept && game && inviteToken) {
    return (
      <div className="page play-page">
        <header className="play-header">
          <p className="play-kicker">Invitation</p>
          <h1>
            {game.whiteName || "White"} vs {game.blackName || "Black"}
          </h1>
          <p className="play-lead">Accept to take the open seat and play when it’s your turn.</p>
        </header>
        <form className="play-form" onSubmit={(e) => void onAccept(e)}>
          <label className="play-field">
            Your name <span className="play-optional">(optional)</span>
            <input
              value={acceptName}
              onChange={(e) => setAcceptName(e.target.value)}
              maxLength={64}
              placeholder="You"
            />
          </label>
          {error && <p className="play-error">{error}</p>}
          <button type="submit" className="home-cta home-cta-primary" disabled={busy}>
            {busy ? "Accepting…" : "Accept invitation"}
          </button>
        </form>
      </div>
    );
  }

  if (!game) return null;

  const activeShare = shareMove ?? (phase === "waiting" || phase === "finished" ? game.lastMove : null);
  const pendingInvite = game.inviteUrl || inviteBanner || inviteUrlFor(game.id);
  const shareText = activeShare
    ? `♟️ I've made my move. Your turn!\n${activeShare.shareUrl}`
    : pendingInvite
      ? `♟️ I've challenged you to a chess game! Play whenever you have time.\n${pendingInvite}`
      : null;

  const youLabel =
    game.yourSeat === "w" ? "You play White" : game.yourSeat === "b" ? "You play Black" : "Spectator";

  return (
    <div className="page play-page">
      <header className="play-header play-header-compact">
        <p className="play-kicker">
          {game.whiteName || "White"} vs {game.blackName || "Black"}
        </p>
        <h1 className="play-status">{statusLabel(game)}</h1>
        <p className="play-meta">
          {youLabel}
          {game.lastMove ? ` · Last: ${game.lastMove.san}` : null}
        </p>
      </header>

      <div className="play-board-wrap">
        <ChessBoard
          fen={game.fen}
          boardOrientation={orientation}
          boardWidth={boardWidth}
          arePiecesDraggable={Boolean(game.canMove && phase !== "share" && !busy)}
          isDraggablePiece={({ piece }) => {
            if (!game.yourSeat) return false;
            const want = game.yourSeat === "w" ? "w" : "b";
            return piece.startsWith(want);
          }}
          onPieceDrop={onPieceDrop}
          customSquareStyles={squareStyles}
          customArrows={arrows}
        />
      </div>

      {error && <p className="play-error">{error}</p>}

      <div className="play-bottom">
        {phase === "share" && activeShare && (
          <div className="play-share-panel">
            <h2>Move completed!</h2>
            <img
              className="play-thumb"
              src={activeShare.imageUrl}
              alt={`Board after ${activeShare.san}`}
              width={280}
              height={300}
            />
            <a
              className="home-cta home-cta-primary play-share-btn"
              href={whatsappShareHref(shareText ?? activeShare.shareUrl)}
              target="_blank"
              rel="noreferrer"
            >
              Send Move via WhatsApp
            </a>
            <button type="button" className="home-cta" onClick={() => void copyShare()}>
              {copied ? "Link copied" : "Copy move link"}
            </button>
            <button
              type="button"
              className="home-cta"
              onClick={() => {
                if (game.status !== "active" && game.status !== "waiting_opponent") {
                  setPhase("finished");
                } else if (game.canMove) {
                  setPhase("play");
                } else {
                  setPhase("waiting");
                }
              }}
            >
              Done for now
            </button>
          </div>
        )}

        {phase === "waiting" && game.waitingOpponent && pendingInvite && (
          <div className="play-share-panel">
            <p>Share the challenge so your friend can join.</p>
            <a
              className="home-cta home-cta-primary play-share-btn"
              href={whatsappShareHref(
                shareText ?? `♟️ I've challenged you to a chess game!\n${pendingInvite}`,
              )}
              target="_blank"
              rel="noreferrer"
            >
              Challenge Friend on WhatsApp
            </a>
          </div>
        )}

        {phase === "waiting" && !game.waitingOpponent && activeShare && (
          <div className="play-share-panel">
            <p>Waiting for opponent. You can resend your last move anytime.</p>
            <a
              className="home-cta home-cta-primary play-share-btn"
              href={whatsappShareHref(shareText ?? activeShare.shareUrl)}
              target="_blank"
              rel="noreferrer"
            >
              Send Move via WhatsApp
            </a>
            <button type="button" className="home-cta" onClick={() => void copyShare()}>
              {copied ? "Link copied" : "Copy move link"}
            </button>
            <button type="button" className="home-cta" onClick={() => void refresh()}>
              Refresh
            </button>
          </div>
        )}

        {phase === "play" && game.canMove && (
          <p className="play-hint">Drag a piece to move. Castling and en passant work as usual.</p>
        )}

        {phase === "finished" && (
          <div className="play-share-panel">
            <p className="play-lead">{statusLabel(game)}</p>
            {game.yourSeat && (
              <button
                type="button"
                className="home-cta home-cta-primary"
                disabled={busy}
                onClick={() => void onRematch()}
              >
                Rematch
              </button>
            )}
            <Link className="home-cta" to="/play/new">
              New game
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
