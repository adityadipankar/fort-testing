import { describe, expect, it } from "vitest";
import { cadSvg, heightsOf, plainLeaders, readCad } from "../src/drawings/cadSvg";
import { butWalls, layerOutline, layersOf, shapesIn, shapesLike, thinFor, togetherWith, wholeGroups, type PlanShapes } from "../src/drawings/planShapes";

/** A DXF of these entities, with a block "DOOR" of a line and an arc. */
const dxf = (entities: string, units = 1) =>
  [
    "0 SECTION|2 HEADER|9 $ACADVER|1 AC1015|9 $INSUNITS|70 " + units + "|0 ENDSEC",
    "0 SECTION|2 TABLES|0 TABLE|2 LAYER|70 3",
    ...["0", "Walls", "Doors"].map((n) => `0 LAYER|2 ${n}|70 0|62 7|6 CONTINUOUS`),
    "0 LAYER|2 Frozen|70 1|62 7|6 CONTINUOUS|0 LAYER|2 Off|70 0|62 -7|6 CONTINUOUS",
    "0 ENDTAB|0 ENDSEC",
    "0 SECTION|2 BLOCKS|0 BLOCK|8 0|2 DOOR|70 0|10 0|20 0|3 DOOR|0 LINE|8 0|10 0|20 0|11 0|21 36|0 ARC|8 0|10 0|20 0|40 36|50 0|51 90|0 ENDBLK|8 0|0 ENDSEC",
    `0 SECTION|2 ENTITIES|${entities}|0 ENDSEC|0 EOF`,
  ]
    .join("|")
    .split("|")
    .map((l) => `${l.slice(0, l.indexOf(" "))}\n${l.slice(l.indexOf(" ") + 1)}`)
    .join("\n") + "\n";
const draw = (entities: string, units?: number) => cadSvg(readCad(new TextEncoder().encode(dxf(entities, units)), "plan.dxf"));
const wall = (x0: number, y0: number, x1: number, y1: number, layer = "Walls") => `0 LINE|8 ${layer}|10 ${x0}|20 ${y0}|11 ${x1}|21 ${y1}`;

