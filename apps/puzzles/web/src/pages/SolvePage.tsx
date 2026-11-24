import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChessBoard } from "../components/ChessBoard";
import { EmptyState } from "../components/EmptyState";
import { EvalDisplay } from "../components/EvalDisplay";
import { PuzzleFilters } from "../components/PuzzleFilters";
import { createPuzzleUrl, getPuzzle, listPuzzles } from "../lib/api";
import { useEngine } from "../lib/engine/useEngine";
import { composeUci, destsFrom, isOurPiece, isPromotion } from "../lib/chess/square";
import { isLegalPuzzle } from "../lib/chess/fen";
import { lastMoveSquares } from "../lib/chess/uci";
import { replyDelayMs, wait } from "../lib/puzzle/delay";
import { clearImportedPuzzle, takePuzzleFromHash } from "../lib/puzzle/payload";
import { notifySequenceComplete } from "../lib/puzzle/embedBridge";
import { parseSequenceIds } from "../lib/puzzle/sequence";
import {
  applyDiscoveryReply,
  createDiscoverySession,
  giveUp,
  playDiscoveryUserMove,
  tryDiscoveryAgain,
  undoDiscovery,
  type DiscoverySession,
} from "../lib/puzzle/discovery";
import {
  collectThemes,
  filterPuzzles,
  nextUnseenIndex,
  previousIndex,
  shufflePuzzles,
  visibleThemes,
} from "../lib/puzzle/filters";
import { historyFromLine } from "../lib/puzzle/playback";
import { formatScore, fullmoveFromFen } from "../lib/puzzle/score";
import { createStrictSession, nodesAfterHistory, playStrict, tryAgain, undoLastUserMove } from "../lib/puzzle/session";
import { mainLineUcis } from "../lib/puzzle/tree";
import { useSettings } from "../lib/settings/context";
import { hintFromUci, moveHint, storedHintUci, type HintTarget, type HintView } from "../lib/settings/hints";
import { playSound, unlockAudio } from "../lib/settings/sounds";
import type { PlayMode, PlayResult, Puzzle, StrictSession } from "../lib/puzzle/types";

type Phase = "loading" | "lead_in" | "ready";
type AnySession = StrictSession | DiscoverySession;
type PendingPromo = { from: string; to: string };

const STRICT_REPLY_MS = 280;
const SOLUTION_FIRST_MS = 800;
const SOLUTION_PLY_MS = 1200;

