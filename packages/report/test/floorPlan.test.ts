import { describe, expect, it } from "vitest";
import { FloorPlan, PackageDoc, packageContent, placeOnPlan, Product, RoomDesign, SHEET_SIZES, type PackageContent } from "@signal/core";
import { floorPlanSvg, frameBox, lengthSize, middleOff, planInPlace, planLanded, planScales, planTurned, roomSize, outerCorners, paperToPlan, planOnSheet, planPart, planFrame, planSheet, planToPaper, renderPackage, sheetDrawingArea } from "../src/index";

const none = () => undefined;
const obj = (id: string, objectType: string, x: object = {}) => ({ id, ref: id.toUpperCase(), name: `Name ${id}`, objectType, placement: { kind: "room" as const }, ...x });
const plan = FloorPlan.parse({ key: "plans/p/a.svg", width: 1000, height: 800, crop: { x: 0, y: 0, width: 1000, height: 800 }, mmPerUnit: 10, room: [{ x: 100, y: 100 }, { x: 700, y: 100 }, { x: 700, y: 500 }, { x: 100, y: 500 }] });
const design = RoomDesign.parse({ objects: [obj("tv", "flat_panel_display"), obj("sp", "wall_object", { bomQuantity: 3 }), obj("fb", "floor_box")] });

function content(placed: [string, number, number][] = [], paper: "A3" | "A4" = "A3"): PackageContent {
  const now = placed.reduce((n, [key, x, y]) => placeOnPlan(n, key, { x, y, angle: 0 }, 20, none), { plan, design });
  return packageContent({
    doc: PackageDoc.parse({ paper, unit: "mm", parts: [{ id: "a", kind: "floor", optionId: "o", plan: now.plan }] }),
    project: { name: "HQ" },
    companyName: "C",
    rooms: [{ id: "r", name: "Room" }],
    options: [{ id: "o", roomId: "r", name: "A", status: "approved", design: now.design }],
    lookup: none,
  });
}
const sheet = (c: PackageContent) => renderPackage({ content: c, name: "D", issues: [], draft: true, plans: { [plan.key]: "https://x/a" } }).pages.find((p) => p.kind === "floor")!.html;

describe("a plan put somewhere on its sheet", () => {
  const space = { width: 380, height: 240 };
  it("is drawn there, to that scale", () => {
    const put = planOnSheet(plan, space, { x: 12, y: 34 }, 100);
    expect(planFrame(put, space, "mm")).toEqual({ x: 12, y: 34, width: 100, height: 80, perUnit: 0.1, scaleLabel: "1:100" });
    expect(planFrame(planOnSheet(plan, space, { x: 12, y: 34 }, 48), space, "ft-in").scaleLabel).toBe("1/4\" = 1'-0\"");
  });
  it("keeps its lines where they are when it is cropped again, or traced", () => {
    const put = planOnSheet(plan, space, { x: 12, y: 34 }, 100);
    const at = (p: FloorPlan) => planToPaper(p, planFrame(p, space, "mm"), { x: 300, y: 200 });
    for (const p of [{ ...put, crop: { x: 90, y: 50, width: 400, height: 500 } }, { ...put, clean: true }]) {
      expect(at(p).x).toBeCloseTo(at(put).x);
      expect(at(p).y).toBeCloseTo(at(put).y);
    }
  });
  it("runs on under the legend, down to the title block", () => {
    const c = content([["tv", 300, 200]]);
    expect(sheet(c)).not.toContain("overflow:visible");
    c.doc.parts[0]!.plan = planOnSheet(c.doc.parts[0]!.plan!, space, { x: 0, y: 0 }, 50);
    expect(sheet(c)).toMatch(/overflow:visible;clip-path:inset\(0 0 -\d+mm 0\)/);
  });
  it("never leaves the sheet altogether", () => {
    expect(planFrame(planOnSheet(plan, space, { x: 900, y: -900 }, 100), space, "mm")).toMatchObject({ x: 360, y: -60 });
  });
});

