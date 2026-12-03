import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useT } from "../i18n";
import { ChessBoard } from "./components/ChessBoard";
import { EmptyState } from "./components/EmptyState";
import { EvalDisplay } from "./components/EvalDisplay";
import { PuzzleFilters } from "./components/PuzzleFilters";
import { getPuzzle, listPuzzles } from "./lib/puzzleApi";
import { useEngine } from "../lib/engine/useEngine";
import { composeUci, destsFrom, isOurPiece, isPromotion } from "./lib/chess/square";
import { isLegalPuzzle } from "./lib/chess/fen";
import { lastMoveSquares } from "./lib/chess/uci";
import { replyDelayMs, wait } from "./lib/puzzle/delay";
import {
  clearImportedPuzzle,
  PRACTICE_HANDOFF_ERROR,
  takeImportedPuzzle,
} from "./lib/puzzle/payload";
import { notifySequenceComplete, setSequenceCompleteHandler } from "./lib/puzzle/sequenceComplete";
import { parseSequenceIds } from "./lib/puzzle/sequence";
import {
  applyDiscoveryReply,
  createDiscoverySession,
  giveUp,
  playDiscoveryUserMove,
  tryDiscoveryAgain,
  undoDiscovery,
  type DiscoverySession,
} from "./lib/puzzle/discovery";
import {
  collectThemes,
  filterPuzzles,
  formatPuzzleSourceLabel,
  nextUnseenIndex,
  previousIndex,
  shufflePuzzles,
} from "./lib/puzzle/filters";
import { historyFromLine } from "./lib/puzzle/playback";
import { formatScore, fullmoveFromFen } from "./lib/puzzle/score";
import { DESK_BOARD_MAX } from "./lib/deskBoardChrome";
import { createStrictSession, nodesAfterHistory, playStrict, tryAgain, undoLastUserMove } from "./lib/puzzle/session";
import { mainLineUcis } from "./lib/puzzle/tree";
import { useSettings } from "./lib/settings/context";
import { hintFromUci, moveHint, storedHintUci, type HintTarget, type HintView } from "./lib/settings/hints";
import { playBoardPly, playSound, unlockAudio } from "./lib/settings/sounds";
import type { PlayMode, PlayResult, Puzzle, StrictSession } from "./lib/puzzle/types";

function playAcceptedPly(_fenBefore: string, _uci: string, enabled: boolean) {
  // Tactics: no capture/check SFX — they mask correct/wrong; check is shown on the king square.
  playBoardPly({ capture: false, check: false, enabled });
}

type Phase = "loading" | "lead_in" | "ready";
type AnySession = StrictSession | DiscoverySession;
type PendingPromo = { from: string; to: string };

const STRICT_REPLY_MS = 280;
const ALTERNATE_TAKEBACK_MS = 700;
const SOLUTION_FIRST_MS = 800;
const SOLUTION_PLY_MS = 1200;

type SolvePageProps = {
  /** Base64url card→puzzle handoff from Desk sessionStorage. */
  handoffPayload?: string | null;
  /** Called when a guided sequence is finished (replaces iframe postMessage). */
  onSequenceComplete?: (seq: string) => void;
};

