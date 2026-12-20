import { describe, expect, it } from "vitest";
import { RoomDesign, canvasImages, designImageKeys, dropBox, keepNewerSketchFields, resizeBox, setCanvasImages, type CanvasImage } from "../src";

const pic = (id: string, key = `images/p/${id}.png`): CanvasImage => ({ id, key, name: `${id}.png`, widthPx: 400, heightPx: 200, x: 0, y: 0, w: 400, h: 200 });

describe("canvas images", () => {
  it("lives on the sketch or the flowmap, and both are read back by key", () => {
    let d = RoomDesign.parse({});
    expect(canvasImages(d, "sketch")).toEqual([]);
    d = setCanvasImages(d, "sketch", [pic("a")]);
    d = setCanvasImages(d, "map", [pic("b")]);
    expect(canvasImages(d, "sketch").map((i) => i.id)).toEqual(["a"]);
    expect(canvasImages(d, "map").map((i) => i.id)).toEqual(["b"]);
    expect([...designImageKeys(d)]).toEqual(["images/p/a.png", "images/p/b.png"]);
    // Survives a round trip through the schema.
    expect(RoomDesign.parse(JSON.parse(JSON.stringify(d))).mapImages?.[0]?.id).toBe("b");
  });

  it("keeps saved pictures when an older build saves without them, but not when they were removed", () => {
    const saved = setCanvasImages(setCanvasImages(RoomDesign.parse({}), "sketch", [pic("a")]), "map", [pic("b")]);
    const old = RoomDesign.parse({});
    const kept = keepNewerSketchFields(saved, old);
    expect(kept.sketch.images?.map((i) => i.id)).toEqual(["a"]);
    expect(kept.mapImages?.map((i) => i.id)).toEqual(["b"]);
    const cleared = keepNewerSketchFields(saved, setCanvasImages(old, "sketch", []));
    expect(cleared.sketch.images).toEqual([]);
  });

  it("drops a picture centred on the point, at screen size, capped", () => {
    expect(dropBox({ x: 100, y: 100 }, { w: 400, h: 200 }, 2, 480)).toEqual({ x: -300, y: -100, w: 800, h: 400 });
    const big = dropBox({ x: 0, y: 0 }, { w: 1920, h: 960 }, 1, 480);
    expect(big.w).toBe(480);
    expect(big.h).toBe(240);
  });

  it("resizes from a corner, keeping proportions unless free", () => {
    const b = { x: 0, y: 0, w: 400, h: 200 };
    expect(resizeBox(b, "se", { x: 100, y: 0 }, false, 10)).toEqual({ x: 0, y: 0, w: 500, h: 250 });
    expect(resizeBox(b, "nw", { x: -100, y: 0 }, false, 10)).toEqual({ x: -100, y: -50, w: 500, h: 250 });
    expect(resizeBox(b, "ne", { x: 50, y: 30 }, true, 10)).toEqual({ x: 0, y: 30, w: 450, h: 170 });
    expect(resizeBox(b, "nw", { x: 120, y: 20 }, false, 10)).toEqual({ x: 120, y: 60, w: 280, h: 140 });
    const tiny = resizeBox(b, "se", { x: -1000, y: -1000 }, false, 10);
    expect(tiny.h).toBe(10);
    expect(tiny.w).toBe(20);
  });
});
