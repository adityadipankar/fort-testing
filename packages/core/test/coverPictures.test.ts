import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COVER_PICTURES } from "../src";

describe("built-in cover pictures", () => {
  it("each have their file in the web app", () => {
    const missing = COVER_PICTURES.filter((p) => !existsSync(new URL(`../../../apps/web/public/proposal-covers/${p.file}`, import.meta.url)));
    expect(missing).toEqual([]);
  });
});