export function SolvePage({ handoffPayload = null, onSequenceComplete }: SolvePageProps) {
  const t = useT();
  const { settings, update } = useSettings();
  const [params] = useSearchParams();
  // Always use Gym chrome layout inside Desk (formerly iframe embed=1).
  const embed = true;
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
  const loadGen = useRef(0);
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

  useEffect(() => {
    if (!onSequenceComplete) {
      setSequenceCompleteHandler(null);
      return;
    }
    setSequenceCompleteHandler(onSequenceComplete);
    return () => setSequenceCompleteHandler(null);
  }, [onSequenceComplete]);

  const load = useCallback(async () => {
    const gen = ++loadGen.current;
    setPhase("loading");
    setError(null);
    try {
      const imported = takeImportedPuzzle(handoffPayload);
      if (gen !== loadGen.current) return;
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
        setError(
          imported.error === PRACTICE_HANDOFF_ERROR
            ? t("puzzles.practiceOpenError")
            : imported.error,
        );
        setCatalog([]);
        setIndex(0);
        setExhausted(false);
        return;
      }
      clearImportedPuzzle();

      if (sequenceIds.length > 0) {
        const ordered: Puzzle[] = [];
        for (const id of sequenceIds) {
          if (gen !== loadGen.current) return;
          try {
            const row = await getPuzzle(id);
            if (isLegalPuzzle(row)) ordered.push(row);
          } catch {
            /* skip missing ids — keep the rest of the set */
          }
        }
        if (gen !== loadGen.current) return;
        if (ordered.length === 0) {
          setError(t("puzzles.setLoadNone"));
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
      if (gen !== loadGen.current) return;
      setCatalog(shufflePuzzles(res.data));
      setIndex(0);
      setExhausted(false);
      seenRef.current = new Set();
    } catch (err) {
      if (gen !== loadGen.current) return;
      setError(err instanceof Error ? err.message : t("puzzles.loadError"));
    }
  }, [handoffPayload, sequenceIds, t]);

  useEffect(() => {
    void load();
    return () => {
      loadGen.current += 1;
    };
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
      // Embed filters start collapsed — don't permanently reserve sidebar width.
      const sideFilters = !embed && !compact && window.innerWidth >= 860;
      const sidePad = sideFilters ? 260 : compact ? 24 : 40;
      // Embed max must match Desk GYM_BOARD_MAX (apps/web/src/lib/gymBoardFit.ts).
      const maxBoard = embed ? DESK_BOARD_MAX : 520;
      // Embed must keep action row (Previous / Next) in view — not only the board.
      const chromeReserve = embed ? (compact ? 210 : 195) : compact ? 240 : 220;
      const byWidth = Math.min(maxBoard, Math.max(260, window.innerWidth - sidePad));
      const byHeight = Math.max(260, height - chromeReserve);
      setBoardWidth(Math.min(byWidth, byHeight));
    };
    updateSize();
    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, [embed]);

  const startSession = useCallback(
    (nextPuzzle: Puzzle, nextMode: PlayMode, opts?: { quiet?: boolean }) => {
      playGen.current += 1;
      engine.cancel();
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
      if (!opts?.quiet) playSound("start", settingsRef.current.sounds);
      const prefs = settingsRef.current;
      if (nextMode === "discovery" || prefs.showEval) {
        void engine.analyze(next.fen, { depth: prefs.opponentDepth }).catch(() => undefined);
      }
    },
    [engine],
  );

  useLayoutEffect(() => {
    if (!puzzle) {
      setSession(null);
      return;
    }
    if (puzzle.lead_in_move) {
      playGen.current += 1;
      engine.cancel();
      setPhase("lead_in");
      setDisplayFen(puzzle.original_fen);
      setSession(null);
      setHint(null);
      setShowingSolution(false);
      playSound("start", settingsRef.current.sounds);
      const timer = window.setTimeout(() => startSession(puzzle, mode, { quiet: true }), 650);
      return () => window.clearTimeout(timer);
    }
    startSession(puzzle, mode);
    return undefined;
  }, [engine, mode, puzzle, startSession]);

  useEffect(() => {
    if (!session || phase !== "ready") return;
    const prefs = settingsRef.current;
    if (!prefs.showEval && mode !== "discovery") return;
    void engine.analyze(session.fen, { depth: prefs.opponentDepth }).catch(() => undefined);
  }, [engine, mode, phase, session?.fen]);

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
        const fenBefore = current.fen;
        const { session: next, result } = playStrict(current as StrictSession, uci);
        setLastResult(result);
        if (!result.ok) {
          playSound(result.kind === "illegal" ? "illegal" : "wrong", settings.sounds);
          setBoardShake(true);
          window.setTimeout(() => setBoardShake(false), 380);
          return false;
        }
        if (result.kind === "alternate_ok") {
          playAcceptedPly(fenBefore, uci, settings.sounds);
          setSession(next);
          setDisplayFen(next.fen);
          setSelected(null);
          setHint(null);
          setWaitingReply(true);
          const gen = playGen.current;
          window.setTimeout(() => {
            if (gen !== playGen.current) return;
            const undone = undoLastUserMove(next);
            setSession(undone);
            setDisplayFen(undone.fen);
            setSelected(null);
            setWaitingReply(false);
            playSound("takeback", settingsRef.current.sounds);
          }, ALTERNATE_TAKEBACK_MS);
          return true;
        }
        if (
          (result.kind === "solved" || result.kind === "alternate_mate") &&
          !result.reply
        ) {
          playAcceptedPly(fenBefore, uci, settings.sounds);
          playSound("correct", settings.sounds);
          setHint(null);
        } else if (result.ok && !result.reply) {
          playAcceptedPly(fenBefore, uci, settings.sounds);
        } else if (result.ok) {
          playAcceptedPly(fenBefore, uci, settings.sounds);
        }
        applyPlayed(next, result, fenBefore);
        return true;
      }

      const fenBefore = current.fen;
      const played = playDiscoveryUserMove(current as DiscoverySession, uci, {
        whiteEvalBefore: engine.peek(current.fen)?.eval,
      });
      setLastResult(played.result);
      if (!played.result.ok) {
        playSound(played.result.kind === "illegal" ? "illegal" : "wrong", settings.sounds);
        setBoardShake(true);
        window.setTimeout(() => setBoardShake(false), 380);
        return false;
      }
      if (
        (played.result.kind === "solved" || played.result.kind === "alternate_route") &&
        played.replyNeeded === "none"
      ) {
        playAcceptedPly(fenBefore, uci, settings.sounds);
        playSound("correct", settings.sounds);
        setHint(null);
      } else if (
        played.result.kind === "off_track" ||
        (played.session.leftBook && !(current as DiscoverySession).leftBook)
      ) {
        // Discovery accepts deviations — still cue "wrong" so it isn't only a quiet move.
        playSound("wrong", settings.sounds);
        setBoardShake(true);
        window.setTimeout(() => setBoardShake(false), 380);
      } else {
        playAcceptedPly(fenBefore, uci, settings.sounds);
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
          try {
            const analysis = await engine.analyze(afterFen, limits);
            if (played.replyNeeded === "search") replyUci = analysis.bestMove;
          } catch {
            if (gen !== playGen.current) return;
            // Aborted/failed search — don't invent a reply move.
            if (played.replyNeeded === "search") {
              setWaitingReply(false);
              return;
            }
          }
        }
        const remain = Math.max(0, delay - (Date.now() - started));
        await wait(remain);
        if (gen !== playGen.current) return;
        const latest = sessionRef.current;
        if (!latest || !replyUci) {
          setWaitingReply(false);
          return;
        }
        const replyBefore = latest.fen;
        const after = applyDiscoveryReply(latest as DiscoverySession, replyUci);
        setSession(after.session);
        setDisplayFen(after.session.fen);
        setWaitingReply(false);
        if (after.session.status === "checkmated") {
          playAcceptedPly(replyBefore, replyUci, settings.sounds);
          // Mid-set death stays soft wrong (not session lose jingle).
          playSound("wrong", settings.sounds);
          setBoardShake(true);
          window.setTimeout(() => setBoardShake(false), 380);
        } else if (after.session.status === "solved") {
          playAcceptedPly(replyBefore, replyUci, settingsRef.current.sounds);
          playSound("correct", settingsRef.current.sounds);
          setHint(null);
          setLastResult(after.result);
        } else {
          playAcceptedPly(replyBefore, replyUci, settingsRef.current.sounds);
        }
        if (after.session.status === "solving" || after.session.status === "off_track") {
          void engine
            .analyze(after.session.fen, { depth: settingsRef.current.opponentDepth })
            .catch(() => undefined);
        }
      })();
      return true;
    },
    [engine, mode, phase, settings.sounds, waitingReply],
  );

  function applyPlayed(next: StrictSession, result: PlayResult, fenBeforeUser: string) {
    if (result.reply) {
      const afterUser = next.history[next.history.length - 2];
      const replyPly = next.history[next.history.length - 1];
      const gen = playGen.current;
      setSession(next);
      setDisplayFen(afterUser?.fenAfter ?? next.fen);
      setWaitingReply(true);
      window.setTimeout(() => {
        if (gen !== playGen.current) return;
        setDisplayFen(next.fen);
        setWaitingReply(false);
        if (replyPly) {
          playAcceptedPly(afterUser?.fenAfter ?? fenBeforeUser, replyPly.uci, settingsRef.current.sounds);
        }
        if (next.status === "solved") {
          playSound("correct", settingsRef.current.sounds);
          setHint(null);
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
    engine.cancel();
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
      void engine.analyze(next.fen, { depth: settingsRef.current.opponentDepth }).catch(() => undefined);
    }
  }, [engine, mode, session]);

  const onTryAgain = useCallback(() => {
    if (!session || !session.history.some((ply) => ply.by === "user")) return;
    playGen.current += 1;
    engine.cancel();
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
      void engine.analyze(next.fen, { depth: settingsRef.current.opponentDepth }).catch(() => undefined);
    }
  }, [engine, mode, session]);

  const onShowSolution = useCallback(() => {
    if (!puzzle) return;
    const ucis = mainLineUcis(puzzle.tree);
    const line = historyFromLine(puzzle.start_fen, ucis);
    if (line.length === 0) return;

    playGen.current += 1;
    engine.cancel();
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
  }, [engine, mode, puzzle]);

  const onHint = useCallback(async () => {
    if (!session || !settings.hintsEnabled || !canPlay(session)) return;
    let uci = storedHintUci(session.nodes);
    if (!uci) {
      try {
        const analysis =
          engine.peek(session.fen) ??
          (await engine.analyze(session.fen, { depth: settingsRef.current.opponentDepth }));
        uci = analysis.bestMove;
      } catch {
        return;
      }
    }
    if (!uci) return;
    const target: HintTarget | null = hintFromUci(session.fen, uci);
    if (!target) return;
    setLastResult(null);
    setHint(moveHint(target));
    playSound("hint", settingsRef.current.sounds);
  }, [engine, session, settings.hintsEnabled]);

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

  // Solver color = STM on the solving FEN (stable through lead-in).
  const boardOrientation = useMemo<"white" | "black">(() => {
    const fen = puzzle?.start_fen;
    if (!fen) return "white";
    return fen.split(/\s+/)[1] === "b" ? "black" : "white";
  }, [puzzle?.start_fen]);

  const offBook =
    !!discovery?.leftBook &&
    (discovery.status === "solving" || discovery.status === "off_track") &&
    !showingSolution;

  const midLine =
    !!session &&
    canPlay(session) &&
    session.history.some((ply) => ply.by === "user") &&
    !offBook &&
    !showingSolution &&
    lastResult?.kind !== "wrong" &&
    lastResult?.kind !== "illegal" &&
    lastResult?.kind !== "alternate_ok";

  // Transient play feedback (wrong / off-book / keep-going) lives in the
  // reserved banner under the board so the turn prompt above stays stable.
  const statusText = useMemo(() => {
    if (phase === "lead_in") return t("puzzles.statusLeadIn");
    if (showingSolution) return t("puzzles.statusSolution");
    if (waitingReply) return "…";
    if (discovery?.status === "checkmated") return t("puzzles.statusCheckmated");
    if (discovery?.status === "abandoned") return t("puzzles.statusAbandoned");
    if (discovery?.status === "capped") return t("puzzles.statusCapped");
    if (discovery?.status === "drawn") return t("puzzles.statusDrawn");
    if (session && "status" in session && session.status === "solved") {
      if (lastResult?.kind === "alternate_mate" || lastResult?.kind === "alternate_route") {
        return lastResult.comment
          ? t("puzzles.statusSolvedAltComment", { comment: lastResult.comment })
          : t("puzzles.statusSolvedAlt");
      }
      return lastResult?.comment
        ? t("puzzles.statusSolvedComment", { comment: lastResult.comment })
        : t("puzzles.statusSolved");
    }
    if (lastResult?.comment && (lastResult.kind === "accepted" || lastResult.kind === "solved")) {
      return lastResult.comment;
    }
    return null;
  }, [discovery, lastResult, phase, session, showingSolution, t, waitingReply]);

  const idleSideToMove =
    boardOrientation === "black" ? t("puzzles.blackToMove") : t("puzzles.whiteToMove");
  const statusIdle = statusText === null;

  const puzzleEnded =
    !!session && "status" in session && session.status === "solved" && !showingSolution;

  // Would Next find another unseen puzzle? (same logic as onNext; include current if solved)
  const canAdvance = useMemo(() => {
    if (puzzles.length === 0) return false;
    const seen = new Set(seenRef.current);
    if (puzzle) seen.add(puzzle.id);
    return nextUnseenIndex(puzzles, index, seen) >= 0;
  }, [puzzles, index, puzzle, puzzleEnded, exhausted]);

  const feedbackTone: "good" | "bad" | "warn" | null = puzzleEnded
    ? "good"
    : lastResult?.kind === "wrong" || lastResult?.kind === "illegal" || discovery?.status === "checkmated"
      ? "bad"
      : offBook || lastResult?.kind === "alternate_ok"
        ? "warn"
        : midLine
          ? "good"
          : null;

  const boardBanner = useMemo(() => {
    if (exhausted && !offBook) {
      return {
        tone: "neutral" as const,
        text: sequenceMode ? t("puzzles.bannerSetDoneSeq") : t("puzzles.bannerSetExhausted"),
      };
    }
    if (puzzleEnded && canAdvance) {
      return { tone: "good" as const, text: t("puzzles.bannerSolvedNext") };
    }
    if (puzzleEnded && !canAdvance) {
      return {
        tone: "good" as const,
        text: sequenceMode ? t("puzzles.bannerLastSeq") : t("puzzles.bannerAllDone"),
      };
    }
    if (offBook && !puzzleEnded) {
      return {
        tone: "warn" as const,
        text: t("puzzles.bannerOffBook"),
      };
    }
    if (lastResult?.kind === "wrong") {
      return { tone: "bad" as const, text: t("puzzles.bannerWrong") };
    }
    if (lastResult?.kind === "illegal") {
      return { tone: "bad" as const, text: t("puzzles.bannerIllegal") };
    }
    if (lastResult?.kind === "alternate_ok") {
      return { tone: "warn" as const, text: t("puzzles.bannerAlternateOk") };
    }
    if (midLine && !waitingReply) {
      return { tone: "good" as const, text: t("puzzles.bannerKeepGoing") };
    }
    return null;
  }, [
    canAdvance,
    exhausted,
    lastResult?.kind,
    midLine,
    offBook,
    puzzleEnded,
    sequenceMode,
    t,
    waitingReply,
  ]);

  const finishCurrentSet = useCallback(() => {
    if (puzzle) seenRef.current.add(puzzle.id);
    setExhausted(true);
  }, [puzzle]);

  const interactive = phase === "ready" && !!session && canPlay(session) && !waitingReply;

  if (error && catalog.length === 0) {
    return (
      <EmptyState
        title={t("puzzles.loadFailTitle")}
        body={error}
        actionLabel={t("puzzles.retry")}
        onAction={() => void load()}
      />
    );
  }

  if (phase === "loading" && catalog.length === 0) {
    return <EmptyState title={t("puzzles.loadError")} />;
  }

  const filters = !sequenceMode ? (
    <PuzzleFilters
      themes={themes}
      theme={settings.filterTheme}
      rating={settings.filterRating}
      onTheme={(value) => update({ filterTheme: value })}
      onRating={(value) => update({ filterRating: value })}
      collapsible={embed}
    />
  ) : null;

  const sourceLine = puzzle ? formatPuzzleSourceLabel(puzzle, t) : "";
  const missLine =
    session && session.missCount > 0 && mode === "strict"
      ? t("puzzles.misses", { n: session.missCount })
      : "";
  const metaSecondary = [sourceLine, missLine].filter(Boolean).join(" · ");

  const modeToggle = (
    <div className="mode-toggle" role="group" aria-label={t("puzzles.modeAria")}>
      <button
        type="button"
        className={mode === "discovery" ? "on" : ""}
        title={t("puzzles.modeDiscoveryHint")}
        onClick={() => onMode("discovery")}
      >
        {t("puzzles.modeDiscovery")}
      </button>
      <button
        type="button"
        className={mode === "strict" ? "on" : ""}
        title={t("puzzles.modeStrictHint")}
        onClick={() => onMode("strict")}
      >
        {t("puzzles.modeStrict")}
      </button>
    </div>
  );

  const statusBlock = (
    <p
      className={`status${statusIdle ? " is-idle" : ""}${
        puzzleEnded || discovery?.status === "checkmated" ? " ended" : ""
      }${feedbackTone === "good" ? " is-good" : ""}${
        feedbackTone === "bad" ? " is-bad" : ""
      }${feedbackTone === "warn" || offBook ? " is-warn" : ""}`}
      role="status"
    >
      {statusIdle ? (
        <>
          <span className="status-lead">{t("puzzles.statusYourMove")}</span>
          <span className="status-side">{idleSideToMove}</span>
        </>
      ) : (
        statusText
      )}
    </p>
  );

  if (catalog.length > 0 && puzzles.length === 0) {
    return (
      <div className={`solve${embed ? " solve-embed" : ""}`}>
        <div className="solve-play">
          {filters ? <aside className="solve-filters">{filters}</aside> : null}
          <EmptyState
            title={t("puzzles.emptyTitle")}
            body={t("puzzles.emptyBody")}
            actionLabel={t("puzzles.clearFilters")}
            onAction={() => update({ filterTheme: "", filterRating: "all" })}
          />
        </div>
      </div>
    );
  }

  return (
    <div className={`solve${embed ? " solve-embed" : ""}`}>
      <header className="solve-meta">
        <div className="solve-meta-row">
          <div className="solve-meta-left">
            <p className="solve-meta-progress">
              {sequenceMode ? `${t("puzzles.guidedSet")} · ` : ""}
              {t("puzzles.puzzleOf", {
                n: String(puzzles.length ? index + 1 : 0),
                total: String(puzzles.length),
              })}
              {puzzle?.rating != null ? ` · ${puzzle.rating}` : ""}
            </p>
          </div>
          {modeToggle}
        </div>
        <p className="solve-meta-secondary">{metaSecondary || "\u00a0"}</p>
        {settings.showEval && phase === "ready" && <EvalDisplay score={currentEval} />}
      </header>

      <div className="solve-play">
        <div className="board-stage" style={{ width: boardWidth }}>
          <div className="board-status-slot">{statusBlock}</div>
          <ChessBoard
            fen={displayFen}
            boardWidth={boardWidth}
            interactive={interactive}
            selectedSquare={selected}
            destSquares={destSquares}
            lastMove={lastMove}
            lastMoveTone={feedbackTone}
            hintSquare={hint?.highlightFrom ?? null}
            arrows={hint?.arrows ?? []}
            boardTheme={settings.boardTheme}
            pieceTheme={settings.pieceTheme}
            gymChrome={embed}
            boardOrientation={boardOrientation}
            autoQueen={settings.autoQueen}
            onSquareClick={onSquareClick}
            onPieceDrop={onPieceDrop}
            shake={boardShake}
          />
          <div className="board-feedback-slot" aria-live="polite">
            {boardBanner ? (
              <p className={`solve-banner solve-banner-${boardBanner.tone}`} role="status">
                {boardBanner.text}
              </p>
            ) : pendingPromo ? (
              <div className="promo-choice" role="group" aria-label={t("puzzles.promoteAria")}>
                {(
                  [
                    ["q", "puzzles.promoteQueen"],
                    ["r", "puzzles.promoteRook"],
                    ["b", "puzzles.promoteBishop"],
                    ["n", "puzzles.promoteKnight"],
                  ] as const
                ).map(([code, labelKey]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => requestMove(pendingPromo.from, pendingPromo.to, code)}
                  >
                    {t(labelKey)}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
        {filters ? <aside className="solve-filters">{filters}</aside> : null}
      </div>

      <div className="solve-actions">
        <button type="button" onClick={onPrev} disabled={index === 0}>
          {t("puzzles.previous")}
        </button>
        <button type="button" onClick={onUndo} disabled={!session || session.history.length === 0}>
          {t("puzzles.takeBack")}
        </button>
        <button
          type="button"
          onClick={onTryAgain}
          disabled={!session || !session.history.some((ply) => ply.by === "user")}
        >
          {t("puzzles.tryAgain")}
        </button>
        {settings.hintsEnabled && (
          <button type="button" onClick={() => void onHint()} disabled={!interactive}>
            {t("puzzles.hintBtn")}
          </button>
        )}
        <button type="button" onClick={onShowSolution} disabled={!puzzle || phase !== "ready"}>
          {t("puzzles.showSolution")}
        </button>
        {exhausted ? (
          sequenceMode ? (
            <button type="button" className="primary" onClick={finishSequenceToDesk}>
              {t("puzzles.backToGym")}
            </button>
          ) : (
            <button type="button" className="primary" onClick={onRestartSet}>
              {t("puzzles.startOver")}
            </button>
          )
        ) : puzzleEnded && !canAdvance ? (
          <button type="button" className="primary" onClick={finishCurrentSet}>
            {sequenceMode ? t("puzzles.finishSetGym") : t("puzzles.finishSet")}
          </button>
        ) : (
          <button type="button" className="primary" onClick={onNext} disabled={!canAdvance}>
            {t("puzzles.nextPuzzle")}
          </button>
        )}
      </div>

      <div className="solve-score-slot">
        {session && session.history.length > 0 ? (
          <p className="move-list">
            {formatScore(session.history, fullmoveFromFen(session.puzzle.start_fen))}
          </p>
        ) : null}
      </div>

      <p className="hint-keys">{t("puzzles.shortcuts")}</p>
    </div>
  );
}

function canPlay(session: AnySession): boolean {
  return session.status === "solving" || session.status === "off_track";
}

