/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    exclude: ["**/*.slow.test.ts", "**/node_modules/**"],
    // Whole seasons are simmed play by play, which takes a few seconds each.
    testTimeout: 60_000,
    // League setups in beforeAll (create a league, sim weeks) took 8-10 s on CI against the 10 s default.
    hookTimeout: 60_000,
  },
});
