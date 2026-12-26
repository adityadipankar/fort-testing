import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GUIDE } from "../src/drawings/guide";

describe("the guide to the drawing tools", () => {
  it("has each picture in light and dark", () => {
    const missing = GUIDE.flatMap((p) => p.tools).flatMap(({ shot }) => (shot ? ["light", "dark"].map((t) => `${shot.id}-${t}.webp`) : [])).filter((f) => !existsSync(join(__dirname, "../src/drawings/guide-shots", f)));
    expect(missing).toEqual([]);
  });
});