describe("the rooms around the one the sheet is for", () => {
  const faded = (change: Partial<FloorPlan> = {}, more: Partial<PackageContent> = {}) => {
    const c = { ...content(), ...more };
    c.doc.parts[0]!.plan = { ...c.doc.parts[0]!.plan!, ...change };
    return /class="fp-fade".*?fill-opacity="([\d.]+)"/.exec(sheet(c))?.[1];
  };
  it("fade as far as someone sets, and not at all without an outline, on a trace, or in a package issued before", () => {
    expect(faded()).toBe("0.65");
    expect(faded({ fade: 90 })).toBe("0.9");
    expect(faded({ fade: 0 })).toBeUndefined();
    expect(faded({ room: [] })).toBeUndefined();
    expect(faded({ clean: true })).toBeUndefined();
    expect(faded({}, { fades: undefined })).toBeUndefined();
  });
  it("keeps the architect's lines as strong as in the file, and pale under a room drawn over them", () => {
    const image = (change: Partial<FloorPlan> = {}, more: Partial<PackageContent> = {}) => {
      const c = { ...content(), ...more };
      c.doc.parts[0]!.plan = { ...c.doc.parts[0]!.plan!, ...change };
      return sheet(c).match(/<image class="fp-source"[^>]*>/)![0];
    };
    expect(image({ traced: false })).not.toContain("opacity");
    expect(image({ traced: true })).toContain('opacity="0.45"');
    // Issued before (Aditya, 2026-12-26).
    expect(image({ traced: false }, { strong: undefined })).toContain('opacity="0.45"');
  });
  it("are gray, and the space shown around the room goes to nothing at its edge", () => {
    const drawn = (change: Partial<FloorPlan> = {}, more: Partial<PackageContent> = {}) => {
      const c = { ...content(), ...more };
      c.doc.parts[0]!.plan = { ...c.doc.parts[0]!.plan!, ...change };
      return sheet(c);
    };
    const around = 1200 / plan.mmPerUnit;
    /** How much of the drawing shows at each step, from the edge in to the walls. */
    const shown = (html: string) => {
      let veil = 1;
      return [...html.matchAll(/stroke-opacity="([\d.]+)" stroke-width/g)].map((m) => 1 - (veil *= 1 - Number(m[1])));
    };
    expect(drawn()).toContain("mix-blend-mode:saturation");
    expect(drawn({}, { softens: undefined })).not.toContain("mix-blend-mode");
    expect(drawn({ around }, { softens: undefined })).not.toContain("mix-blend-mode");
    const steps = shown(drawn({ around, aroundFade: 20, fade: 100 }));
    expect(steps[0]).toBeLessThan(0.05);
    expect(steps.at(-1)).toBeGreaterThan(0.95);
    expect(steps.every((v, i) => !i || v > steps[i - 1]!)).toBe(true);
    // More fade gets there sooner, still without a step beside the room.
    const half = steps.length / 2;
    expect(shown(drawn({ around, aroundFade: 80 }))[half]!).toBeLessThan(steps[half]! / 2);
    expect(shown(drawn({ around, aroundFade: 100 }))[half]!).toBeLessThan(0.001);
    // Up to its walls only, there is nothing to go to nothing.
    expect(shown(drawn({ around: 0 }))).toEqual([]);
  });
});

describe("a crop that isn't a rectangle", () => {
  it("covers what is in its frame but not in it, and nothing on a rectangle or a trace", () => {
    const cut = (change: Partial<FloorPlan>) => {
      const c = content();
      c.doc.parts[0]!.plan = { ...c.doc.parts[0]!.plan!, ...change };
      return /class="fp-cut"[^>]* d="([^"]+)"/.exec(sheet(c))?.[1];
    };
    const cropShape = [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 0, y: 800 }];
    // The frame, then the shape inside it.
    expect(cut({ cropShape })?.match(/M/g)).toHaveLength(2);
    expect(cut({})).toBeUndefined();
    expect(cut({ cropShape, clean: true })).toBeUndefined();
  });
});

