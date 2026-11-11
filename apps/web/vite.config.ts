import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    proxy: {
      "/health": "http://127.0.0.1:8100",
      "/v1": "http://127.0.0.1:8100",
      "/play": "http://127.0.0.1:8100",
      "/puzzles-api": "http://127.0.0.1:8100",
      // Same-origin /puzzles during local dual-vite (puzzles app uses base=/puzzles/).
      "/puzzles": {
        target: "http://127.0.0.1:5175",
        changeOrigin: true,
        ws: true,
      },
    },
  },
});
