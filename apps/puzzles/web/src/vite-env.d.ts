/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CREATE_PUZZLE_URL?: string;
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