describe("doors and windows on a clean plan", () => {
  const at = (x: number, y: number) => ({ x, y });
  const drawn = (openings: FloorPlan["openings"], room = plan.room) => {
    const c = content();
    c.doc.parts[0]!.plan = { ...c.doc.parts[0]!.plan!, room, clean: true, openings };
    return sheet(c);
  };
  const count = (html: string, kind: string) => html.split(`data-kind="${kind}"`).length - 1;

  it("draws each in the wall it was marked on, whichever way the room was outlined", () => {
    const openings: FloorPlan["openings"] = [
      { kind: "window", a: at(300, 103), b: at(420, 98) },
      { kind: "door", a: at(700, 300), b: at(700, 390) },
      { kind: "gap", a: at(100, 200), b: at(100, 300) },
    ];
    for (const room of [plan.room, [...plan.room].reverse()]) {
      const html = drawn(openings, room);
      expect(["window", "door", "gap"].map((k) => count(html, k))).toEqual([1, 1, 1]);
      expect(html).toMatch(/data-kind="door".*?A[\d.]+ [\d.]+ 0 0 [01]/);
    }
    // The same door from either end swings about the same edge.
    const door = (a: { x: number; y: number }, b: { x: number; y: number }, flipX?: boolean) => /data-kind="door">.*?<\/g>/.exec(drawn([{ kind: "door", a, b, flipX }]))![0];
    expect(door(at(700, 300), at(700, 390))).toBe(door(at(700, 390), at(700, 300), true));
  });

  it("keeps the swing of a door that opens out on the sheet", () => {
    const part = (flipY: boolean) => planPart({ ...plan, clean: true, openings: [{ kind: "door", a: at(700, 200), b: at(700, 290), flipY }] });
    expect(part(true)).toEqual({ ...part(false), width: part(false).width + 90 });
  });

  it("leaves the wall open there, and nothing once its wall has moved away", () => {
    const full = drawn(undefined);
    expect(drawn([{ kind: "gap", a: at(300, 100), b: at(420, 100) }]).length).not.toBe(full.length);
    expect(drawn([{ kind: "gap", a: at(300, 300), b: at(420, 300) }])).toBe(full);
  });
});

describe("walls of their own thickness", () => {
  it("meet at the corner of both, and step where one goes on thicker", () => {
    expect(outerCorners({ ...plan, walls: [20, null, 30, 10] })).toEqual([{ x: 90, y: 80 }, { x: 715, y: 80 }, { x: 715, y: 530 }, { x: 90, y: 530 }]);
    const room = [plan.room[0]!, { x: 400, y: 100 }, ...plan.room.slice(1)];
    expect(outerCorners({ ...plan, room, walls: [10, 20, 10, 10, 10] }).slice(1, 3)).toEqual([{ x: 400, y: 90 }, { x: 400, y: 80 }]);
    // All alike, it doesn't matter which way around the room was outlined.
    expect(outerCorners({ ...plan, room: [...plan.room].reverse() })).toEqual([...outerCorners(plan)].reverse());
  });
});

