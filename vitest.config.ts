import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Many tests each start an in-memory Postgres (PGlite). When they start together the default 5 s limit can be hit by CPU contention, not by a bug.
export default defineConfig({
  test: { testTimeout: 30_000, hookTimeout: 30_000, include: ["tests/**/*.test.ts"] },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});
