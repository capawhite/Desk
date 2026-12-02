import { Chess } from "chess.js";
import { sideToMove } from "./fenKey";
import { parseBestMove, parseInfoPv, parseInfoScore, toWhitePov } from "./score";
import type { Analysis, Analyzer, SearchLimits } from "./types";
import { DEFAULT_SEARCH } from "./types";

const ENGINE_URL = "/engine/stockfish-19-lite-single.js";

function aborted(): Error {
  return Object.assign(new Error("analysis superseded"), { name: "AbortError" });
}

function applyUci(game: Chess, uci: string): boolean {
  if (!uci || uci.length < 4) return false;
  try {
    return Boolean(
      game.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined,
      }),
    );
  } catch {
    return false;
  }
}

/**
 * Stockfish 19 lite, single-threaded, via a classic Worker.
 * Does not need COOP/COEP.
 */
export class StockfishAnalyzer implements Analyzer {
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private queue: Promise<void> = Promise.resolve();
  /** Bumped by cancel()/dispose() so in-flight and queued searches reject cleanly. */
  private generation = 0;

  private ensure(): Promise<void> {
    if (this.ready) return this.ready;
    this.worker = new Worker(ENGINE_URL);
    this.ready = new Promise((resolve, reject) => {
      const worker = this.worker!;
      const onError = (err: ErrorEvent) => {
        worker.removeEventListener("message", onReady);
        reject(err);
      };
      const onReady = (event: MessageEvent<string>) => {
        if (String(event.data).includes("uciok")) {
          worker.postMessage("isready");
        }
        if (String(event.data).includes("readyok")) {
          worker.removeEventListener("message", onReady);
          worker.removeEventListener("error", onError);
          resolve();
        }
      };
      worker.addEventListener("message", onReady);
      worker.addEventListener("error", onError);
      worker.postMessage("uci");
    });
    return this.ready;
  }

  /** Drop queued/in-flight searches (e.g. board FEN change, undo). */
  cancel() {
    this.generation += 1;
    this.worker?.postMessage("stop");
  }

  analyze(fen: string, limits: SearchLimits = DEFAULT_SEARCH): Promise<Analysis> {
    const myGen = this.generation;

    const run = async () => {
      await this.ensure();
      if (myGen !== this.generation) throw aborted();
      const worker = this.worker!;
      return new Promise<Analysis>((resolve, reject) => {
        let last = { cp: 0 as number | null, mate: null as number | null };
        let lastPv: string[] = [];
        const cleanup = () => {
          worker.removeEventListener("message", onMessage);
          worker.removeEventListener("error", onError);
        };
        const onMessage = (event: MessageEvent<string>) => {
          const line = String(event.data);
          const score = parseInfoScore(line);
          if (score) last = score;
          const pv = parseInfoPv(line);
          if (pv) lastPv = pv;
          const best = parseBestMove(line);
          if (best !== null || line.startsWith("bestmove")) {
            cleanup();
            if (myGen !== this.generation) {
              reject(aborted());
              return;
            }
            const stm = sideToMove(fen);
            const pvOut = lastPv.length ? lastPv : best ? [best] : [];
            resolve({
              fen,
              bestMove: best,
              eval: toWhitePov(last, stm),
              pv: pvOut.slice(0, 12),
            });
          }
        };
        const onError = (err: ErrorEvent) => {
          cleanup();
          reject(err);
        };
        worker.addEventListener("message", onMessage);
        worker.addEventListener("error", onError);
        worker.postMessage("ucinewgame");
        worker.postMessage(`position fen ${fen}`);
        if (limits.nodes != null) worker.postMessage(`go nodes ${limits.nodes}`);
        else worker.postMessage(`go depth ${limits.depth ?? DEFAULT_SEARCH.depth}`);
      });
    };

    const next = this.queue.then(run, run);
    this.queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  dispose() {
    this.cancel();
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
  }
}

/** Deterministic fallback when the worker is unavailable. */
export function legalFallback(fen: string): Analysis {
  const game = new Chess(fen);
  const moves = game
    .moves({ verbose: true })
    .map((move) => `${move.from}${move.to}${move.promotion ?? ""}`)
    .sort();
  return {
    fen,
    bestMove: moves[0] ?? null,
    eval: { cp: 0, mate: null },
    pv: moves[0] ? [moves[0]] : [],
  };
}

export function isLegalBestMove(fen: string, uci: string | null): boolean {
  if (!uci) return false;
  const game = new Chess(fen);
  return applyUci(game, uci);
}
