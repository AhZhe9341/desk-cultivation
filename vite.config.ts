import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
  },
  envPrefix: ["VITE_", "TAURI_ENV_*"],
  build: {
    rolldownOptions: {
      input: {
        main: "index.html",
        panel: "panel.html",
      },
    },
  },
  test: {
    isolate: false,
    include: ["tests/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/core/**/*.ts"],
      reporter: ["text", "lcov"],
      thresholds: {
        lines: 90,
        branches: 85,
      },
    },
  },
});
