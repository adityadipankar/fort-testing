import { describe, expect, it } from "vitest";
import { windowsInWalls, type PlanOpening, type PlanPicture, type Point } from "../src";

const W = 800;
const H = 600;
/** White paper at 10 mm to a pixel. */
function paper(draw: (set: (x: number, y: number) => void) => void): PlanPicture {
  const light = new Uint8Array(W * H).fill(255);
  draw((x, y) => {
    if (x >= 0 && y >= 0 && x < W && y < H) light[y * W + x] = 0;
  });
  return { width: W, height: H, light };
}
const box = (x: number, y: number, w: number, h: number): Point[] => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];

describe("the windows and gaps in a room's walls", () => {
  // A room 400 by 300 inside walls 20 px (200 mm) thick, drawn as two faces.
  const room = box(100, 100, 400, 300);
  const faces = (set: (x: number, y: number) => void, skip: (x: number, y: number) => boolean) => {
    for (let x = 80; x <= 520; x++) for (const y of [80, 100, 400, 420]) if (!skip(x, y)) set(x, y);
    for (let y = 80; y <= 420; y++) for (const x of [80, 100, 500, 520]) if (!skip(x, y)) set(x, y);
  };
  const picture = paper((set) => {
    // Along the top wall: a window from 150 to 230 (800 mm) with two panes drawn across, a door from 300 to 390 with nothing, a gap from 420 to 470, and a mullion in the window at 190.
    faces(set, (x, y) => ((y === 80 || y === 100) && ((x > 150 && x < 230) || (x > 300 && x < 390) || (x > 420 && x < 470))) || ((x === 80 || x === 100) && y > 200 && y < 280));
    for (let x = 150; x <= 230; x++) for (const y of [87, 93]) set(x, y);
    for (let y = 80; y <= 100; y++) set(190, y);
    // A dimension line across the right wall: too narrow to be anything.
    for (let x = 500; x <= 560; x++) set(x, 250);
    // The left wall is filled in, cut by a window from 200 to 280 with one line down the middle.
    for (let y = 80; y <= 420; y++) for (let x = 80; x <= 100; x++) if (y < 200 || y > 280) set(x, y);
    for (let y = 200; y <= 280; y++) set(90, y);
  });
  const doors: PlanOpening[] = [{ kind: "door", a: { x: 300, y: 100 }, b: { x: 390, y: 100 } }];
  const along = (o: PlanOpening) => [Math.round(o.a.x), Math.round(o.a.y), Math.round(o.b.x), Math.round(o.b.y)];

  it("finds a window where glass is drawn across the cut, a gap where nothing is, and leaves a found door and a line across the wall alone", () => {
    const found = windowsInWalls(picture, 10, room, [20, 20, 20, 20], doors);
    expect(found.map((o) => [o.kind, ...along(o)])).toEqual([
      ["window", 150, 100, 230, 100],
      ["gap", 421, 100, 469, 100],
      ["window", 100, 280, 100, 200],
    ]);
  });
  it("takes a door for a gap when none was found, and a wall as 150 mm when nobody measured it", () => {
    const found = windowsInWalls(picture, 10, room, [null, null, null, null], []);
    expect(found.map((o) => o.kind)).toEqual(["window", "gap", "gap", "window"]);
  });
  it("finds nothing in walls that are whole", () => {
    expect(windowsInWalls(paper((set) => faces(set, () => false)), 10, room, [20, 20, 20, 20], [])).toEqual([]);
  });
});