describe("devices on a floor plan sheet", () => {
  it("draws each at its real size, turned with its wall, dashed while the size is a typical one", () => {
    const c = content([["tv", 420, 105], ["sp", 695, 300]]);
    const html = sheet(c);
    const { frame, devices } = planSheet(c.doc.parts[0]!.plan!, "o", c);
    const tv = devices!.placed.find((d) => d.key === "tv")!;
    const perMm = frame.perUnit / plan.mmPerUnit;
    expect(html).toContain(`data-key="tv"`);
    expect(html).toContain(`width="${+(tv.size.widthMm * perMm).toFixed(2)}"`);
    expect(html).toContain("rotate(90)");
    expect(html).toContain("stroke-dasharray");
  });

  it("draws the elevations at the catalog's sizes too", () => {
    const tv = Product.parse({ id: "p", name: "Display", category: "display", widthMm: 1234, heightMm: 777, depthMm: 60 });
    const lib = RoomDesign.parse({ products: { p: tv }, objects: [obj("tv", "flat_panel_display", { productId: "p", wall: "front", alongWallMm: 2000, heightAffMm: 1500 })] });
    const c = packageContent({
      doc: PackageDoc.parse({ unit: "mm", parts: [{ id: "e", kind: "elevations", optionId: "o" }] }),
      project: { name: "HQ" },
      companyName: "C",
      rooms: [{ id: "r", name: "Room" }],
      options: [{ id: "o", roomId: "r", name: "A", status: "approved", design: lib }],
      lookup: none,
    });
    const html = renderPackage({ content: c, name: "D", issues: [], draft: true }).pages.map((p) => p.html).join("");
    expect(html).toContain("1234 mm × 777 mm");
    expect(html).not.toContain("(typical)");
  });

  it("writes a device's name as large as a measurement, and as it was in packages issued before", () => {
    const now = content([["tv", 420, 105]]);
    const size = (html: string) => Number(/class="fp-tag"[^>]* font-size="([\d.]+)"/.exec(html)?.[1]);
    const width = planSheet(now.doc.parts[0]!.plan!, "o", now).space.width;
    expect(size(sheet(now))).toBe(lengthSize(width));
    expect(size(sheet({ ...now, largeTags: undefined }))).toBe(2.4);
  });

  it("lists what is on it, and how many of several", () => {
    const html = sheet(content([["tv", 420, 105], ["sp", 695, 300]]));
    expect(html).toContain("<td>1 of 3</td>");
    expect(html).toContain("(typical)");
    expect(html).not.toContain("<td>FB</td>");
  });

  it("keeps the plan where it is while devices are placed", () => {
    const at = (c: PackageContent) => planSheet(c.doc.parts[0]!.plan!, "o", c).frame;
    expect(at(content([["tv", 420, 105]]))).toEqual(at(content([["tv", 420, 105], ["fb", 400, 300]])));
    // The space for the drawing on the page is the one it was laid out in.
    const c = content([["tv", 420, 105]]);
    const { space } = planSheet(c.doc.parts[0]!.plan!, "o", c);
    const bottom = Number(/class="fig full" style="bottom:([\d.]+)mm/.exec(sheet(c))![1]);
    expect(SHEET_SIZES.A3.heightMm - 14 - bottom).toBeCloseTo(space.height, 6);
  });

  it("leaves a package issued before devices were on plans as it was", () => {
    const { sizes: _, fills: _f, ...before } = content([["tv", 420, 105]]);
    const html = sheet(before);
    expect(html).not.toContain("fp-device");
    expect(html).not.toContain('class="legend');
    expect(planSheet(before.doc.parts[0]!.plan!, "o", before).space).toEqual(sheetDrawingArea({ paper: "A3" }));
  });

  it("fills the sheet from its frame to the title block, less the legend once something is on it", () => {
    const at = (c: PackageContent, change: Partial<FloorPlan> = {}) => planSheet({ ...c.doc.parts[0]!.plan!, ...change }, "o", c);
    const { space, legend, frame } = at(content(), { unscaled: true });
    expect(space).toEqual({ width: SHEET_SIZES.A3.widthMm - 14, height: SHEET_SIZES.A3.heightMm - 14 - 19 });
    expect(legend).toBeUndefined();
    expect(frame.height).toBeCloseTo(space.height);
    expect(sheet(content())).toContain('class="fig full" style="bottom:19mm"');
    expect(at(content([["tv", 420, 105]])).space.height).toBeLessThan(space.height);
    // To scale, it is the largest standard scale that fits.
    expect(at(content()).frame.scaleLabel).toBe("1:50");
    // One that was put somewhere stays there when the legend comes.
    const put = planOnSheet(plan, at(content()).kept, { x: 12, y: 34 }, 100).sheet;
    for (const c of [content(), content([["tv", 420, 105]])]) expect(at(c, { sheet: put }).frame).toMatchObject({ x: 12, y: 34 });
    const { fills: _, ...before } = content();
    expect(at(before, { unscaled: true }).space.width).toBe(SHEET_SIZES.A3.widthMm - 24);
  });

  it("draws the room's outline, except on packages issued before it was", () => {
    const { outlines: _, ...before } = content();
    expect(sheet(content())).toContain('class="fp-walls"');
    expect(sheet(before)).not.toContain('class="fp-walls"');
  });

  it("draws the room afresh from its corners, whichever way round they were clicked", () => {
    const clean = (room: typeof plan.room) => {
      const c = content([["fb", 400, 300]]);
      c.doc.parts[0]!.plan = { ...c.doc.parts[0]!.plan!, room, clean: true };
      return { html: sheet(c), ...planSheet(c.doc.parts[0]!.plan, "o", c) };
    };
    const [one, back] = [clean(plan.room), clean([...plan.room].reverse())];
    expect(one.html).not.toContain("<image");
    expect(one.html).toContain('class="fp-clean"');
    expect(one.html).toContain('data-key="fb"');
    // 6 m by 4 m of floor inside 150 mm walls.
    expect(one.frame.width / one.frame.perUnit).toBeCloseTo(630);
    // Rigg writes no lengths by itself (Aditya, 2026-12-26).
    expect(one.html).not.toContain("mm</text>");
    expect(back.frame).toEqual(one.frame);
    // Without an outline there is nothing to draw it from.
    expect(clean([]).html).toContain("<image");
  });

  it("reads a spot on the paper back as a place on the plan", () => {
    const { frame } = planSheet(plan, "o", content());
    const p = paperToPlan(plan, frame, planToPaper(plan, frame, { x: 123, y: 456 }));
    expect([p.x, p.y].map((v) => +v.toFixed(6))).toEqual([123, 456]);
  });
});

describe("a room's ceiling plan", () => {
  const withCeiling = (objects: object[], placed: FloorPlan["placed"] = [], dims: FloorPlan["dims"] = []) => {
    const c = content();
    c.flowmaps.o!.design = RoomDesign.parse({ objects });
    c.doc.parts = [{ id: "a", kind: "floor", optionId: "o", plan: { ...plan, placed, dims } }, { id: "c", kind: "ceiling", optionId: "o" }];
    return renderPackage({ content: c, name: "D", issues: [], draft: true, plans: { [plan.key]: "https://x/a" } });
  };
  const speakers = obj("cs", "ceiling_speaker", { bomQuantity: 2 });

  it("takes a sheet only when something hangs from the ceiling", () => {
    expect(withCeiling([obj("fb", "floor_box")]).pages.map((p) => p.number)).toEqual(["AV-001", "AV-101"]);
    expect(withCeiling([speakers]).pages.map((p) => [p.number, p.title])).toEqual([["AV-001", "Cover and sheet index"], ["AV-101", "Floor plan"], ["AV-201", "Ceiling plan"]]);
  });

  it("shows the ceiling's devices and dimensions, and the floor plan its own", () => {
    const dim = { a: { x: 100, y: 100 }, b: { x: 700, y: 100 }, off: 5 };
    const pages = withCeiling([speakers, obj("fb", "floor_box")], [{ key: "cs", x: 300, y: 300, angle: 0 }, { key: "fb", x: 400, y: 300, angle: 0 }], [dim, { ...dim, b: { x: 500, y: 100 }, wall: "ceiling" }]).pages;
    const on = (i: number) => [...pages[i]!.html.matchAll(/data-(?:key|dim)="([^"]+)"/g)].map((m) => m[1]);
    expect([on(1), on(2)]).toEqual([["fb", "0"], ["cs", "1"]]);
    expect(pages[2]!.html).toContain("https://x/a");
  });

  it("lies over the floor plan, at the same scale and in the same place", () => {
    const pages = withCeiling([speakers, ...["f1", "f2", "f3", "f4", "f5"].map((id) => obj(id, "floor_box"))]).pages;
    const frame = (i: number) => /<svg x="[^>]+preserveAspectRatio="none"/.exec(pages[i]!.html)![0];
    expect(frame(2)).toBe(frame(1));
  });
});

describe("several rooms as one drawing, and one without a scale", () => {
  const drawn = (change: Partial<FloorPlan>) => {
    const c = content();
    c.doc.parts[0]!.plan = { ...c.doc.parts[0]!.plan!, ...change };
    return { html: sheet(c), plan: c.doc.parts[0]!.plan! };
  };
  const moreRooms = [{ room: [{ x: 720, y: 100 }, { x: 900, y: 100 }, { x: 900, y: 500 }, { x: 720, y: 500 }] }];
  it("outlines every room, and fades around all of them", () => {
    const { html } = drawn({ moreRooms });
    expect(/class="fp-walls" d="([^"]*)"/.exec(html)![1]!.match(/M/g)).toHaveLength(2);
    const [, id] = /<mask id="([^"]+)"/.exec(html)!;
    expect(html).toContain(`mask="url(#${id})"`);
  });
  it("shows as much around the rooms as was set, whatever their walls", () => {
    const { html } = drawn({ moreRooms, around: 40 });
    // 400 mm from the outline, at 1:50: 8 mm of paper on either side.
    expect(html).toMatch(/stroke-opacity="[\d.]+" stroke-width="16"/);
    expect(drawn({ moreRooms }).html).not.toContain('stroke="black"');
  });
  it("isn't drawn afresh, as a trace has one room", () => expect(drawn({ moreRooms, clean: true }).html).not.toContain("fp-clean"));
  it("says it isn't to scale, and writes no lengths", () => {
    const { html, plan } = drawn({ unscaled: true, clean: true });
    expect(planFrame(plan, { width: 380, height: 240 }, "mm").scaleLabel).toBe("Not to scale");
    expect(html).toContain('<g class="fp-lengths" pointer-events="none"></g>');
  });
});

