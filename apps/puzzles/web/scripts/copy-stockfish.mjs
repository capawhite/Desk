import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = resolve(root, "node_modules/stockfish/bin");
const destDir = resolve(root, "public/engine");

mkdirSync(destDir, { recursive: true });
for (const name of ["stockfish-19-lite-single.js", "stockfish-19-lite-single.wasm"]) {
  copyFileSync(resolve(srcDir, name), resolve(destDir, name));
}
console.log("Copied Stockfish lite-single into public/engine/");
