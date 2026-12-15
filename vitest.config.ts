import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["packages/**/*.test.ts", "apps/api/**/*.test.ts"],
    // The local PostgreSQL WASM suite and native Argon2 tests are CPU/memory heavy.
    // Run files serially so they do not starve one another on development machines.
    fileParallelism: false,
  },
});