describe("a room that lands on its sheet", () => {
  const of = (change: Partial<FloorPlan>) => {
    const p = FloorPlan.parse({ key: "k", width: 1000, height: 800, crop: { x: 180, y: 80, width: 640, height: 440 }, mmPerUnit: 10, unscaled: true, room: [{ x: 200, y: 100 }, { x: 800, y: 100 }, { x: 800, y: 500 }, { x: 200, y: 500 }], ...change });
    const c = (plan: FloorPlan) => ({ doc: PackageDoc.parse({ unit: "m", parts: [{ id: "f", kind: "floor", optionId: "o", plan }] }), project: { name: "", client: "", site: "" }, companyName: "", flowmaps: {}, sizes: true, outlines: true, fades: true, fills: true, lengths: true });
    const before = planSheet(p, "o", c(p));
    const plan = planLanded(p, before, "m");
    return { before, plan, after: planSheet(plan, "o", c(plan)) };
  };
  const middle = (f: { x: number; y: number; width: number; height: number }) => [f.x + f.width / 2, f.y + f.height / 2];
  it("is in the middle, at 60% of what would fill it", () => {
    const { before, after } = of({});
    expect(after.frame.width / before.frame.width).toBeCloseTo(0.6);
    expect(middle(after.frame)[0]).toBeCloseTo(before.fit.width / 2);
    expect(middle(after.frame)[1]).toBeCloseTo(before.fit.height / 2);
  });
  it("puts the room itself in the middle, not its crop, which has more wall and space on one side", () => {
    const { before, plan, after } = of({ crop: { x: 180, y: 80, width: 680, height: 480 } });
    const c = planToPaper(plan, after.frame, { x: 500, y: 300 });
    expect(c.x).toBeCloseTo(before.fit.width / 2);
    expect(c.y).toBeCloseTo(before.fit.height / 2);
    expect(middle(after.frame)[0]).toBeGreaterThan(before.fit.width / 2);
    expect(middleOff(plan, after.frame).x).toBeLessThan(0);
  });
  it("goes to a standard scale once it has one", () => {
    const { before, plan, after } = of({ unscaled: undefined });
    expect(planScales("m").map((s) => s.n)).toContain(plan.sheet!.scale);
    expect(after.frame.width / before.frame.width).toBeGreaterThan(0.35);
    expect(after.frame.width / before.frame.width).toBeLessThan(1);
    expect(middle(after.frame)[0]).toBeCloseTo(before.fit.width / 2);
  });
});

