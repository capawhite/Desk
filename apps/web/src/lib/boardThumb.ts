/** Cached pictures of the real board. One offscreen board is rendered, then captured. */

export type ThumbArrow = [string, string, string];

type Orientation = "white" | "black";

export type BoardShot = {
  id: number;
  fen: string;
  orientation: Orientation;
  arrows: ThumbArrow[];
  size: number;
};

type Job = BoardShot & {
  key: string;
  priority: number;
  resolve: (url: string) => void;
};

const cache = new Map<string, string>();
const pending = new Map<string, Promise<string>>();
const queue: Job[] = [];
let current: Job | null = null;
let nextId = 1;
const listeners = new Set<(shot: BoardShot | null) => void>();

function pixelRatio(): number {
  return Math.min(2, window.devicePixelRatio || 1);
}

function cacheKey(fen: string, orientation: Orientation, arrows: ThumbArrow[], size: number): string {
  return `${size}|${pixelRatio()}|${orientation}|${fen}|${arrows.map((arrow) => arrow.join(">")).join(";")}`;
}

function shotOf(job: Job | null): BoardShot | null {
  if (!job) return null;
  return {
    id: job.id,
    fen: job.fen,
    orientation: job.orientation,
    arrows: job.arrows,
    size: job.size,
  };
}

function emit() {
  const shot = shotOf(current);
  for (const listener of listeners) listener(shot);
}

function pump() {
  if (current || queue.length === 0) return;
  current = queue.shift() ?? null;
  emit();
}

export function subscribeBoardStudio(listener: (shot: BoardShot | null) => void): () => void {
  listeners.add(listener);
  listener(shotOf(current));
  return () => {
    listeners.delete(listener);
  };
}

export function completeBoardThumb(id: number, url: string) {
  if (!current || current.id !== id) return;
  if (url) cache.set(current.key, url);
  const resolve = current.resolve;
  current = queue.shift() ?? null;
  resolve(url);
  emit();
}

export function peekBoardThumb(
  fen: string,
  orientation: Orientation,
  arrows: ThumbArrow[],
  size = 148,
): string | null {
  return cache.get(cacheKey(fen, orientation, arrows, size)) ?? null;
}

export function promoteBoardThumb(
  fen: string,
  orientation: Orientation,
  arrows: ThumbArrow[],
  size = 148,
) {
  const key = cacheKey(fen, orientation, arrows, size);
  const index = queue.findIndex((job) => job.key === key);
  if (index < 0) return;
  queue[index].priority = 1;
  queue.sort((a, b) => b.priority - a.priority);
}

export function boardThumbUrl(
  fen: string,
  orientation: Orientation,
  arrows: ThumbArrow[] = [],
  size = 148,
): Promise<string> {
  const key = cacheKey(fen, orientation, arrows, size);
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  const existing = pending.get(key);
  if (existing) return existing;
  const promise = new Promise<string>((resolve) => {
    queue.push({
      id: nextId,
      key,
      fen,
      orientation,
      arrows,
      size,
      priority: 0,
      resolve,
    });
    nextId += 1;
    pump();
  });
  pending.set(key, promise);
  promise.then(() => pending.delete(key));
  return promise;
}

export function findBoardSurface(root: ParentNode): HTMLElement | null {
  const grid = root.querySelector("[data-boardid]");
  const surface = grid?.parentElement;
  return surface instanceof HTMLElement ? surface : null;
}

function expectedPieces(fen: string): Map<string, string> {
  const map = new Map<string, string>();
  const ranks = fen.split(" ")[0]?.split("/") ?? [];
  ranks.forEach((rank, rankIndex) => {
    let file = 0;
    for (const ch of rank) {
      const skip = Number(ch);
      if (skip) {
        file += skip;
        continue;
      }
      map.set(
        `${String.fromCharCode(97 + file)}${8 - rankIndex}`,
        `${ch === ch.toUpperCase() ? "w" : "b"}${ch.toUpperCase()}`,
      );
      file += 1;
    }
  });
  return map;
}

export function boardReady(board: HTMLElement, fen: string, arrows: ThumbArrow[]): boolean {
  if (board.offsetWidth < 8 || board.querySelectorAll("[data-square]").length !== 64) return false;
  const expected = expectedPieces(fen);
  const nodes = board.querySelectorAll<HTMLElement>("[data-piece]");
  if (nodes.length !== expected.size) return false;
  for (const node of nodes) {
    const square = node.closest("[data-square]")?.getAttribute("data-square");
    if (!square || expected.get(square) !== node.getAttribute("data-piece")) return false;
  }
  return board.querySelectorAll("line").length === arrows.length;
}

function px(value: number): string {
  return (Math.round(value * 100) / 100).toString();
}

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function innerMarkup(el: Element): string {
  if (el.innerHTML) return el.innerHTML;
  return Array.from(el.childNodes)
    .map((node) => new XMLSerializer().serializeToString(node))
    .join("");
}

