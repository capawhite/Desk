import { Chess } from "chess.js";
import { isLegalPuzzle } from "../chess/fen";
import { applyUci, isLegalUci } from "../chess/uci";
import type { MoveNode, Puzzle } from "./types";

const MAX_PAYLOAD_CHARS = 100_000;

export type PuzzleFromHash =
  | { ok: true; puzzle: Puzzle }
  | { ok: false; error: string }
  | { ok: false; missing: true };

function clearHash(): void {
  const url = new URL(window.location.href);
  if (!url.hash) return;
  url.hash = "";
  window.history.replaceState(null, "", `${url.pathname}${url.search}`);
}

function treeIsLegal(fen: string, nodes: MoveNode[]): boolean {
  try {
    const game = new Chess(fen);
    return nodes.every((node) => {
      if (!node?.uci || typeof node.uci !== "string") return false;
      if (!isLegalUci(game.fen(), node.uci)) return false;
      if (!applyUci(game, node.uci)) return false;
      const children = Array.isArray(node.children) ? node.children : [];
      const ok = treeIsLegal(game.fen(), children);
      game.undo();
      return ok;
    });
  } catch {
    return false;
  }
}

/** Decode a base64url puzzle payload from `#p=…` (GRC Practice handoff). */
export function decodePuzzlePayload(raw: string): Puzzle | null {
  if (!raw || raw.length > MAX_PAYLOAD_CHARS) return null;
  try {
    const b64 = raw.replace(/-/g, "+").replace(/_/g, "/");
    const pad = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(pad);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    const data = JSON.parse(json) as Puzzle;
    if (!data?.id || typeof data.id !== "string" || !data.id.trim()) return null;
    if (!data?.start_fen || !Array.isArray(data.tree) || data.tree.length === 0) return null;
    if (!isLegalPuzzle(data)) return null;
    if (new Chess(data.start_fen).turn() !== "w") return null;
    if (!treeIsLegal(data.start_fen, data.tree)) return null;
    if (!data.original_fen) data.original_fen = data.start_fen;
    if (typeof data.was_flipped !== "boolean") data.was_flipped = false;
    if (!data.goal) data.goal = "win";
    if (!Array.isArray(data.themes)) data.themes = [];
    return data;
  } catch {
    return null;
  }
}

/** Read `#p=` from the hash; always clear it. */
export function takePuzzleFromHash(): PuzzleFromHash {
  const hash = window.location.hash.replace(/^#/, "");
  if (!hash.startsWith("p=")) {
    return { ok: false, missing: true };
  }
  const encoded = hash.slice(2);
  const puzzle = decodePuzzlePayload(encoded);
  clearHash();
  if (!puzzle) {
    return { ok: false, error: "Could not open the practice puzzle from your card." };
  }
  return { ok: true, puzzle };
}
