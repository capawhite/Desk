/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_PUZZLES_API_URL?: string;
  readonly VITE_CREATE_PUZZLE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
