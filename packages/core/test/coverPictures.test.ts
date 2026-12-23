import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COVER_ABSTRACTS, COVER_PHOTOS, COVER_PICTURES, COVER_PRESETS, COVER_SKETCHES, coverPicture } from "../src";

describe("built-in cover pictures", () => {
  it("each have their file in the web app", () => {
    const missing = COVER_PICTURES.filter((p) => !existsSync(new URL(`../../../apps/web/public/proposal-covers/${p.file}`, import.meta.url)));
    expect(missing).toEqual([]);
  });
});

describe("coverPicture", () => {
  it("gives the style asked for, or the one style a picture has", () => {
    expect(coverPicture("classroom")).toBe("classroom");
    expect(coverPicture("classroom", "sketch")).toBe("classroom-sketch");
    expect(coverPicture("boardroom", "photo")).toBe("boardroom-sketch");
    expect(coverPicture("network-room", "sketch")).toBe("network-room");
  });

  it("leaves no picture without a style", () => {
    expect(COVER_PRESETS.filter((p) => ![...COVER_PHOTOS, ...COVER_SKETCHES, ...COVER_ABSTRACTS].includes(p.id))).toEqual([]);
  });
});