describe("a room that stays where it is", () => {
  const plan = FloorPlan.parse({ key: "k", width: 1000, height: 800, crop: { x: 180, y: 80, width: 640, height: 440 }, mmPerUnit: 10, unscaled: true, room: [{ x: 200, y: 100 }, { x: 800, y: 100 }, { x: 800, y: 500 }, { x: 200, y: 500 }] });
  const of = (p: FloorPlan) => {
    const doc = PackageDoc.parse({ unit: "m", parts: [{ id: "f", kind: "floor", optionId: "o", plan: p }] });
    return { doc, project: { name: "", client: "", site: "" }, companyName: "", flowmaps: {}, sizes: true, outlines: true, fades: true, fills: true, lengths: true };
  };
  const corner = (p: FloorPlan) => planToPaper(p, planSheet(p, "o", of(p)).frame, { x: 200, y: 100 });
  const far = (p: FloorPlan) => planToPaper(p, planSheet(p, "o", of(p)).frame, { x: 800, y: 500 });
  const svg = (p: FloorPlan) => floorPlanSvg(p, planSheet(p, "o", of(p)).space, "m", "k", [], of(p));

  it("has its trace and its scale exactly where it was drawn", () => {
    for (const was of [plan, { ...plan, sheet: { scale: 73.4, x: 12, y: -8 } }]) {
      const s = planSheet(was, "o", of(was));
      for (const now of [{ ...was, clean: true, sheet: planInPlace(was, s) }, { ...was, unscaled: undefined, mmPerUnit: 13.7, sheet: planInPlace(was, s, 13.7) }]) {
        for (const at of [corner, far]) {
          expect(at(now).x).toBeCloseTo(at(was).x, 6);
          expect(at(now).y).toBeCloseTo(at(was).y, 6);
        }
      }
    }
  });
  it("tells its walls' lengths and its size once it has a scale", () => {
    const scaled = { ...plan, unscaled: undefined };
    expect(roomSize(plan)).toBeNull();
    expect(roomSize(scaled)).toEqual({ widthMm: 6000, depthMm: 4000 });
    const count = (p: FloorPlan) => svg(p).split("fp-lengths")[1]?.split("</g>")[0]!.match(/<text/g)?.length ?? 0;
    expect(count(scaled)).toBe(4);
    expect(count({ ...scaled, clean: true })).toBe(4);
    expect(count(plan)).toBe(0);
    expect(count({ ...scaled, lengths: false })).toBe(0);
    expect(count({ ...scaled, clean: true, lengths: false })).toBe(0);
  });
});

