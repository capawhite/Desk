import { Chess } from "chess.js";
import { applyUci } from "../chess/uci";
import { sideToMove } from "./fenKey";
import { parseBestMove, parseInfoScore, toWhitePov } from "./score";
import type { Analysis, Analyzer, SearchLimits } from "./types";
import { DEFAULT_SEARCH } from "./types";

const ENGINE_URL = "/engine/stockfish-19-lite-single.js";

/**
 * Stockfish 19 lite, single-threaded, via a classic Worker.
 * Does not need COOP/COEP. Multithreading later would.
 */
export class StockfishAnalyzer implements Analyzer {
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private queue: Promise<void> = Promise.resolve();

  private ensure(): Promise<void> {
    if (this.ready) return this.ready;
    this.worker = new Worker(ENGINE_URL);
    this.ready = new Promise((resolve, reject) => {
      const worker = this.worker!;
      const onReady = (event: MessageEvent<string>) => {
        if (String(event.data).includes("uciok")) {
          worker.postMessage("isready");
        }
        if (String(event.data).includes("readyok")) {
          worker.removeEventListener("message", onReady);
          resolve();
        }
      };
      worker.addEventListener("message", onReady);
      worker.addEventListener("error", (err) => reject(err), { once: true });
      worker.postMessage("uci");
    });
    return this.ready;
  }

  analyze(fen: string, limits: SearchLimits = DEFAULT_SEARCH): Promise<Analysis> {
    const run = async () => {
      await this.ensure();
      const worker = this.worker!;
      return new Promise<Analysis>((resolve, reject) => {
        let last = { cp: 0 as number | null, mate: null as number | null };
        const onMessage = (event: MessageEvent<string>) => {
          const line = String(event.data);
          const score = parseInfoScore(line);
          if (score) last = score;
          const best = parseBestMove(line);
          if (best !== null || line.startsWith("bestmove")) {
            worker.removeEventListener("message", onMessage);
            const stm = sideToMove(fen);
            resolve({
              fen,
              bestMove: best,
              eval: toWhitePov(last, stm),
            });
          }
        };
        worker.addEventListener("message", onMessage);
        worker.addEventListener(
          "error",
          (err) => {
            worker.removeEventListener("message", onMessage);
            reject(err);
          },
          { once: true },
        );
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
  };
}

export function isLegalBestMove(fen: string, uci: string | null): boolean {
  if (!uci) return false;
  const game = new Chess(fen);
  return applyUci(game, uci) !== null;
}