export function SolvePage() {
  const { settings, update } = useSettings();
  const [params] = useSearchParams();
  const mode = settings.mode;
  const [catalog, setCatalog] = useState<Puzzle[]>([]);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [exhausted, setExhausted] = useState(false);
  const [displayFen, setDisplayFen] = useState("8/8/8/8/8/8/8/8 w - - 0 1");
  const [session, setSession] = useState<AnySession | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<PlayResult | null>(null);
  const [boardWidth, setBoardWidth] = useState(440);
  const [waitingReply, setWaitingReply] = useState(false);
  const [hint, setHint] = useState<HintView | null>(null);
  const [showingSolution, setShowingSolution] = useState(false);
  const [boardShake, setBoardShake] = useState(false);
  const [pendingPromo, setPendingPromo] = useState<PendingPromo | null>(null);
  const engine = useEngine();
  const playGen = useRef(0);
  const sessionRef = useRef<AnySession | null>(null);
  const seenRef = useRef(new Set<string>());
  const settingsRef = useRef(settings);
  const themeSynced = useRef(false);
  const seqModeSynced = useRef(false);
  const seqNotifiedRef = useRef(false);
  sessionRef.current = session;
  settingsRef.current = settings;

  const sequenceIds = useMemo(() => parseSequenceIds(params), [params]);
  const sequenceMode = sequenceIds.length > 0;

  // Desk / embed can pass ?theme=hangingPiece (or theme= to clear a sticky filter).
  // Skip when a guided sequence is active — the set is fixed.
  useEffect(() => {
    if (sequenceMode || themeSynced.current || !params.has("theme")) return;
    themeSynced.current = true;
    const theme = (params.get("theme") ?? "").trim();
    update({ filterTheme: theme, filterRating: "all" });
  }, [params, sequenceMode, update]);

  // Guided sequences default to Strict so the taught line stays the grading path.
  useEffect(() => {
    if (!sequenceMode || seqModeSynced.current) return;
    seqModeSynced.current = true;
    const want = (params.get("mode") ?? "strict").trim().toLowerCase();
    if (want === "strict" || want === "discovery") {
      update({ mode: want, filterTheme: "", filterRating: "all" });
    } else {
      update({ filterTheme: "", filterRating: "all" });
    }
  }, [params, sequenceMode, update]);

  const puzzles = useMemo(
    () =>
      sequenceMode
        ? catalog
        : filterPuzzles(catalog, settings.filterTheme, settings.filterRating),
    [catalog, sequenceMode, settings.filterRating, settings.filterTheme],
  );
  const themes = useMemo(() => collectThemes(catalog), [catalog]);
  const puzzle = puzzles[index] ?? null;

  const load = useCallback(async () => {
    setPhase("loading");
    setError(null);
    try {
      const imported = takePuzzleFromHash();
      if (imported.ok) {
        setCatalog([imported.puzzle]);
        setIndex(0);
        setExhausted(false);
        seenRef.current = new Set();
        return;
      }
      // Failed card handoff — do not fall through to a random catalog puzzle.
      if ("error" in imported) {
        clearImportedPuzzle();
        setError(imported.error);
        setCatalog([]);
        setIndex(0);
        setExhausted(false);
        return;
      }
      clearImportedPuzzle();

      if (sequenceIds.length > 0) {
        const ordered: Puzzle[] = [];
        for (const id of sequenceIds) {
          try {
            const row = await getPuzzle(id);
            if (isLegalPuzzle(row)) ordered.push(row);
          } catch {
            /* skip missing ids — keep the rest of the set */
          }
        }
        if (ordered.length === 0) {
          setError("None of the puzzles in this set could be loaded.");
          setCatalog([]);
        } else {
          setCatalog(ordered);
        }
        setIndex(0);
        setExhausted(false);
        seenRef.current = new Set();
        return;
      }

      const res = await listPuzzles();
      setCatalog(shufflePuzzles(res.data));
      setIndex(0);
      setExhausted(false);
      seenRef.current = new Set();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load puzzles");
    }
  }, [sequenceIds]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  useEffect(() => {
    setIndex(0);
    setExhausted(false);
    seenRef.current = new Set();
  }, [settings.filterRating, settings.filterTheme]);

  useEffect(() => {
    const updateSize = () => {
      const height = window.visualViewport?.height ?? window.innerHeight;
      const compact = window.innerWidth < 640;
      const sideFilters = !compact && window.innerWidth >= 860;
      const sidePad = sideFilters ? 260 : compact ? 24 : 48;
      const byWidth = Math.min(520, Math.max(260, window.innerWidth - sidePad));
      const byHeight = Math.max(260, height - (compact ? 240 : 220));
      setBoardWidth(Math.min(byWidth, byHeight));
    };
    updateSize();
    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, []);

  const startSession = useCallback(
    (nextPuzzle: Puzzle, nextMode: PlayMode) => {
      playGen.current += 1;
      const next =
        nextMode === "discovery" ? createDiscoverySession(nextPuzzle) : createStrictSession(nextPuzzle);
      setSession(next);
      setDisplayFen(next.fen);
      setSelected(null);
      setLastResult(null);
      setWaitingReply(false);
      setHint(null);
      setShowingSolution(false);
      setBoardShake(false);
      setPendingPromo(null);
      setPhase("ready");
      const prefs = settingsRef.current;
      if (nextMode === "discovery" || prefs.showEval) {
        void engine.analyze(next.fen, { depth: prefs.opponentDepth });
      }
    },
    [engine.analyze],
  );

  useLayoutEffect(() => {
    if (!puzzle) {
      setSession(null);
      return;
    }
    if (puzzle.lead_in_move) {
      playGen.current += 1;
      setPhase("lead_in");
      setDisplayFen(puzzle.original_fen);
      setSession(null);
      setHint(null);
      setShowingSolution(false);
      const timer = window.setTimeout(() => startSession(puzzle, mode), 650);
      return () => window.clearTimeout(timer);
    }
    startSession(puzzle, mode);
    return undefined;
  }, [mode, puzzle, startSession]);

  useEffect(() => {
    if (!session || phase !== "ready") return;
    const prefs = settingsRef.current;
    if (!prefs.showEval && mode !== "discovery") return;
    void engine.analyze(session.fen, { depth: prefs.opponentDepth });
  }, [engine.analyze, mode, phase, session?.fen]);

  useEffect(() => {
    setHint(null);
  }, [session?.fen]);

  const destSquares = useMemo(() => {
    if (!selected || !session || waitingReply) return [];
    if (!canPlay(session) || !settings.legalHighlights) return [];
    return destsFrom(session.fen, selected);
  }, [selected, session, settings.legalHighlights, waitingReply]);

  const lastMove = useMemo(() => {
    if (phase === "lead_in" && puzzle?.lead_in_move) {
      return lastMoveSquares(puzzle.lead_in_move.uci);
    }
    const ply = session?.history[session.history.length - 1];
    return ply ? lastMoveSquares(ply.uci) : null;
  }, [phase, puzzle, session]);

  const playUci = useCallback(
    (uci: string): boolean => {
      const current = sessionRef.current;
      if (!current || waitingReply || phase !== "ready" || !canPlay(current)) return false;
      setPendingPromo(null);

      if (mode === "strict") {
        const { session: next, result } = playStrict(current as StrictSession, uci);
        setLastResult(result);
        if (!result.ok) {
          playSound("wrong", settings.sounds);
          setBoardShake(true);
          window.setTimeout(() => setBoardShake(false), 380);
          return false;
        }
        if (
          (result.kind === "solved" || result.kind === "alternate_mate") &&
          !result.reply
        ) {
          playSound("solved", settings.sounds);
          setHint(null);
        } else if (result.ok && !result.reply) {
          playSound("move", settings.sounds);
        }
        applyPlayed(next, result);
        return true;
      }

      const played = playDiscoveryUserMove(current as DiscoverySession, uci, {
        whiteEvalBefore: engine.peek(current.fen)?.eval,
      });
      setLastResult(played.result);
      if (!played.result.ok) {
        playSound("wrong", settings.sounds);
        setBoardShake(true);
        window.setTimeout(() => setBoardShake(false), 380);
        return false;
      }
      if (
        (played.result.kind === "solved" || played.result.kind === "alternate_route") &&
        played.replyNeeded === "none"
      ) {
        playSound("solved", settings.sounds);
        setHint(null);
      } else {
        playSound("move", settings.sounds);
      }
      setSession(played.session);
      setDisplayFen(played.session.fen);
      setSelected(null);
      if (played.replyNeeded === "none") return true;

      const gen = playGen.current;
      setWaitingReply(true);
      void (async () => {
        const prefs = settingsRef.current;
        const delay = replyDelayMs(prefs.replyDelay);
        const started = Date.now();
        let replyUci = played.storedReply?.uci ?? null;
        const afterFen = played.fenForReply;
        if (afterFen) {
          const limits = { depth: prefs.opponentDepth };
          const analysis = await engine.analyze(afterFen, limits);
          if (played.replyNeeded === "search") replyUci = analysis.bestMove;
        }
        const remain = Math.max(0, delay - (Date.now() - started));
        await wait(remain);
        if (gen !== playGen.current) return;
        const latest = sessionRef.current;
        if (!latest || !replyUci) {
          setWaitingReply(false);
          return;
        }
        const after = applyDiscoveryReply(latest as DiscoverySession, replyUci);
        setSession(after.session);
        setDisplayFen(after.session.fen);
        setWaitingReply(false);
        if (after.session.status === "checkmated") {
          playSound("wrong", settings.sounds);
          setBoardShake(true);
          window.setTimeout(() => setBoardShake(false), 380);
        } else if (after.session.status === "solved") {
          playSound("solved", settingsRef.current.sounds);
          setHint(null);
          setLastResult(after.result);
        } else {
          playSound("move", settingsRef.current.sounds);
        }
        if (after.session.status === "solving" || after.session.status === "off_track") {
          void engine.analyze(after.session.fen, { depth: settingsRef.current.opponentDepth });
        }
      })();
      return true;
    },
    [engine.analyze, engine.peek, mode, phase, settings.sounds, waitingReply],
  );

  function applyPlayed(next: StrictSession, result: PlayResult) {
    if (result.reply) {
      const afterUser = next.history[next.history.length - 2];
      setSession(next);
      setDisplayFen(afterUser?.fenAfter ?? next.fen);
      setWaitingReply(true);
      window.setTimeout(() => {
        setDisplayFen(next.fen);
        setWaitingReply(false);
        if (next.status === "solved") {
          playSound("solved", settingsRef.current.sounds);
          setHint(null);
        } else {
          playSound("move", settingsRef.current.sounds);
        }
      }, STRICT_REPLY_MS);
    } else {
      setSession(next);
      setDisplayFen(next.fen);
    }
    setSelected(null);
  }

  const requestMove = useCallback(
    (from: string, to: string, promotion?: string) => {
      const current = sessionRef.current;
      if (!current) return false;
      if (!settings.autoQueen && !promotion && isPromotion(current.fen, from, to)) {
        setPendingPromo({ from, to });
        setSelected(from);
        return false;
      }
      return playUci(composeUci(from, to, current.fen, settings.autoQueen, promotion));
    },
    [playUci, settings.autoQueen],
  );

  const onSquareClick = useCallback(
    (square: string) => {
      if (!session || waitingReply || !canPlay(session)) return;
      if (selected && (destSquares.includes(square) || (!settings.legalHighlights && selected !== square))) {
        if (settings.legalHighlights || destsFrom(session.fen, selected).includes(square)) {
          requestMove(selected, square);
          return;
        }
      }
      if (isOurPiece(session.fen, square)) {
        setSelected(square);
        setPendingPromo(null);
        return;
      }
      setSelected(null);
      setPendingPromo(null);
    },
    [destSquares, requestMove, selected, session, settings.legalHighlights, waitingReply],
  );

  const onPieceDrop = useCallback(
    (from: string, to: string, piece: string) => {
      const raw = piece[1]?.toLowerCase();
      const promo = raw && raw !== "p" ? raw : undefined;
      return requestMove(from, to, promo);
    },
    [requestMove],
  );

  const onUndo = useCallback(() => {
    if (!session) return;
    playGen.current += 1;
    const next =
      mode === "discovery"
        ? undoDiscovery(session as DiscoverySession)
        : undoLastUserMove(session as StrictSession);
    setSession(next);
    setDisplayFen(next.fen);
    setLastResult(null);
    setSelected(null);
    setWaitingReply(false);
    setHint(null);
    setShowingSolution(false);
    setPendingPromo(null);
    playSound("takeback", settingsRef.current.sounds);
    if (mode === "discovery" || settingsRef.current.showEval) {
      void engine.analyze(next.fen, { depth: settingsRef.current.opponentDepth });
    }
  }, [engine.analyze, mode, session]);

  const onTryAgain = useCallback(() => {
    if (!session || !session.history.some((ply) => ply.by === "user")) return;
    playGen.current += 1;
    const next =
      mode === "discovery"
        ? tryDiscoveryAgain(session as DiscoverySession)
        : tryAgain(session as StrictSession);
    setSession(next);
    setDisplayFen(next.fen);
    setLastResult(null);
    setSelected(null);
    setWaitingReply(false);
    setHint(null);
    setShowingSolution(false);
    setPendingPromo(null);
    if (mode === "discovery" || settingsRef.current.showEval) {
      void engine.analyze(next.fen, { depth: settingsRef.current.opponentDepth });
    }
  }, [engine.analyze, mode, session]);

  const onShowSolution = useCallback(() => {
    if (!puzzle) return;
    const ucis = mainLineUcis(puzzle.tree);
    const line = historyFromLine(puzzle.start_fen, ucis);
    if (line.length === 0) return;

    playGen.current += 1;
    const gen = playGen.current;
    const base =
      mode === "discovery"
        ? giveUp(createDiscoverySession(puzzle))
        : { ...createStrictSession(puzzle), status: "abandoned" as const };

    setHint(null);
    setSelected(null);
    setLastResult(null);
    setPendingPromo(null);
    setShowingSolution(true);
    setWaitingReply(true);
    setSession(base);
    setDisplayFen(puzzle.start_fen);

    void (async () => {
      for (let i = 0; i < line.length; i += 1) {
        await wait(i === 0 ? SOLUTION_FIRST_MS : SOLUTION_PLY_MS);
        if (gen !== playGen.current) return;
        const history = line.slice(0, i + 1);
        const fen = history[history.length - 1].fenAfter;
        setSession({
          ...base,
          fen,
          history,
          nodes: nodesAfterHistory(puzzle, history),
        });
        setDisplayFen(fen);
        playSound("move", settingsRef.current.sounds);
      }
      if (gen === playGen.current) setWaitingReply(false);
    })();
  }, [mode, puzzle]);

  const onHint = useCallback(async () => {
    if (!session || !settings.hintsEnabled || !canPlay(session)) return;
    let uci = storedHintUci(session.nodes);
    if (!uci) {
      const analysis =
        engine.peek(session.fen) ??
        (await engine.analyze(session.fen, { depth: settingsRef.current.opponentDepth }));
      uci = analysis.bestMove;
    }
    if (!uci) return;
    const target: HintTarget | null = hintFromUci(session.fen, uci);
    if (!target) return;
    setLastResult(null);
    setHint(moveHint(target));
  }, [engine.analyze, engine.peek, session, settings.hintsEnabled]);

  const onNext = useCallback(() => {
    if (puzzles.length === 0) return;
    if (puzzle) seenRef.current.add(puzzle.id);
    playSound("next", settingsRef.current.sounds);
    const next = nextUnseenIndex(puzzles, index, seenRef.current);
    if (next < 0) {
      setExhausted(true);
      return;
    }
    setExhausted(false);
    setIndex(next);
  }, [index, puzzle, puzzles]);

  const onPrev = useCallback(() => {
    if (index === 0) return;
    setExhausted(false);
    setIndex(previousIndex(index));
  }, [index]);

  const onRestartSet = useCallback(() => {
    seenRef.current = new Set();
    setExhausted(false);
    setIndex(0);
  }, []);

  const finishSequenceToDesk = useCallback(() => {
    if (!sequenceMode || seqNotifiedRef.current) return;
    seqNotifiedRef.current = true;
    notifySequenceComplete(sequenceIds);
  }, [sequenceIds, sequenceMode]);

  useEffect(() => {
    seqNotifiedRef.current = false;
  }, [sequenceIds]);

  // When a guided set is exhausted, tell Desk so it can advance the path (once).
  useEffect(() => {
    if (!sequenceMode || !exhausted || seqNotifiedRef.current) return;
    seqNotifiedRef.current = true;
    notifySequenceComplete(sequenceIds);
  }, [exhausted, sequenceIds, sequenceMode]);

  const onMode = useCallback(
    (next: PlayMode) => {
      update({ mode: next });
    },
    [update],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (event.key === "n" || event.key === "ArrowRight") {
        onNext();
        return;
      }
      if (event.key === "p" || event.key === ",") {
        onPrev();
        return;
      }
      if (event.key === "Backspace" || event.key === "u" || event.key === "ArrowLeft") {
        event.preventDefault();
        onUndo();
      } else if (event.key === "r") {
        onTryAgain();
      } else if (event.key === "h") {
        void onHint();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onHint, onNext, onPrev, onTryAgain, onUndo]);

  const discovery = mode === "discovery" ? (session as DiscoverySession | null) : null;
  const currentEval = session ? engine.peek(session.fen)?.eval : undefined;
  void engine.version;

  const offBook =
    !!discovery?.leftBook &&
    (discovery.status === "solving" || discovery.status === "off_track") &&
    !showingSolution;

  const statusText = useMemo(() => {
    if (phase === "lead_in") return "Watch the first move…";
    if (showingSolution) return "Here's the solution.";
    if (waitingReply) return "…";
    if (discovery?.status === "checkmated") return "Checkmate. Take back or try again.";
    if (discovery?.status === "abandoned") return "Take back if you want to keep looking.";
    if (discovery?.status === "capped") return "Take back or show the solution.";
    if (discovery?.status === "drawn") return "It ended in a draw.";
    if (session && "status" in session && session.status === "solved") {
      if (lastResult?.kind === "alternate_mate" || lastResult?.kind === "alternate_route") {
        return "Puzzle complete (alternate).";
      }
      return "Puzzle complete.";
    }
    if (offBook) return "Off the main line.";
    if (lastResult?.kind === "wrong") return "Your move.";
    if (lastResult?.kind === "illegal") return "That move is not legal.";
    return "Your move.";
  }, [discovery, lastResult, offBook, phase, session, showingSolution, waitingReply]);

  const puzzleEnded =
    !!session && "status" in session && session.status === "solved" && !showingSolution;

  // Would Next find another unseen puzzle? (same logic as onNext; include current if solved)
  const canAdvance = useMemo(() => {
    if (puzzles.length === 0) return false;
    const seen = new Set(seenRef.current);
    if (puzzle) seen.add(puzzle.id);
    return nextUnseenIndex(puzzles, index, seen) >= 0;
  }, [puzzles, index, puzzle, puzzleEnded, exhausted]);

  const finishCurrentSet = useCallback(() => {
    if (puzzle) seenRef.current.add(puzzle.id);
    setExhausted(true);
  }, [puzzle]);

  const interactive = phase === "ready" && !!session && canPlay(session) && !waitingReply;

  if (error && catalog.length === 0) {
    return (
      <EmptyState
        title="Could not load puzzles"
        body={error}
        actionLabel="Try again"
        onAction={() => void load()}
      />
    );
  }

  if (phase === "loading" && catalog.length === 0) {
    return <EmptyState title="Loading puzzles" />;
  }

  const filters = !sequenceMode ? (
    <PuzzleFilters
      themes={themes}
      theme={settings.filterTheme}
      rating={settings.filterRating}
      onTheme={(value) => update({ filterTheme: value })}
      onRating={(value) => update({ filterRating: value })}
    />
  ) : null;

  if (catalog.length > 0 && puzzles.length === 0) {
    return (
      <div className="solve">
        <div className="solve-play">
          {filters ? <aside className="solve-filters">{filters}</aside> : null}
          <EmptyState
            title="Nothing in this set"
            body="No puzzle matches those filters. Clear them to see the full collection."
            actionLabel="Clear filters"
            onAction={() => update({ filterTheme: "", filterRating: "all" })}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="solve">
      <header className="solve-copy">
        <p className="eyebrow">
          {sequenceMode ? "Guided set · " : ""}
          Puzzle {puzzles.length ? index + 1 : 0} of {puzzles.length}
          {puzzle?.rating != null ? ` · ${puzzle.rating}` : ""}
        </p>
        <h1>{goalLabel(puzzle?.goal)}</h1>
        <div className="mode-toggle" role="group" aria-label="Puzzle mode">
          <button type="button" className={mode === "discovery" ? "on" : ""} onClick={() => onMode("discovery")}>
            Discovery
          </button>
          <button type="button" className={mode === "strict" ? "on" : ""} onClick={() => onMode("strict")}>
            Strict
          </button>
        </div>
        {settings.showEval && phase === "ready" && <EvalDisplay score={currentEval} />}
        <p
          className={`status${
            puzzleEnded || discovery?.status === "checkmated" ? " ended" : ""
          }${offBook ? " off-book" : ""}`}
          role="status"
        >
          {statusText}
        </p>
        {puzzle && visibleThemes(puzzle.themes).length > 0 && (
          <p className="themes">{visibleThemes(puzzle.themes).join(" · ")}</p>
        )}
        {session && session.missCount > 0 && mode === "strict" && (
          <p className="misses">Misses: {session.missCount}</p>
        )}
      </header>

      <div className="solve-play">
        <div className="board-stage">
          <ChessBoard
            fen={displayFen}
            boardWidth={boardWidth}
            interactive={interactive}
            selectedSquare={selected}
            destSquares={destSquares}
            lastMove={lastMove}
            hintSquare={hint?.highlightFrom ?? null}
            arrows={hint?.arrows ?? []}
            boardTheme={settings.boardTheme}
            pieceTheme={settings.pieceTheme}
            autoQueen={settings.autoQueen}
            onSquareClick={onSquareClick}
            onPieceDrop={onPieceDrop}
            shake={boardShake}
          />
          {exhausted && !offBook && (
            <p className="solve-banner" role="status">
              {sequenceMode
                ? "Set done — next lesson unlocking on Desk…"
                : "You've seen every puzzle in this set."}
            </p>
          )}
          {!exhausted && puzzleEnded && canAdvance && (
            <p className="solve-banner" role="status">
              Line finished — press <strong>Next</strong>
            </p>
          )}
          {!exhausted && puzzleEnded && !canAdvance && (
            <p className="solve-banner" role="status">
              {sequenceMode
                ? "Last puzzle done — finish the set to unlock the next lesson."
                : "All puzzles in this set completed."}
            </p>
          )}
          {offBook && !puzzleEnded && (
            <p className="solve-banner solve-banner-off-book" role="status">
              Off the main line
            </p>
          )}
        </div>
        {filters ? <aside className="solve-filters">{filters}</aside> : null}
      </div>

      {pendingPromo && (
        <div className="promo-choice" role="group" aria-label="Promote to">
          {([
            ["q", "Queen"],
            ["r", "Rook"],
            ["b", "Bishop"],
            ["n", "Knight"],
          ] as const).map(([code, label]) => (
            <button key={code} type="button" onClick={() => requestMove(pendingPromo.from, pendingPromo.to, code)}>
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="solve-actions">
            <button type="button" onClick={onPrev} disabled={index === 0}>
              Previous
            </button>
            <button type="button" onClick={onUndo} disabled={!session || session.history.length === 0}>
              Take back
            </button>
            <button
              type="button"
              onClick={onTryAgain}
              disabled={!session || !session.history.some((ply) => ply.by === "user")}
            >
              Try again
            </button>
            {settings.hintsEnabled && (
              <button type="button" onClick={() => void onHint()} disabled={!interactive}>
                Hint
              </button>
            )}
            <button type="button" onClick={onShowSolution} disabled={!puzzle || phase !== "ready"}>
              Show the solution
            </button>
            {exhausted ? (
              sequenceMode ? (
                <button type="button" className="primary" onClick={finishSequenceToDesk}>
                  Back to Desk
                </button>
              ) : (
                <button type="button" className="primary" onClick={onRestartSet}>
                  Start over
                </button>
              )
            ) : puzzleEnded && !canAdvance ? (
              <button type="button" className="primary" onClick={finishCurrentSet}>
                {sequenceMode ? "Finish set → Desk" : "Finish set"}
              </button>
            ) : (
              <button type="button" className="primary" onClick={onNext} disabled={!canAdvance}>
                Next puzzle
              </button>
            )}
      </div>

      {session && session.history.length > 0 && (
        <p className="move-list">{formatScore(session.history, fullmoveFromFen(session.puzzle.start_fen))}</p>
      )}

      <p className="hint-keys">Shortcuts: U take back · P previous · R try again · H hint · N next</p>
      <p className="create-link">
        <a href={createPuzzleUrl()} target="_blank" rel="noreferrer">
          Create puzzles from your own games
        </a>
      </p>
    </div>
  );
}

function canPlay(session: AnySession): boolean {
  return session.status === "solving" || session.status === "off_track";
}

function goalLabel(goal: Puzzle["goal"] | undefined): string {
  switch (goal) {
    case "mate":
      return "Find the mate";
    case "win_material":
      return "Win material";
    case "draw":
      return "Hold the draw";
    case "win":
      return "Find the winning idea";
    default:
      return "Your move";
  }
}
