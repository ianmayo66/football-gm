// Slow tests (e.g. the 1,000-seed schedule check). Run with `npm run test:slow`.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["src/**/*.slow.test.ts", "tests/**/*.slow.test.ts"], testTimeout: 600_000 },
});
