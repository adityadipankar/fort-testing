import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ARTICLES } from "../src/help-content";
import { type ShotId, SHOTS } from "../src/help-shots";

const dir = join(dirname(fileURLToPath(import.meta.url)), "../public/help-shots");
const ids = Object.keys(SHOTS) as ShotId[];

/** Width and height of a lossy WebP, from its frame header. */
function webpSize(file: string): [number, number] {
  const b = readFileSync(file);
  expect(b.toString("latin1", 8, 16), file).toBe("WEBPVP8 ");
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}

describe("help centre shots", () => {
  it("has one image for every shot, and no spare files", () => {
    expect(readdirSync(dir).sort()).toEqual(ids.map((id) => `${id}.webp`).sort());
  });

  it("uses every shot in an article", () => {
    const used = new Set(ARTICLES.flatMap((a) => a.body.flatMap((b) => ("shot" in b ? [b.shot] : []))));
    expect(ids.filter((id) => !used.has(id))).toEqual([]);
  });

  it("gives each shot alt text and the shape of its image", () => {
    for (const id of ids) {
      const s = SHOTS[id];
      expect(s.alt.length, id).toBeGreaterThan(20);
      const [w, h] = webpSize(join(dir, `${id}.webp`));
      expect(Math.abs(w / h - s.width / s.height) / (w / h), id).toBeLessThan(0.02);
    }
  });
});