describe("a floor plan turned on its sheet", () => {
  const space = { width: 380, height: 240 };
  const sheetOf = (p: FloorPlan) => ({ frame: planFrame(p, space, "mm"), kept: space });
  const put = planOnSheet(plan, space, { x: 100, y: 60 }, 100);
  const turned = planTurned(put, sheetOf(put), 30);
  const [was, now] = [planFrame(put, space, "mm"), planFrame(turned, space, "mm")];
  const near = (a: { x: number; y: number }, b: { x: number; y: number }) => (expect(a.x).toBeCloseTo(b.x, 6), expect(a.y).toBeCloseTo(b.y, 6));

  it("turns around the middle of what is shown, to the same scale", () => {
    expect(now).toMatchObject({ angle: 30, perUnit: was.perUnit, scaleLabel: was.scaleLabel });
    near(planToPaper(turned, now, { x: 500, y: 400 }), planToPaper(put, was, { x: 500, y: 400 }));
    // Clockwise: what was to the right goes down.
    near(planToPaper(turned, now, { x: 1000, y: 400 }), { x: 150 + 50 * Math.cos(Math.PI / 6), y: 100 + 25 });
    near(paperToPlan(turned, now, planToPaper(turned, now, { x: 123, y: 456 })), { x: 123, y: 456 });
  });
  it("comes back to where it was, with nothing left of the turn", () => {
    const back = planTurned(turned, sheetOf(turned), 0);
    expect(back).not.toHaveProperty("angle");
    near(planFrame(back, space, "mm"), was);
  });
  it("stays where it is with a new crop, or drawn afresh", () => {
    const at = planToPaper(turned, now, { x: 300, y: 200 });
    for (const next of [{ ...turned, crop: { x: 50, y: 50, width: 700, height: 500 } }, { ...turned, clean: true }]) near(planToPaper(next, planFrame(next, space, "mm"), { x: 300, y: 200 }), at);
  });
  it("fits the sheet as it is turned", () => {
    const upright = planFrame({ ...plan, angle: 90 }, space, "mm");
    const box = frameBox(upright);
    expect(box.height).toBeCloseTo(upright.width);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(space.height);
  });
  it("turns the drawing as a whole, and keeps what is written on it readable", () => {
    const svg = floorPlanSvg(planTurned(put, sheetOf(put), 180), space, "mm", "x.svg", [], { outlines: true, lengths: true });
    expect(svg).toContain('<g class="fp-drawing" transform="rotate(180 150 100)">');
    const angles = [...svg.matchAll(/<text transform="[^"]*rotate\(([-\d.]+)\)/g)].map((m) => Number(m[1]));
    expect(angles).toHaveLength(4);
    expect(angles.every((a) => a >= -90.1 && a < 90)).toBe(true);
  });
});

