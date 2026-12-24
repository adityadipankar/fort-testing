import { describe, expect, it } from "vitest";
import { ASSUMED_WALL_MM, designLookup, fromNearestCorner, keepPlaces, productLookup, RoomDesign, sampleDesign, SAMPLE_PRODUCTS, setCeilingHeight, setObjectSurface, setWallLength, snapToWall, updateObject, wallElevations } from "../src";

const lookup = productLookup(SAMPLE_PRODUCTS);
const sample = sampleDesign();
const of = (d: RoomDesign) => wallElevations(d, designLookup(d, lookup));
const device = (d: RoomDesign, ref: string) => of(d).walls.flatMap((w) => w.devices).find((x) => x.ref === ref)!;

/** A room seen from above: a strip for each wall round a floor. */
function plan() {
  const strip = (id: string, x: number, y: number, w: number, h: number) => ({ id, kind: "rectangle" as const, points: [{ x, y }, { x: x + w, y: y + h }] });
  const obj = (id: string, areaId: string, x: number, y: number, objectType = "wall_plate") => ({ id, ref: id.toUpperCase(), name: id, objectType, mount: "wall" as const, placement: { kind: "area" as const, areaId, position: { x, y } } });
  return RoomDesign.parse({
    sketch: { shapes: [strip("n", 0, 0, 6000, 200), strip("s", 0, 4200, 6000, 200), strip("e", 6000, 200, 200, 4000), strip("w", -200, 200, 200, 4000), strip("f", 0, 200, 6000, 4000)] },
    areas: [
      { id: "an", name: "North Wall", kind: "wall", shapeId: "n" },
      { id: "as", name: "South Wall", kind: "wall", shapeId: "s" },
      { id: "ae", name: "East Wall", kind: "wall", shapeId: "e" },
      { id: "aw", name: "West Wall", kind: "wall", shapeId: "w" },
      { id: "af", name: "Floor", kind: "floor", shapeId: "f" },
    ],
    objects: [obj("tv", "an", 1500, 100, "flat_panel_display"), obj("s1", "as", 1500, 4300), obj("e1", "ae", 6100, 1200), obj("w1", "aw", -100, 1200)],
  });
}

describe("wall elevations", () => {
  it("draws only walls with something on them, front first", () => {
    const { walls } = of(sample);
    expect(walls.map((w) => [w.side, w.areaName, w.lengthMm, w.length])).toEqual([["front", "North Wall", 6000, "sketch"]]);
    expect(walls[0]!.devices.map((d) => d.ref)).toEqual(["CA-01", "FP-01", "AP-01"]);
  });

  it("says what is set and what is only a likely place", () => {
    expect(device(sample, "FP-01")).toMatchObject({ xMm: 2400, xSet: false, heightMm: 1200, height: "set" });
    expect(device(sample, "AP-01").height).toBe("none");
    expect(device(updateObject(sample, "ob_fp01", { alongWallMm: 3000, heightAffMm: undefined }), "FP-01")).toMatchObject({ xMm: 3000, xSet: true, heightMm: 1524, height: "usual" });
  });

  it("draws a screen at its real size", () => {
    const d = { ...sample, products: { ...sample.products, big: { ...SAMPLE_PRODUCTS.find((p) => p.category === "display")!, id: "big", screenInches: 100 } } };
    expect(device(updateObject(d, "ob_fp01", { productId: "big" }), "FP-01").size).toEqual({ w: 2214, h: 1245 });
  });

  it("reads left as someone facing each wall sees it", () => {
    const { walls } = of(plan());
    expect(walls.map((w) => [w.side, w.lengthMm, w.devices[0]!.xMm])).toEqual([
      ["front", 6000, 1500],
      ["back", 6000, 4500],
      ["left", 4000, 3000],
      ["right", 4000, 1000],
    ]);
  });

  it("takes a wall's length from what was typed, the wall across, or a guess that says so", () => {
    const back = setObjectSurface(sample, "ob_ca01", "back", lookup);
    const wall = (d: RoomDesign, side: string) => of(d).walls.find((w) => w.side === side)!;
    expect(wall(back, "back")).toMatchObject({ lengthMm: 6000, length: "opposite" });
    expect(wall(setObjectSurface(sample, "ob_ca01", "left", lookup), "left")).toMatchObject({ lengthMm: ASSUMED_WALL_MM, length: "none" });
    const typed = setWallLength(back, "back", 5000);
    expect(wall(typed, "back")).toMatchObject({ lengthMm: 5000, length: "set" });
    expect(setWallLength(typed, "back", undefined).sketch.wallLengthsMm).toBeUndefined();
    expect(keepPlaces(typed, back).sketch.wallLengthsMm).toEqual({ back: 5000 });
  });

  it("lists wall devices nobody has put on a wall", () => {
    const loose = { ...sample, objects: sample.objects.map((o) => (o.id === "ob_ca01" ? { ...o, placement: { kind: "room" as const } } : o)) };
    expect(of(loose).unplaced.map((o) => o.ref)).toEqual(["CA-01"]);
  });

  it("uses the room's ceiling height when it is known", () => {
    expect(of(sample).walls[0]).toMatchObject({ heightMm: 2700, heightKnown: false });
    expect(of(setCeilingHeight(sample, 3000)).walls[0]).toMatchObject({ heightMm: 3000, heightKnown: true });
  });

  it("measures from the nearest corner and lands drags on round numbers inside the wall", () => {
    expect([fromNearestCorner(1000, 6000), fromNearestCorner(5000, 6000)]).toEqual([{ corner: "left", mm: 1000 }, { corner: "right", mm: 1000 }]);
    const wall = { lengthMm: 6000, heightMm: 2700 };
    expect(snapToWall(wall, 1234, 1526, "mm")).toEqual({ alongWallMm: 1230, heightAffMm: 1530 });
    expect(snapToWall(wall, 1234, 1526, "ft-in")).toEqual({ alongWallMm: 1232, heightAffMm: 1524 });
    expect(snapToWall(wall, -50, 9000, "mm")).toEqual({ alongWallMm: 0, heightAffMm: 2700 });
  });
});
