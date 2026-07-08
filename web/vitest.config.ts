import path from "node:path";

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text-summary", "html", "lcov"],
      reportsDirectory: "coverage",
      // Cover the pure logic that the unit/integration suites exercise. The app/
      // API routes and demo fixtures (sample.ts) are not unit-tested here.
      include: ["lib/**/*.ts"],
      exclude: ["lib/**/*.d.ts", "lib/**/sample.ts"],
      // Regression floor (set just below current). Raise as coverage grows.
      thresholds: { lines: 65, statements: 65, branches: 60, functions: 70 },
    },
  },
  resolve: {
    // Mirror the tsconfig "@/*" path alias so tests can import app modules.
    alias: { "@": path.resolve(__dirname, ".") },
  },
});