describe("a room picked from a drawing (Aditya, 2026-12-26)", () => {
  const all = { outlines: true, fades: true, softens: true, fills: true, lengths: true };
  const door = [{ kind: "door" as const, a: { x: 200, y: 100 }, b: { x: 290, y: 100 } }];
  const next = [{ x: 715, y: 100 }, { x: 900, y: 100 }, { x: 900, y: 500 }, { x: 715, y: 500 }];
  const draw = (more: object) => floorPlanSvg({ ...plan, walls: [15, 15, 15, 15], ...more }, { width: 380, height: 240 }, "mm", "a.svg", [], all);
  it("shows as the architect drew it until it is traced", () => {
    const as = draw({ traced: false });
    expect(as).toContain("<image");
    for (const mark of ["fp-clean", "fp-walls", "fp-found", "<text"]) expect(as).not.toContain(mark);
    // One from before keeps what Rigg drew over it.
    expect(draw({})).toContain("fp-clean");
  });
  it("is drawn afresh with every other room once they are traced", () => {
    const traced = draw({ traced: true, clean: true, openings: door, moreRooms: [{ room: next, walls: [15, 15, 15, 15], openings: [] }] });
    expect(traced).not.toContain("<image");
    expect(traced.match(/class="fp-opening"/g)).toHaveLength(1);
    const part = planPart({ ...plan, walls: [15, 15, 15, 15], traced: true, clean: true, moreRooms: [{ room: next, walls: [15, 15, 15, 15] }] });
    expect(part).toEqual({ x: 85, y: 85, width: 830, height: 430 });
    // The wall between them is drawn once: its two faces, and no backs beside them.
    const upright = [...traced.matchAll(/stroke-linejoin="miter"/g)];
    expect(upright).toHaveLength(1);
    const thick = draw({ traced: true, clean: true, walls: [15, 10, 15, 15], moreRooms: [{ room: next, walls: [15, 15, 15, 10] }] });
    const d = /d="([^"]*)" fill="none" stroke="[^"]*" stroke-width="0.35" stroke-linejoin="miter"/.exec(thick)![1]!;
    const alone = /d="([^"]*)" fill="none" stroke="[^"]*" stroke-width="0.35" stroke-linejoin="miter"/.exec(draw({ traced: true, clean: true }))![1]!;
    expect(d.match(/M/g)!.length).toBeGreaterThan(alone.match(/M/g)!.length);
    // Several from before it could be stay as they were.
    expect(draw({ clean: true, moreRooms: [{ room: next }] })).toContain("<image");
  });
});
