import { describe, expect, it } from "vitest";
import { catchOnAny, catchOnTrace, landing } from "../src/drawings/cornerCatch";
import { catchAmong } from "../src/drawings/lineCatch";

const keys = { shiftKey: false, metaKey: false, ctrlKey: false };

describe("an end of a line measured on a traced room", () => {
  const room = [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }, { x: 0, y: 300 }];
  const outer = [{ x: -20, y: -20 }, { x: 420, y: -20 }, { x: 420, y: 320 }, { x: -20, y: 320 }];
  const door = [{ x: 100, y: 0 }, { x: 190, y: 0 }];
  const on = catchOnTrace({ room }, outer, door);
  const end = (x: number, y: number, from?: { x: number; y: number }, held = keys) => landing(from ? [from] : [], { x, y }, 1, held, on).point;

  it("lands on a corner or the edge of a door, so a wall is measured end to end", () => {
    expect(end(5, 4)).toEqual({ x: 0, y: 0 });
    expect(end(395, 6, { x: 0, y: 0 })).toEqual({ x: 400, y: 0 });
    expect(end(187, 5)).toEqual({ x: 190, y: 0 });
  });
  it("lands on either face of a wall, square across from the other end", () => {
    expect(end(300, 7)).toEqual({ x: 300, y: 0 });
    expect(end(252, 294, { x: 250, y: 0 })).toEqual({ x: 250, y: 300 });
    expect(end(300, 324)).toEqual({ x: 300, y: 320 });
  });
  it("is held level away from the walls, and goes anywhere with ⌘ or Ctrl", () => {
    expect(end(200, 153, { x: 60, y: 150 })).toEqual({ x: 200, y: 150 });
    expect(end(5, 4, undefined, { ...keys, metaKey: true })).toEqual({ x: 5, y: 4 });
  });
  it("lands on the trace while the drawing shows under it, and on every room of it", () => {
    const next = { room: room.map((p) => ({ x: p.x + 500, y: p.y })) };
    const page = catchAmong([{ x: 200, y: 4 }], [{ a: { x: 0, y: 3 }, b: { x: 400, y: 3 } }], true);
    const all = catchOnAny([on, catchOnTrace(next, [], []), page]);
    const at = (x: number, y: number) => landing([], { x, y }, 1, keys, all).point;
    expect(at(5, 4)).toEqual({ x: 0, y: 0 });
    expect(at(505, 4)).toEqual({ x: 500, y: 0 });
    expect(at(300, 4)).toEqual({ x: 300, y: 0 });
    // A corner of the drawing goes before a wall of the trace.
    expect(at(203, 3)).toEqual({ x: 200, y: 4 });
  });
});

describe("a point put on a drawing", () => {
  const line = { a: { x: 0, y: 0 }, b: { x: 200, y: 100 } };
  it("catches a slanted line and says which, and its corner first", () => {
    const on = catchAmong([line.a, line.b], [line], true);
    expect(landing([], { x: 100, y: 54 }, 1, keys, on).caught).toEqual(line);
    expect(landing([], { x: 194, y: 100 }, 1, keys, on)).toMatchObject({ point: line.b, caught: null });
  });
  it("is still level or plumb while the drawing is being read", () => expect(landing([{ x: 10, y: 10 }], { x: 13, y: 90 }, 1, keys, undefined).point).toEqual({ x: 10, y: 90 }));
});