/** Rasterize the mounted react-chessboard, using its own squares, pieces, and arrows. */
export function snapshotBoard(board: HTMLElement): Promise<string> {
  const width = board.offsetWidth;
  const height = board.offsetHeight;
  if (width < 8 || height < 8) return Promise.resolve("");
  const origin = board.getBoundingClientRect();
  const radius = parseFloat(getComputedStyle(board).borderTopLeftRadius) || 0;
  const clip = `shot${nextId}`;
  const parts: string[] = [
    `<defs><clipPath id="${clip}"><rect width="${px(width)}" height="${px(height)}" rx="${px(radius)}" ry="${px(radius)}"/></clipPath></defs>`,
    `<g clip-path="url(#${clip})">`,
    `<rect width="${px(width)}" height="${px(height)}" fill="#6b8f71"/>`,
  ];

  for (const square of board.querySelectorAll<HTMLElement>("[data-square]")) {
    const rect = square.getBoundingClientRect();
    const fill = getComputedStyle(square).backgroundColor;
    parts.push(
      `<rect x="${px(rect.left - origin.left)}" y="${px(rect.top - origin.top)}" width="${px(rect.width + 0.5)}" height="${px(rect.height + 0.5)}" fill="${esc(fill)}"/>`,
    );
  }

  for (const note of board.querySelectorAll<HTMLElement>("[data-square] div")) {
    if (note.childElementCount > 0) continue;
    const text = note.textContent?.trim() ?? "";
    if (text.length !== 1) continue;
    const style = getComputedStyle(note);
    const rect = note.getBoundingClientRect();
    let x = rect.left - origin.left + (parseFloat(style.paddingLeft) || 0);
    const y = rect.bottom - origin.top - 1.5;
    if (x < 0.4) x = 0.4;
    parts.push(
      `<text x="${px(x)}" y="${px(y)}" fill="${esc(style.color)}" font-size="${esc(style.fontSize)}" font-family="${esc(style.fontFamily)}">${esc(text)}</text>`,
    );
  }

  for (const piece of board.querySelectorAll<HTMLElement>("[data-piece]")) {
    const svg = piece.querySelector("svg");
    if (!svg) continue;
    const rect = svg.getBoundingClientRect();
    const viewBox = svg.getAttribute("viewBox") || "0 0 45 45";
    parts.push(
      `<svg x="${px(rect.left - origin.left)}" y="${px(rect.top - origin.top)}" width="${px(rect.width)}" height="${px(rect.height)}" viewBox="${esc(viewBox)}">${innerMarkup(svg)}</svg>`,
    );
  }

  const arrows: { markup: string; x: number; y: number; w: number; h: number }[] = [];
  for (const child of board.children) {
    if (!(child instanceof SVGSVGElement) || child.querySelector("line") == null) continue;
    const rect = child.getBoundingClientRect();
    const clone = child.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    arrows.push({
      markup: new XMLSerializer()
        .serializeToString(clone)
        .replace(/url\((["']?)(?:[^)"']*#)?([^)"']+)\1\)/g, "url(#$2)"),
      x: rect.left - origin.left,
      y: rect.top - origin.top,
      w: rect.width,
      h: rect.height,
    });
  }

  parts.push("</g>");
  return paintSvg(parts.join(""), width, height).then((png) => compositeArrows(png, arrows, width, height));
}

function compositeArrows(
  png: string,
  arrows: { markup: string; x: number; y: number; w: number; h: number }[],
  width: number,
  height: number,
): Promise<string> {
  if (!png || arrows.length === 0) return Promise.resolve(png);
  const ratio = pixelRatio();
  return loadImage(png).then(async (boardImage) => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext("2d");
    if (!ctx) return png;
    ctx.drawImage(boardImage, 0, 0, canvas.width, canvas.height);
    for (const arrow of arrows) {
      const arrowImage = await loadImage(arrow.markup, true);
      ctx.drawImage(
        arrowImage,
        arrow.x * ratio,
        arrow.y * ratio,
        arrow.w * ratio,
        arrow.h * ratio,
      );
    }
    return canvas.toDataURL("image/png");
  });
}

function loadImage(src: string, svg = false): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = svg ? URL.createObjectURL(new Blob([src], { type: "image/svg+xml;charset=utf-8" })) : src;
    image.onload = () => {
      if (svg) URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      if (svg) URL.revokeObjectURL(url);
      reject(new Error("board snapshot"));
    };
    image.src = url;
  });
}

function paintSvg(body: string, width: number, height: number): Promise<string> {
  const ratio = pixelRatio();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(width * ratio)}" height="${Math.round(height * ratio)}" viewBox="0 0 ${width} ${height}">${body}</svg>`;
  return loadImage(svg, true).then((image) => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  });
}
