import { defineConfig } from "vite";

// Relative base so the built site works from any path (GitHub Pages, itch.io, a subfolder).
export default defineConfig({
  base: "./",
  test: {
    environment: "node",
  },
} as Parameters<typeof defineConfig>[0]);
