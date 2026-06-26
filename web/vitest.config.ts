import path from "node:path";

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
  resolve: {
    // Mirror the tsconfig "@/*" path alias so tests can import app modules.
    alias: { "@": path.resolve(__dirname, ".") },
  },
});
