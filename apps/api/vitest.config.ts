import { defineConfig } from "vitest/config";

// Each test file opens its own PGlite database, runs every migration and seeds it
// in beforeAll. On a busy machine that can pass Vitest's 10 s hook limit, which
// fails the file and reports all its tests as skipped. Sign-ups hash passwords,
// which is slow under the same load. Give both room.
export default defineConfig({
  test: { hookTimeout: 60_000, testTimeout: 30_000 },
});
