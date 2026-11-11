import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const base = process.env.VITE_BASE || "/";

export default defineConfig({
  base,
  plugins: [react()],
  server: {
    host: true,
    port: 5175,
    proxy: {
      "/health": "http://127.0.0.1:8100",
      "/puzzles-api": "http://127.0.0.1:8100",
      // Local standalone: map /v1 → Desk puzzles-api prefix.
      "/v1": {
        target: "http://127.0.0.1:8100",
        rewrite: (path) => `/puzzles-api${path}`,
      },
    },
  },
});