describe("a CAD drawing as lines", () => {
  it("keeps its size, right way up, with the layer of each line", () => {
    const d = draw(`${wall(0, 0, 480, 0)}|${wall(480, 0, 480, 240)}`);
    // 480 in across, and 2% clear each side.
    expect(d.width * d.mmPerUnit!).toBeCloseTo(480 * 1.04 * 25.4, 3);
    expect(d.height * d.mmPerUnit!).toBeCloseTo((240 + 0.04 * 480) * 25.4, 3);
    const [, x, y, across, , up] = /data-l="Walls" d="M(\d+) (\d+)l(\d+) (-?\d+)M\d+ \d+l0(-\d+)"/.exec(d.svg)!.map(Number);
    expect([x, across]).toEqual([Math.round(480_000 / 1.04 / 50), Math.round(480_000 / 1.04)]);
    // Up on a drawing is less on a page.
    expect(up).toBeLessThan(0);
    expect(y! + up!).toBeCloseTo(x!, -1);
  });

  it("says nothing about size when the file doesn't, or can't be right", () => {
    expect(draw(wall(0, 0, 480, 0), 0).mmPerUnit).toBeNull();
    // A building half a meter long is in some other unit.
    expect(draw(wall(0, 0, 480, 0), 4).mmPerUnit).toBeNull();
  });

  it("draws blocks where they are used, as one thing, on the layer they are on", () => {
    const d = draw(`${wall(0, 0, 480, 0)}|0 INSERT|8 Doors|2 DOOR|10 100|20 0|0 INSERT|8 Doors|2 DOOR|10 200|20 0|50 90`);
    const doors = [...d.svg.matchAll(/<path [^>]*class="g" data-l="Doors" data-g="(\d)" data-b="DOOR" d="([^"]*)"/g)];
    expect(doors.map((m) => m[1])).toEqual(["0", "1"]);
    // The line, then the arc as a curve.
    expect(doors[0]![2]).toMatch(/^M\d+ \d+l0-\d+M\d+ \d+c[-\d ]+$/);
  });

  it("leaves out layers that are off or frozen, and specks far away", () => {
    const d = draw([...Array.from({ length: 60 }, (_, i) => wall(i, 0, i, 100)), wall(0, 0, 9, 9, "Off"), wall(0, 0, 9, 9, "Frozen"), wall(1e6, 1e6, 1e6 + 1, 1e6)].join("|"));
    expect([...new Set([...d.svg.matchAll(/data-l="([^"]*)"/g)].map((m) => m[1]))]).toEqual(["Walls"]);
    expect(d.height * d.mmPerUnit!).toBeLessThan(110 * 25.4);
  });

  it("writes words with their signs, and nothing that could be markup", () => {
    const d = draw(`${wall(0, 0, 480, 0)}|0 TEXT|8 0|10 10|20 10|40 9|1 45%%d <b> & more`);
    expect(d.svg).toContain(">45° &lt;b&gt; &amp; more</text>");
  });

  it("reads how high each line of formatted words is", () => {
    expect(heightsOf("{\\LHALL\\P\\H0.5x;\\lHRWD FLOOR}\\PEND", 9)).toEqual([1, 0.5, 1]);
    expect(heightsOf("\\H18;BIG", 9)).toEqual([2]);
  });

  it("keeps a leader's pointers from being taken for its place in the file", () => {
    const text = (s: string) => new TextDecoder().decode(plainLeaders(new TextEncoder().encode(s)));
    const leader = "  0\nMULTILEADER\n330\n1F\n100\nAcDbEntity\n100\nAcDbMLeader\n330\nA1\n";
    expect(text(leader)).toBe(leader.replace("330\nA1", "999\nA1"));
    expect(text("0\nLINE\n330\nA1\n100\nAcDbLine\n330\nA1\n")).toBe("0\nLINE\n330\nA1\n100\nAcDbLine\n330\nA1\n");
  });

  it("refuses what isn't a drawing, and an empty one", () => {
    expect(() => readCad(new TextEncoder().encode("hello"), "plan.dwg")).toThrow("isn't a DWG or DXF");
    expect(() => draw(wall(0, 0, 9, 9, "Off"))).toThrow("nothing in this drawing");
  });
});

describe("a CAD drawing's layers and things", () => {
  const shape = (x: number, layer: string, group?: string): PlanShapes["shapes"][number] => ({ style: "", d: `M${x} 0l0 10`, wrap: "", box: [x, 0, x, 10], look: layer, line: 1, words: false, layer, group });
  const page: PlanShapes = { width: 100, height: 50, steps: 10, open: "", defs: "", shapes: [shape(10, "A-10"), shape(20, "A-9", "1"), shape(60, "A-9", "1"), shape(30, "A-9")] };

  it("lists layers in order, off once nothing of them shows", () => {
    expect(layersOf(page, new Set([0, 1]))).toEqual([
      { name: "A-9", count: 2, on: true },
      { name: "A-10", count: 1, on: false },
    ]);
  });

  it("outlines a layer's lines and the boxes of its words apart", () => {
    const [a, b] = page.shapes;
    const mixed = { ...page, shapes: [{ ...a!, layer: "L" }, { ...b!, layer: "L", style: null, box: [1, 2, 3, 4] as [number, number, number, number] }, { ...b!, layer: "M" }] };
    expect(layerOutline(mixed, "L")).toEqual({ lines: a!.d, words: "M1 2H3V4H1z" });
  });

  it("picks all of a thing, and never half of one", () => {
    expect(togetherWith(page, new Set(), [1])).toEqual([1, 2]);
    expect(togetherWith(page, new Set(), [3])).toEqual([3]);
    expect(shapesIn(page, new Set(), { x: 0, y: 0 }, { x: 1.5, y: 4 })).toEqual([0]);
    // One piece of it touched brings the rest.
    expect(shapesIn(page, new Set(), { x: 0, y: 0 }, { x: 2.5, y: 0.5 })).toEqual([1, 2, 0]);
    expect(shapesIn(page, new Set(), { x: 0, y: 0 }, { x: 2.5, y: 0.5 }, new Set(["1"]))).toEqual([0, 1]);
  });

  it("lets go of a group that was taken apart, and finds its pieces in the block's other copies", () => {
    const [a] = page.shapes;
    const piece = (group: string, nth: number) => ({ ...a!, group, nth, look: "block DOOR" });
    const doors = { ...page, shapes: [piece("1", 0), piece("1", 1), piece("2", 0), piece("2", 1)] };
    const none = new Set<number>();
    expect(togetherWith(doors, none, [1])).toEqual([0, 1]);
    expect(togetherWith(doors, none, [1], new Set(["1"]))).toEqual([1]);
    expect([...wholeGroups(doors, none, new Set([0, 1, 2]))]).toEqual(["1"]);
    expect([...shapesLike(doors, none, new Set([0, 1]))]).toEqual([0, 1, 2, 3]);
    expect([...shapesLike(doors, none, new Set([1]))]).toEqual([1, 3]);
  });

  it("thins lines for a smaller crop, and leaves a PDF's alone", () => {
    const crop = { x: 0, y: 0, width: 400, height: 200 };
    expect(thinFor('<svg width="9" stroke-width="240"><path stroke-width="7"/></svg>', crop, { ...page, steps: 200 })).toBe('<svg width="9" stroke-width="40"><path stroke-width="7"/></svg>');
    expect(thinFor('<svg width="9"><path stroke-width="7"/></svg>', crop, page)).toBe('<svg width="9"><path stroke-width="7"/></svg>');
  });

  it("knows a drawing's layers of walls by their names", () => {
    const of = (...layers: (string | undefined)[]) => ({ ...page, shapes: layers.map((layer) => ({ ...page.shapes[0]!, layer })) });
    expect([...butWalls(of("A-WALL-FULL", "Doors", "InteriorWalls", undefined, "Wallpaper"), new Set())!]).toEqual([1, 3, 4]);
    // One that is switched off has none to go by.
    expect(butWalls(of("Walls", "Doors"), new Set([0]))).toBeNull();
    expect(butWalls(of("0", "Doors"), new Set())).toBeNull();
  });
});
